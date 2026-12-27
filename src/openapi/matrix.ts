/** @file Export every pinned operation, including implicit unsupported routes. */
import {createDigitalOceanOperationRegistryLoader} from './digitalocean-operation-registry.ts';
import type {OperationRegistry} from './operation-registry.ts';
import {capabilityLegend} from './projections.ts';

/** Preserve registry order and distinguish release policy from default exclusions. */
export function registryMatrix(registry: OperationRegistry) {
  const rows = registry.operations.map(({operationId, operationKey, method, pathTemplate, classification}) => ({
    operationKey,
    operationId,
    method,
    path: pathTemplate,
    ...classification
  }));
  return {pin: registry.identity, legend: capabilityLegend, rows};
}

if (import.meta.main) {
  const load = createDigitalOceanOperationRegistryLoader();
  const matrix = registryMatrix(load());
  console.log(JSON.stringify(matrix, null, 2));
}
