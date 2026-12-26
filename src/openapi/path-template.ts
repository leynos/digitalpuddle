/** @file Pure path-template parsing and path-item selection. */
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

export function parsePathTemplate(template: string): ParsedTemplate | PathTemplateIssue {
  const segments: PathSegment[] = [];
  const parameterNames: string[] = [];
  if (!template.startsWith('/')) return {code: 'empty-path-segment', template};
  for (const part of template === '/' ? [] : template.slice(1).split('/')) {
    if (!part) return {code: 'empty-path-segment', template};
    const name = /^\{([^{}]+)\}$/.exec(part)?.[1];
    if (name !== undefined) parameterNames.push(name);
    else if (/[{}]/.test(part)) return {code: 'partial-segment-parameter', template};
    segments.push(Object.freeze({isParameter: name !== undefined, literal: name === undefined ? part : ''}));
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
  if (segments.length !== request.length) return false;
  let i = 0;
  while (i < segments.length) {
    if (segments[i]!.isParameter) {
      if (request[i] === '') return false;
    } else if (segments[i]!.literal !== request[i]) return false;
    i = i + 1;
  }
  return true;
}

/** Compare equal-depth paths, ranking the first literal ahead of a parameter. */
export function compareSpecificity(a: readonly PathSegment[], b: readonly PathSegment[]): -1 | 0 | 1 {
  let i = 0;
  while (i < a.length) {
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
  let best = 0;
  let i = 1;
  while (i < candidates.length) {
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
  // Select the path before checking its methods to prevent fallback on a 405.
  let best = -1;
  let i = 0;
  while (i < templates.length) {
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
