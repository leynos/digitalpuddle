# ADR 0005: Treat inherited Simulacat boundaries as transitional

Status: Accepted

## Context

The imported Simulacat Core code still contains GitHub-specific entities,
transport URLs, REST handlers, GraphQL handlers, and tests. Some of that code
mixes domain data with response URL construction or inspects HTTP details
inside handler logic. Those patterns are inherited baseline behaviour, not the
target DigitalPuddle architecture.

## Decision

DigitalPuddle will keep inherited Simulacat boundaries only while they preserve
a working adaptation baseline. New DigitalPuddle code must separate domain
state, response serialization, HTTP translation, content negotiation, worker
side effects, and journal emission.

## Rejected alternatives

- Keeping inherited transport URLs in domain entities was rejected because it
  erodes route-contract visibility and leaks HTTP shape into state models.
- Embedding HTTP mapping inside domain entities was rejected because it couples
  core logic to transport details instead of handler boundaries.
- Parsing headers implicitly was rejected so that header decisions remain
  explicit and testable before core logic runs.
- Postponing splitting GitHub scaffolding was rejected because it hides
  transition work and blocks the production boundary from becoming explicit.

## Consequences

- New DigitalPuddle entities should not embed transport URLs unless the
  DigitalOcean API stores that URL as resource data.
- Response URLs should be produced by serializers or response translators.
- HTTP status mapping belongs at the handler boundary.
- Header parsing should become explicit domain-level decisions before core
  logic runs.
- The roadmap task to split retained GitHub scaffolding from DigitalPuddle
  production surfaces remains required before the first release.

## Amendments

- 2026-12-01: Roadmap task 1.2.3 deleted the inherited GitHub boundaries
  outright. The REST handlers, fixture store, GraphQL endpoint and code
  generation, OAuth stubs, entity schemas, and their tests are gone rather than
  quarantined. This discharges the consequence above that required the split
  before the first release; the rules for new code still stand.
- 2026-12-01: `simulation()` takes no parameters. The caller `extend` seam was
  removed rather than kept as an empty hook; roadmap tasks 1.4.1, 1.4.2, and
  2.1.1 add their own arguments when they land (ExecPlan decision D3).
