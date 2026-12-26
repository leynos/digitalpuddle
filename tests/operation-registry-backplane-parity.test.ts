/** @file Pin divergences between registry selection and backplane routing.
 *
 * Compares generated concrete requests against `openapi-backend` and requires
 * each difference to match the reviewed divergence fixture and support
 * allow-list. The registry oracle and corpus helpers live in sibling support
 * modules so this test exercises both routing implementations.
 */
import {expect, it} from 'bun:test';
import {OpenAPIRouter, type Operation} from 'openapi-backend';
import {z} from 'zod';
import {httpMethodSchema} from '../src/openapi/capabilities.ts';
import {loadDigitalOceanOperationRegistry} from '../src/openapi/digitalocean-operation-registry.ts';
import type {OperationRegistry, RequestResolution} from '../src/openapi/operation-registry.ts';
import {
  compareSpecificity,
  parsePathTemplate,
  splitRequestPath,
  templateMatches
} from '../src/openapi/path-template.ts';
import {readPinnedContract} from '../src/openapi/pinned-contract-file.ts';
import fixtureData from './fixtures/openapi-backend-divergences.json' with {type: 'json'};
import {backplaneCorpus} from './support/backplane-corpus.ts';

const requestFields = {method: httpMethodSchema, path: z.string()};
const divergence = z.object({
  ...requestFields,
  kind: z.enum(['method-fallthrough', 'literal-length-precedence']),
  registry: z.string(),
  backend: z.string()
});
const exception = z.object({...requestFields, rationale: z.string().trim().min(1)});
const fixture = z
  .object({
    pin: z.string(),
    corpusSize: z.number().int().nonnegative(),
    divergences: z.array(divergence),
    allowListed: z.array(exception)
  })
  .parse(fixtureData);

// Preserve every field for the real router, including path-level parameters.
const documentSchema = z.looseObject({
  openapi: z.string(),
  info: z.looseObject({title: z.string(), version: z.string()}),
  paths: z.record(z.string(), z.looseObject({}))
});

class CachedRouter extends OpenAPIRouter {
  private operations?: Operation[];
  override getOperations() {
    this.operations ??= super.getOperations();
    return this.operations;
  }
}
type RequestCase = ReturnType<typeof backplaneCorpus>[number];
function backendFailure(error: Error) {
  if (error.message.startsWith('404-notFound:')) return '404';
  if (error.message.startsWith('405-methodNotAllowed:')) return '405';
  throw error;
}

function backendResult(router: CachedRouter, request: RequestCase) {
  try {
    const operation = router.matchOperation({...request, headers: {}}, true);
    if (!operation.operationId) throw new Error('Backend returned an unnamed operation');
    return operation.operationId;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return backendFailure(error);
  }
}

function matchingSegments(path: string, parts: readonly string[]) {
  const parsed = parsePathTemplate(path);
  if ('code' in parsed || !templateMatches(parsed.segments, parts))
    throw new Error('Expected matching template ' + path);
  return parsed.segments;
}

function verifyPrecedence(request: RequestCase, path: string, alternativePath: string) {
  const parts = splitRequestPath(request.path);
  const winner = matchingSegments(path, parts);
  const alternative = matchingSegments(alternativePath, parts);
  if (compareSpecificity(winner, alternative) !== -1)
    throw new Error('Unexpected competing templates for ' + request.path);
}

const literalLength = (template: string) => template.replaceAll(/\{[^}]+\}/g, '').length;
function classify(registry: OperationRegistry, request: RequestCase, result: RequestResolution, backend: string) {
  const other = registry.findByOperationId(backend);
  if (other?.method === request.method && result.kind !== 'not-found') {
    const path = result.kind === 'operation' ? result.operation.pathTemplate : result.pathTemplate;
    verifyPrecedence(request, path, other.pathTemplate);
    if (result.kind === 'method-not-allowed') return 'method-fallthrough';
    if (literalLength(other.pathTemplate) > literalLength(result.operation.pathTemplate))
      return 'literal-length-precedence';
  }
  throw new Error('Unclassified disagreement ' + JSON.stringify({request, result, backend}));
}
function compare(registry: OperationRegistry, router: CachedRouter, request: RequestCase) {
  const result = registry.resolveRequest(request.method, request.path);
  const backend = backendResult(router, request);
  const failure = result.kind === 'not-found' ? '404' : '405';
  const selected = result.kind === 'operation' ? result.operation.operationId : failure;
  if (selected === backend) return [];
  const kind = classify(registry, request, result, backend);
  // A 405 has no operation ID but its winning path may serve supported methods.
  const pathTemplate = result.kind === 'method-not-allowed' ? result.pathTemplate : undefined;
  return [{difference: {...request, kind, registry: selected, backend}, pathTemplate}];
}
it('uses the same backplane module as Simulacrum', () => {
  const simulator = import.meta.resolve('@simulacrum/foundation-simulator');
  expect(import.meta.resolve('openapi-backend', simulator)).toBe(import.meta.resolve('openapi-backend'));
});

it('pins every routing divergence and requires review for supported operations', () => {
  const start = performance.now();
  const registry = loadDigitalOceanOperationRegistry();
  const {document} = readPinnedContract();
  const router = new CachedRouter({definition: documentSchema.parse(document)});
  const corpus = backplaneCorpus(registry);
  const comparisons = corpus.flatMap((request) => compare(registry, router, request));
  const divergences = comparisons.map((row) => row.difference);
  const supported = comparisons.flatMap(({difference, pathTemplate}) => {
    const touchesSupported = registry.operations.some(
      (op) =>
        op.classification.capability !== 'unsupported' &&
        (op.pathTemplate === pathTemplate ||
          op.operationId === difference.registry ||
          op.operationId === difference.backend)
    );
    return touchesSupported ? [difference] : [];
  });
  console.info({
    durationMs: performance.now() - start,
    requests: corpus.length,
    disagreements: divergences.length,
    supported
  });
  expect({pin: registry.identity.upstreamCommit, corpusSize: corpus.length, divergences}).toEqual({
    pin: fixture.pin,
    corpusSize: fixture.corpusSize,
    divergences: fixture.divergences
  });
  const kinds = new Set(divergences.map((row) => row.kind));
  expect(kinds).toEqual(new Set(['method-fallthrough', 'literal-length-precedence']));
  expect(supported.map(({method, path}) => ({method, path}))).toEqual(
    fixture.allowListed.map(({method, path}) => ({method, path}))
  );
}, 30_000);
