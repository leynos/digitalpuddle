/** @file Decode the OpenAPI operation metadata used by the registry. */
import {z} from 'zod';
import type {JsonValue} from './artifact.ts';
import {sortIssues} from './operation-registry-issues.ts';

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
export const operationMethods = pathItem.keyof().options;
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
