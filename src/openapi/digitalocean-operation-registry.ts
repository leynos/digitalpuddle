/** @file Compose the pinned file adapter with the registry.
 *
 * createDigitalOceanOperationRegistryLoader binds a pin and optional event
 * sink to one success-only cache. loadDigitalOceanOperationRegistry supplies
 * the process default or loads explicit locations independently. The decoder
 * and registry builder own validation and classification.
 */
import {channel} from 'node:diagnostics_channel';
import {parseContractDocument} from './contract-document.ts';
import {buildOperationRegistry, type OperationRegistry} from './operation-registry.ts';
import {OperationRegistryBuildError} from './operation-registry-issues.ts';
import {tryReadPinnedContract, type ContractLocations} from './pinned-contract-file.ts';
import {v1CapabilityManifest} from './v1-capability-manifest.ts';

export type RegistryLoadResult =
  | {readonly ok: true; readonly registry: OperationRegistry}
  | {readonly ok: false; readonly error: OperationRegistryBuildError};

export interface RegistryLoader {
  /** @throws OperationRegistryBuildError on file, schema or classification failure. */
  (): OperationRegistry;
  readonly tryLoad: () => RegistryLoadResult;
}

function buildPinnedRegistry(locations?: ContractLocations): RegistryLoadResult {
  const pin = tryReadPinnedContract(locations);
  if (!pin.ok) return {ok: false, error: new OperationRegistryBuildError([], {cause: pin.error})};
  const parsed = parseContractDocument(pin.contract.document);
  if (!parsed.ok) return {ok: false, error: new OperationRegistryBuildError(parsed.issues)};
  const result = buildOperationRegistry({
    contract: parsed.contract,
    identity: pin.contract.identity,
    classifications: v1CapabilityManifest,
    defaultReleaseStage: 'v1'
  });
  return result.ok ? result : {ok: false, error: new OperationRegistryBuildError(result.issues)};
}

interface LoaderOptions {
  readonly locations?: ContractLocations;
  readonly onBuild?: (registry: OperationRegistry) => void;
}

/** Create an isolated loader. Use its `tryLoad` method to inspect failures without throwing. */
export function createDigitalOceanOperationRegistryLoader({locations, onBuild}: LoaderOptions = {}): RegistryLoader {
  let cached: OperationRegistry | undefined;
  function tryLoad(): RegistryLoadResult {
    if (cached) return {ok: true, registry: cached};
    const result = buildPinnedRegistry(locations);
    if (result.ok) {
      cached = result.registry;
      onBuild?.(cached);
    }
    return result;
  }
  function load(): OperationRegistry {
    const result = tryLoad();
    if (!result.ok) throw result.error;
    return result.registry;
  }
  return Object.assign(load, {tryLoad});
}

function reportBuild(registry: OperationRegistry) {
  channel('digitalpuddle.registry.built').publish(
    JSON.stringify({
      event: 'digitalpuddle.registry.built',
      operationCount: registry.operations.length,
      excludedCount: registry.excludedOperations.length,
      pin: registry.identity.upstreamCommit
    })
  );
}

const loadDefault = createDigitalOceanOperationRegistryLoader({onBuild: reportBuild});

function loaderFor(locations?: ContractLocations): RegistryLoader {
  return locations ? createDigitalOceanOperationRegistryLoader({locations, onBuild: reportBuild}) : loadDefault;
}

/** Return a typed result for the default registry or an explicit pin. */
export function tryLoadDigitalOceanOperationRegistry(locations?: ContractLocations): RegistryLoadResult {
  return loaderFor(locations).tryLoad();
}

/**
 * Load the shared default or an independent explicit pin.
 * @throws OperationRegistryBuildError with issues or the original pin error as its cause.
 */
export function loadDigitalOceanOperationRegistry(locations?: ContractLocations): OperationRegistry {
  return loaderFor(locations)();
}
