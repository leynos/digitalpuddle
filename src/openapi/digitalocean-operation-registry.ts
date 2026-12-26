/** @file Compose the pinned file adapter with the registry.
 *
 * Exports the DigitalOcean registry loader. The default load verifies and
 * parses the checked-in pin, builds the registry from the v1 manifest, then
 * caches a successful result. Callers may provide alternate contract
 * locations for isolated loading; validation and query behaviour remain in
 * the sibling decoder and registry modules.
 */
import {parseContractDocument} from './contract-document.ts';
import {buildOperationRegistry, type OperationRegistry} from './operation-registry.ts';
import {OperationRegistryBuildError} from './operation-registry-issues.ts';
import {PinnedContractLoadError, readPinnedContract, type ContractLocations} from './pinned-contract-file.ts';
import {v1CapabilityManifest} from './v1-capability-manifest.ts';

let cached: OperationRegistry | undefined;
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
export function loadDigitalOceanOperationRegistry(locations?: ContractLocations): OperationRegistry {
  if (!locations && cached) return cached;
  try {
    const registry = buildPinnedRegistry(locations);
    console.info(
      JSON.stringify({
        event: 'digitalpuddle.registry.built',
        operationCount: registry.operations.length,
        excludedCount: registry.excludedOperations.length,
        pin: registry.identity.upstreamCommit
      })
    );
    if (!locations) cached = registry;
    return registry;
  } catch (error) {
    if (error instanceof PinnedContractLoadError) throw new OperationRegistryBuildError([], {cause: error});
    throw error;
  }
}
