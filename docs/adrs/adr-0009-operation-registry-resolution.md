# Architecture Decision Record (ADR) 0009: Resolve requests from the pinned operation registry

## Status

Accepted on 2026-12-26. Classify the pinned operations with a sidecar manifest
and select the most specific path before checking its method.

## Date

2026-12-26.

## Context and problem statement

The DigitalOcean OpenAPI pin defines the public operation set, while ADR 0007
requires one capability classification for each known operation and distinct
responses for unknown paths, unsupported methods, and unsupported operations.
The dispatch library's matching and method fallback rules differ from the
contract-first policy. The registry also needs stable queries across parameter
renames between OpenAPI pins.

## Decision

Keep capability data in a sidecar manifest. Each row is keyed and validated by
pinned operation ID, HTTP method, and path template. Do not modify the hashed
OpenAPI artefact. Every pinned `/v2` operation absent from the manifest
defaults to `unsupported`; operations outside `/v2` are listed as excluded.

Resolve concrete paths from the pinned path templates. Strip trailing slashes
except at root, match path segments literally or against non-empty parameter
segments, and prefer a literal at the first differing segment. Once the most
specific matching path item is selected, check its methods. A matching method
returns the operation, a missing method returns 405 with a sorted `Allow` set,
and no matching path returns 404. A matched operation classified as
`unsupported` returns 501. Resolution is case-sensitive for methods and does
not decode path parameter values.

Queries by method and template compare the template skeleton, with parameter
names erased. The result reports the pinned template. Concrete request matching
uses `resolveRequest`.

## Rejected alternatives

- Writing capability extensions into the pinned contract would change a hashed
  release input and duplicate policy in the upstream artefact.
- Allowing manifest entries absent from the pin would break the one validated
  source guarantee.
- A catch-all `/v2/{path*}` unsupported row would classify unknown paths as
  known operations and return 501 where the registry should return 404.
- Mirroring `openapi-backend` selection would rank paths by literal character
  counts and could fall back to a less-specific path item when the selected
  path lacks the requested method. This differs from the OpenAPI
  path-item-first rule and makes the policy's 405 result unreachable in
  affected cases.
- Resolving methods before selecting the most-specific path would permit a
  fallback to a different path item and obscure the unsupported-method result.

## Consequences

Every unlisted operation in the current pin has a complete `unsupported`
classification. The registry supplies lookup and capability lists. Admin
metadata projects the documented rows of the same manifest. Public dispatch
will map matched unsupported operations to 501. Unknown paths remain 404. Known
paths with missing methods return 405 and `Allow`.

RFC 9110 §9.1[^1] says a server SHOULD return 501 for an unrecognized method.
This policy returns 405 for a method absent from a known path item, following
ADR 0007's known-path method policy. The deliberate deviation makes the
path-item selection and `Allow` set deterministic.

The backplane may not receive requests that the registry resolves to 404, 405,
or 501. Roadmap task 2.4.1 must define this precedence and settle how the
pinned contract is packaged into `dist/` before dispatch.

## Verification

The build checks manifest reconciliation against the finite pinned operation
set. Tests compare request resolution with an independent oracle and record
known divergences from the backplane. LemmaScript and Dafny verify path
precedence and the 404, 405, and operation decision for the resolver's stated
preconditions. These checks do not prove the OpenAPI pin's provenance or the
backplane's runtime behaviour.

[^1]: [RFC 9110 §9.1](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.1).
