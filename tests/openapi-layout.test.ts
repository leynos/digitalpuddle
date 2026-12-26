/** @file Compatibility tests for the OpenAPI contract metadata module. */
import {describe, expect, it} from 'bun:test';
import type {EngineCapability, EngineDescriptor} from '../src/engines/index.ts';
import {
  buildCapabilityMatrix,
  buildOperationRegistry,
  createOperationKey,
  OperationRegistryBuildError,
  parseContractDocument,
  v1CapabilityManifest
} from '../src/openapi/index.ts';

type AssertEqual<T, U> = T extends U ? (U extends T ? true : never) : never;

const engineCapabilityIsExact: AssertEqual<EngineCapability, 'kubernetes'> = true;
const engineDescriptorContractIsExact: AssertEqual<
  EngineDescriptor,
  {readonly name: string; readonly capability: EngineCapability}
> = true;

void engineCapabilityIsExact;
void engineDescriptorContractIsExact;

describe('OpenAPI layout compatibility', () => {
  it('exports operation-key helpers from the OpenAPI module boundary', () => {
    expect(createOperationKey('GET', '/v2/kubernetes/clusters')).toBe('GET /v2/kubernetes/clusters');
  });

  it('exports capability projections from the OpenAPI module boundary', () => {
    expect(buildCapabilityMatrix(v1CapabilityManifest)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operationId: 'kubernetes_list_clusters',
          capability: 'scriptable'
        })
      ])
    );
  });

  it('snapshots the full v1 capability matrix shape', () => {
    const result = buildCapabilityMatrix(v1CapabilityManifest);

    expect(result).toHaveLength(v1CapabilityManifest.length);
    expect(result.every((row) => row.releaseStage === 'v1')).toBe(true);
    expect(result.map((row) => row.operationKey)).toEqual(
      result.map((row) => createOperationKey(row.method, row.path))
    );
    expect(new Set(result.map((row) => row.operationKey)).size).toBe(result.length);
    for (const row of result) {
      expect(row).toEqual(
        expect.objectContaining({
          operationId: expect.any(String),
          operationKey: expect.any(String),
          method: expect.any(String),
          path: expect.stringMatching(/^\/v2/),
          capability: expect.any(String),
          productArea: expect.any(String),
          runtimeBehaviour: expect.any(String),
          exposeInDocs: expect.any(Boolean)
        })
      );
    }
    const unsupportedRows = result.filter((row) => row.capability === 'unsupported');
    expect(unsupportedRows.every((row) => row.runtimeBehaviour === 'not-implemented')).toBe(true);
    expect(unsupportedRows.every((row) => row.unsupported?.behaviour === 'not-implemented')).toBe(true);
    expect(result).toMatchSnapshot();
  });
});

it('exports registry construction and diagnostics through the pure barrel', () => {
  expect(buildOperationRegistry).toBeFunction();
  const invalid = parseContractDocument(null);
  if (invalid.ok) throw new Error('Expected missing paths to be rejected');
  expect(new OperationRegistryBuildError(invalid.issues).issues).toEqual(invalid.issues);
});

it('pure modules import no I/O or framework modules transitively', async () => {
  const scan = new Bun.Transpiler({loader: 'ts'});
  const pending = new Set(
    [
      'index',
      'path-template',
      'contract-document',
      'operation-registry',
      'operation-registry-issues',
      'capabilities',
      'v1-capability-manifest',
      'projections'
    ].map((name) => new URL('../src/openapi/' + name + '.ts', import.meta.url).href)
  );
  for (const href of pending) {
    const source = await Bun.file(new URL(href)).text();
    for (const {path} of scan.scanImports(source)) {
      if (path.startsWith('.')) pending.add(new URL(path, href).href);
      else expect({href, path}).toEqual({href, path: 'zod'});
    }
  }
});
