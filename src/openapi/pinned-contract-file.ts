/** @file Verify and read the pinned OpenAPI contract from disk.
 *
 * Validates the artefact provenance and bytes before returning decoded JSON,
 * with explicit location overrides for tests and alternate callers. The
 * DigitalOcean registry composition uses this file boundary before passing
 * data to `contract-document.ts`; parsing and manifest reconciliation remain
 * separate responsibilities.
 */
import {readFileSync} from 'node:fs';
import {
  assertDigitalOceanOpenApiProvenanceMatchesArtifact,
  jsonValueSchema,
  validateDigitalOceanOpenApiProvenance,
  type JsonValue
} from './artifact.ts';
import type {PinnedContractIdentity} from './operation-registry.ts';

export interface ContractLocations {
  readonly contractUrl?: URL;
  readonly provenanceUrl?: URL;
}
export interface PinnedContract {
  readonly document: JsonValue;
  readonly identity: PinnedContractIdentity;
}
type LoadCode = 'contract-hash-mismatch' | 'provenance-invalid' | 'contract-document-invalid';
export class PinnedContractLoadError extends Error {
  constructor(
    readonly code: LoadCode,
    options: ErrorOptions
  ) {
    super('Cannot load pinned OpenAPI contract: ' + code, options);
    this.name = 'PinnedContractLoadError';
  }
}

function checked<T>(code: LoadCode, read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw new PinnedContractLoadError(code, {cause: error});
  }
}
function decode(bytes: Uint8Array): JsonValue {
  const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  return jsonValueSchema.parse(JSON.parse(text));
}

export type PinnedContractReadResult =
  | {readonly ok: true; readonly contract: PinnedContract}
  | {readonly ok: false; readonly error: PinnedContractLoadError};

/** Read and verify both files, returning expected I/O and data failures as values. */
export function tryReadPinnedContract(locations?: ContractLocations): PinnedContractReadResult {
  try {
    return {ok: true, contract: readPinnedContract(locations)};
  } catch (error) {
    if (error instanceof PinnedContractLoadError) return {ok: false, error};
    throw error;
  }
}

/**
 * Read the verified contract or use `tryReadPinnedContract` for a typed result.
 * @throws PinnedContractLoadError if reading, decoding or verification fails.
 */
export function readPinnedContract(locations: ContractLocations = {}): PinnedContract {
  const contractUrl = locations.contractUrl ?? new URL('digitalocean.openapi.json', import.meta.url);
  const provenanceUrl = locations.provenanceUrl ?? new URL('digitalocean.openapi.provenance.json', import.meta.url);
  const provenance = checked('provenance-invalid', () =>
    validateDigitalOceanOpenApiProvenance(decode(readFileSync(provenanceUrl)))
  );
  const bytes = checked('contract-document-invalid', () => readFileSync(contractUrl));
  checked('contract-hash-mismatch', () => assertDigitalOceanOpenApiProvenanceMatchesArtifact(provenance, bytes));
  return {
    document: checked('contract-document-invalid', () => decode(bytes)),
    identity: {upstreamCommit: provenance.upstreamCommit, contractSha256: provenance.generatedArtifactSha256}
  };
}
