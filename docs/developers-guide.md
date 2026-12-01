---
scope: Maintainer and contributor workflows for the DigitalPuddle repository,
  covering layout targets, ADR usage, testing expectations, logging, and
  transitional rules while the codebase adapts from Simulacat Core.
precedence: Informative companion to docs/digitalpuddle-technical-design.md and
  docs/adrs/*.md; defers to ADRs and the technical design for normative
  architecture decisions.
---

# DigitalPuddle developers' guide

This guide is for contributors working on the DigitalPuddle codebase. It covers
repository layout, architectural decisions, development workflow, testing
expectations, and transitional rules that apply while the codebase is being
adapted from Simulacat Core.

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

The inherited GitHub-oriented `src/graphql`, `src/rest`, and store entity files
are transitional. Do not expand their public surface unless a review task
explicitly requires keeping the baseline healthy.

The current transitional layout keeps `src/index.ts` as the package-facing
facade and moves server assembly to `src/simulation.ts`. Internal OpenAPI work
can import from `src/openapi/index.ts`, private `/_digitalpuddle` routes live
under `src/admin/routes.ts`, and new REST handler groups should land under
`src/handlers/` before they are composed by the inherited `src/rest` adapter.
The `src/worker/`, `src/engines/`, `src/journal/`, `src/scenarios/`, and
`src/cli/` directories currently expose narrow contracts and no-op factories
only; do not wire engine side effects or persistence through them until the
owned roadmap slice implements that behaviour.

### Relay pagination

`applyRelayPagination` in `src/graphql/relay.ts` returns `Page<T>` when called
without a mapper, preserving the input node type. With a mapper from `T` to
`R`, it maps nodes in the selected page and returns `Page<R>`. The input list
still determines `totalCount` and cursor positions.

### Inherited data and schema utilities

The inherited `src/domain/user.ts` module is transitional. It owns the
`AuthenticatedUser` value shape independently of the store. Its `normalizeUser`
overload preserves that shape for valid input. For `RawAuthenticatedUser`
input, it returns `NormalizedAuthenticatedUser`, with a numeric `id` and
string-array `organizations` after normalization. The REST adapter owns
membership URL construction and response-field cleanup.

The inherited `src/utils.ts` module also remains part of the compatibility
surface. `getSchema` returns the validated OpenAPI shape for a `.json` path
literal and text for the named GraphQL schema literals. A general `string`
argument has the union return type because its schema format is not known at
compile time; callers must narrow the result before using a format-specific
shape.

### Transitional handler and GraphQL contracts

`src/handlers/user.ts` owns the `UserHandler` request, context, and response
types for the extracted REST user routes. `src/rest/index.ts` composes handler
groups with the inherited route table and defines the REST error value union.
The package-facing simulation and its `InitialState` input live in
`src/simulation.ts`.

`src/graphql/to-graphql-shapes.ts` owns the `GraphQLData` entity shapes, their
`GraphQLUser`, `GraphQLRepository`, and `GraphQLOrganization` aliases, and the
connection result types consumed by the entity converters. Converter return
types are checked in `tests/graphql-contracts.test-d.ts`; handler signatures
are checked in `tests/user-handler-contracts.test-d.ts`.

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
- the temporary treatment of inherited Simulacat transport coupling;
- the v1 product boundaries for node pools, Spaces, Droplets, and doctl;
- the release capability policy for `scriptable`, `engine-backed`, `stubbed`,
  and `unsupported` operations; and
- lint ownership and the pinned Oxlint plug-ins.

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

### GraphQL code generation

`codegen.ts` reads `schema/schema.docs-enterprise.graphql` and generates
`src/__generated__/resolvers-types.ts`. Its mapper configuration connects the
schema's `User`, `Repository`, and `Organization` types to the `GraphQLUser`,
`GraphQLRepository`, and `GraphQLOrganization` aliases in
`src/graphql/to-graphql-shapes.ts`. Run `bun run generate` or `make generate`
after changing the schema or mapper contracts. `make typecheck` also runs code
generation before TypeScript checks.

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

`docs-check` depends on `typecheck` because the gate reads the generated
GraphQL resolver types, so a clean checkout can run it directly.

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
store generics, the zod schema constants and the foundation router alias to
join the published surface, and each export pulls in the next layer of
internals. The named `GitHub*` output types remain the public vocabulary, and
zod schema constants are tagged `@internal` so their inferred field types stay
out of the documented surface.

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
repository sees is transitive, through `@graphql-codegen/cli`, `express` or the
simulator packages, so there is no direct dependency to bump. The `overrides`
block in `package.json` answers those.

An override applies to every dependent package at once, so before adding or
raising one, check the range each dependent declares rather than merely its
major version. A dependent that names an exact version is the case to watch:
forcing anything else on it silently replaces the version it asked for. Choose
the lowest version that clears the advisory and satisfies every declared range.
If no single version does, prefer upgrading the dependent that pins the
vulnerable version over forcing a version past its declared range.

Each exception is a dated ledger entry, and an expired or undated entry fails
the gate, so no exception can outlive its review. One advisory is covered:
`minimatch` (GHSA-g3hv-75wg-m249), until 2027-01-07. It reaches the tree only
through two dev-only paths, `typedoc` and
`@graphql-codegen/cli > graphql-config`, and is explained in
`docs/dependency-policy-exception-minimatch-globparts.md`. The exception ends
when a `typedoc` release accepts `minimatch` 11 and the lockfile resolves
11.0.1 or later for both paths.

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

The inherited test suite still validates GitHub-specific behaviour. New
DigitalPuddle tests should be added alongside the new `/v2`, admin, scenario,
worker, and journal modules as those modules land.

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

ADR 0007 is the normative release capability policy. New or changed
DigitalOcean public operations must update the machine-readable capability
source in the same change as the contract, handler, or generated documentation
metadata that depends on it.

The current implementation keeps the source and projections in:

- `src/openapi/capabilities.ts` for the capability vocabulary, Zod validation,
  canonical operation keys, and v1 seed manifest;
- `src/openapi/projections.ts` for the capability matrix, documentation
  metadata, and unsupported operation lookup;
- `src/handlers/unsupported.ts` for pure DigitalOcean-shaped `501` response
  helpers;
- `src/admin/capabilities.ts` for the cached private capability payload;
- `src/admin/routes.ts` for the private `/_digitalpuddle/capabilities` route;
- `src/extend-api.ts` for transitional Simulacrum route composition.

Use these rules when changing classifications:

- choose exactly one of `scriptable`, `engine-backed`, `stubbed`, or
  `unsupported` for each known operation;
- keep classification and projection logic free of Express, Simulacrum request
  objects, filesystem I/O, and engine adapters;
- mark `engine-backed` only when public handlers still delegate side effects to
  worker-owned ports and adapters;
- mark `stubbed` only for deterministic static or lightweight responses that
  are intentionally not full control-plane models;
- provide `501` response metadata for every `unsupported` operation that can be
  matched under `/v2`;
- update unit and behavioural tests, including `fast-check` property tests for
  projection invariants, whenever the manifest shape or classification rules
  change.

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

## 9. Transitional architecture rules

The imported Simulacat code embeds GitHub URLs in entities and keeps some HTTP
details inside handlers. That is acceptable only as a temporary baseline. New
DigitalPuddle code should follow these rules:

- keep domain state free of transport URLs unless the upstream API contract
  stores that URL as data;
- build response URLs in serializers or response translators;
- map domain outcomes to HTTP status codes in handler adapters;
- translate request headers into explicit domain-level decisions before core
  logic runs;
- keep engine side effects in worker-owned adapters, not public handlers.

See [ADR 0005](adrs/adr-0005-transitional-simulacat-boundaries.md) for the
transition policy.
