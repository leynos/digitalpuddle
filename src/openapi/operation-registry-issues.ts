/** @file Define stable diagnostics for invalid contracts and overlays.
 *
 * Exports the issue union, deterministic sorter, and build error used by the
 * contract decoder and registry builder. Keeping diagnostics here lets both
 * siblings report the same codes and ordering without coupling their logic.
 */
export type OperationRegistryIssue =
  | {readonly code: 'empty-path-segment' | 'partial-segment-parameter'; readonly template: string}
  | {readonly code: 'path-template-collision'; readonly templates: readonly string[]}
  | {readonly code: 'duplicate-operation-id'; readonly operationId: string; readonly operationKeys: readonly string[]}
  | {readonly code: 'unsupported-http-method'; readonly template: string; readonly method: string}
  | {readonly code: 'contract-document-invalid'; readonly path: readonly (string | number)[]; readonly message: string}
  | {readonly code: 'manifest-entry-not-in-contract'; readonly operationId: string; readonly operationKey: string}
  | {
      readonly code: 'manifest-entry-mismatch';
      readonly operationId: string;
      readonly expected: string;
      readonly actual: string;
    }
  | {readonly code: 'duplicate-manifest-entry'; readonly operationId: string};
export function sortIssues(issues: readonly OperationRegistryIssue[]): readonly OperationRegistryIssue[] {
  return issues.toSorted((a, b) => {
    const left = JSON.stringify(a);
    const right = JSON.stringify(b);
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });
}

export class OperationRegistryBuildError extends Error {
  constructor(
    readonly issues: readonly OperationRegistryIssue[],
    options?: ErrorOptions
  ) {
    super(
      issues.length > 0
        ? 'Operation registry build failed: ' + JSON.stringify(issues)
        : 'Operation registry load failed',
      options
    );
    this.name = 'OperationRegistryBuildError';
  }
}
