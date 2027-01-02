/** @file Check registry queries, ordering, and concrete resolution.
 *
 * Covers ID and method/template lookup, capability lists, and path-item-first
 * request decisions, including generated permutation and path cases. Synthetic
 * fixtures also exercise malformed contracts, collisions and manifest errors.
 */
import {expect, it} from 'bun:test';
import fc from 'fast-check';
import {parseContractDocument} from '../src/openapi/contract-document.ts';
import {build, manifestEntry, op, paths, project, registryFor} from './support/contract-builder.ts';
import {propertyTestSeed} from './support/property-test-seed.ts';

it('joins the exact manifest entry and accepts renamed lookup parameters', () => {
  const registry = registryFor();
  const operation = registry.findByOperationId('projects_get');
  if (!operation) throw new Error('Expected the classified project operation');
  expect(operation.pathTemplate).toBe(project);
  expect(registry.findByMethodAndTemplate('GET', '/v2/projects/{id}')).toBe(operation);
  expect(registry.listByCapability('scriptable')).toEqual([operation]);
  expect(operation.classification.source).toBe('manifest');
  expect(registry.resolveRequest('GET', '/v2/projects/a%2Fb/')).toEqual({
    kind: 'operation',
    operation: operation,
    pathParameters: {project_id: 'a%2Fb'}
  });
  expect(registry.findByMethodAndTemplate('GET', '/v2//projects')).toBeUndefined();
  expect(registry.excludedOperations).toEqual(['GET /v1/models']);
  expect(registry.findByOperationId('models')).toBeUndefined();
  for (const path of ['/v1/models', '/v2/no-such-thing', 'v2/projects/default', '/v2/projects//x'])
    expect(registry.resolveRequest('GET', path)).toEqual({kind: 'not-found'});
});
it('locks the method decision to the winning path', () => {
  const registry = registryFor();
  const pathTemplate = '/v2/projects/default';
  const resolution = registry.resolveRequest('GET', pathTemplate);
  if (resolution.kind !== 'operation') throw new Error('Expected the literal project route');
  expect(resolution.operation.operationId).toBe('projects_get_default');
  expect(resolution.pathParameters).toEqual({});
  expect(resolution.operation.classification).toMatchObject({
    source: 'default',
    capability: 'unsupported',
    productArea: 'Projects'
  });
  for (const method of ['DELETE', 'get', 'HEAD'])
    expect(registry.resolveRequest(method, pathTemplate)).toEqual({
      kind: 'method-not-allowed',
      pathTemplate,
      allow: ['GET', 'PATCH', 'PUT']
    });
  for (const value of [
    registry,
    registry.identity,
    registry.operations,
    resolution.operation,
    resolution.operation.classification,
    resolution.operation.classification.runtime,
    registry.listByCapability('unsupported')
  ])
    expect(Object.isFrozen(value)).toBe(true);
});
const shuffle = <T>(items: T[]) => fc.shuffledSubarray(items, {minLength: items.length});
it('lists operations deterministically under path and method permutations', () => {
  const permuted = shuffle(Object.entries(paths)).chain((entries) =>
    fc.tuple(
      ...entries.map(([key, item]) =>
        shuffle(Object.entries(item)).map((methods) => [key, Object.fromEntries(methods)] as const)
      )
    )
  );
  const reference = registryFor();
  fc.assert(
    fc.property(permuted, (entries) => {
      const registry = registryFor(Object.fromEntries(entries));
      expect(registry.operations).toEqual(reference.operations);
      expect(registry.listByCapability('unsupported')).toEqual(reference.listByCapability('unsupported'));
    }),
    {seed: propertyTestSeed}
  );
});

it('requires the /v2/ prefix specified by D3', () => {
  const registry = registryFor({
    ...paths,
    '/v2': {get: {operationId: 'root'}},
    '/v20/items': {get: {operationId: 'other'}}
  });
  expect(registry.excludedOperations).toEqual(['GET /v1/models', 'GET /v2', 'GET /v20/items']);
  expect(registry.resolveRequest('GET', '/v2')).toEqual({kind: 'not-found'});
});

it('rejects malformed operations with a structured location and ignores extensions', () => {
  const result = parseContractDocument({paths: {[project]: {get: {operationId: 42}}}});
  if (result.ok) throw new Error('Expected a boundary issue');
  expect(result.issues[0]).toMatchObject({
    code: 'contract-document-invalid',
    path: ['paths', project, 'get', 'operationId']
  });
  const extended = parseContractDocument({
    paths: {'x-meta': true, 'x-custom': {get: op('ignored')}, [project]: {get: op('valid'), 'x-test': true}}
  });
  if (!extended.ok) throw new Error('Expected extension values to be ignored');
  expect(Object.keys(extended.contract.paths)).toEqual([project]);
});
for (const [code, input, entries] of [
  ['empty-path-segment', {'/v2//a': {get: op('test')}}, []],
  ['partial-segment-parameter', {'/v2/{id}.json': {get: op('test')}}, []],
  ['duplicate-operation-id', {[project]: {get: op('test'), put: op('test')}}, []],
  ['unsupported-http-method', {[project]: {head: op('test')}}, []],
  ['manifest-entry-not-in-contract', paths, [{...manifestEntry, operationId: 'absent'}]],
  ['manifest-entry-mismatch', paths, [{...manifestEntry, path: '/v2/projects/{id}'}]],
  ['duplicate-manifest-entry', paths, [manifestEntry, manifestEntry]]
] as const) {
  it('reports ' + code, () => {
    const result = build(input, entries);
    if (result.ok) throw new Error('Expected ' + code);
    expect(result.issues.map((issue) => issue.code)).toContain(code);
  });
}
it('names both conflicting templates independently of insertion order', () => {
  const parameterNames = fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), {minLength: 2, maxLength: 2});
  fc.assert(
    fc.property(parameterNames, (names) => {
      const templates = names.map((name) => '/v2/a/{' + name + '}');
      const result = build(Object.fromEntries(templates.map((path) => [path, {get: op(path)}])));
      if (result.ok) throw new Error('Expected a collision');
      expect(result.issues).toEqual([{code: 'path-template-collision', templates: templates.toSorted()}]);
    }),
    {seed: propertyTestSeed}
  );
});
