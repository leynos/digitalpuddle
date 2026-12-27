/** @file Verify completeness and deterministic machine-readable output. */
import {expect, test} from 'bun:test';
import {createDigitalOceanOperationRegistryLoader} from '../src/openapi/digitalocean-operation-registry.ts';
import {registryMatrix} from '../src/openapi/matrix.ts';

test('registry matrix covers every pinned route including implicit exclusions', () => {
  const load = createDigitalOceanOperationRegistryLoader();
  const registry = load();
  const matrix = registryMatrix(registry);
  expect(matrix.rows.map((row) => row.operationKey)).toEqual(
    registry.operations.map((operation) => operation.operationKey)
  );
  expect(matrix.rows.some((row) => row.source === 'default' && row.capability === 'unsupported')).toBe(true);
  const rebuild = createDigitalOceanOperationRegistryLoader();
  const second = registryMatrix(rebuild());
  expect(JSON.stringify(second)).toEqual(JSON.stringify(matrix));
});
