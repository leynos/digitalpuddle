/** @file Behavioural tests for capability matrix and unsupported response projections. */
import {describe, expect, it} from 'bun:test';
import fc from 'fast-check';
import {toUnsupportedOperationResponse} from '../src/handlers/unsupported.ts';
import {
  buildCapabilityDocumentationMetadata,
  buildCapabilityMatrix,
  getKnownCapabilityValues
} from '../src/openapi/projections.ts';
import {v1CapabilityManifest} from '../src/openapi/v1-capability-manifest.ts';
import {build, op} from './support/contract-builder.ts';
import {propertyTestSeed} from './support/property-test-seed.ts';

function registered(operationId: string) {
  const entry = v1CapabilityManifest.find((candidate) => candidate.operationId === operationId);
  if (!entry) throw new Error('Missing fixture ' + operationId);
  const result = build({[entry.path]: {get: op(operationId)}}, [entry]);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  const operation = result.registry.findByOperationId(operationId);
  if (!operation) throw new Error('Missing registered operation ' + operationId);
  return operation;
}

const rowByOperationId = (operationId: string) => {
  const row = buildCapabilityMatrix().find((candidate) => candidate.operationId === operationId);
  if (!row) {
    throw new Error(`missing matrix row: ${operationId}`);
  }
  return row;
};

describe('capability matrix projection', () => {
  it('projects each manifest entry exactly once', () => {
    const matrix = buildCapabilityMatrix();
    const operationKeys = matrix.map((row) => row.operationKey);

    expect(matrix).toHaveLength(v1CapabilityManifest.length);
    expect(new Set(operationKeys).size).toBe(matrix.length);
  });

  it('includes the v1 supported DOKS routes and metadata', () => {
    const createClusterRow = rowByOperationId('kubernetes_create_cluster');

    expect(createClusterRow).toEqual(
      expect.objectContaining({
        operationKey: 'POST /v2/kubernetes/clusters',
        capability: 'engine-backed',
        runtimeBehaviour: 'worker'
      })
    );
    expect(createClusterRow).not.toHaveProperty('unsupported');

    expect(rowByOperationId('kubernetes_list_options')).toEqual(
      expect.objectContaining({
        capability: 'stubbed',
        runtimeBehaviour: 'fixture'
      })
    );
  });

  it('includes follow-on unsupported product areas from ADR 0006', () => {
    expect(rowByOperationId('kubernetes_update_nodePool')).toEqual(
      expect.objectContaining({
        capability: 'unsupported',
        followOnPhase: 'node-pool scale operations',
        unsupported: {behaviour: 'not-implemented'}
      })
    );
    expect(rowByOperationId('droplets_list')).toEqual(
      expect.objectContaining({
        capability: 'unsupported',
        followOnPhase: 'Droplet slice',
        unsupported: {behaviour: 'not-implemented'}
      })
    );
    expect(rowByOperationId('spacesKey_list')).toEqual(
      expect.objectContaining({
        capability: 'unsupported',
        followOnPhase: 'Spaces access-key control plane',
        unsupported: {behaviour: 'not-implemented'}
      })
    );
  });

  it('keeps documentation metadata visible and labelled', () => {
    const docs = buildCapabilityDocumentationMetadata();

    expect(Object.keys(docs.legend).toSorted()).toEqual([...getKnownCapabilityValues()].toSorted());
    expect(docs.rows.every((row) => row.exposeInDocs)).toBe(true);
    expect(docs.rows).toHaveLength(25);
  });

  it('produces byte-identical JSON for any manifest ordering', () => {
    const expectedJson = JSON.stringify(buildCapabilityMatrix(v1CapabilityManifest));
    const manifestEntries = [...v1CapabilityManifest];

    fc.assert(
      fc.property(fc.shuffledSubarray(manifestEntries, {minLength: manifestEntries.length}), (entries) => {
        expect(JSON.stringify(buildCapabilityMatrix(entries))).toBe(expectedJson);
      }),
      {seed: propertyTestSeed}
    );
  });
});

describe('unsupported operation projection', () => {
  it('maps a classified unsupported operation to a DigitalOcean-shaped 501 envelope', () => {
    const response = toUnsupportedOperationResponse(registered('droplets_list'), 'req-123');

    expect(response).toEqual({
      status: 501,
      json: {
        id: 'not_implemented',
        message: 'GET /v2/droplets is not implemented by DigitalPuddle v1.',
        request_id: 'req-123'
      }
    });
  });

  it('rejects supported operations when creating unsupported responses', () => {
    const supportedEntry = registered('account_get');
    expect(() => toUnsupportedOperationResponse(supportedEntry)).toThrow(
      'operation is not classified as unsupported: GET /v2/account'
    );
  });
});
