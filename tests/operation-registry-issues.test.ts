/** @file Check registry boundary validation and deterministic diagnostics.
 *
 * Exercises malformed documents, manifest mismatches, and path collisions
 * using compact synthetic fixtures. The contract builder in `support` keeps
 * these cases independent of the pinned artefact and makes each issue code
 * directly testable.
 */
import {expect, it} from 'bun:test';
import fc from 'fast-check';
import {parseContractDocument} from '../src/openapi/contract-document.ts';
import {build, manifestEntry, op, paths, project} from './support/contract-builder.ts';
import {propertyTestSeed} from './support/property-test-seed.ts';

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
