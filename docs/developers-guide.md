---
scope: Maintainer and contributor workflows for the DigitalPuddle repository,
  covering layout targets, ADR usage, testing expectations, logging, and
  architecture rules for new code.
precedence: Informative companion to docs/digitalpuddle-technical-design.md and
  docs/adrs/*.md; defers to ADRs and the technical design for normative
  architecture decisions.
---

# DigitalPuddle developers' guide

This guide is for contributors working on the DigitalPuddle codebase. It covers
repository layout, architectural decisions, development workflow, testing
expectations, and the architecture rules that apply to new code.

## 1. Repository shape

The target repository layout is defined in
[the technical design](digitalpuddle-technical-design.md#16-repository-layout).
New DigitalPuddle work should move toward these areas:

- `src/simulation.ts` for top-level Simulacrum assembly;
- `src/openapi/` for the pinned DigitalOcean contract and operation registry;
- `src/store/` for state slices and backends;
- `src/handlers/` for DigitalOcean route handlers;
- `src/worker/` for scheduler, clock, transitions, faults, and state machines;
- `src/engines/` for k3d, MinIO, and future Droplet adapters;
- `src/journal/` for request journal storage and queries;
- `src/admin/` for `/_digitalpuddle` routes;
- `src/scenarios/` for scenario schemas and loaders;
- `src/cli/` for command-line entry points.

The current layout keeps `src/index.ts` as the package-facing facade and moves
server assembly to `src/simulation.ts`. Internal OpenAPI work can import from
`src/openapi/index.ts`, and private `/_digitalpuddle` routes live under
`src/admin/routes.ts`. New REST handler groups land under `src/handlers/`;
roadmap task 2.1.1 owns the first production OpenAPI mount, which will compose
them with the DigitalOcean contract. The `src/worker/`, `src/engines/`,
`src/journal/`, `src/scenarios/`, and `src/cli/` directories currently expose
narrow contracts and no-op factories only; do not wire engine side effects or
persistence through them until the owned roadmap slice implements that
behaviour.

`src/openapi/artifact.ts` owns `JsonValue` and `jsonValueSchema`, the shared
runtime boundary for JSON responses. Keep serialization at the handler or
response-translator boundary and validate the completed value there.

## 2. Architectural decisions

Durable architectural decisions live in `docs/adrs/`. Each entry is an
Architectural Decision Record (ADR). Add an ADR when a change settles a
boundary, rejects a plausible alternative, changes a dependency, or defines
compatibility policy. Keep ADRs short and link them from the roadmap when they
unblock implementation.

### 2.1. Current ADRs

Current Architectural Decision Records cover:

- Simulacrum as the HTTP backplane;
- the DigitalOcean OpenAPI pinning strategy;
- the v1 product slice that prioritizes DigitalOcean Kubernetes Service (DOKS);
- deterministic worker and virtual-time rules;
- the transitional inherited-boundary decision, now discharged by roadmap 1.2.3;
- the v1 product boundaries for node pools, Spaces, Droplets, and doctl;
- the release capability policy for `scriptable`, `engine-backed`, `stubbed`,
  and `unsupported` operations;
- lint ownership and the pinned Oxlint plug-ins; and
- the operation registry resolution rules in
  [ADR 0009](adrs/adr-0009-operation-registry-resolution.md).

## 3. Development workflow

Start by checking the branch:

```bash
git branch --show-current
```

Install dependencies:

```bash
bun install
```

Run the full code gate:

```bash
BRANCH=$(git branch --show-current | tr '/ ' '__')
make all 2>&1 | tee /tmp/all-digitalpuddle-${BRANCH}.out
```

`make all` includes the documentation gate described in section 3.2. The lint
target runs Biome and Oxlint. See
[ADR 0008](adrs/adr-0008-oxlint-plugin-strategy.md) for rule ownership, pins,
and the plug-in conflict policy.

### Patched dependencies

Bun applies dependency patches listed in `package.json`'s
`patchedDependencies`. The foundation-simulator `0.8.0` patch makes its
listening wait reject on a server error, so both startup entry points can
report port conflicts. When updating that dependency, keep its version range,
the `patchedDependencies` key, the patch file, and `bun.lock` aligned. Rebase
the patch against the matching upstream release and validate the startup
failure tests after changing it.

Run documentation gates when Markdown changes:

```bash
BRANCH=$(git branch --show-current | tr '/ ' '__')
bun fmt 2>&1 | tee /tmp/fmt-digitalpuddle-${BRANCH}.out
make markdownlint 2>&1 | tee /tmp/markdownlint-digitalpuddle-${BRANCH}.out
make nixie 2>&1 | tee /tmp/nixie-digitalpuddle-${BRANCH}.out
```

### 3.1. Spelling policy

`make all` and `make markdownlint` enforce en-GB-oxendict spelling by running
the pinned `typos-config-builder gate` (`TYPOS_CONFIG_BUILDER_VERSION` in the
`Makefile`), which refreshes the shared base dictionary, generates
`typos.toml`, scans tracked Markdown files and enforces the shared phrase
corrections. The builder is a Python tool run through `uv`, the documented
exception to the repository's Bun-first scripting rule, because the shared
implementation is maintained in `leynos/typos-config-builder` and reused by
repositories with different application toolchains. The `Makefile` runs it with
`--python 3.14` because the builder requires Python 3.14 or newer.

The shared dictionary cache and its freshness metadata are untracked. When the
authority is unavailable the gate reuses a valid cache, or bootstraps the
dictionary bundled with the pinned builder release; either way it regenerates
`typos.toml`, so commit any change it makes. The bundled dictionary adds an
inline-code ignore that the shared authority's dictionary does not carry, and
the local overlay does not remove it. When the gate ran offline, inspect the
regenerated `typos.toml` before committing it, so an offline run does not
silently widen the exemption.

Do not edit generated entries in `typos.toml`. Put only repository-specific
proper nouns, quoted upstream titles, fixtures, stems or exclusions in
`typos.local.toml`, then regenerate with `make spelling`.

Keep upstream API spellings in inline or fenced code where practical. Fenced
code blocks are ignored, but **inline code spans are not** when the gate uses
the shared authority's dictionary (the offline bundle differs; see above): that
dictionary stopped excluding them, so an identifier in backticks reaches the
checker like any other word. Record it under `[patterns]` in `typos.local.toml`
and include the backticks in the pattern, so the same letters in prose are
still corrected. Never widen the exception back to all inline code, and never
add the bare word to `[words] accepted`, which disables the correction
everywhere.

### 3.2. Documentation gate

`make all` runs `docs-check`, which runs `bun run docs:check`: TypeDoc reads
`typedoc.json`, resolves the package entry point (`src/index.ts`) and reports
every gap in the public surface. It is a zero-tolerance gate, so a single
finding fails the build. Run it on its own while writing documentation:

```bash
make docs-check
```

`docs-check` depends on `typecheck` so a type error fails the gate before
TypeDoc builds its program.

The gate checks that:

- every exported enum, enum member, variable, function, class, interface,
  property, method, accessor and type alias carries a documentation comment
  (`validation.notDocumented` with `requiredToBeDocumented`);
- every reference resolves, whether written as `{@link Symbol}` or as an
  `@include`, `@document` or rewritten path (`invalidLink`, `invalidPath`,
  `rewrittenLink`, `unusedMergeModuleWith`); and
- warnings count as errors (`treatWarningsAsErrors` and
  `treatValidationWarningsAsErrors`), which is what turns a report into a gate.
  The first covers warnings that are not validation findings, such as an
  unknown block tag.

Nothing is written to disk: `emit` is `none`, so the gate produces no
documentation artefacts and no output when it passes.

`validation.notExported` is deliberately off. Turning it on would require the
Foundation router alias and the internal store generics to join the published
surface, and each export pulls in the next layer of internals. The package root
exports only `simulation`; internal aliases stay out of the documented surface.

`tests/docs-gate-contract.test.ts` asserts the chain that runs the gate: the CI
job builds the `all` goal unconditionally, `all` requires `docs-check`,
`docs-check` runs `bun run docs:check`, and that script runs TypeDoc against
`typedoc.json`. Each assertion matches the command rather than a step name, so
removing any link fails a test.

#### Documenting an export

- Put a `/** … */` block immediately above the declaration, and above any
  decorators. TypeDoc reads JSDoc comments only (`commentStyle: "jsdoc"`), so a
  `//` comment does not satisfy the gate.
- Document each property of an exported object type in its own block. The
  block on the type itself does not cover its members.
- Describe what the declaration is for, not what its name already says. The
  first sentence becomes the summary.
- Reference another exported symbol with `{@link Symbol}` rather than
  backticks, so the gate keeps the reference honest when the symbol is renamed.
- Tag a declaration `@internal` when it is exported for another module rather
  than for consumers. `excludeInternal` keeps it out of the documented surface
  and out of the gate.
- The package entry point, `src/index.ts`, heads its module block with
  `@module`. TypeDoc does not recognize `@file`, and without `@module` it
  attributes the header to the first declaration below it. Other modules keep
  the repository's `@file` header; only the entry point is a module in the
  documentation tree.

### Dependency advisories

CI runs `bun run audit` after the gates, which wraps `bun audit` in
`scripts/run-audit.mjs` and fails on any advisory that
`security/audit-exceptions.json` does not cover. Almost every advisory this
repository sees is transitive, through `express`, `typedoc`, or the simulator
packages, so there is no direct dependency to bump. The `overrides` block in
`package.json` answers those.

An override applies to every dependent package at once, so before adding or
raising one, check the range each dependent declares rather than merely its
major version. A dependent that names an exact version is the case to watch:
forcing anything else on it silently replaces the version it asked for. Choose
the lowest version that clears the advisory and satisfies every declared range.
If no single version does, prefer upgrading the dependent that pins the
vulnerable version over forcing a version past its declared range.

Each exception is a dated ledger entry, and an expired or undated entry fails
the gate, so no exception can outlive its review. Two advisories are covered for
`minimatch` (GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4) until 2027-01-07.
The dependency reaches the base tree through `typedoc`, a development
dependency. See `docs/dependency-policy-exception-minimatch-globparts.md`.
Retire each exception when every path resolves a compatible release that fixes
its advisory.

When an advisory is withdrawn upstream, `bun audit` stops reporting it, but its
ledger entry still expires and fails the gate. Retire the entry and its policy
note instead of extending it. The `braces` advisory (GHSA-vfj7-8cjw-p6xm) was
withdrawn on 2026-10-23 and its exception was retired this way.

Run `bun run audit` before pushing. When it reports something new, raise the
matching `overrides` entry rather than the direct dependency, run `bun install`
to refresh `bun.lock`, then run `make test` because an override changes what
every dependent resolves to.

Build the package when changing the CommonJS CLI:

```bash
BRANCH=$(git branch --show-current | tr '/ ' '__')
make build 2>&1 | tee /tmp/build-digitalpuddle-${BRANCH}.out
```

## 4. Testing expectations

Use `bun test` for unit and behavioural tests. Keep tests deterministic:

- seed or avoid randomness;
- use virtual time for new asynchronous DigitalPuddle logic;
- use fixed ports only when a test owns the process lifetime;
- prefer generated cases with `fast-check` for invariants;
- validate command-line output when changing startup text;
- keep request and journal fixtures stable and sorted.

The test suite validates the DigitalPuddle spine: the route surface, the
capability policy and its projections, the runtime contracts, and the package
surface. New DigitalPuddle tests should be added alongside the new `/v2`,
admin, scenario, worker, and journal modules as those modules land.

## 5. Logging and observability

The baseline server supports opt-in structured request logging through:

```bash
DIGITALPUDDLE_REQUEST_LOG=1 bun run start
```

When enabled, responses are logged as JSON with method, path, status, and
duration. Future DigitalPuddle route work should also write request, response,
transition, engine-call, and fault events to the request journal. The journal
is the assertion surface; operational logs are diagnostic support.

Operational log fields must have bounded cardinality. Prefer stable reason
codes and counts over stack traces, raw request headers, user identifiers,
cursor values, fixture payloads, or arbitrary exception messages. High-detail
failure context belongs in deterministic tests, response envelopes, or the
request journal when that journal entry is part of an explicit debugging
contract.

## 6. Client compatibility tests

Client compatibility tests should follow ADR 0006. Terraform and doctl coverage
belongs with implemented `/v2` routes, not with unsupported product surfaces.
Configure doctl with explicit `--api-url` arguments in tests and examples.

## 7. Capability policy

ADR 0007 defines the capability vocabulary. ADR 0009 defines the pinned
operation registry, classifications, and concrete path resolution. The sidecar
manifest is validated against the pinned OpenAPI contract. Every unlisted `/v2`
operation defaults to `unsupported`; operations outside `/v2` are excluded from
the capability matrix.

The implementation lives in:

- `src/openapi/operation-registry.ts` for contract validation, operation
  queries, and request resolution;
- `src/openapi/digitalocean-operation-registry.ts` for the DigitalOcean
  registry composition;
- `src/openapi/v1-capability-manifest.ts` for the hand-authored capability
  classifications;
- `src/openapi/contract-document.ts` and
  `src/openapi/pinned-contract-file.ts` for the bundled contract boundary;
- `src/openapi/path-template.ts` for parsing, matching, and path precedence;
- `src/openapi/operation-registry-issues.ts` for stable build diagnostics;
- `src/admin/capabilities.ts` and `src/admin/routes.ts` for the private
  capability payload; and
- `proofs/src/openapi/path-template.dfy` for the Dafny proof additions.

### Operation registry

Keep the manifest in sync with contract, handler, and documentation changes.
`src/openapi/projections.ts` builds the admin rows from the manifest.
`src/handlers/unsupported.ts` supplies response helpers. Public HTTP dispatch
will consume the registry in later roadmap work.

Use `createDigitalOceanOperationRegistryLoader` for a caller-owned cache. Pass
`locations` to select the contract and provenance files and `onBuild` to
observe successful construction. A failed build can be retried.
`loadDigitalOceanOperationRegistry()` supplies the process default. Explicit
locations use an independent loader. Each successful build through these entry
points publishes one JSON line on the `digitalpuddle.registry.built` channel in
`node:diagnostics_channel`. Subscribe before loading to record it. The loader
writes nothing to the console. Manifest validation at import time is silent.
Queries only read memory.

For explicit failure handling, `tryReadPinnedContract` returns a
`PinnedContractReadResult`. Inspect `ok` before using `contract` or the
`PinnedContractLoadError`. Likewise, `tryLoadDigitalOceanOperationRegistry` and
an isolated loader's `tryLoad()` return a `RegistryLoadResult` with either
`registry` or an `OperationRegistryBuildError`. Its `issues` describe invalid
data and its `cause` preserves an adapter failure. The corresponding throwing
calls are `readPinnedContract`, `loadDigitalOceanOperationRegistry`, and
calling the isolated loader directly.

The registry exposes `findByOperationId`, `findByMethodAndTemplate`,
`listByCapability`, and `resolveRequest`. The method/template query compares
skeletons, so parameter names may differ while the pinned template is returned.
Concrete resolution strips trailing slashes except at root, matches a non-empty
segment for each parameter, and chooses the most specific matching path by
preferring a literal at the first differing segment. It then checks the method
on that path item. Map an unknown path to 404, a known path with a missing
method to 405 with a sorted `Allow` header, and a matched unsupported operation
to 501. See ADR 0009 for the RFC 9110 §9.1 deviation for unknown methods on
known paths.

When adding or changing a classification, edit the sidecar manifest entry using
the pinned operation ID, method, and path template. Keep the three fields in
agreement with the pin. The build rejects a manifest row that does not map to
exactly one pinned `/v2` operation. Choose one capability, set the release
stage and product area, and update the focused registry, projection, and
behaviour tests. Do not add a catch-all operation for unknown paths.

Run `make prove` for the resolver contracts. It regenerates the Dafny input and
rejects an empty proof manifest, unverified assumptions, external proof stubs,
a wrong Dafny version, a timeout above 60 seconds, a changed generated proof,
or a verified count below the recorded floor. The CI proof step must not use
`continue-on-error`, which is a review blocker.

#### Prerequisites for `make prove`

Install Bun dependencies first. This provides the `lsc` executable from
LemmaScript 0.6.10:

```bash
bun install
```

The proof uses the Dafny 4.11.x .NET tool and Z3 4.12.1. Install the .NET 8 SDK
on `PATH` using the official installation instructions.[^1] Install Dafny
globally:

```bash
dotnet tool install --global dafny --version 4.11.0
```

Make the .NET global tools directory available on `PATH`. Download the Z3
4.12.1 Linux archive used by CI, verify its checksum against the CI pin, and
put its executable on `PATH` as `z3`:

```bash
work=$(mktemp -d)
archive=z3-4.12.1-x64-glibc-2.35
curl --fail --retry 3 -sSL -o "$work/z3.zip" \
  "https://github.com/Z3Prover/z3/releases/download/z3-4.12.1/$archive.zip"
echo "c5360fd157b0f861ec8780ba3e51e2197e9486798dc93cd878df69a4b0c2b7c5  $work/z3.zip" | sha256sum --check &&
  unzip -q "$work/z3.zip" -d "$work" &&
  install -Dm755 "$work/$archive/bin/z3" "$HOME/.dotnet/tools/z3/bin/z3-4.12.1" &&
  ln -sf z3-4.12.1 "$HOME/.dotnet/tools/z3/bin/z3"
export PATH="$HOME/.dotnet/tools/z3/bin:$HOME/.dotnet/tools:$PATH"
```

Run `make prove` directly. It is not part of `make all`; CI invokes it as a
separate required step. The parity test uses the development dependency
`openapi-backend` 5.18.0. The proof annotation tool is the `lemmascript`
development dependency at 0.6.10.

#### Pin refresh and follow-up

When refreshing the pinned OpenAPI commit, rerun the exhaustive operation count
and reconciliation tests and the request parity test. Inspect every new
backplane divergence and update the divergence fixture in a separate reviewed
commit. Keep the reviewed behaviour explicit in the manifest and tests.

The pinned operation `projects_get_default` is currently classified
`unsupported`. Roadmap task 2.2.2 should follow up on its concrete
`GET /v2/projects/default` behaviour when project routes are implemented.

## 8. DigitalOcean OpenAPI artefact refresh

The pinned DigitalOcean OpenAPI contract is checked in at
`src/openapi/digitalocean.openapi.json`. Its machine-readable provenance is
checked in beside it at `src/openapi/digitalocean.openapi.provenance.json`.

Refresh the artefact with:

```bash
bun run sync:openapi:digitalocean
```

The refresh command downloads the pinned upstream repository archive, bundles
`specification/DigitalOcean-public.v2.yaml` with `@redocly/cli`, canonicalizes
the generated JSON, sanitizes secret-like examples, writes the artefact and
provenance through atomic rename, and records the generated SHA-256 hash. It
expects a Unix-compatible `tar` executable on `PATH`, uses the repository-pinned
`@redocly/cli` from `node_modules`, and rejects source archive downloads
larger than 50 MiB before writing them to disk.

The reusable contract helpers live in `src/openapi/artifact.ts`. Keep that
module free of filesystem, network, process, and command-runner dependencies.
It owns:

- the artefact and provenance paths;
- the upstream repository, source path, and commit pin;
- the recorded refresh command;
- canonical JSON serialization;
- SHA-256 hashing;
- provenance validation, including raw-source and source-archive URLs tied to
  the pinned upstream commit.

When changing the pin, refresh script, bundled output, or provenance schema,
update the artefact and provenance together and add or update `bun:test`
coverage for both the pure helpers and the command path.

## 9. Architecture rules for new code

New DigitalPuddle code should follow these rules:

- keep domain state free of transport URLs unless the upstream API contract
  stores that URL as data;
- build response URLs in serializers or response translators;
- map domain outcomes to HTTP status codes in handler adapters;
- translate request headers into explicit domain-level decisions before core
  logic runs;
- keep engine side effects in worker-owned adapters, not public handlers.

See [ADR 0005](adrs/adr-0005-transitional-simulacat-boundaries.md) and its
2026-12-01 amendment for the decision history.

[^1]: [Install .NET](https://learn.microsoft.com/dotnet/core/install/).
