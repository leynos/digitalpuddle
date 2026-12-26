/** @file Decode the OpenAPI operation metadata used by the registry.
 *
 * Validates operation paths and methods, reconciles each pinned operation with
 * the sidecar capability manifest, and returns structured diagnostics on
 * failure. `parseContractDocument` feeds the transport-independent builder in
 * `operation-registry.ts`; `operation-registry-issues.ts` supplies the stable
 * issue types and sorting shared by this decoder and the builder.
 */
import {z} from 'zod';
import type {JsonValue} from './artifact.ts';
import {createOperationKey, httpMethodSchema, type HttpMethod} from './capabilities.ts';
import {sortIssues, type OperationRegistryIssue} from './operation-registry-issues.ts';
import {parsePathTemplate, type ParsedTemplate} from './path-template.ts';

const pathKey = z.union([z.string(), z.number(), z.symbol().transform(String)]);
const operation = z
  .object({
    operationId: z.string().min(1),
    tags: z.array(z.string()).optional(),
    summary: z.string().optional()
  })
  .optional();
// Keep every standard verb visible so unsupported ones become build issues.
const pathItem = z.object({
  get: operation,
  put: operation,
  post: operation,
  delete: operation,
  options: operation,
  head: operation,
  patch: operation,
  trace: operation
});
const operationMethods = pathItem.keyof().options;
// Paths Object extensions can contain arbitrary JSON, even operation-like keys.
const paths = z
  .record(z.string(), z.unknown())
  .transform((items) => Object.fromEntries(Object.entries(items).filter(([key]) => !key.startsWith('x-'))))
  .pipe(z.record(z.string(), pathItem));
export const contractDocumentSchema = z.object({paths});
export type ContractDocument = z.infer<typeof contractDocumentSchema>;

export function parseContractDocument(json: JsonValue) {
  const result = contractDocumentSchema.safeParse(json);
  if (result.success) return {ok: true, contract: result.data} as const;
  const issues = sortIssues(
    result.error.issues.map((issue) => ({
      code: 'contract-document-invalid' as const,
      path: issue.path.map((key) => pathKey.parse(key)),
      message: issue.message
    }))
  );
  return {ok: false, issues} as const;
}

export interface ContractOperation {
  readonly operationId: string;
  readonly method: HttpMethod;
  readonly pathTemplate: string;
  readonly operationKey: string; // createOperationKey(method, pathTemplate)
  readonly tag: string | undefined; // first OpenAPI tag
  readonly summary: string | undefined;
}
export interface ContractRoute {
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
  state: {
    metadata: ContractOperation[];
    excluded: string[];
    keysById: Map<string, string[]>;
    issues: OperationRegistryIssue[];
  }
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

function reportCollisions(
  templates: Map<string, string[]>,
  keysById: Map<string, string[]>,
  issues: OperationRegistryIssue[]
) {
  for (const group of templates.values())
    if (group.length > 1) issues.push({code: 'path-template-collision', templates: group});
  for (const [operationId, keys] of keysById)
    if (keys.length > 1) issues.push({code: 'duplicate-operation-id', operationId, operationKeys: keys.toSorted()});
}

export function collectContractPaths(contract: ContractDocument, issues: OperationRegistryIssue[]) {
  const routes = new Map<string, ContractRoute>();
  const metadata: ContractOperation[] = [];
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
  reportCollisions(templates, keysById, issues);
  return {routes, metadata, excluded};
}
