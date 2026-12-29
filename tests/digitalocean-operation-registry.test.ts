/** @file Check complete classification and query agreement on the real pin.
 *
 * Exhaustively validates operation counts, manifest reconciliation, default
 * classifications, and registry lookups against the checked-in contract.
 * Complements the small synthetic registry tests with evidence over the
 * finite pinned operation set.
 */
import {expect, it, spyOn} from 'bun:test';
import fs from 'node:fs';
import {z} from 'zod';
import {digitalOceanOpenApiPin} from '../src/openapi/artifact.ts';
import {parseContractDocument} from '../src/openapi/contract-document.ts';
import {createDigitalOceanOperationRegistryLoader} from '../src/openapi/digitalocean-operation-registry.ts';
import {buildOperationRegistry} from '../src/openapi/operation-registry.ts';
import {readPinnedContract} from '../src/openapi/pinned-contract-file.ts';
import {v1CapabilityManifest} from '../src/openapi/v1-capability-manifest.ts';

// Enumerate raw Paths Object entries independently of the registry decoder.
const identitySchema = z.object({operationId: z.string()});
const rawItem = z.record(z.string(), z.unknown());
const pathItems = z.object({paths: z.record(z.string(), rawItem)});

function operationIdentities(path: string, item: z.infer<typeof rawItem>) {
  const identities: string[] = [];
  for (const [verb, operation] of Object.entries(item)) {
    if (!/^(get|put|post|delete|options|head|patch|trace)$/.test(verb)) continue;
    const {operationId} = identitySchema.parse(operation);
    identities.push([verb.toUpperCase(), path, operationId].join(' '));
  }
  return identities;
}

function pinnedIdentities() {
  const {paths} = pathItems.parse(readPinnedContract().document);
  return Object.entries(paths)
    .filter(([path]) => path.startsWith('/v2/'))
    .flatMap(([path, item]) => operationIdentities(path, item))
    .toSorted();
}

// The plan requires a separate performance bound on a fresh build of the real pin.
it('builds the real registry within the two-second performance budget', () => {
  const load = createDigitalOceanOperationRegistryLoader();
  const start = performance.now();
  load();
  const durationMs = performance.now() - start;
  console.info(JSON.stringify({event: 'digitalpuddle.registry.build-timing', durationMs}));
  expect(durationMs).toBeLessThanOrEqual(2000);
});

it('matches the exact pinned operation set', () => {
  const load = createDigitalOceanOperationRegistryLoader();
  const registry = load();
  const actual = registry.operations.map((op) => [op.method, op.pathTemplate, op.operationId].join(' '));
  expect(actual.toSorted()).toEqual(pinnedIdentities());
});

it('classifies every pinned operation once and caches the successful default build', () => {
  const load = createDigitalOceanOperationRegistryLoader();
  const registry = load();
  expect(load()).toBe(registry);
  expect(registry.identity.upstreamCommit).toBe(digitalOceanOpenApiPin);
  expect(registry.operations).toHaveLength(620);
  expect(registry.excludedOperations).toHaveLength(15);
  expect(registry.listByCapability('scriptable')).toHaveLength(18);
  expect(registry.listByCapability('stubbed')).toHaveLength(1);
  expect(registry.listByCapability('engine-backed').map((op) => op.operationId)).toEqual([
    'kubernetes_delete_cluster',
    'kubernetes_get_kubeconfig',
    'kubernetes_create_cluster'
  ]);
  const unsupported = registry.listByCapability('unsupported');
  expect(unsupported).toHaveLength(598);
  expect(unsupported.filter((op) => op.classification.source === 'manifest')).toHaveLength(3);
  expect(unsupported.filter((op) => op.classification.source === 'default')).toHaveLength(595);
  expect(registry.findByOperationId('droplets_create')?.classification).toMatchObject({
    source: 'default',
    releaseStage: 'v1',
    capability: 'unsupported'
  });
  for (const id of [
    'monitoring_get_appRestartCountMetrics.yml',
    'monitoring_get_droplet_autoscale_current_cpu_utilization.yml'
  ])
    expect(registry.findByOperationId(id)?.operationId).toBe(id);
  for (const op of registry.operations) {
    const {pathTemplate, method, operationId, classification} = op;
    expect(registry.findByOperationId(operationId)).toBe(op);
    expect(registry.findByMethodAndTemplate(method, pathTemplate)).toBe(op);
    const parameters = /\{[^}]+\}/g;
    expect(registry.findByMethodAndTemplate(method, pathTemplate.replaceAll(parameters, '{renamed}'))).toBe(op);
    expect(registry.listByCapability(classification.capability).includes(op)).toBe(true);
    const resolved = registry.resolveRequest(method, pathTemplate.replaceAll(parameters, 'x1'));
    if (resolved.kind !== 'operation') throw new Error('Expected to resolve ' + operationId);
    expect(resolved.operation).toBe(op);
    const entry = v1CapabilityManifest.find((row) => row.operationId === operationId);
    if (entry) {
      expect(entry.path).toBe(pathTemplate);
      expect(entry.method).toBe(method);
      expect(classification).toMatchObject({
        source: 'manifest',
        runtime: entry.runtime,
        capability: entry.capability,
        productArea: entry.productArea
      });
    } else
      expect(classification).toMatchObject({
        source: 'default',
        capability: 'unsupported',
        releaseStage: 'v1',
        runtime: {behaviour: 'not-implemented'}
      });
  }
});
it('rejects a stale SSH-key manifest operation', () => {
  const {document, identity} = readPinnedContract();
  const parsed = parseContractDocument(document);
  if (!parsed.ok) throw new Error('Expected valid pinned document');
  const classifications = v1CapabilityManifest.map((entry) =>
    entry.operationId === 'sshKeys_list' ? {...entry, operationId: 'sshKeys.list', path: '/v2/ssh_keys'} : entry
  );
  const result = buildOperationRegistry({
    contract: parsed.contract,
    identity,
    classifications,
    defaultReleaseStage: 'v1'
  });
  if (result.ok) throw new Error('Expected legacy operation to be rejected');
  expect(result.issues).toContainEqual({
    code: 'manifest-entry-not-in-contract',
    operationId: 'sshKeys.list',
    operationKey: 'GET /v2/ssh_keys'
  });
});

it('keeps queries independent of logging and file reads after construction', () => {
  const built: number[] = [];
  const load = createDigitalOceanOperationRegistryLoader({
    onBuild: (registry) => built.push(registry.operations.length)
  });
  const registry = load();
  expect(load()).toBe(registry);
  const result = load.tryLoad();
  if (!result.ok) throw result.error;
  expect(result.registry).toBe(registry);
  expect(built).toEqual([620]);
  const reads = spyOn(fs, 'readFileSync');
  const logs = (['info', 'log', 'error', 'warn', 'debug'] as const).map((level) => spyOn(console, level));
  try {
    registry.findByOperationId('account_get');
    registry.findByMethodAndTemplate('GET', '/v2/account');
    registry.listByCapability('scriptable');
    registry.resolveRequest('GET', '/v2/account');
    expect(reads).not.toHaveBeenCalled();
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  } finally {
    reads.mockRestore();
    for (const log of logs) log.mockRestore();
  }
});
