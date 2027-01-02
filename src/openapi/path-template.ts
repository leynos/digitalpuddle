/** @file Parse and resolve OpenAPI path templates.
 *
 * Exports template parsing, segment matching, specificity comparison, and
 * path-item-first request resolution. Literal segments take precedence over
 * parameters at the first differing position. The operation registry uses
 * these pure functions to select a path before checking its method.
 */
export interface PathSegment {
  readonly isParameter: boolean;
  readonly literal: string; // '' for parameters
}
export interface ParsedTemplate {
  readonly template: string;
  readonly segments: readonly PathSegment[];
  readonly parameterNames: readonly string[]; // in segment order
  readonly skeleton: string; // e.g. '/v2/projects/{}'
}
export type PathTemplateIssue = {
  readonly code: 'empty-path-segment' | 'partial-segment-parameter';
  readonly template: string;
};
export type SegmentResolution =
  | {readonly kind: 'not-found'}
  | {readonly kind: 'operation'; readonly templateIndex: number}
  | {readonly kind: 'method-not-allowed'; readonly templateIndex: number};

export function templateSkeleton(segments: readonly PathSegment[]): string {
  return '/' + segments.map((s) => (s.isParameter ? '{}' : s.literal)).join('/');
}

function parseSegment(part: string): Pick<PathTemplateIssue, 'code'> | {name: string | undefined; value: PathSegment} {
  if (!part) return {code: 'empty-path-segment'};
  const name = /^\{([^{}]+)\}$/.exec(part)?.[1];
  if (name !== undefined) return {name, value: {isParameter: true, literal: ''}};
  if (/[{}]/.test(part)) return {code: 'partial-segment-parameter'};
  return {name, value: {isParameter: false, literal: part}};
}

export function parsePathTemplate(template: string): ParsedTemplate | PathTemplateIssue {
  const segments: PathSegment[] = [];
  const parameterNames: string[] = [];
  if (!template.startsWith('/')) return {code: 'empty-path-segment', template};
  for (const part of template === '/' ? [] : template.slice(1).split('/')) {
    const segment = parseSegment(part);
    if ('code' in segment) return {...segment, template};
    if (segment.name !== undefined) parameterNames.push(segment.name);
    segments.push(Object.freeze(segment.value));
  }
  return Object.freeze({
    template,
    segments: Object.freeze(segments),
    parameterNames: Object.freeze(parameterNames),
    skeleton: templateSkeleton(segments)
  });
}

export function splitRequestPath(path: string): readonly string[] {
  const parts = path.split('/');
  if (parts[0] === '') parts.shift();
  while (parts.at(-1) === '') parts.pop();
  return parts;
}

// These four proof targets use dense sequences. Loop bounds and equal depths
// justify indexed access. The resolver receives aligned template and method
// arrays and only compares templates that match the same request.
export function templateMatches(segments: readonly PathSegment[], request: readonly string[]): boolean {
  //@ verify
  //@ ensures \result <==> Matches(segments, request)
  if (segments.length !== request.length) return false;
  let i = 0;
  while (i < segments.length) {
    //@ invariant 0 <= i && i <= segments.length
    //@ invariant forall(k: nat, k < i ==> Accepts(segments[k], request[k]))
    //@ decreases segments.length - i
    if (segments[i]!.isParameter) {
      if (request[i] === '') return false;
    } else if (segments[i]!.literal !== request[i]) return false;
    i = i + 1;
  }
  return true;
}

/** Compare equal-depth paths, ranking the first literal ahead of a parameter. */
export function compareSpecificity(a: readonly PathSegment[], b: readonly PathSegment[]): -1 | 0 | 1 {
  //@ verify
  //@ requires a.length === b.length
  //@ ensures allLiteral(a) && !allLiteral(b) ==> \result === -1
  //@ ensures (\result === -1) <==> morePrecise(a, b)
  //@ ensures (\result === 1) <==> morePrecise(b, a)
  //@ ensures -1 <= \result && \result <= 1
  //@ ensures \result === 0 ==> EqualKinds(a, b)
  let i = 0;
  while (i < a.length) {
    //@ invariant 0 <= i && i <= a.length
    //@ invariant forall(k: nat, k < i ==> a[k].isParameter === b[k].isParameter)
    //@ decreases a.length - i
    if (a[i]!.isParameter !== b[i]!.isParameter) {
      if (a[i]!.isParameter) return 1;
      return -1;
    }
    i = i + 1;
  }
  return 0;
}

/** Return the winning index among non-empty, equal-depth candidates. */
export function selectMostSpecific(candidates: readonly (readonly PathSegment[])[]): number {
  //@ verify
  //@ requires candidates.length > 0
  //@ requires DistinctKinds(candidates)
  //@ ensures Winner(candidates, candidates.length, \result)
  //@ ensures forall(k: nat, k < candidates.length && allLiteral(candidates[k]) ==> \result === k)
  let best = 0;
  let i = 1;
  while (i < candidates.length) {
    //@ invariant 1 <= i && i <= candidates.length
    //@ invariant Winner(candidates, i, best)
    //@ decreases candidates.length - i
    if (compareSpecificity(candidates[i]!, candidates[best]!) === -1) best = i;
    i = i + 1;
  }
  return best;
}

export function resolveSegments(
  templates: readonly (readonly PathSegment[])[],
  methodSets: readonly (readonly string[])[],
  request: readonly string[],
  method: string
): SegmentResolution {
  //@ verify
  //@ requires templates.length === methodSets.length
  //@ requires DistinctPaths(templates)
  //@ ensures Decision(templates, methodSets, request, method, \result)
  // Select the path before checking its methods to prevent fallback on a 405.
  let best = -1;
  let i = 0;
  while (i < templates.length) {
    //@ invariant 0 <= i && i <= templates.length
    //@ invariant BestMatch(templates, request, i, best)
    //@ decreases templates.length - i
    if (
      templateMatches(templates[i]!, request) &&
      (best === -1 || compareSpecificity(templates[i]!, templates[best]!) === -1)
    )
      best = i;
    i = i + 1;
  }
  if (best === -1) return {kind: 'not-found'};
  let j = 0;
  while (j < methodSets[best]!.length) {
    //@ invariant 0 <= j && j <= methodSets[best].length
    //@ invariant forall(k: nat, k < j ==> methodSets[best][k] !== method)
    //@ decreases methodSets[best].length - j
    if (methodSets[best]![j] === method) return {kind: 'operation', templateIndex: best};
    j = j + 1;
  }
  return {kind: 'method-not-allowed', templateIndex: best};
}

export function extractPathParameters(
  template: ParsedTemplate,
  request: readonly string[]
): Readonly<Record<string, string>> {
  const entries: [string, string][] = [];
  for (const [i, segment] of template.segments.entries()) {
    if (!segment.isParameter) continue;
    const name = template.parameterNames[entries.length];
    const value = request[i];
    if (name === undefined || value === undefined) throw new Error('Expected a matching request and named parameter');
    entries.push([name, value]);
  }
  return Object.freeze(Object.fromEntries(entries));
}
