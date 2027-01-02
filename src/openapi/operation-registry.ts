/** @file Build an immutable, transport-independent registry of operations.
 *
 * Reconciles parsed OpenAPI operations with capability classifications,
 * rejects inconsistent or colliding inputs, and provides deterministic
 * queries by ID, method/template shape, capability, and concrete request.
 * `buildOperationRegistry` is the main entry point. The decoder supplies
 * validated operations, while the manifest module supplies classifications;
 * this module owns registry invariants and path resolution.
 */
import {
  capabilityValues,
  createOperationKey,
  type Capability,
  type CapabilityManifestEntry,
  type HttpMethod
} from './capabilities.ts';
import {
  collectContractPaths,
  type ContractDocument,
  type ContractOperation,
  type ContractRoute
} from './contract-document.ts';
import {sortIssues, type OperationRegistryIssue} from './operation-registry-issues.ts';
import {extractPathParameters, parsePathTemplate, resolveSegments, splitRequestPath} from './path-template.ts';
import {unsupportedRuntime} from './v1-capability-manifest.ts';

export interface PinnedContractIdentity {
  readonly upstreamCommit: string;
  readonly contractSha256: string;
}
export interface OperationClassification {
  readonly capability: Capability;
  readonly releaseStage: string;
  readonly productArea: string;
  readonly exposeInDocs: boolean;
  readonly runtime: CapabilityManifestEntry['runtime'];
  readonly followOnPhase: string | undefined;
  readonly notes: string | undefined;
  readonly source: 'manifest' | 'default';
}
export interface RegisteredOperation extends ContractOperation {
  readonly classification: OperationClassification;
}
export type RequestResolution =
  | {
      readonly kind: 'operation';
      readonly operation: RegisteredOperation;
      readonly pathParameters: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: 'method-not-allowed';
      readonly pathTemplate: string;
      readonly allow: readonly HttpMethod[];
    }
  | {readonly kind: 'not-found'};
export interface OperationRegistry {
  readonly identity: PinnedContractIdentity;
  readonly operations: readonly RegisteredOperation[]; // sorted by operationKey, code-unit order
  readonly excludedOperations: readonly string[]; // operation keys outside /v2, sorted
  readonly findByOperationId: (operationId: string) => RegisteredOperation | undefined;
  readonly findByMethodAndTemplate: (method: HttpMethod, pathTemplate: string) => RegisteredOperation | undefined;
  readonly listByCapability: (capability: Capability) => readonly RegisteredOperation[];
  readonly resolveRequest: (method: string, requestPath: string) => RequestResolution; // path excludes query string
}
export type OperationRegistryBuildResult =
  | {readonly ok: true; readonly registry: OperationRegistry}
  | {readonly ok: false; readonly issues: readonly OperationRegistryIssue[]};
interface RegistryInput {
  readonly contract: ContractDocument;
  readonly classifications: readonly CapabilityManifestEntry[];
  readonly identity: PinnedContractIdentity;
  readonly defaultReleaseStage: string;
}

function overlayFor(
  metadata: ContractOperation[],
  entries: RegistryInput['classifications'],
  issues: OperationRegistryIssue[]
) {
  const pinned = new Map(metadata.map((op) => [op.operationId, op]));
  const overlay = new Map<string, CapabilityManifestEntry>();
  for (const entry of entries) {
    const {operationId, method, path} = entry;
    const operation = pinned.get(operationId);
    const operationKey = method + ' ' + path;
    if (overlay.has(operationId)) issues.push({code: 'duplicate-manifest-entry', operationId});
    overlay.set(operationId, entry);
    if (!operation) issues.push({code: 'manifest-entry-not-in-contract', operationId, operationKey});
    else if (operation.method !== method || operation.pathTemplate !== path) {
      issues.push({
        code: 'manifest-entry-mismatch',
        operationId,
        expected: operation.operationKey,
        actual: operationKey
      });
    }
  }
  return overlay;
}
function classify(
  op: ContractOperation,
  entry: CapabilityManifestEntry | undefined,
  stage: string
): OperationClassification {
  const classification = entry ?? {
    capability: 'unsupported' as const,
    releaseStage: stage,
    productArea: op.tag ?? 'Untagged',
    exposeInDocs: true,
    runtime: unsupportedRuntime
  };
  return Object.freeze({
    capability: classification.capability,
    releaseStage: classification.releaseStage,
    productArea: classification.productArea,
    exposeInDocs: classification.exposeInDocs,
    runtime: Object.freeze({...classification.runtime}),
    followOnPhase: entry?.followOnPhase,
    notes: entry?.notes,
    source: entry ? 'manifest' : 'default'
  });
}
function groupByDepth(routes: Map<string, ContractRoute>) {
  const buckets = new Map<number, ContractRoute[]>();
  for (const route of routes.values()) {
    if (route.methods.length === 0) continue;
    const depth = route.parsed.segments.length;
    const rows = buckets.get(depth) ?? [];
    rows.push(route);
    buckets.set(depth, rows);
  }
  return buckets;
}

function makeResolver(routes: Map<string, ContractRoute>, byKey: Map<string, RegisteredOperation>) {
  const buckets = groupByDepth(routes);
  return (method: string, path: string): RequestResolution => {
    if (!path.startsWith('/v2/')) return {kind: 'not-found'};
    const request = splitRequestPath(path);
    const rows = buckets.get(request.length) ?? [];
    const result = resolveSegments(
      rows.map((row) => row.parsed.segments),
      rows.map((row) => row.methods),
      request,
      method
    );
    if (result.kind === 'not-found') return result;
    const row = rows[result.templateIndex];
    if (!row) throw new Error('Resolver returned an invalid index');
    if (result.kind === 'method-not-allowed')
      return {kind: result.kind, pathTemplate: row.parsed.template, allow: Object.freeze(row.methods.toSorted())};
    const operation = byKey.get(createOperationKey(method, row.parsed.template));
    if (!operation) throw new Error('Resolved operation missing from registry');
    return {kind: 'operation', operation, pathParameters: extractPathParameters(row.parsed, request)};
  };
}

export function buildOperationRegistry(input: RegistryInput): OperationRegistryBuildResult {
  const issues: OperationRegistryIssue[] = [];
  const {routes, metadata, excluded} = collectContractPaths(input.contract, issues);
  const overlay = overlayFor(metadata, input.classifications, issues);
  if (issues.length > 0) return {ok: false, issues: sortIssues(issues)};
  const operations = Object.freeze(
    metadata
      .toSorted((a, b) => (a.operationKey < b.operationKey ? -1 : Number(a.operationKey > b.operationKey)))
      .map((op) =>
        Object.freeze({...op, classification: classify(op, overlay.get(op.operationId), input.defaultReleaseStage)})
      )
  );
  const byId = new Map(operations.map((op) => [op.operationId, op]));
  const byKey = new Map(operations.map((op) => [op.operationKey, op]));
  const byCapability = new Map(
    capabilityValues.map((capability) => [
      capability,
      Object.freeze(operations.filter((op) => op.classification.capability === capability))
    ])
  );
  const registry: OperationRegistry = {
    identity: Object.freeze({...input.identity}),
    operations,
    excludedOperations: Object.freeze(excluded.toSorted()),
    findByOperationId: (id) => byId.get(id),
    findByMethodAndTemplate(method, path) {
      const parsed = parsePathTemplate(path);
      if ('code' in parsed) return;
      const route = routes.get(parsed.skeleton);
      return route ? byKey.get(createOperationKey(method, route.parsed.template)) : undefined;
    },
    listByCapability: (capability) => byCapability.get(capability) ?? Object.freeze([]),
    resolveRequest: makeResolver(routes, byKey)
  };
  return {ok: true, registry: Object.freeze(registry)};
}
