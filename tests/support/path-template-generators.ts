/** @file Generate related templates and requests for resolver properties.
 *
 * Exports fast-check arbitraries for shared-depth paths, distinct skeletons,
 * methods, and requests. The path-template tests compare production decisions
 * with the independent oracle in `path-template-oracle.ts`.
 */
import fc from 'fast-check';

const method = fc.constantFrom('GET', 'POST', 'DELETE', 'PATCH', 'PUT');
const segment = fc.constantFrom('a', 'b', 'default', '{}', '{}');
const fixed = (n: number) => ({minLength: n, maxLength: n});

function routesAtDepth(n: number) {
  const item = fc.record({
    parts: fc.array(segment, fixed(n)),
    methods: fc.uniqueArray(method, {minLength: 1, maxLength: 3})
  });
  return fc.uniqueArray(item, {minLength: 2, maxLength: 8, selector: (row) => row.parts.join('/')});
}

export type Route = {parts: string[]; methods: string[]};

function requests(rows: Route[]) {
  const hit = fc.constantFrom(...rows).chain(({parts}) =>
    fc.tuple(
      ...parts.map((part, i) => {
        const siblings = rows.flatMap((row) => {
          const value = row.parts[i];
          if (value === undefined) throw new Error('Generated routes must share one depth');
          return value === '{}' ? [] : [value];
        });
        return part === '{}' ? fc.constantFrom('x1', ...siblings) : fc.constant(part);
      })
    )
  );
  return fc.oneof({weight: 4, arbitrary: hit}, {weight: 1, arbitrary: fc.constant(['zz'])});
}

export const pathCases = fc
  .integer({min: 2, max: 5})
  .chain(routesAtDepth)
  .chain((rows) =>
    fc.record({
      rows: fc.constant(rows),
      shuffled: fc.shuffledSubarray(rows, {minLength: rows.length}),
      request: requests(rows),
      method
    })
  );
