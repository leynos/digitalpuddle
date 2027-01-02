/** @file Exercise contract file validation without changing checked-in data.
 *
 * Uses temporary copies and location overrides to test provenance, digest,
 * and schema failures at the filesystem boundary. The production loader is
 * supplied by `pinned-contract-file.ts`.
 */
import {afterEach, expect, it, mock, spyOn} from 'bun:test';
import {channel} from 'node:diagnostics_channel';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sha256Hex} from '../src/openapi/artifact.ts';
import {
  createDigitalOceanOperationRegistryLoader,
  tryLoadDigitalOceanOperationRegistry,
  loadDigitalOceanOperationRegistry
} from '../src/openapi/digitalocean-operation-registry.ts';
import provenance from '../src/openapi/digitalocean.openapi.provenance.json' with {type: 'json'};
import {OperationRegistryBuildError} from '../src/openapi/operation-registry-issues.ts';
import {
  PinnedContractLoadError,
  tryReadPinnedContract,
  readPinnedContract
} from '../src/openapi/pinned-contract-file.ts';

it('publishes one structured line per successful build without writing to stdout', () => {
  const events = channel('digitalpuddle.registry.built');
  const collect = mock();
  const info = spyOn(console, 'info');
  events.subscribe(collect);
  try {
    const registry = loadDigitalOceanOperationRegistry({});
    expect(collect).toHaveBeenCalledTimes(1);
    expect(collect).toHaveBeenCalledWith(
      JSON.stringify({
        event: 'digitalpuddle.registry.built',
        operationCount: 620,
        excludedCount: 15,
        pin: registry.identity.upstreamCommit
      }),
      'digitalpuddle.registry.built'
    );
    expect(info).not.toHaveBeenCalled();
  } finally {
    events.unsubscribe(collect);
    info.mockRestore();
  }
});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, {recursive: true, force: true});
});

function locations(document: string, metadata: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'digitalpuddle-pin-'));
  dirs.push(dir);
  const contractUrl = pathToFileURL(path.join(dir, 'contract.json'));
  const provenanceUrl = pathToFileURL(path.join(dir, 'provenance.json'));
  writeFileSync(contractUrl, document);
  writeFileSync(provenanceUrl, metadata);
  return {contractUrl, provenanceUrl};
}
for (const [code, metadata] of [
  ['contract-hash-mismatch', provenance],
  ['provenance-invalid', {}],
  ['contract-document-invalid', {...provenance, generatedArtifactSha256: sha256Hex('{')}]
] as const) {
  it('preserves the cause of ' + code + ' even after a successful default load', () => {
    const cached = loadDigitalOceanOperationRegistry();
    const files = locations('{', JSON.stringify(metadata));
    expect(tryReadPinnedContract(files)).toMatchObject({ok: false, error: {code}});
    expect(tryLoadDigitalOceanOperationRegistry(files)).toMatchObject({ok: false, error: {cause: {code}}});
    expect(() => readPinnedContract(files)).toThrow(PinnedContractLoadError);
    try {
      loadDigitalOceanOperationRegistry(files);
      throw new Error('Expected pinned load to fail');
    } catch (error) {
      if (!(error instanceof OperationRegistryBuildError)) throw error;
      expect(error.cause).toBeInstanceOf(PinnedContractLoadError);
      expect(error.cause).toMatchObject({code, cause: expect.any(Error)});
    }
    expect(loadDigitalOceanOperationRegistry()).toBe(cached);
  });
}
it('reports structural schema issues after checking the hash', () => {
  const files = locations('{}', JSON.stringify({...provenance, generatedArtifactSha256: sha256Hex('{}')}));
  const result = tryLoadDigitalOceanOperationRegistry(files);
  if (result.ok) throw new Error('Expected invalid contract');
  expect(result.error.issues[0]?.code).toBe('contract-document-invalid');
  expect(() => loadDigitalOceanOperationRegistry(files)).toThrow('contract-document-invalid');
});

it('retries a failed load and caches only the successful registry for this caller', () => {
  const files = locations('{', JSON.stringify(provenance));
  const load = createDigitalOceanOperationRegistryLoader({locations: files});
  expect(load.tryLoad()).toMatchObject({ok: false, error: expect.any(OperationRegistryBuildError)});
  expect(load).toThrow(OperationRegistryBuildError);
  const {document, identity} = readPinnedContract();
  const bytes = JSON.stringify(document);
  writeFileSync(files.contractUrl, bytes);
  writeFileSync(files.provenanceUrl, JSON.stringify({...provenance, generatedArtifactSha256: sha256Hex(bytes)}));
  const registry = load();
  expect(registry.identity.upstreamCommit).toBe(identity.upstreamCommit);
  expect(load()).toBe(registry);
  expect(load.tryLoad()).toEqual({ok: true, registry});
});
