# DigitalPuddle users' guide

DigitalPuddle is a local DigitalOcean-shaped API simulator for deterministic
infrastructure tests. It is currently in the initial repository-shaping phase:
the Simulacrum backplane, capability policy, and runtime contracts are in
place, and the DigitalOcean `/v2` surface is being built in roadmap order.

## Current status

The current package is useful as a working Simulacrum-backed baseline. The
DigitalOcean v2 API contract is now pinned in-repo, and the roadmap
distinguishes what is available now from what is still in flight:

- the server starts locally and exposes `/health`, the private capability
  matrix, and the `/simulation` route browser;
- the package metadata, README, design, and roadmap now describe
  DigitalPuddle;
- the planned public DigitalOcean API root is `/v2`;
- the private harness API root is `/_digitalpuddle`;
- the pinned contract now exists as
  `src/openapi/digitalocean.openapi.json` with provenance in
  `src/openapi/digitalocean.openapi.provenance.json`;
- capability classifications now have a machine-readable policy source, so the
  generated capability metadata and unsupported response helpers use the same
  data;
- `GET /_digitalpuddle/capabilities` exposes the current capability
  documentation metadata for local harnesses and debugging;
- unsupported DigitalOcean operations will return explicit
  DigitalOcean-shaped `501 Not Implemented` responses once roadmap tasks wire
  the `/v2` route registry and unsupported fallback behaviour.

## Installation

Install dependencies with Bun:

```bash
bun install
```

Build the package when testing the CommonJS CLI entry point:

```bash
bun run build
```

## Starting the local baseline

Start the TypeScript example server:

```bash
PORT=3300 bun run start
```

The server prints a banner that points at the capability matrix:

```plaintext
DigitalPuddle baseline server started at http://localhost:3300
Inspect http://localhost:3300/_digitalpuddle/capabilities for the supported DigitalOcean operations.
```

Confirm the capability matrix responds:

```bash
curl http://localhost:3300/_digitalpuddle/capabilities
```

The route browser at `/simulation` still responds; it lists the routes the
server registers, which today are `/health` and the capability route.

The built CommonJS CLI is available after `bun run build`:

```bash
PORT=3300 bun run start:bin
```

If the selected port is already in use, both entry points log a startup error
and exit with code `1`. The CommonJS CLI logs
`Failed to start the DigitalPuddle simulation server`; the TypeScript example
logs `Failed to start the DigitalPuddle baseline server`.

## Planned DigitalOcean usage

The first meaningful DigitalPuddle release targets Nile Valley's DOKS path. The
expected client configuration is:

```bash
export DIGITALOCEAN_API_URL=http://localhost:3300/v2
export DIGITALOCEAN_ACCESS_TOKEN=dop_v1_digitalpuddle_dummy_token
export SPACES_ENDPOINT_URL=http://localhost:9000
```

The access token is deliberately fake. It lets local clients that require a
token during startup, including doctl, reach DigitalPuddle instead of failing
before the first request.

Configure doctl commands explicitly with the documented API override:

```bash
doctl --api-url http://localhost:3300/v2 kubernetes cluster list
```

Terraform, doctl, Terratest, and Nile Valley should point at those local
endpoints instead of real DigitalOcean. The DOKS slice will then provide:

- account, rate-limit, region, size, image, SSH key, project, and action
  routes;
- k3d-backed Kubernetes cluster create, poll, kubeconfig, and delete flows;
- read-only Kubernetes node-pool list and retrieval for the initial pool
  created with a cluster;
- MinIO-backed Spaces-shaped state workflows without proxying object traffic or
  managing `/v2/spaces/keys`;
- deterministic scenario and fault handling;
- request journals and leak reports for post-run assertions.

The v1 compatibility target does not include mutating node-pool scale
operations, Droplet routes or engines, or Spaces access-key control-plane
routes. Unsupported routes should return explicit DigitalOcean-shaped
`501 Not Implemented` responses once the `/v2` route registry exists.

## Capability classifications

DigitalPuddle labels public DigitalOcean operations with one of four
capabilities:

- `scriptable` operations are handled by deterministic simulator state,
  validation, scheduler work, and worker transitions.
- `engine-backed` operations are supported, but their lifecycle depends on
  worker-owned side effects such as k3d cluster creation or deletion.
- `stubbed` operations return deterministic static or lightweight data and
  should not be treated as complete DigitalOcean control-plane modelling.
- `unsupported` operations are intentionally unavailable in the current
  release. Pinned `/v2` operations absent from the manifest default to
  `unsupported`.

When public routing uses the registry, unknown paths will return `404`. A known
path with a missing method will return `405` with `Allow`. A matched
unsupported operation will return a DigitalOcean-shaped `501 Not Implemented`.

### Inspecting the capability metadata

The capabilities endpoint returns JSON with `legend` and `rows`. The legend
explains each capability label. Rows describe manifest entries exposed in the
documentation, including the pinned `operationId`, `method`, and `path`. SSH
key routes use `/v2/account/keys` and its item path.

```bash
curl http://localhost:3300/_digitalpuddle/capabilities
```

An abbreviated response looks like this:

```json
{
  "legend": {
    "scriptable": "Deterministic state, validation, scheduler, or worker behaviour without an engine adapter.",
    "unsupported": "Known operation that is intentionally unavailable in this release."
  },
  "rows": [
    {
      "operationId": "droplets_list",
      "operationKey": "GET /v2/droplets",
      "method": "GET",
      "path": "/v2/droplets",
      "capability": "unsupported",
      "runtimeBehaviour": "not-implemented"
    }
  ]
}
```

## Scenarios and determinism

Scenarios will be trusted YAML or JSON data files. They will configure the
seed, virtual clock, default action delays, rate limits, and typed faults. A
fixed scenario and request sequence must produce byte-identical journals across
runs.

Use scenarios for behaviours such as:

- failing the first cluster creation request;
- delaying actions by virtual time;
- returning stale reads for a bounded window;
- forcing rate-limit responses;
- holding an action in progress.

## Admin routes

DigitalPuddle-specific orchestration and inspection routes will live under
`/_digitalpuddle`. The current baseline exposes:

- `GET /_digitalpuddle/capabilities` for the machine-readable capability
  legend and operation rows.
- `src/openapi/digitalocean.openapi.json` plus
  `src/openapi/digitalocean.openapi.provenance.json`, which provide the pinned
  contract snapshot and source metadata used by maintainers and reviewers.

Planned routes still include health, version, state, journal, leak reports,
reset, scenario loading, clock advancement, and queue drain. The pinned
DigitalOcean OpenAPI contract is already available as checked-in artefact,
while full `/v2` behaviour remains a later roadmap task.

These routes are for local harnesses and debugging. They are not part of the
DigitalOcean API contract.

## Migration from Simulacat Core

DigitalPuddle is not a drop-in replacement for Simulacat Core. It keeps
Simulacrum as the backplane, and the former GitHub API surface has been
removed. See [Migration from Simulacat Core](migration-from-simulacat-core.md)
before moving any consumer over.

## More information

- [Technical design](digitalpuddle-technical-design.md)
- [Roadmap](roadmap.md)
- [Developers' guide](developers-guide.md)
- [Migration from Simulacat Core](migration-from-simulacat-core.md)

## Full capability matrix

Run `bun src/openapi/matrix.ts > matrix.json` from a source checkout. The
result includes the upstream pin and a row per registered operation. Filter
`rows` by `source` to distinguish explicit manifest policy from default
unsupported routes. The documentation view remains filtered for readers.

## Control-plane contract tests

Run `bun test tests/control-api.test.ts` to exercise the registry-backed
request handler with an isolated store. Ajv validates the returned catalogue,
SSH key, action and error fixtures against the pinned schema components. The
public routes return rate-limit headers and accept page and per-page parameters
named `page` and `per_page`.

## Kubernetes engine selection

The cluster worker owns a `ClusterEngine` port. For example, construct
`controlPlane(processEngine('kind', 'preview42'))` in a Bun harness and call
`scheduler.run()` to deliver queued jobs. Use a unique run identifier. The kind
adapter follows Episodic's rootless Podman workflow with a delegated systemd
user scope, file logging and an isolated kubeconfig. It needs kind 0.32, cgroup
v2 and a working rootless Podman network. The alternative `k3d` adapter uses
the Docker engine. The API models pool metadata separately from the single
local control-plane node.

## Local lifecycle harness

From the checkout root, set a unique lower-case project name and unused ports
for each concurrent run. Use a trusted Docker host only. The k3d worker has
access to its Docker socket. The simulator binds to host loopback. MinIO uses
disposable local defaults and a project-specific volume.

```sh
export COMPOSE_PROJECT_NAME=dpdemo DP_PORT=18293 DP_S3_PORT=19000
docker compose up -d --wait
curl -fsS http://127.0.0.1:18293/_digitalpuddle/health
docker compose down --volumes
```

The Go module in `harness` exposes the same lifecycle through `Run`. Register
`Down` before calling `Up`, use a bounded context for `Ready`, load a JSON
`Scenario`, then call `Tick` or `Drain` while the provider polls. Pass
`Endpoint()` to the provider and keep `Kubeconfig` bytes private. Destroy
resources, drain, then call `AssertJournal` and `AssertClean` before teardown.
Run the helper tests with `(cd harness && go test ./...)`.

On rootless Podman, run `DRIVER=kind bun src/server.ts` directly on the host
with a delegated systemd user session. The listening event reports the port. Use
`docker compose up -d minio` separately if object storage is required.

## Replay a Nile Valley module

Run `bun install --frozen-lockfile` in this checkout. With OpenTofu, Bash, curl
and jq installed, pass a trusted Nile Valley module directory.

```sh
bash scripts/doks-acceptance.sh ../nile-valley/infra/modules/doks
```

The default fixture supplies synthetic credentials. The real provider must
apply the module, return a kubeconfig matching its endpoint, produce an empty
second plan, and destroy the cluster. The test checks the worker journal and
leak report. Only the temporary copy relaxes destruction protection. The
provider download needs network access. No cloud account is required.

Set `DRIVER=kind` for an additional live Kubernetes Ready node assertion using
kubectl, kind and rootless Podman. This mode needs working cgroup delegation
and container storage. A successful fixture run does not verify those host
prerequisites. The optional `DRIVER=k3d` uses the host's k3d installation.
