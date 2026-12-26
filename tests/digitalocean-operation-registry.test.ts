/** @file Exhaustive classification and query agreement on the real pin. */
import {expect, it} from 'bun:test';
import {digitalOceanOpenApiPin} from '../src/openapi/artifact.ts';
import {parseContractDocument} from '../src/openapi/contract-document.ts';
import {loadDigitalOceanOperationRegistry} from '../src/openapi/digitalocean-operation-registry.ts';
import {buildOperationRegistry} from '../src/openapi/operation-registry.ts';
import {readPinnedContract} from '../src/openapi/pinned-contract-file.ts';
import {v1CapabilityManifest} from '../src/openapi/v1-capability-manifest.ts';

it('classifies every pinned operation once and caches the successful default build', () => {
  const registry = loadDigitalOceanOperationRegistry();
  expect(loadDigitalOceanOperationRegistry()).toBe(registry);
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
