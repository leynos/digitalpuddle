/** @file Build an immutable, transport-independent registry of classified operations. */
import {
  capabilityValues,
  createOperationKey,
  httpMethodSchema,
  type Capability,
  type CapabilityManifestEntry,
  type HttpMethod
} from './capabilities.ts';
import {operationMethods, type ContractDocument} from './contract-document.ts';
import {sortIssues, type OperationRegistryIssue} from './operation-registry-issues.ts';
import {
  extractPathParameters,
  parsePathTemplate,
  resolveSegments,
  splitRequestPath,
  type ParsedTemplate
} from './path-template.ts';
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
export interface RegisteredOperation {
  readonly operationId: string;
  readonly method: HttpMethod;
  readonly pathTemplate: string;
  readonly operationKey: string; // createOperationKey(method, pathTemplate)
  readonly tag: string | undefined; // first OpenAPI tag
  readonly summary: string | undefined;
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
  findByOperationId(operationId: string): RegisteredOperation | undefined;
  findByMethodAndTemplate(method: HttpMethod, pathTemplate: string): RegisteredOperation | undefined;
  listByCapability(capability: Capability): readonly RegisteredOperation[];
  resolveRequest(method: string, requestPath: string): RequestResolution; // path excludes query string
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

type Metadata = Omit<RegisteredOperation, 'classification'>;
interface Route {
  parsed: ParsedTemplate;
  methods: HttpMethod[];
}
function append<K, V>(index: Map<K, V[]>, key: K, value: V) {
  const values = index.get(key);
  if (values) values.push(value);
  else index.set(key, [value]);
}

function collectOperations(
  template: string,
  item: ContractDocument['paths'][string],
  methods: HttpMethod[],
  state: {metadata: Metadata[]; excluded: string[]; keysById: Map<string, string[]>; issues: OperationRegistryIssue[]}
) {
  for (const verb of operationMethods) {
    const operation = item[verb];
    if (!operation) continue;
    const method = verb.toUpperCase();
    const operationKey = createOperationKey(method, template);
    if (!template.startsWith('/v2/')) {
      state.excluded.push(operationKey);
      continue;
    }
    const accepted = httpMethodSchema.safeParse(method);
    if (!accepted.success) {
      state.issues.push({code: 'unsupported-http-method', template, method});
      continue;
    }
    methods.push(accepted.data);
    const {operationId, tags, summary} = operation;
    append(state.keysById, operationId, operationKey);
    state.metadata.push({
      operationId,
      method: accepted.data,
      pathTemplate: template,
      operationKey,
      tag: tags?.[0],
      summary
    });
  }
}

function collect(contract: ContractDocument, issues: OperationRegistryIssue[]) {
  const routes = new Map<string, Route>();
  const metadata: Metadata[] = [];
  const excluded: string[] = [];
  const keysById = new Map<string, string[]>();
  const templates = new Map<string, string[]>();
  for (const [template, item] of Object.entries(contract.paths).toSorted(([a], [b]) => (a < b ? -1 : Number(a > b)))) {
    const methods: HttpMethod[] = [];

    if (template.startsWith('/v2/')) {
      const parsed = parsePathTemplate(template);
      if ('code' in parsed) {
        issues.push(parsed);
        continue;
      }
      append(templates, parsed.skeleton, template);
      routes.set(parsed.skeleton, {parsed, methods});
    }
    collectOperations(template, item, methods, {metadata, excluded, keysById, issues});
  }
  for (const group of templates.values())
    if (group.length > 1) issues.push({code: 'path-template-collision', templates: group});
  for (const [operationId, keys] of keysById)
    if (keys.length > 1) issues.push({code: 'duplicate-operation-id', operationId, operationKeys: keys.toSorted()});
  return {routes, metadata, excluded};
}

function overlayFor(metadata: Metadata[], entries: RegistryInput['classifications'], issues: OperationRegistryIssue[]) {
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
function classify(op: Metadata, entry: CapabilityManifestEntry | undefined, stage: string): OperationClassification {
  return Object.freeze({
    capability: entry?.capability ?? 'unsupported',
    releaseStage: entry?.releaseStage ?? stage,
    productArea: entry?.productArea ?? op.tag ?? 'Untagged',
    exposeInDocs: entry?.exposeInDocs ?? true,
    runtime: Object.freeze({...(entry?.runtime ?? unsupportedRuntime)}),
    followOnPhase: entry?.followOnPhase,
    notes: entry?.notes,
    source: entry ? 'manifest' : 'default'
  });
}
function makeResolver(routes: Map<string, Route>, byKey: Map<string, RegisteredOperation>) {
  const buckets = new Map<number, Route[]>();
  for (const route of routes.values()) {
    if (route.methods.length > 0) append(buckets, route.parsed.segments.length, route);
  }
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
  const {routes, metadata, excluded} = collect(input.contract, issues);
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
