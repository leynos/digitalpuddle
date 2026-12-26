/** @file Compose the pinned file adapter with the registry.
 *
 * createDigitalOceanOperationRegistryLoader binds a pin and optional event
 * sink to one success-only cache. loadDigitalOceanOperationRegistry supplies
 * the process default or loads explicit locations independently. The decoder
 * and registry builder own validation and classification.
 */
import {parseContractDocument} from './contract-document.ts';
import {buildOperationRegistry, type OperationRegistry} from './operation-registry.ts';
import {OperationRegistryBuildError} from './operation-registry-issues.ts';
import {PinnedContractLoadError, readPinnedContract, type ContractLocations} from './pinned-contract-file.ts';
import {v1CapabilityManifest} from './v1-capability-manifest.ts';

function buildPinnedRegistry(locations?: ContractLocations): OperationRegistry {
  const {document, identity} = readPinnedContract(locations);
  const parsed = parseContractDocument(document);
  if (!parsed.ok) throw new OperationRegistryBuildError(parsed.issues);
  const result = buildOperationRegistry({
    contract: parsed.contract,
    identity,
    classifications: v1CapabilityManifest,
    defaultReleaseStage: 'v1'
  });
  if (!result.ok) throw new OperationRegistryBuildError(result.issues);
  return result.registry;
}
interface LoaderOptions {
  readonly locations?: ContractLocations;
  readonly onBuild?: (registry: OperationRegistry) => void;
}

/** Create an isolated loader. A failed read or validation leaves it retryable. */
export function createDigitalOceanOperationRegistryLoader({locations, onBuild}: LoaderOptions = {}) {
  let cached: OperationRegistry | undefined;
  return (): OperationRegistry => {
    if (cached) return cached;
    try {
      cached = buildPinnedRegistry(locations);
    } catch (error) {
      if (error instanceof PinnedContractLoadError) throw new OperationRegistryBuildError([], {cause: error});
      throw error;
    }
    onBuild?.(cached);
    return cached;
  };
}

function reportBuild(registry: OperationRegistry) {
  console.info(
    JSON.stringify({
      event: 'digitalpuddle.registry.built',
      operationCount: registry.operations.length,
      excludedCount: registry.excludedOperations.length,
      pin: registry.identity.upstreamCommit
    })
  );
}

const loadDefault = createDigitalOceanOperationRegistryLoader({onBuild: reportBuild});

/** Use the shared default pin or read a separate pin without replacing the default. */
export function loadDigitalOceanOperationRegistry(locations?: ContractLocations): OperationRegistry {
  if (!locations) return loadDefault();
  return createDigitalOceanOperationRegistryLoader({locations, onBuild: reportBuild})();
}
