# Remove the retained GitHub compatibility scaffolding from DigitalPuddle (1.2.3)

This ExecPlan (execution plan) is a living document. The sections `Constraints`,
`Tolerances`, `Risks`, `Progress`, `Surprises & discoveries`, `Decision log`,
`Outcomes & retrospective`, `Conformance basis`, and `Verification plan` must
be kept up to date as work proceeds.

Status: COMPLETE (2026-12-01; all four milestones implemented and validated)

Branch: `1-2-3-split-retained-github-compatibility-scaffolding`

Roadmap item: `1.2.3` in `docs/roadmap.md`.

## Purpose / big picture

DigitalPuddle is a local DigitalOcean API simulator built on the Simulacrum
`@simulacrum/foundation-simulator` backplane. It was imported from Simulacat
Core, a GitHub API simulator, and most of what its server does today is still
GitHub. The server provides:

- the whole 11 MB GitHub REST description at `/`, with 13 operations given
  real handlers and roughly 1,100 more answered with generated mock responses;
- a GitHub GraphQL endpoint at `/graphql`;
- GitHub OAuth stubs;
- a GitHub fixture store.

Its package root exports GitHub entity schemas. The following exist only to
keep that GitHub behaviour running:

- about 2,650 lines of source and about 2,500 lines of tests;
- 13 MB of schema assets;
- a GraphQL code-generation step;
- nine GitHub-only packages;
- eight GitHub-only dependency overrides.

On 2026-11-30 the user decided: "Delete. This is a DigitalOcean simulator, not
a GitHub simulator. Keep only abstract/generic components required by the
design." This plan carries out that decision for roadmap task 1.2.3. The
roadmap's success line already permits it: "any remaining GitHub schemas,
GraphQL helpers, or tests are marked as transitional fixtures or removed when
no longer used by gates". Removal is the second branch of that success line.

After this change:

1. No GitHub code, schema, test, route, script, or dependency remains. The
   following are deleted:
   - `src/graphql/`, `src/rest/`, `src/store/`, and `src/domain/`;
   - `src/handlers/user.ts`, `src/handlers/types.ts`, and `src/utils.ts`;
   - the GitHub routes in `src/extend-api.ts`;
   - `schema/`, `codegen.ts`, and `sync.ts`;
   - fifteen GitHub test files and one snapshot;
   - nine packages and eight overrides.
2. The kept surface is the DigitalPuddle spine that the design requires:
   - the Simulacrum assembly in `src/simulation.ts`;
   - router composition in `src/extend-api.ts`, with the opt-in structured
     request logger and `/health`;
   - the private admin route `/_digitalpuddle/capabilities`;
   - the capability policy and projections in `src/openapi/`;
   - the unsupported-operation helper in `src/handlers/unsupported.ts`;
   - the worker, engine, journal, scenario, and CLI contracts;
   - the pinned DigitalOcean OpenAPI artefact and its refresh script;
   - the CLI entry point;
   - the patched Foundation dependency, which fixes `listen()` for every
     server.
3. `simulation()` takes no arguments and returns the Foundation server. Its
   GitHub argument types are gone, and the package root exports only
   `simulation`.
4. A user who starts the server sees an honest banner pointing at
   `/_digitalpuddle/capabilities`. Foundation's `/simulation` route browser
   keeps working: it lists the router-extension routes, which after this change
   are `/health` and the capability route, and gains the `/v2` routes when
   roadmap 2.1.1 mounts the DigitalOcean contract. Requests to former GitHub
   routes (`/graphql`, `/user`, `/login/oauth/authorize`, and the rest) receive
   Foundation's `404 {"error":"not found"}`.

Observable success:

- After `bun run build`, `PORT=3300 node ./bin/start.cjs` prints the new
  banner.
- `curl -s http://localhost:3300/health` prints `{"status":"ok"}`.
- `curl -s -o /dev/null -w '%{http_code}' -X POST http://localhost:3300/graphql`
  prints `404`.
- `bun -e "import('./src/index.ts').then(m => console.log(Object.keys(m)))"`
  prints `[ "simulation" ]`.
- `make all` passes with no GraphQL code-generation step.

## Constraints

- Implementation begins only after the user explicitly approves this plan.
- Keep Simulacrum (`@simulacrum/foundation-simulator`) as the HTTP backplane
  (ADR 0001). Keep its patch: the patch changes Foundation's `listen()` for
  every server, and the startup port-conflict tests depend on it.
- Keep, unchanged in behaviour:
  - the `/_digitalpuddle/capabilities` route and its error envelope;
  - the request logger and its `DIGITALPUDDLE_REQUEST_LOG` switch;
  - `/health`;
  - everything under `src/openapi/`, `src/handlers/unsupported.ts`,
    `src/worker/`, `src/engines/`, `src/journal/`, `src/scenarios/`, and
    `src/cli/`;
  - `sync-digitalocean-openapi.ts` and the DigitalOcean artefact, its
    provenance, and its snapshots.
- Deletion scope is closed. Only the paths in `Deletion inventory` may be
  deleted. Deleting anything else requires escalation.
- Authorized public-surface changes, made without aliases, shims, or
  deprecation periods. The package is pre-1.0 (`0.1.0`), has no release tags,
  and has no known external consumers.
  - `simulation()` loses its parameter.
  - `GitHubSimulatorArgs`, `InitialState`, and the five `github*Schema`
    exports are removed from the package root.
  - Every GitHub route is removed.
  - The startup banners change (see `D6`).
  - The `generate` and `sync:schema:rest` package scripts and the `generate`
    `Makefile` target are removed.
  - `schema` is removed from the published `files`.
- Authorized internal changes, each made with every caller in the same commit:
  - `extendRouter` in `src/extend-api.ts` loses its caller-extension
    parameter;
  - the dead `registerCapabilitiesRoute` re-export in `src/extend-api.ts` is
    removed;
  - `DigitalPuddleAdminRouter` and `extendDigitalPuddleAdminRoutes` in
    `src/admin/routes.ts` drop their unused store parameter.
- Dependencies may only be removed, never added or re-ranged, and only those
  listed in `Interfaces and dependencies`. `bun.lock` is regenerated with
  `bun install`, never edited by hand.
- Do not edit `.grepai/`, `CHANGELOG.md` (inherited upstream Simulacrum
  history), or completed ExecPlans under `docs/execplans/`.
- `AGENTS.md` rules apply:
  - no code file over 400 lines;
  - every module starts with a `@file` block;
  - en-GB-oxendict spelling;
  - Markdown wrapped at 80 columns;
  - Biome and Oxlint clean.
- After every milestone these gates pass: `make check-fmt`, `make typecheck`,
  `make docs-check`, `make lint`, `CI=true make test`, `make markdownlint`, and
  `make nixie`. From `EP-M3` onwards `bun run audit` must also pass.
- Tests use `bun:test`, and new servers listen on port `0`. Property tests use
  `fast-check` seeded with `propertyTestSeed` from
  `tests/support/property-test-seed.ts`.

If satisfying the objective requires violating a constraint, stop, record the
conflict in `Decision log`, set the status to `BLOCKED`, and escalate.

## Tolerances (exception triggers)

Comparison base: the stack parent, which is `e265d6f` (the head of the base
pull request, number 137) until it merges and its landing commit on `main`
afterwards. Counting from the parent keeps the audit fix out of this task's
budgets. ExecPlan files are excluded from every count, including this file.
`bun.lock` is generated, so it is excluded from line counts; the
frozen-lockfile install checks it instead. The deleted vendored schemas
(`schema/`) are also excluded from line counts.

Deletion makes net line counts meaningless, so the budgets limit *added* lines
per category and confine deletions to the inventory. Count with this command,
classifying each row by path:

```bash
git diff -M --numstat e265d6f...HEAD -- . ':(exclude)docs/execplans/**' \
  ':(exclude)bun.lock' ':(exclude)schema/**'
```

The categories are:

- Code: `src/**`, `tests/**`, `scripts/**`, `bin/**`, `example/**`, root
  `*.ts` files, and `Makefile`.
- Configuration: `package.json`, `tsconfig.json`, `biome.json`,
  `.oxlintrc.json`, `.gitignore`, `typedoc.json`, `tsdown.config.ts`, and
  `security/audit-exceptions.json`.
- Documentation: `**/*.md`, except `docs/execplans/**`.

The thresholds that trigger escalation:

- Files: more than 85 non-ExecPlan paths change, deletions included. The
  estimate is 74:
  - 31 deleted `src/` files;
  - 4 deleted schema files;
  - 2 deleted root scripts;
  - 16 deleted test and snapshot files;
  - 6 edited `src/` and entry files;
  - 5 edited tests and snapshots;
  - 4 new test files;
  - 7 configuration files;
  - 10 documentation files.
- Code (added lines): above 650. The estimate is 420:
  - route-surface property and table tests, about 170;
  - package-surface test and shared build helper, about 90;
  - residue fitness test, about 60;
  - assembly and entry-point rewrites, about 50;
  - test rewrites, about 50.
- Configuration (added lines): above 60. The estimate is 20.
- Documentation (added lines): above 450. The estimate is 300, covering the
  guides, the design, two ADR amendments, the migration guide, the README, the
  minimatch dependency-policy note, and the roadmap.
- Deletion: any path outside `Deletion inventory` would be deleted.
- Interface: a public or internal change beyond `Constraints` is needed.
- Dependencies: `bun why` shows that a package or override planned for
  removal has a dependant that is not itself being removed, or `bun run audit`
  reports a new advisory.
- Behaviour: a kept test needs an assertion change that this plan does not
  list.
- Iterations: a gate still fails after three fix attempts within one
  milestone.
- Time: a milestone takes more than one working day of agent time.

Each category is enforced independently. Spare capacity in one category does
not offset an overrun in another.

Historical evidence:

- `docs/execplans/1-2-2-introduce-target-source-layout-incrementally.md` used
  one combined budget and never recorded measured counts.
- `docs/execplans/1-3-1-pinned-digital-ocean-open-api-artefact.md` accepted a
  scope overrun without numbers.
- Neither recorded a budget increase.

This plan therefore uses separate added-line budgets, a closed deletion
inventory, and a measured count at every milestone boundary in `Progress`.

## Risks

- Risk: this branch is stacked on pull request #137, which retires the
  withdrawn `braces` audit exception. If #137 changes or merges, this branch
  must be restacked before implementation.
  - Severity: low. Likelihood: medium.
  - Mitigation: use `gh stack rebase` or `gh stack sync` after recording the
    old heads, check that the replayed ExecPlan is byte-identical, then
    publish with a lease (see `Decision log` `D10`).
- Risk: removing a dependency or override drops a package that a kept
  component still needs.
  - Severity: medium. Likelihood: low.
  - Mitigation:
    - remove packages in `EP-M3`, after all the code is gone;
    - run `bun why <pkg>` for each removed package and override;
    - regenerate `bun.lock` with `bun install`;
    - run every gate plus `bun run audit` and `make build`.
- Risk: the startup tests and snapshot depend on GitHub behaviour.
  - Both banners advertise `/simulation`, and the startup tests expect 200
    from it. The route browser keeps returning 200 because Foundation lists
    the router-extension routes, but it no longer names the DigitalOcean
    capability surface.
  - Severity: medium. Likelihood: certain.
  - Mitigation (`D6`):
    - the banners point at `/_digitalpuddle/capabilities`;
    - the startup tests assert `/health` and the capability route instead;
    - the startup snapshot is updated deliberately, in the same commit, and
      the diff is reviewed line by line.
- Risk: Bun silently writes a missing snapshot unless `CI` is set.
  - Severity: medium. Likelihood: low.
  - Mitigation:
    - run `CI=true make test`;
    - compare the reported snapshot count with the expected count recorded in
      `Progress`;
    - confirm that `git status --porcelain` shows no untracked `.snap` files.
- Risk: a stale, gitignored `src/__generated__/resolvers-types.ts` lingers in
  existing checkouts after code generation is removed. It sits inside the
  `tsconfig.json` include (`src/**/*.ts`) and imports deleted modules.
  - Severity: medium. Likelihood: high.
  - Mitigation: `EP-M1` deletes the directory explicitly and removes the
    `__generated__` ignore entries. The residue test also fails if the
    directory exists.
- Risk: TypeDoc's zero-tolerance gate reacts to the reduced package-root
  surface.
  - Severity: low. Likelihood: low.
  - Mitigation: run `make docs-check` in every milestone, and document the
    `simulation` export fully.
- Risk: other roadmap plans still assume the GitHub assembly, for example by
  saying that new handlers compose through `src/rest`.
  - Severity: low. Likelihood: medium.
  - Mitigation: `EP-M4` updates technical design §16 and the developers'
    guide, and records that roadmap 2.1.1 owns the first production OpenAPI
    mount.

## Progress

- [x] (2026-11-15) Branch renamed, Lody session titled, and reconnaissance
  completed.
- [x] (2026-11-15) Quarantine-based draft written, reviewed by an expert panel,
  and opened as draft pull request
  <https://github.com/leynos/digitalpuddle/pull/119>.
- [x] (2026-11-30) The user chose outright deletion. `origin/main` was merged
  in (merge commit `4f6c9ba`, since replaced; see the 2026-12-01 entry). The
  survey of dependencies, the audit ledger, the patch, and the Foundation API
  is complete.
- [x] (2026-11-30) Baseline gates re-recorded at the merged head `24e3918`:
  `make check-fmt`, `make typecheck`, `make docs-check`, `make lint`,
  `CI=true make test`, and `bun run audit` all pass. The test gate reports 272
  pass, 0 fail, 13 snapshots, and 25 files.
- [x] (2026-12-01) At the user's request, the expiring audit exception was
  fixed in a separate base pull request,
  <https://github.com/leynos/digitalpuddle/pull/137>. The ExecPlan commits were
  replayed linearly on top of it and the result recorded as `gh stack` #138,
  with #119 based on #137. The replayed ExecPlan is byte-identical to the
  previous published head `eb1bc08`. The merge commit and the obsolete
  `typos.toml` refresh commit were dropped.
- [x] (2026-12-01) Plan approved by the user, who instructed that
  implementation begin and continue through PR babysitting.
- [x] (2026-12-01) `EP-M1` GraphQL surface and code generation removed:
  `src/graphql/`, `codegen.ts`, both SDL schemas, `src/__generated__/`, five
  GraphQL and Relay test files, and the `/graphql` mount are gone, and
  `make typecheck` is a plain `tsc`. Measured against `e265d6f`, excluding
  ExecPlans, `bun.lock`, and schema lines: 33 non-ExecPlan paths; 271 code
  lines added (the two new tests are most of them); 4 configuration lines
  added; 6 documentation lines added; 2,056 lines deleted. The `/graphql` row
  was red with status 415 rather than the estimated 200, because Yoga rejects a
  body-less POST before it reaches a resolver. All seven milestone gates pass:
  `make check-fmt`, `make typecheck`, `make docs-check`, `make lint`,
  `CI=true make test` (252 pass, 0 fail, 13 snapshots, 24 files),
  `make markdownlint`, and `make nixie`.
- [x] (2026-12-01) `EP-M2` GitHub REST, store, OAuth, and assembly arguments
  removed: `src/rest/`, `src/store/`, `src/domain/`, `src/utils.ts`,
  `src/handlers/user.ts`, `src/handlers/types.ts`, `schema/`, and `sync.ts` are
  gone; `simulation()` takes no arguments; the package root exports only
  `simulation`; and both entry points print the `D6` banner. Ten GitHub test
  files and the `handlers-layout` snapshot are deleted, and the route-surface,
  package-surface, residue, startup, base, logging, and simulation-layout tests
  are updated. Cumulative measurement against `e265d6f`, excluding ExecPlans,
  `bun.lock`, and schema lines: 70 non-ExecPlan paths (48 in this milestone);
  629 code lines added, 27 documentation lines added, 6 configuration lines
  added; 5,960 lines deleted. All eight milestone gates pass: `make check-fmt`,
  `make typecheck`, `make docs-check`, `make lint`, `CI=true make test` (176
  pass, 0 fail, 12 snapshots, 17 files), `make build`, `make markdownlint`, and
  `make nixie`. End-to-end: `/health` 200, `/graphql` 404, `/user` 404,
  capabilities 200, `/simulation` 200, and the package root prints
  `["simulation"]`.
- [x] (2026-12-01) `EP-M3` GitHub-only dependencies and overrides removed:
  five dependencies, four devDependencies, and eight overrides are gone;
  `bun install` pruned 588 lockfile lines and one package (`jiti`) was added
  because the refresh resolved a dependency `ai-deslop` already declared;
  `bun install --frozen-lockfile` succeeds; and `bun run audit` passes with the
  `minimatch` exception kept. The lockfile keeps the stale workspace label
  `@simulacrum/github-api-simulator`; see `Surprises & discoveries`. Cumulative
  measurement against `e265d6f`: 73 non-ExecPlan paths; 617 code lines added,
  37 documentation lines added, 8 configuration lines added; 5,998 lines
  deleted.
- [x] (2026-12-01) `EP-M4` design, ADRs, guides, README, migration guide, and
  roadmap updated; roadmap 1.2.3 marked done. Design §16, ADR 0005, and ADR
  0008 record the removal; the developers' guide and users' guide describe the
  current spine; the migration guide lists the breaking changes and the removed
  behaviour; the README describes the current server. Final cumulative
  measurement against `e265d6f`: 81 non-ExecPlan paths; 650 code lines added,
  142 documentation lines added, 8 configuration lines added; 6,071 lines
  deleted. Every tolerance holds, with the code budget exactly at its ceiling.
  All gates pass, including `bun run audit` and `make build`.

## Surprises & discoveries

- Observation: Foundation's route browser lists every route `extendRouter`
  registers, not only OpenAPI routes. Evidence:
  `node_modules/@simulacrum/foundation-simulator/dist/index.mjs:40-58` records
  each router layer in `simulationRoutes`, and lines 141-146 render that table
  and return 404 only when it is empty. Impact: after the deletion
  `GET /simulation` returns 200 and lists `/health` and
  `/_digitalpuddle/capabilities`. The plan's earlier expectation of 404 was
  wrong; the abstract model and `D6` were corrected during `EP-M2`.
- Observation: a body-less `POST /simulation` fails inside Foundation.
  Evidence: `dist/index.mjs:147-151` passes `req.body` to `Object.entries`,
  which throws when Express 5 leaves the body undefined. An empty URL-encoded
  form (`{}`) reaches the redirect. Impact: the route-surface model posts a
  form body for that one route and excludes the body-less shape, as it already
  excludes `OPTIONS`.
- Observation: every `createFoundationSimulationServer` option is optional,
  but the options object itself is required. Foundation also registers its own
  catch-all, `app.all("/{*splat}")`, which returns `404 {"error":"not found"}`.
  Evidence: `dist/index.d.mts:25-58`; `dist/index.mjs:22,154`. Impact: the
  assembly passes only `port`, `simulationContextPage`, and `extendRouter`.
  Removed routes fall through to a well-defined 404, which the route-surface
  property relies on.
- Observation: the Foundation patch replaces a hand-rolled `'listening'` wait
  with `events.once(server, 'listening')`, so a bind error rejects `listen()`.
  Evidence: `patches/@simulacrum%2Ffoundation-simulator@0.8.0.patch`. Impact:
  the patch is generic, so it stays. The startup port-conflict tests keep
  exercising it.
- Observation: GitHub withdrew the `braces` advisory GHSA-vfj7-8cjw-p6xm on
  2026-10-23. Its ledger entry still expired on 2026-12-09 and would have
  failed CI's `bun run audit` from 2026-12-10. Evidence:
  `gh api /advisories/GHSA-vfj7-8cjw-p6xm` reports `withdrawn_at`. Impact: base
  pull request #137 retires the entry and its policy note, and decouples the
  audit runner's CLI tests from the real ledger (`AUDIT_LEDGER_PATH`).
- Observation: the remaining `minimatch` exception stays needed after the
  deletion, through `typedoc`. Only its descriptive path text naming
  `@graphql-codegen/cli > graphql-config` becomes stale. Evidence: `bun.lock`
  parent chains; `security/audit-exceptions.json`. Impact: `EP-M3` keeps the
  entry and trims that text in the ledger, in
  `docs/dependency-policy-exception-minimatch-globparts.md`, and in the
  developers' guide.
- Observation: three overrides (`dompurify`, `protobufjs`, and
  `@opentelemetry/core`) match no lockfile entry. Evidence: `bun.lock` contains
  only the override lines. Impact: they are unrelated to GitHub, so they are
  recorded here and left alone (out of scope).
- Observation: `bun.lock:6` names the workspace
  `@simulacrum/github-api-simulator`, while `package.json` says
  `digitalpuddle`. Measured in `EP-M3`: an incremental `bun install` prunes the
  removed packages but keeps the stale workspace label, while deleting the lock
  and regenerating it corrects the label and also upgrades unrelated packages
  (Biome 2.5.15 to 2.6.9, `@apidevtools/json-schema-ref-parser` 11 to 16). The
  dependency constraint forbids the latter, so the incremental lock is kept and
  the label is recorded as out-of-scope metadata.
- Observation: the quarantine draft (revision 2) is superseded. Some of its
  findings still apply:
  - `ts.preProcessFile` misses `export * as ns from`;
  - the spelling gate checks only tracked Markdown and prefers
    `handwritten`, `normalizer`, and `analyse`.

  The import-boundary harness is no longer needed, because nothing remains to
  quarantine.
- Observation: `docs/complexity-antipatterns-and-refactoring-strategies.md`,
  named in the task brief, does not exist. Impact: none. Refactoring guidance
  comes from `AGENTS.md` and the Simulacrum guide §§8 and 30.
- Observation: the CodeGraph MCP tools were advertised as deferred, but every
  `ToolSearch` query for their schemas returned an empty result while
  `claude mcp list` reported the server connected. Impact: the plan's
  pre-deletion impact query could not run. Importer verification used
  `git grep` instead, which is decisive here because every cross-module
  reference is an explicit ESM `import` or `export … from`.

## Decision log

- D1. Decision: delete all GitHub compatibility scaffolding outright.
  - This supersedes the 2026-11-15 quarantine decision and the decisions that
    depended on it: the import-boundary harness, the transitional fixture
    directories, the deletion manifest, and the proposed roadmap task 2.1.3.
  - Rationale, in the user's words: "This is a DigitalOcean simulator, not a
    GitHub simulator. Keep only abstract/generic components required by the
    design."
  - Accepted cost: until roadmap 2.1.1 mounts the DigitalOcean contract,
    nothing in the repository exercises Foundation's OpenAPI path.

  Date/Author: 2026-11-30, user; recorded by the planning agent.
- D2. Decision: keep a component only if technical design §§4, 6-8, 13, or 16
  requires it, or if a kept component depends on it. Generic-looking code with
  no such anchor is deleted. On that rule:
  - `src/graphql/relay.ts` (Relay cursor pagination) is deleted, because
    design §8.4 requires DigitalOcean page envelopes (`links.pages` and
    `meta.total`), not Relay connections.
  - The REST error-logging helpers in `src/rest/index.ts` are deleted. They
    have no consumer, and roadmap 2.1.x designs the DigitalOcean error
    envelope and logging with the first handlers.
  - `src/handlers/types.ts` (`SimulationHandler`) is deleted. It has no
    consumer and is trivial to recreate in 2.1.1.
  - `src/utils.ts` (`getSchema`) is deleted. It loads GitHub defaults, and
    roadmap 1.3.2 owns loading the DigitalOcean contract from `src/openapi/`.
  - The `digitalpuddle.simulation.assembly_failed` logging in
    `src/simulation.ts` is deleted, because both of its failure sites (seed
    validation and caller store composition) disappear. Roadmap 1.4.1
    reintroduces seed validation with its own observability.

  Git history keeps all of this if a later task wants it back. Date/Author:
  2026-11-30, planning agent.
- D3. Decision: `simulation()` takes no parameters. It builds Foundation with
  `{port: 3300, simulationContextPage: '/simulation', extendRouter}`, and
  passes no `extendStore` and no `openapi`.
  - Rationale:
    - Design §4 assembles DigitalPuddle's own store, handlers, and admin
      routes; it does not provide caller hooks.
    - Design §18 customizes behaviour through scenarios and the admin API.
    - The old `initialState`, `apiUrl`, `apiSchema`, and `extend` options
      existed to seed and extend the GitHub fixture.
    - Roadmap tasks 1.4.1 (seeded configuration), 1.4.2 (the store), and 2.1.1
      (the OpenAPI mount) each add their own argument when they land.
  - Rejected: keeping an empty `extend` hook "for later", which would be
    speculative API.

  Date/Author: 2026-11-30, planning agent.
- D4. Decision: keep the function name `simulation` rather than the
  `createDigitalPuddleApp` sketched in design §4. Rationale:
  - The design says only that the assembly should look "roughly like" its
    sketch.
  - `bin/start.cjs`, `example/start.ts`, the docs, and the startup tests use
    `simulation`.
  - A rename is churn this task does not need, and design §16 names the file
    `src/simulation.ts`.

  Date/Author: 2026-11-30, planning agent.
- D5. Decision: `extendRouter` in `src/extend-api.ts` becomes
  `(router) => void` and registers, in order:
  1. the request logger;
  2. `/health`;
  3. the admin routes.

  `extendDigitalPuddleAdminRoutes(router)` drops its unused store parameter.
  Rationale: the caller extension and the GitHub routes were the only other
  registrations, and the store parameter was never read (`_simulationStore`).
  Date/Author: 2026-11-30, planning agent.
- D6. Decision: both startup banners point at the capability route.
  - `bin/start.cjs` prints `DigitalPuddle simulation server started at
    http://localhost:<port>`, then `Inspect
    http://localhost:<port>/_digitalpuddle/capabilities for the supported
    DigitalOcean operations.`
  - `example/start.ts` prints the same second line under its "baseline
    server" first line.
  - Foundation's `/simulation` page stays configured, and lists the `/v2`
    routes once roadmap 2.1.1 mounts them.

  Rationale:
  - `/simulation` lists only the routes the server registers, which after the
    deletion are `/health` and the capability route. The old banner's "all
    available routes" does not name the DigitalOcean capability surface a
    user needs.
  - Keeping `/simulation` alive by mounting the DigitalOcean contract now
    would serve hundreds of generated mock routes. That contradicts design
    §6.5 ("unsupported behaviour must be explicit") and pre-empts roadmap
    tasks 2.1.1 and 2.4.1.

  Date/Author: 2026-11-30, planning agent.
- D7. Decision: replace the deleted GitHub tests with three DigitalPuddle
  tests:
  - a route-surface test: a property test plus a table of former GitHub
    routes;
  - a package-surface test: the source root and both built bundles;
  - a residue fitness test: no confined packages in `package.json`, no GitHub
    schema files, and no `src/__generated__/`.

  Rationale:
  - The deleted behaviour's absence is itself observable, and it is the
    acceptance evidence for 1.2.3.
  - A cheap static guard stops the GitHub stack creeping back through a copied
    dependency or schema.
  - Rejected: the import-boundary harness from revision 2, since nothing
    remains to quarantine.

  Date/Author: 2026-11-30, planning agent.
- D8. Decision: no formal proof (LemmaScript). See
  `Formal verification decision`. Date/Author: 2026-11-30, planning agent.
- D9. Decision (revised 2026-12-01): keep the remaining `minimatch` audit
  exception and trim only its descriptive text. The `braces` exception is out
  of scope here, because base pull request #137 retires it after the advisory's
  withdrawal. Rationale: `minimatch` stays reachable through `typedoc`, and
  expiry policy is a separate supply-chain decision. Date/Author: 2026-11-30,
  planning agent; revised 2026-12-01.
- D10. Decision: deliver this plan as the upper layer of a `gh stack`, above
  #137. Rationale: the user asked for the audit fix in a pull request stacked
  under this one. The stack requires linear history, so the ExecPlan commits
  were replayed onto #137 without the earlier merge commit. Date/Author:
  2026-12-01, user; recorded by the planning agent.
- D11. Decision: accept tsdown's removal of `inlinedDependencies.starfx` rather
  than restoring it. Rationale: `bun run build` recomputes that field from the
  modules actually inlined in the bundle, and after the GitHub store is gone
  the bundle contains no `starfx` code, so the field is empty. It is
  build-generated metadata with no runtime effect; restoring it would record an
  inlining that no longer happens. This supersedes the "out of scope" note in
  `Interfaces and dependencies` for that entry only. Date/Author: 2026-12-01,
  implementation agent, after the hosted ExecPlan assessment raised it.

## Outcomes & retrospective

To be completed at each milestone and at closure.

### `EP-M1` — GraphQL surface removed (2026-12-01)

- Delivered:
  - the `/graphql` endpoint, the Yoga handler, the Relay helpers, the
    converters, and the GraphQL-to-entity shapes;
  - `codegen.ts`, both GraphQL SDL schemas, and the generated
    `src/__generated__/` directory;
  - the `generate` script and `Makefile` target, the `__generated__` ignore
    entries, and the GraphQL schema overrides in Biome and `tsconfig.json`;
  - five GraphQL and Relay test files, and the GraphQL cases in
    `tests/utils.test.ts` and `tests/overload-contracts.test-d.ts`.
- Replaced by `tests/route-surface.test.ts` (the former `/graphql` route
  answers Foundation's 404) and `tests/github-residue.test.ts` (a pure residue
  checker over `package.json`, tracked files, and the working tree).
- Lesson: the red `/graphql` assertion observed 415, not 200, because Yoga
  refuses a body-less POST. The assertion is on 404, so the exact red status
  does not change the test.
- Budget: within every tolerance. Code, configuration, and documentation
  additions are far below their ceilings, and only inventory paths were deleted.

### `EP-M2` — GitHub REST, store, OAuth, and assembly removed (2026-12-01)

- Delivered:
  - the GitHub REST document, its handlers, the fixture store, the OAuth
    stubs, `src/utils.ts`, and the `sync.ts` script;
  - the GitHub seed, store, OpenAPI, and caller-extension arguments of
    `simulation()`, and the caller-extension parameter of `extendRouter`;
  - the five GitHub schema exports and the two GitHub types from the package
    root;
  - ten test files and the `handlers-layout` snapshot.
- Replaced by:
  - the four-branch route-surface property with its independent allowlist
    oracle and two observed negative controls;
  - the package-surface test over the source entry and both built bundles;
  - the startup assertions for `/health`, the capability route, and the
    removed `/graphql` endpoint.
- Corrections to the plan, driven by measurement:
  - `GET /simulation` returns 200, not 404. Foundation's route browser lists
    every route `extendRouter` registers, so it lists `/health` and the
    capability route. The abstract model, the risks section, `D6`, and the
    users' guide were corrected.
  - A body-less `POST /simulation` fails inside Foundation's form handler, so
    the model posts an empty URL-encoded form for that route and excludes the
    body-less shape, as it already excludes `OPTIONS`.
  - The fourth generator branch was added because the random branch sampled a
    `/v2` prefix only by chance and the `/v2` negative control did not fire.
    With the branch, the stub produces the counterexample `GET /v2/`.
  - The non-vacuity threshold is 15% rather than 20%: four equal branches over
    150 runs are uneven, and the observed minimum was exactly 30 of 150.
- Lesson: measure the dependency's actual contract before writing its abstract
  model. The `/simulation` 404 assumption came from reading
  `if (routes.length === 0)` without checking what `extendRouter` contributes
  to that table.
- Budget: within every tolerance after trimming redundant test scaffolding:
  629 cumulative code lines against a ceiling of 650, 70 files against 85, 6
  configuration lines against 60, and 27 documentation lines against 450.

### `EP-M3` — GitHub-only dependencies removed (2026-12-01)

- Delivered:
  - five runtime packages (`@faker-js/faker`, `@graphql-tools/utils`,
    `assert-ts`, `graphql`, and `graphql-yoga`);
  - four development packages (`@graphql-codegen/cli`,
    `@graphql-codegen/typescript`, `@graphql-codegen/typescript-resolvers`,
    and `@octokit/graphql`);
  - eight overrides (`@babel/core`, `@fastify/busboy`,
    `@graphql-tools/executor-legacy-ws`, `@graphql-tools/utils`,
    `browserslist`, `immutable`, `shell-quote`, and `ws`);
  - the stale `@graphql-codegen/cli > graphql-config` path text in the audit
    ledger, its policy note, and the developers' guide.
- Evidence:
  - `bun why` for every removed package and override ends at the workspace or
    at a package that is itself removed; no kept dependant remains.
  - `bun install` pruned 588 lockfile lines; `bun install --frozen-lockfile`
    succeeds afterwards.
  - `bun run audit` passes with one advisory (the `minimatch` exception).
  - `tests/github-residue.test.ts` expects `[]` and passes.
- Lesson: a fresh lockfile regeneration would correct the workspace label but
  also upgrade unrelated packages, so the incremental prune is the only change
  that honours the dependency constraint.
- Budget: cumulative 617 code lines, 73 files, 8 configuration lines, and 37
  documentation lines, all within their ceilings.

### `EP-M4` — documentation closed (2026-12-01)

- Delivered:
  - design §16 now describes the current assembly and the tasks that populate
    the store, handlers, and first OpenAPI mount;
  - ADR 0005 records that the inherited boundaries were deleted and that this
    discharges its last consequence; ADR 0008 records that its `null`,
    generated-file, and `InitialState` exceptions no longer apply;
  - the developers' guide no longer frames the repository as adapting from
    Simulacat Core, and §9 is retitled "Architecture rules for new code";
  - the users' guide, migration guide, and README describe the current server
    and list the breaking changes;
  - the `check:types` description in `AGENTS.md` no longer names the removed
    code-generation step;
  - roadmap task 1.2.3 is checked.
- Evidence: `make fmt` made no further changes; `make markdownlint` and
  `make nixie` pass; the full gate set passes.
- Review: the local CodeRabbit CLI (0.9.7) reviewed `e265d6f...831d943`, all 80
  changed files, and raised two minor findings. Both were valid and are fixed:
  the milestone-recovery step now names untracked files, and the
  package-surface bundle tests carry a 45-second timeout so a cold build cannot
  trip Bun's default per-test limit. A second review at `3921f63` raised three
  further items: the lockfile-determinism claim was corrected, the
  response-expectation switch gained its exhaustive `never` guard, and the
  request to replace `bun:test` with `node --test` was rejected because
  `AGENTS.md`, the `package.json` test script, and this plan's constraints all
  require `bun:test`. The hosted ExecPlan completeness assessment at `fd32112`
  raised four items: the dead `registerCapabilitiesRoute` re-export was
  removed; the `inlinedDependencies` disposition was recorded as `D11`; the
  developers' guide no longer lists `src/store/` among the directories that
  contain contracts; and the route-browser assertion now checks that `/health`
  and the capability route are listed. That repair commit supersedes the
  assessed head, so the assessment is renewed against the new head. The hosted
  formal review at `cba614a` (review 6134746326) raised no inline findings and
  two pre-merge warnings: the design §4 sketch still showed caller composition
  arguments, and the compile-time API change had no type-level test. Both were
  fixed: §4 now shows the no-argument assembly and cites `D3`, ADR 0005 gained
  a second amendment, and `tests/simulation-contract.test-d.ts` covers the
  compile-time surface. A renewed assessment then asked for exact parameter
  tuples rather than assignability; the test now asserts tuple equality for
  both functions, and a temporary optional parameter makes the check fail.
- Budget: cumulative 81 files, 650 code lines, 142 documentation lines, and 8
  configuration lines. The code budget is exactly at its ceiling; every other
  category is below its ceiling.

### Retrospective

- What worked: measuring the dependency's actual behaviour before encoding it
  in the model caught two wrong assumptions early, and the red tests made the
  deletions safe. The residue checker and package-surface test make the absence
  of the GitHub stack an assertion rather than a convention.
- What to improve: the planning estimates for the test lines were low (the
  plan guessed 420 code lines; the work needed 617 after trimming). A future
  plan should size the property and table tests from a prototype rather than
  from a line estimate.
- Remaining, out of scope: the `bun.lock` workspace label
  `@simulacrum/github-api-simulator`, and the inert overrides `dompurify`,
  `protobufjs`, and `@opentelemetry/core`. Roadmap task 2.1.1 owns the first
  production OpenAPI mount, and task 1.4.2 owns the store.

## Context and orientation

Inspected base revision: `a21709b` (`origin/main`). This branch now sits on
`e265d6f`, the head of base pull request #137, which changes only the audit
ledger, the audit runner and its tests, and the developers' guide "Dependency
advisories" section. Line numbers refer to `a21709b`. To relocate a symbol, run
`git grep -n '<symbol>'`.

### Toolchain and gates

- Bun: `packageManager` and CI pin `bun@1.3.11`; the host has Bun 1.4.4.
- TypeScript: `^6.0.3`, with a strict `tsconfig.json` using
  `moduleResolution: "bundler"`. `tsconfig.json` includes:
  - `src/**/*.ts`, `tests/**/*.ts`, and `example/**/*.ts`;
  - `codegen.ts` and `sync.ts`;
  - `tsdown.config.ts` and `process-env.d.ts`.
- Tests: `bun:test`. `bun test --max-concurrency=1 tests` runs every
  `*.test.*` file under `tests/` in one process. `*.test-d.ts` files are
  compile-time type tests that only `tsc` checks.

The gates:

- `make check-fmt`: Biome and `mdtablefix`.
- `make typecheck`: currently `bun run generate && bunx tsc --noEmit`.
- `make docs-check`: TypeDoc's zero-tolerance gate on `src/index.ts`.
- `make lint`: Biome lint and Oxlint, with the `ai-deslop` and Unicorn rules.
- `make test`.
- `make spelling`: `typos-config-builder gate`, which refreshes `typos.toml`
  and checks tracked prose.
- `make markdownlint` (which depends on `make spelling`) and `make nixie`.
- `make all`: what CI runs. CI then runs Markdown lint, `bun run audit`, and
  `make build` (tsdown ESM and CommonJS, checked with `attw` and `publint`).

### Current assembly and data flow

`simulation(args)` in `src/simulation.ts`:

1. parses a GitHub seed;
2. composes the GitHub store;
3. calls `createFoundationSimulationServer` with:
   - `port: 3300`;
   - `simulationContextPage: '/simulation'`;
   - `extendRouter(args.extend?.extendRouter)`, which registers the logger,
     the caller extension, `/health`, the admin routes, `/graphql`, and three
     OAuth stubs;
   - an `openapi` block that loads the GitHub REST description from
     `schema/api.github.com.json` and builds 13 GitHub handlers.

`src/index.ts` re-exports `simulation`, two GitHub types, and five GitHub
schemas. `bin/start.cjs` and `example/start.ts` start the server and print a
banner that names `/simulation`.

### Deletion inventory

Nothing outside this list is deleted.

Source:

- `src/graphql/connections.ts`, `handler.ts`, `owners.ts`, `relay.ts`,
  `resolvers.ts`, `to-graphql.ts`, and `to-graphql-shapes.ts`;
- `src/graphql/converters/organization.ts`, `repository.ts`, and `user.ts`;
- `src/rest/index.ts` and `src/rest/utils.ts`;
- `src/store/index.ts` and `src/store/entities.ts`;
- `src/store/entities/blob.ts`, `branch.ts`, `installation.ts`,
  `organization.ts`, `repository.ts`, and `shared.ts`;
- `src/domain/user.ts`;
- `src/handlers/user.ts` and `src/handlers/types.ts`;
- `src/utils.ts`;
- the untracked, generated `src/__generated__/`.

Assets and scripts:

- `schema/api.github.com.json`, `schema/schema.docs-enterprise.graphql`,
  `schema/schema.docs.graphql`, and `schema/README.md`;
- `codegen.ts` and `sync.ts`.

Tests:

- `tests/graphql.test.ts`, `graphql-converters.test.ts`, and
  `graphql-contracts.test-d.ts`;
- `tests/relay.test.ts` and `relay.test-d.ts`;
- `tests/installations.test.ts`, `repositories.test.ts`, and `user.test.ts`;
- `tests/user-handler-contracts.test-d.ts`, `entities.test.ts`,
  `rest-utils.test.ts`, and `domain.test.ts`;
- `tests/overload-contracts.test-d.ts`, `utils.test.ts`, and
  `handlers-layout.test.ts`;
- `tests/__snapshots__/handlers-layout.test.ts.snap`.

Parts of kept files that are deleted:

- in `src/extend-api.ts`: the `/graphql` mount, the OAuth schema and
  handlers, the caller-extension parameter, and the `registerCapabilitiesRoute`
  re-export;
- in `src/simulation.ts`: the GitHub seed, store and OpenAPI composition, the
  argument types, and the assembly-failure logging;
- in `src/index.ts`: every export except `simulation`;
- in `tests/base.test.ts`: the router-extension, OAuth, and assembly-failure
  cases;
- in `tests/logging.test.ts`: the "REST error logging helpers" block.

### Kept files that change

Source and entry points:

- `src/simulation.ts`, `src/extend-api.ts`, `src/admin/routes.ts`, and
  `src/index.ts`;
- `bin/start.cjs` and `example/start.ts` (the banners and the no-argument
  call).

Tests and snapshots:

- `tests/base.test.ts` keeps its capability-route cases, served by a
  `simulation()` on port `0`;
- `tests/logging.test.ts` and `tests/simulation-layout.test.ts`;
- `tests/startup-output.test.ts` and
  `tests/__snapshots__/startup-output.test.ts.snap`;
- `tests/docs-gate-contract.test.ts`, where only one test title changes. The
  title "generates the resolver types before the gate reads them" is renamed to
  state the remaining reason, that `docs-check` type-checks first. The
  assertion is unchanged.

Configuration:

- `package.json`: `files`; the scripts `check:types`, `generate`, `prepack`,
  and `sync:schema:rest`; the dependencies; and the overrides.
- `tsconfig.json`: the `include` list.
- `biome.json`: the schema overrides.
- `.oxlintrc.json` and `.gitignore`: the `__generated__` entries.
- `Makefile`: the `docs-check` comment, `clean`, and `generate`.
- `security/audit-exceptions.json`: descriptive path text only.

### Documentation and skills to consult

Documents:

- `docs/digitalpuddle-technical-design.md`:
  - §4, assembly;
  - §6.5, explicit unsupported behaviour;
  - §8.4, pagination envelopes;
  - §16, layout, including the transitional paragraph at lines 755-765;
  - §18, harness ergonomics.
- `docs/adrs/adr-0005-transitional-simulacat-boundaries.md` and
  `docs/adrs/adr-0008-oxlint-plugin-strategy.md`.
- `docs/developers-guide.md`:
  - §1 and its subsections "Relay pagination", "Inherited data and schema
    utilities", and "Transitional handler and GraphQL contracts";
  - "GraphQL code generation";
  - "Patched dependencies" (which stays);
  - §3.2 lines 212-213;
  - "Dependency advisories";
  - §4;
  - §7 line 362;
  - §9.
- `docs/users-guide.md`: "Current status", "Starting the local baseline",
  "OAuth authorization", "Transitional GraphQL organization query", and
  "Migration from Simulacat Core".
- `docs/migration-from-simulacat-core.md` and `README.md`.
- `docs/dependency-policy-exception-minimatch-globparts.md`. The braces note
  was deleted by #137.
- `docs/mocking-services-with-simulacrum-actors-and-stable-keyset-connections.md`
  §1 (Simulacrum as a substrate) and §20 (making unsupported behaviour
  explicit).

Skills:

- `execplans`;
- `hexagonal-architecture`, so that the kept spine keeps its adapters (the
  router, admin routes, and logger) separate from policy (`src/openapi/`);
- `typescript-router`, which routes to `typescript-testing`, `fast-check`, and
  `typescript-modules-and-packaging`;
- `codegraph-mcp`, whose impact query is run before each deletion to confirm
  that no kept caller remains;
- `biome-typescript`, `en-gb-oxendict-style`, `commit-message`, and
  `pr-creation`.

## Conformance basis

Upstream artefacts, all at `a21709b`:

- There is no Terms of Reference document.
- Technical design: `docs/digitalpuddle-technical-design.md` (status
  "Proposed"), §§4, 6.5, 8.4, 16, and 18.
- ADRs: ADR 0001 (Simulacrum backplane), ADR 0005 (transitional Simulacat
  boundaries), and ADR 0008 (Oxlint plugin strategy).
- Roadmap: task 1.2.3, which requires 1.2.2 (done).
- Standards: `AGENTS.md` and `docs/documentation-style-guide.md`.
- The user's decision of 2026-11-30 (`D1`).

Derived requirements:

- `REQ-removed`: no GitHub schema, GraphQL helper, REST handler, route,
  fixture, test, script, or dependency remains. Sources: the removal branch of
  roadmap 1.2.3, and `D1`.
- `REQ-spine`: the DigitalPuddle spine that the design requires keeps working.
  Sources: design §§4 and 16; ADR 0001.
- `REQ-surface`: the package root exposes only DigitalPuddle surface. Source:
  design §16.
- `REQ-honest`: user-facing output and docs describe only what exists.
  Sources: design §6.5; the documentation style guide's honesty rule.
- `REQ-docs`: the design, the ADRs, and the guides record the outcome.
  Sources: `AGENTS.md`; the user brief.

Observed gaps (all closed on 2026-12-01 by `EP-M1` to `EP-M4`, and each now
guarded by the tests named in the trace links):

- `GAP-graphql`: the GraphQL endpoint, code generation, and schemas are
  present.
- `GAP-rest`: the GitHub REST document, its handlers, the store, and the OAuth
  stubs are present.
- `GAP-root`: the package root exports GitHub surface.
- `GAP-deps`: nine GitHub-only packages and eight GitHub-only overrides
  remain.
- `GAP-docs`: the guides, design, and ADRs still describe the inherited
  baseline as present.

Trace links:

```plaintext
D1 + ROADMAP-1.2.3 -> REQ-removed + GAP-graphql -> EP-M1 -> route-surface (/graphql row); residue (__generated__)
D1 + ROADMAP-1.2.3 -> REQ-removed + GAP-rest -> EP-M2 -> tests/route-surface.test.ts (property + REST/OAuth rows)
TDD-§16 -> REQ-surface + GAP-root -> EP-M2 -> tests/package-surface.test.ts
TDD-§4 + ADR-0001 -> REQ-spine -> EP-M1..EP-M3 -> base, logging, openapi, runtime-layout, startup-output tests
TDD-§6.5 -> REQ-honest -> EP-M2 + EP-M4 -> startup-output snapshot; users' guide
D1 -> REQ-removed + GAP-deps -> EP-M3 -> tests/github-residue.test.ts; bun run audit; frozen install
REQ-docs + GAP-docs -> EP-M4 -> design §16, ADR 0005/0008 amendments, guides, roadmap [x]
```

## Verification plan

### Abstract model

After the change, the server's HTTP surface is a function from a request, with
method `m` and path `p`, to a response. The *registered set* `R` contains the
DigitalPuddle and Foundation routes:

- `GET /health` returns 200 with `{"status":"ok"}`.
- `GET /_digitalpuddle/capabilities` returns 200 with the capability payload.
- `GET /simulation` returns 200 with Foundation's route-browser HTML, which
  lists the routes `extendRouter` registers.
- `POST /simulation` with an empty URL-encoded form returns 302 back to
  `/simulation`.

`OPTIONS` requests to any path are excluded from the domain, because
Foundation's `cors` middleware answers them with a preflight response. A
body-less `POST /simulation` is also excluded: Foundation's form handler
dereferences the undefined body and fails.

Express matching is case-insensitive and ignores one trailing slash. The oracle
therefore normalizes a path before looking it up in `R`: it lowercases the path
and strips one trailing `/`. Every request outside `R` reaches Foundation's
catch-all and receives `404 {"error":"not found"}`.

The *package surface* is the set of run-time export names of `src/index.ts`, of
`dist/index.cjs` loaded by Node, and of `dist/index.mjs` imported by Node.

The *residue* has three parts:

- the `package.json` dependency and override names that match the confined
  families: `graphql`, `graphql-*`, `@graphql-tools/*`, `@graphql-codegen/*`,
  `@octokit/*`, `@faker-js/faker`, and `assert-ts`;
- the tracked files named `api.github.com.json`, `schema.docs.graphql`, or
  `schema.docs-enterprise.graphql`;
- whether `src/__generated__/` exists.

### Invariants and lemmas

- `INV-route-closure` (for `REQ-removed`): every request outside `R`, with a
  method in `{GET, POST, PUT, PATCH, DELETE}`, receives
  `404 {"error":"not found"}`.
- `INV-registered` (for `REQ-spine`): every request in `R` receives its
  specified response.
- `INV-surface` (for `REQ-surface`): the package surface is exactly
  `["simulation"]` for the source and for both bundles.
- `INV-no-residue` (for `REQ-removed`): the residue is empty.
- `INV-spine-unchanged` (for `REQ-spine`): every kept test passes with its
  existing assertions. The exceptions are the deliberate `D6` changes and the
  test-title change listed in `Kept files that change`.
- `INV-startup` (for `REQ-honest`, end to end): the built CommonJS entry and
  the TypeScript example both:
  - start and print the `D6` banner;
  - answer `/health` with 200;
  - answer `POST /graphql` with 404;
  - on a port conflict, exit with code 1 and print their documented message.

No other invariant or lemma is introduced. The change removes behaviour and
rewires one assembly; it adds no business rule, state machine, or protocol.

### Axioms (trusted, not verified here)

- `AXIOM-foundation`: `createFoundationSimulationServer`, given
  `{port, simulationContextPage, extendRouter}`:
  - applies its `cors`, JSON, and URL-encoded middleware;
  - registers the router extension;
  - serves the context page for `GET` and `POST` as described;
  - ends with a catch-all that returns `404 {"error":"not found"}`.

  This is the `@simulacrum/foundation-simulator` 0.8.0 contract, as patched
  (`dist/index.mjs:22-40,141-154`).
- `AXIOM-express`: by default, Express 5 route matching is case-insensitive
  and ignores one trailing slash.
- `AXIOM-bun`: `bun test <dir>` discovers tests recursively, and with
  `CI=true` refuses to create a missing snapshot.
- `AXIOM-tsdown`: the single-entry tsdown build emits `dist/index.cjs` and
  `dist/index.mjs` with the same run-time exports as `src/index.ts`.
- `AXIOM-bun-why`: `bun why <pkg>` reports every dependant path in the
  installed tree.

### Methods per obligation

- **Obligation: `INV-route-closure`.**
  - Method: a property test, 150 runs seeded with `propertyTestSeed`, against
    one `simulation()` server started on port `0` in `beforeAll`.
  - Artefact: `tests/route-surface.test.ts`.
  - Domain:
    - the method is one of the five listed;
    - the path has 1 to 5 segments, each drawn from former GitHub segments
      (`graphql`, `user`, `users`, `orgs`, `repos`, `login`, `oauth`,
      `authorize`, `access_token`, `installation`, `app`, `api`, `v3`, `git`,
      `trees`, `blobs`, `branches`, `contents`, `memberships`) or from
      lowercase alphanumeric strings;
    - the path optionally has a trailing slash and may be upper-cased.
  - Generator: `fc.oneof` over four branches:
    - the *former-GitHub* branch, whose paths come from the former-GitHub
      route table;
    - the *random* branch;
    - the *registered* branch, whose paths are drawn from `R` with case and
      trailing-slash variants;
    - the *`/v2`-prefix* branch. It was added during `EP-M2` because the
      random branch samples a `/v2` prefix only by chance, so the `/v2`
      negative control below did not fire; the fixed seed produced no `/v2`
      path in 150 runs.
  - Oracle: the fixed table `R` with normalization, written independently of
    the server. Requests in `R` must match `INV-registered`; all others must
    return `404 {"error":"not found"}`.
  - Non-vacuity:
    - counters assert that each of the four branches contributes at least 15%
      of runs. Four equal branches over 150 runs are uneven (the observed
      minimum was 30 of 150), so a 20% threshold would sit on the sampling
      boundary;
    - at least one generated request is a former GitHub route;
    - at least one is a `/v2`-prefixed request;
    - at least one is a case or trailing-slash variant of a registered route.
  - Negative controls, each reverted before commit and observed on
    2026-12-01:
    - re-adding the `/login/oauth/authorize` handler produced two failures:
      the table row answered 302, and the property found a counterexample;
    - mounting an `app.all('/v2/{*splat}')` stub produced the counterexample
      `GET /v2/`.
- **Obligation: `INV-registered` and the former-GitHub table.**
  - Method: parameterized example tests, in the same file.
  - Former-GitHub rows, each expecting `404 {"error":"not found"}`:
    - `POST /graphql`;
    - `GET /login/oauth/authorize?redirect_uri=x`;
    - `POST /login/oauth/access_token`;
    - `POST /api/v3/app/installations/1/access_tokens`;
    - `GET /user` and `GET /user/memberships/orgs`;
    - `GET /orgs/o/repos`;
    - `GET /repos/o/r/branches`;
    - `GET /installation/repositories`;
    - `GET /app/installations`;
    - `GET /repos/o/r/git/trees/sha`;
    - `GET /repos/o/r/contents/p`;
    - `GET /repos/o/r/git/blobs/sha`.
  - Registered rows: the four entries of `R` with their exact responses.
  - Red: before `EP-M1`, the `/graphql` row fails with 200. Before `EP-M2`,
    the OAuth and REST rows fail with 302 or a mock 200, and the property
    finds counterexamples.
- **Obligation: `INV-surface`.**
  - Method: example tests.
  - Artefact: `tests/package-surface.test.ts`, which uses a memoized
    `tests/support/package-build.ts`. The helper runs `bun run build` once
    per test process.
  - The test asserts:
    - the sorted keys of `await import('../src/index.ts')`;
    - the keys printed by
      `node -e "console.log(JSON.stringify(Object.keys(require('./dist/index.cjs'))))"`;
    - the keys printed by
      `node --input-type=module -e "import('./dist/index.mjs').then(m => console.log(JSON.stringify(Object.keys(m))))"`.
  - Red: the seven-key result before `EP-M2`.
  - `tests/simulation-contract.test-d.ts` type-checks the compile-time
    contract: `simulation()` takes no arguments, `extendRouter` takes only the
    router, and `GitHubSimulatorArgs` and `InitialState` are no longer exported
    from the package root. It was added at the hosted formal review's request.
  - `tests/startup-output.test.ts` reuses the same build helper, which also
    keeps it under 400 lines.
- **Obligation: `INV-no-residue`.**
  - Method: a static fitness test.
  - Artefact: `tests/github-residue.test.ts`. It reads `package.json` through
    a `zod` schema, lists tracked files with `git ls-files -z`, and checks for
    `src/__generated__`.
  - The checker is a pure, exported function in the test file:
    `findGitHubResidue(manifest, files, hasGeneratedDirectory)`.
  - Red: before `EP-M1` the test lists the GraphQL packages, the schema
    files, and the generated directory. Before `EP-M3` it lists the remaining
    packages.
  - Non-vacuity: one synthetic manifest and tracked-file list contain one of
    each confined item, and the test asserts that every item is reported while
    unconfined names are ignored.
- **Obligation: `INV-spine-unchanged`.**
  - Method: the existing suites:
    - `tests/base.test.ts` (the capability cases);
    - `tests/logging.test.ts` (the request logger);
    - the `tests/openapi-*` files;
    - `tests/runtime-layout.test.ts` and `tests/simulation-layout.test.ts`;
    - the type tests;
    - the docs-gate, audit, and DigitalOcean artefact tests.
  - Evidence: `CI=true make test` passes.
  - Expected counts:
    - pass count: the baseline of 272, minus the deleted tests, plus the new
      tests, with the arithmetic recorded in `Progress`;
    - snapshot count: the baseline of 13 minus the one entry in the deleted
      `handlers-layout` snapshot, giving 12.
- **Obligation: `INV-startup`.**
  - Method: end to end, in `tests/startup-output.test.ts`.
  - It spawns `node ./bin/start.cjs` after the build, and runs the example
    through Bun.
  - It asserts:
    - the `D6` banner, through the startup snapshot;
    - `/health` 200 and `/_digitalpuddle/capabilities` 200;
    - `POST /graphql` 404;
    - the existing port-conflict behaviour.
  - Red: before `EP-M2`, the snapshot and the `/graphql` assertion fail.

### Formal verification decision

No model checker or prover is used (`D8`):

- The change introduces no axiom of its own and no contractual business
  logic. It removes behaviour and simplifies one assembly.
- The only quantified claim, `INV-route-closure`, is a property of the real
  HTTP stack, Express and Foundation. A LemmaScript proof would have to assume
  their routing semantics (`AXIOM-foundation` and `AXIOM-express`), and would
  then merely restate the allowlist.
- The property test exercises the real stack with an independent oracle and
  negative controls, which is the proportionate evidence.

There is no Verus milestone, because the code base is TypeScript.

### Suggested BDD features

The repository has no BDD runner, and adding one is out of scope. The scenarios
below are proposed acceptance specifications, each mapped to a named `bun:test`
case.

```gherkin
Feature: DigitalPuddle serves no GitHub API surface
  # REQ-removed -> EP-M1/EP-M2 -> tests/route-surface.test.ts
  Scenario Outline: Former GitHub routes are not found
    Given a DigitalPuddle server started with simulation()
    When a client sends <method> <path>
    Then the response status is 404
    And the body is {"error":"not found"}

    Examples:
      | method | path                         |
      | POST   | /graphql                     |
      | GET    | /login/oauth/authorize       |
      | GET    | /user                        |
      | GET    | /orgs/frontside/repos        |

  # REQ-spine -> EP-M2 -> tests/route-surface.test.ts
  Scenario: The DigitalPuddle spine still answers
    Given a DigitalPuddle server started with simulation()
    When a client requests GET /health and GET /_digitalpuddle/capabilities
    Then both respond with status 200

  # REQ-honest -> EP-M2 -> tests/startup-output.test.ts
  Scenario: The startup banner points at something that exists
    Given the package has been built
    When node ./bin/start.cjs starts on a free port
    Then it prints the capability route in its banner
    And that route responds with status 200

  # REQ-surface -> EP-M2 -> tests/package-surface.test.ts
  Scenario: The package root exposes only the simulation factory
    When a consumer imports the package root, the CommonJS bundle, or the ESM bundle
    Then the only run-time export is simulation
```

## Plan of work

Before each deletion, run the CodeGraph impact query on the file and confirm
that no kept caller remains. Every milestone ends with the gate sequence in
`Concrete steps`, a measured count recorded in `Progress`, and a commit.

### `EP-M1` remove the GraphQL surface and code generation

Assigned: `REQ-removed` and `GAP-graphql`.

1. Red:
   1. Add `tests/route-surface.test.ts` containing only the registered rows
      and the `POST /graphql` row, on port `0`.
   2. Add `tests/github-residue.test.ts` with the pure checker, its synthetic
      table, and a repository assertion. That assertion's expected list holds
      only the items due for removal in later milestones.
   3. Run both. Confirm that:
      - the `/graphql` row fails with status 200;
      - the residue assertion fails on the GraphQL packages,
        `schema/*.graphql`, and `src/__generated__`.
2. Green:
   1. Delete `src/graphql/**`, `codegen.ts`, `schema/schema.docs.graphql`, and
      `schema/schema.docs-enterprise.graphql`.
   2. Delete the GraphQL tests: `graphql.test.ts`,
      `graphql-converters.test.ts`, `graphql-contracts.test-d.ts`,
      `relay.test.ts`, and `relay.test-d.ts`.
   3. Delete the GraphQL cases in `tests/utils.test.ts` and
      `tests/overload-contracts.test-d.ts`, and the GraphQL members of
      `src/utils.ts`.
   4. Remove the `/graphql` mount from `src/extend-api.ts`.
   5. In `package.json`, set `check:types` to `bunx tsc --noEmit` and
      `prepack` to `bun run build`, and remove `generate`.
   6. In the `Makefile`:
      - remove the `generate` entry from `.PHONY` and its recipe;
      - remove the generated path from `clean`;
      - rewrite the `docs-check` comment to give the remaining reason for
        depending on `typecheck`.
   7. Remove the `__generated__` entries from `.oxlintrc.json` and
      `.gitignore`, the `schema.docs.graphql` entry from `biome.json`, and
      `codegen.ts` from `tsconfig.json`.
   8. Run `rm -rf src/__generated__`.
   9. Retitle the `docs-gate-contract` test as listed in
      `Kept files that change`.
   10. Remove the users' guide section "Transitional GraphQL organization
       query". In the developers' guide, remove the "Relay pagination" and
       "GraphQL code generation" sections and §3.2 lines 212-213.
3. Update the residue test's expected list so that it holds no GraphQL file or
   directory. The GraphQL packages stay in the list until `EP-M3`, where the
   list shrinks to `[]`.
4. Run the gates.

End state: no GraphQL endpoint, schema, generated code, or generation step
remains. `make typecheck` is a plain `tsc`. REST and OAuth still work.

### `EP-M2` remove GitHub REST, store, OAuth, and the GitHub assembly

Assigned: `REQ-removed`, `REQ-surface`, `REQ-honest`, `GAP-rest`, and
`GAP-root`; decisions `D2` to `D6`.

1. Red:
   1. Extend `tests/route-surface.test.ts` with every former-GitHub row and
      the property.
   2. Add `tests/package-surface.test.ts` and `tests/support/package-build.ts`.
   3. In `tests/startup-output.test.ts`, switch to the build helper and add
      the `/health`, capability-route, and `/graphql` assertions.
   4. Run them. Confirm that:
      - the OAuth and REST rows fail with 302 or a mock 200;
      - the property reports a counterexample (observed from the random
        branch, which reaches GitHub REST routes too);
      - the package surface has seven keys.
2. Green:
   1. Delete `src/rest/**`, `src/store/**`, `src/domain/user.ts`,
      `src/handlers/user.ts`, `src/handlers/types.ts`, `src/utils.ts`,
      `schema/api.github.com.json`, `schema/README.md`, and `sync.ts`. Delete
      the remaining GitHub tests in the inventory, together with the
      `handlers-layout` snapshot.
   2. Edit `src/extend-api.ts` as described in `D5`, and `src/admin/routes.ts`
      to drop the store parameter.
   3. Rewrite `src/simulation.ts` as described in `D3`. Keep its `@file` block,
      give `simulation` a JSDoc example, and type its return value with
      Foundation's `FoundationSimulator` and the default store.
   4. Make `src/index.ts` export only `simulation`.
   5. Update `bin/start.cjs` and `example/start.ts` as described in `D6`.
   6. Trim `tests/base.test.ts`, `tests/logging.test.ts`, and
      `tests/simulation-layout.test.ts` to the kept behaviour.
   7. Update `tests/__snapshots__/startup-output.test.ts.snap` deliberately:
      run `bun test tests/startup-output.test.ts --update-snapshots` once,
      then review the diff, which must change only the two banner lines.
   8. In `package.json`, remove `sync:schema:rest` and the `schema` entry in
      `files`. Remove `sync.ts` from `tsconfig.json` and the remaining
      `schema/` override from `biome.json`.
   9. In the users' guide:
      - remove the "OAuth authorization" section;
      - update "Current status" and "Starting the local baseline" for the
        `D6` banner and the route browser's listing of the kept routes.
   10. In the developers' guide:
       - remove "Inherited data and schema utilities" and "Transitional
         handler and GraphQL contracts";
       - remove the `src/rest` sentence in §1.
3. Run the focused tests, `make build`, and then the gates.

End state: the server serves only the DigitalPuddle spine, the package root
exports only `simulation`, and the banners are honest.

### `EP-M3` remove GitHub-only dependencies and overrides

Assigned: `REQ-removed` and `GAP-deps`; decision `D9`.

1. Red: set the residue test's expected list to `[]`. It fails, listing the
   remaining confined packages.
2. Run `bun why` for each package and override listed in
   `Interfaces and dependencies`. Each must show only dependants that are
   themselves being removed. Any other dependant triggers escalation.
3. Remove those packages and overrides from `package.json`, then run
   `bun install` to regenerate `bun.lock`.
4. Confirm that `bun install --frozen-lockfile` succeeds, and record the diff
   summary of the lockfile.
5. Trim the descriptive path text that names `@graphql-codegen/cli` and
   `graphql-config` in:
   - the `minimatch` entry in `security/audit-exceptions.json`;
   - `docs/dependency-policy-exception-minimatch-globparts.md`;
   - the developers' guide "Dependency advisories" section.
6. Run `bun run audit`. It must pass, with the `minimatch` exception kept.
7. Run `make build` and the gates.

End state: the dependency graph contains no GitHub stack, and the audit passes.

### `EP-M4` design, decisions, and documentation closure

Assigned: `REQ-docs`, `REQ-honest`, and `GAP-docs`. Delegate the mechanical
edits to the `scribe` agent with exact instructions, then review the result.

1. `docs/digitalpuddle-technical-design.md` §16:
   - remove `handlers/user.ts` from the target tree;
   - replace the transitional paragraph at lines 755-765 with the current
     state:
     - roadmap 1.2.3 removed the GitHub baseline;
     - `src/simulation.ts` assembles only the DigitalPuddle spine;
     - roadmap 1.4.2 and 2.1.1 populate `src/store/` and `src/handlers/`;
     - roadmap 2.1.1 owns the first production OpenAPI mount.
2. `docs/adrs/adr-0005-transitional-simulacat-boundaries.md`: add a dated
   `## Amendments` entry recording that 1.2.3 deleted the inherited GitHub
   boundaries outright. This discharges consequence 5, while the rules for new
   code still stand.
3. `docs/adrs/adr-0008-oxlint-plugin-strategy.md`: add a dated amendment
   recording that the `src/__generated__/` exclusion and the REST and GraphQL
   `null` rationale no longer apply.
4. `docs/developers-guide.md`:
   - front matter and introduction: no longer "adapting from Simulacat";
   - §1: the current spine;
   - §2.1: the ADR 0005 summary;
   - §4: the paragraph about the inherited suite;
   - §7: line 362;
   - §9: retitle it "Architecture rules for new code", keeping the rules and
     dropping the framing about inherited code.
5. `docs/users-guide.md`: keep "Migration from Simulacat Core" as a pointer,
   and confirm that no remaining text promises GitHub routes.
6. `docs/migration-from-simulacat-core.md`:
   - under "Breaking changes", list the removed routes, exports, scripts, and
     `simulation()` parameters;
   - replace "Transitional behaviour" with "Removed inherited behaviour".
7. `README.md`: update lines 9, 37, 57-60, and 87 to describe the current
   state.
8. `docs/roadmap.md`: mark 1.2.3 `[x]`.
9. Run `make fmt`, `make markdownlint`, `make nixie`, and the gates.
   Reconcile `Conformance basis`, complete `Outcomes & retrospective`, and set
   the status to `COMPLETE`.

## Milestones and plateaus

Every milestone keeps the trace links current and makes no trust-boundary or
persisted-format change. None needs a compatibility shim, because the package
is pre-1.0 and unreleased.

- **`EP-M1`: GraphQL gone.**
  - Requirements: `REQ-removed` (GraphQL).
  - Acceptance:
    - the `/graphql` row passes;
    - no GraphQL file or directory remains in the residue list;
    - `make typecheck` runs without code generation;
    - the gates pass.
  - Conformance:
    - the design §4 assembly is intact;
    - only inventory paths are deleted;
    - only the authorized script and target changes are made.
  - Recovery: revert the milestone's commits.
  - Remaining gaps: `GAP-rest`, `GAP-root`, `GAP-deps`, and `GAP-docs`.
- **`EP-M2`: GitHub REST, store, and OAuth gone; package root narrowed.**
  - Requirements: `REQ-removed`, `REQ-surface`, and `REQ-honest`.
  - Acceptance:
    - the property and all table rows pass;
    - the package surface is `["simulation"]` for the source and both
      bundles;
    - the startup snapshot changes only in the banner lines;
    - the gates and `make build` pass.
  - Conformance: only the authorized public and internal changes are made.
  - Recovery: revert the milestone's commits as a unit, because a partial
    deletion does not compile. `EP-M1` remains a valid plateau.
  - Remaining gaps: `GAP-deps` and `GAP-docs`.
- **`EP-M3`: dependencies gone.**
  - Requirements: `REQ-removed`.
  - Acceptance:
    - the residue list is `[]`;
    - the `bun why` evidence is recorded;
    - the frozen install succeeds;
    - `bun run audit` passes;
    - the gates and `make build` pass.
  - Conformance: no dependency is added or re-ranged.
  - Recovery: restore `package.json` and `bun.lock` from the previous commit.
  - Remaining gaps: `GAP-docs`.
- **`EP-M4`: documentation closed.**
  - Requirements: `REQ-docs`.
  - Acceptance:
    - the Markdown gates and the main gates pass;
    - roadmap 1.2.3 is checked;
    - the ADR amendments are present.
  - Recovery: revert the documentation commits.
  - Remaining gaps: none for 1.2.3.

## Concrete steps

Run everything from the repository root of this worktree. Every gate runs with
`set -o pipefail`, in sequence, and tees its output to
`/tmp/<gate>-digitalpuddle-1-2-3-split-retained-github-compatibility-scaffolding.out`.
Prefer delegating full gate runs to the `scrutineer` agent. If `make spelling`
refreshes `typos.toml`, commit that change separately.

```bash
set -o pipefail
BR=1-2-3-split-retained-github-compatibility-scaffolding
make check-fmt 2>&1 | tee /tmp/check-fmt-digitalpuddle-$BR.out
make typecheck 2>&1 | tee /tmp/typecheck-digitalpuddle-$BR.out
make docs-check 2>&1 | tee /tmp/docs-check-digitalpuddle-$BR.out
make lint 2>&1 | tee /tmp/lint-digitalpuddle-$BR.out
CI=true make test 2>&1 | tee /tmp/test-digitalpuddle-$BR.out
make markdownlint nixie 2>&1 | tee /tmp/markdownlint-digitalpuddle-$BR.out
bun run audit 2>&1 | tee /tmp/audit-digitalpuddle-$BR.out        # from EP-M3
make build 2>&1 | tee /tmp/build-digitalpuddle-$BR.out           # EP-M2 onwards
```

Focused red and green commands:

```plaintext
EP-M1 red:   bun test tests/route-surface.test.ts -> POST /graphql row: expected 404, received 200
EP-M1 red:   bun test tests/github-residue.test.ts -> lists graphql packages, schema/*.graphql, src/__generated__
EP-M1 green: both pass (residue list holds only the EP-M3 packages)
EP-M2 red:   bun test tests/route-surface.test.ts -> OAuth/REST rows fail; property counterexample, e.g. GET /user
EP-M2 red:   bun test tests/package-surface.test.ts -> expected ["simulation"], received seven keys
EP-M2 green: bun test tests/route-surface.test.ts tests/package-surface.test.ts tests/startup-output.test.ts -> pass
EP-M3 red:   bun test tests/github-residue.test.ts (expected []) -> lists the remaining GitHub-only packages
EP-M3 green: same command passes; bun install --frozen-lockfile succeeds; bun run audit passes
```

Removal checks after `EP-M2` and `EP-M3`:

```bash
git ls-files | grep -E '^(schema/|codegen\.ts|sync\.ts|src/(graphql|rest|store|domain)/)' && echo 'RESIDUE' || true
git grep -n -E "graphql-yoga|@octokit|x-github-user|api\.github\.com\.json" \
  -- src tests bin example package.json || true
grep -E 'snapshots' /tmp/test-digitalpuddle-$BR.out
```

## Validation and acceptance

Acceptance is behavioural:

- `CI=true make test` passes. The new files are
  `tests/route-surface.test.ts`, `tests/package-surface.test.ts`,
  `tests/github-residue.test.ts`, and `tests/support/package-build.ts`. Each
  new test fails for its stated reason before its milestone's implementation
  and passes afterwards.
- After `bun run build`, `PORT=3300 node ./bin/start.cjs` prints the two-line
  `D6` banner. Then:
  - `curl -s http://localhost:3300/health` prints `{"status":"ok"}`;
  - `curl -s -o /dev/null -w '%{http_code}' -X POST http://localhost:3300/graphql`
    prints `404`;
  - `curl -s http://localhost:3300/user` prints `{"error":"not found"}`;
  - `curl -s -o /dev/null -w '%{http_code}' http://localhost:3300/_digitalpuddle/capabilities`
    prints `200`.
- `bun -e "import('./src/index.ts').then(m => console.log(Object.keys(m)))"`
  prints `[ "simulation" ]`.
- `ls schema src/graphql src/rest src/store src/domain` reports that none of
  these exist, and `grep -c graphql package.json` prints `0`.

Quality criteria:

- Tests: `CI=true make test` passes with 12 snapshots and no untracked `.snap`
  files.
- Verification:
  - `INV-route-closure` is discharged by the property, with its counters and
    two observed negative controls;
  - `INV-registered`, `INV-surface`, `INV-no-residue`, and `INV-startup` are
    discharged by their named tests;
  - `INV-spine-unchanged` is discharged by the kept suites.
- Gates:
  - `make check-fmt`, `make typecheck`, `make docs-check`, `make lint`,
    `make markdownlint`, and `make nixie` pass;
  - `make build` passes from `EP-M2` onwards;
  - `bun run audit` passes from `EP-M3` onwards.

## Idempotence and recovery

Every step is a Git-tracked edit or deletion.

- Recover from a failed milestone with `git restore --staged --worktree .`,
  back to the last milestone commit. That command leaves files the failed
  milestone created and never tracked, so inspect `git status --porcelain` for
  `??` entries, confirm each belongs to the failed milestone, and remove only
  those.
- Deleted files remain recoverable with `git show a21709b:<path>`.
- `rm -rf src/__generated__` is safe to repeat.
- `bun install --frozen-lockfile` is deterministic for a given `package.json`
  and `bun.lock`. A plain `bun install` may re-resolve versions within the
  declared ranges, as the `EP-M3` lockfile experiment showed.
- Negative controls are applied in the working tree only and are reverted
  before staging; confirm with `git diff`.
- The build helper writes only to `dist/`, which is gitignored.

## Artefacts and notes

Probes from the superseded quarantine plan, kept for reference:
`ts.preProcessFile` (TypeScript 6.0.3) misses `export * as ns from`,
`export type * as ns from`, and imports that follow a backtick regular
expression.

Baseline gate results:

```plaintext
889431f (2026-11-15): make test 272 pass, 0 fail, 13 snapshots, 25 files
24e3918 (2026-11-30, merged a21709b):
  make check-fmt   pass  (Biome 93 files; mdtablefix 27 unchanged)
  make typecheck   pass  (codegen, then tsc --noEmit, 16 s)
  make docs-check  pass  (29 s)
  make lint        pass  (Biome 7 infos, pre-existing; oxlint clean)
  CI=true make test pass (272 pass, 0 fail, 13 snapshots, 4841 expect() calls, 25 files, 105 s)
  bun run audit    pass  (1 advisory covered; the BRACES exception, since retired by #137, then expired 2026-12-09)
```

The pre-existing, non-blocking Biome diagnostics are not regressions, and are
left alone:

- a schema-version mismatch (2.4.12 against the 2.5.15 CLI);
- the deprecated `linter.recommended`;
- seven `useLiteralKeys` infos, some in the `tests/logging.test.ts` block that
  `EP-M2` deletes.

The per-milestone counts, the `bun why` evidence, the lockfile diff summary,
and the negative-control transcripts will be recorded here.

## Interfaces and dependencies

Production signatures after the change:

```ts
// src/simulation.ts
/** Builds the DigitalPuddle simulation server on the Simulacrum backplane. */
export const simulation: () => FoundationSimulator<DefaultFoundationStore>;
// DefaultFoundationStore is an internal, non-exported alias for the store type that
// createFoundationSimulationServer infers when extendStore is omitted.

// src/extend-api.ts
export const registerStructuredRequestLogger: (router: FoundationRouter) => void; // unchanged
export const extendRouter: (router: FoundationRouter) => void;

// src/admin/routes.ts
export type DigitalPuddleAdminRouter = (router: FoundationRouter) => void;
export const extendDigitalPuddleAdminRoutes: DigitalPuddleAdminRouter;
export const registerCapabilitiesRoute: (
  router: FoundationRouter,
  payloadProvider?: CapabilitiesPayloadProvider
) => void; // unchanged

// src/index.ts
export {simulation} from './simulation.ts';
```

`FoundationRouter` keeps its one exported definition in `src/admin/routes.ts`.
`src/extend-api.ts` and `src/simulation.ts` import it from there instead of
declaring local copies.

The following are removed in `EP-M3`, with no additions or range changes:

- From `dependencies` (five packages): `@faker-js/faker`,
  `@graphql-tools/utils`, `assert-ts`, `graphql`, and `graphql-yoga`.
- From `devDependencies` (four packages): `@graphql-codegen/cli`,
  `@graphql-codegen/typescript`, `@graphql-codegen/typescript-resolvers`, and
  `@octokit/graphql`.
- From `overrides` (eight entries): `@babel/core`, `@fastify/busboy`,
  `@graphql-tools/executor-legacy-ws`, `@graphql-tools/utils`, `browserslist`,
  `immutable`, `shell-quote`, and `ws`.

Kept, and confirmed not to be GitHub-specific:

- `@simulacrum/foundation-simulator` and its patch;
- `express`, `zod`, and `@redocly/cli`;
- the remaining tooling;
- the overrides `body-parser`, `brace-expansion`, `fast-uri`,
  `http-proxy-middleware`, `js-yaml`, `lodash`, `markdown-it`, `proxy-addr`, and
  `qs`.

The inert overrides `dompurify`, `protobufjs`, and `@opentelemetry/core` have
nothing to do with GitHub and are out of scope. The `inlinedDependencies` entry
`starfx` is different: tsdown recomputes that field from the bundle on every
`bun run build`, and it disappeared during `EP-M2` because the bundle no longer
inlines `starfx` once the GitHub store is gone. It is build-generated metadata
with no runtime effect, so restoring it would record a false inlining.

## Revision note

- 2026-11-15: Initial draft (quarantine) at `889431f`.
- 2026-11-15: Revised after an expert design review. That revision kept the
  quarantine, with an import-boundary harness, a deletion manifest, and a
  proposed roadmap task 2.1.3.
- 2026-11-30: Rewritten for outright deletion at the user's direction:
  "Delete. This is a DigitalOcean simulator, not a GitHub simulator. Keep only
  abstract/generic components required by the design."
  - `origin/main` was merged at `a21709b`. That brought in the new
    typos-config-builder spelling gate and removed the Python spelling
    helpers.
  - A fresh survey covered the fallout for dependencies, overrides, and the
    audit ledger; the scope of the Foundation patch; and Foundation's option
    and route contract. It found that `/simulation` returns 404 when no
    OpenAPI routes are registered, which drives the banner change in `D6`.
  - Baseline gates were re-recorded at `24e3918`.
  - Dropped: the quarantine machinery, fixture directories, boundary harness,
    and proposed task 2.1.3.
  - New milestones: remove GraphQL; remove GitHub REST and the GitHub
    assembly; remove dependencies; close the documentation.
  - Implementation awaits user approval.
- 2026-12-01: Restacked on base pull request #137, which retires the withdrawn
  `braces` audit exception (GHSA-vfj7-8cjw-p6xm, withdrawn on 2026-10-23).
  - The ExecPlan commits were replayed linearly onto #137's head `e265d6f`,
    and the replayed plan is byte-identical to `eb1bc08`.
  - The braces-expiry risk is gone. `D9` now covers only the `minimatch`
    exception, `D10` records the stack, and the comparison base for the
    tolerances is now the stack parent.
  - The milestones and scope are unchanged.
- 2026-12-01: Approved by the user, who instructed that implementation begin
  and continue through the PR babysitting process to equilibrium. The status is
  now APPROVED and the plan authorizes the four milestones.
- 2026-12-01: Implemented and validated in four commits:
  - `3ed3cce` removed the GraphQL surface and code generation (`EP-M1`);
  - `449bf36` removed the GitHub REST surface, store, OAuth stubs, and
    assembly arguments (`EP-M2`);
  - `7407f77` removed the GitHub-only dependencies and overrides (`EP-M3`);
  - the documentation closure (`EP-M4`) follows in its own commit.
  - The `/simulation` 404 assumption in the 2026-11-30 revision was wrong:
    Foundation's route browser lists router-extension routes and returns 200.
    The model, risks, `D6`, and the guides were corrected during `EP-M2`.
