/** @file Generate concrete paths that expose backplane precedence differences.
 *
 * Builds compatible template pairs with literal and parameter siblings at
 * each segment position, then varies request paths and methods. The parity
 * test feeds this corpus to both the registry and the backplane router.
 */
import {httpMethodValues} from '../../src/openapi/capabilities.ts';
import type {OperationRegistry} from '../../src/openapi/operation-registry.ts';

function compatible(left: string[], right: string[], depth: number) {
  return left
    .slice(0, depth)
    .every((part, i) => part === right[i] || part.startsWith('{') || right[i]?.startsWith('{'));
}

function siblingLiterals(templates: string[][], template: string[], depth: number) {
  const values = new Set<string>();
  for (const sibling of templates) {
    const value = sibling[depth];
    if (!value || value.startsWith('{')) continue;
    if (compatible(template, sibling, depth)) values.add(value);
  }
  return values;
}

export function backplaneCorpus(registry: OperationRegistry) {
  const templates = [...new Set(registry.operations.map((op) => op.pathTemplate))].map((path) => path.split('/'));
  const paths = new Set<string>();
  for (const template of templates) {
    const parts = template.map((part) => (part.startsWith('{') ? 'x1' : part));
    paths.add(parts.join('/'));
    for (const [depth, part] of template.entries()) {
      if (!part.startsWith('{')) continue;
      for (const value of siblingLiterals(templates, template, depth)) {
        paths.add(parts.with(depth, value).join('/'));
      }
    }
  }
  return [...paths].toSorted().flatMap((path) => httpMethodValues.map((method) => ({path, method})));
}
