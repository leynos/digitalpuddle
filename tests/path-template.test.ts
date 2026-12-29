/** @file Check path parsing against an independent precedence oracle.
 *
 * Exercises segment matching, literal-first specificity, method selection,
 * misses, and deterministic outcomes over generated templates. The oracle and
 * generators are separate support modules so expected results do not reuse
 * the production resolver logic.
 */
import {afterAll, describe, expect, it} from 'bun:test';
import fc from 'fast-check';
import {
  compareSpecificity,
  extractPathParameters,
  parsePathTemplate,
  resolveSegments,
  selectMostSpecific,
  splitRequestPath,
  templateMatches
} from '../src/openapi/path-template.ts';
import {pathCases, type Route} from './support/path-template-generators.ts';
import {oracle} from './support/path-template-oracle.ts';
import {propertyTestSeed} from './support/property-test-seed.ts';

function parse(path: string) {
  const parsed = parsePathTemplate(path);
  if ('code' in parsed) throw new Error(parsed.code);
  return parsed;
}
function segments(row: Route) {
  return parse('/' + row.parts.map((p, i) => (p === '{}' ? '{p' + i + '}' : p)).join('/')).segments;
}
const counts = {cases: 0, multiple: 0, denied: 0, miss: 0, concrete: 0};
const runs = 1000;
function recordCoverage(expected: ReturnType<typeof oracle>) {
  counts.cases++;
  if (expected.count > 1) {
    counts.multiple++;
    if (expected.concrete) counts.concrete++;
  }
  if (expected.result.kind === 'method-not-allowed') counts.denied++;
  if (expected.result.kind === 'not-found') counts.miss++;
}

describe('path precedence', () => {
  for (const [path, code] of [
    ['/v2//x', 'empty-path-segment'],
    ['/a/', 'empty-path-segment'],
    ['/x/{id}.json', 'partial-segment-parameter'],
    ['/{}', 'partial-segment-parameter'],
    ['/{x', 'partial-segment-parameter']
  ] as const) {
    it('rejects ' + path, () => expect(parsePathTemplate(path)).toEqual({template: path, code}));
  }
  it('preserves raw values and interior slashes', () => {
    const parsed = parse('/v2/{__proto__}/{key}');
    expect(parsed.skeleton).toBe('/v2/{}/{}');
    expect(extractPathParameters(parsed, splitRequestPath('/v2/x/a%2Fb///'))).toEqual({
      ['__proto__']: 'x',
      key: 'a%2Fb'
    });
    expect(templateMatches(parsed.segments, splitRequestPath('/v2//x'))).toBe(false);
    expect(splitRequestPath('/')).toEqual([]);
  });
  for (const [literal, parameter] of [
    ['projects/default', 'projects/{project_id}'],
    ['droplets/autoscale', 'droplets/{droplet_id}']
  ] as const) {
    it('selects ' + literal + ' before checking methods', () => {
      const specific = parse('/v2/' + literal).segments;
      const generic = parse('/v2/' + parameter).segments;
      const templates = [generic, specific];
      expect(selectMostSpecific(templates)).toBe(1);
      expect(compareSpecificity(specific, generic)).toBe(-1);
      for (const method of ['DELETE', 'get', 'HEAD'])
        expect(resolveSegments(templates, [['DELETE'], ['GET']], splitRequestPath('/v2/' + literal), method)).toEqual({
          kind: 'method-not-allowed',
          templateIndex: 1
        });
    });
  }
  // Allow for shared runners while keeping all 1,000 cases and both orders.
  it('agrees with the regex oracle before and after permutation and slash normalization', () => {
    fc.assert(
      fc.property(pathCases, ({rows, shuffled, request, method}) => {
        const expected = oracle(rows, request, method);
        recordCoverage(expected);
        for (const order of [rows, shuffled]) {
          const templates = order.map((row) => segments(row));
          const methods = order.map((row) => row.methods);
          const result = order === rows ? expected.result : oracle(order, request, method).result;
          const candidates = templates.filter((t) => templateMatches(t, request));
          expect(candidates.length).toBe(expected.count);
          if (result.templateIndex !== undefined)
            expect(candidates[selectMostSpecific(candidates)]).toBe(templates[result.templateIndex]);
          for (const suffix of ['', '/', '///']) {
            const parts = splitRequestPath('/' + request.join('/') + suffix);
            expect(resolveSegments(templates, methods, parts, method)).toEqual(result);
          }
        }
      }),
      {seed: propertyTestSeed, numRuns: runs}
    );
  }, 30_000);
  afterAll(() => {
    // Bun runs this hook even when a name filter excludes the property.
    if (counts.cases === 0) return;
    expect(counts.cases).toBe(runs);
    expect(counts.multiple).toBeGreaterThanOrEqual(runs * 0.15);
    expect(counts.denied).toBeGreaterThanOrEqual(runs * 0.1);
    expect(counts.miss).toBeGreaterThanOrEqual(runs * 0.1);
    expect(counts.concrete).toBeGreaterThanOrEqual(runs * 0.05);
  });
});
