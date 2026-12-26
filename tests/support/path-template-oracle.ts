/** @file Independent regex matcher ranked by lexicographic literal masks. */
import type {Route} from './path-template-generators.ts';

function compareMasks(a: {mask: string}, b: {mask: string}) {
  if (a.mask === b.mask) return 0;
  return a.mask > b.mask ? -1 : 1;
}

export function oracle(rows: Route[], request: readonly string[], method: string) {
  const matches = rows.flatMap((row, templateIndex) => {
    const pattern = row.parts.map((part) => (part === '{}' ? '[^/]+' : part)).join('/');
    const mask = row.parts.map((part) => (part === '{}' ? '0' : '1')).join('');
    return new RegExp('^' + pattern + '$').test(request.join('/')) ? [{templateIndex, mask, row}] : [];
  });
  const best = matches.toSorted(compareMasks)[0];
  const result:
    | {kind: 'not-found'; templateIndex?: never}
    | {kind: 'operation' | 'method-not-allowed'; templateIndex: number} = best
    ? {kind: best.row.methods.includes(method) ? 'operation' : 'method-not-allowed', templateIndex: best.templateIndex}
    : {kind: 'not-found'};
  return {result, count: matches.length, concrete: best !== undefined && !best.mask.includes('0')};
}
