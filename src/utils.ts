/** @file Filesystem helpers for loading bundled or caller-provided OpenAPI schemas. */
import path from 'node:path';
import fs from 'node:fs';
import {z} from 'zod';

const schemaDefaults = ['api.github.com.json'] as const;
const schemaDefaultNames: ReadonlySet<string> = new Set(schemaDefaults);
export type SchemaFile = (typeof schemaDefaults)[number];
const openApiSchema = z
  .object({
    openapi: z.string().optional(),
    swagger: z.string().optional(),
    paths: z.record(z.string(), z.unknown())
  })
  .loose()
  .superRefine((value, ctx) => {
    if (!value.openapi && !value.swagger) {
      ctx.addIssue({
        code: 'custom',
        message: 'OpenAPI documents must declare either an openapi or swagger version'
      });
    }
  });
type OpenApiSchema = z.infer<typeof openApiSchema>;

/**
 * Loads a bundled OpenAPI schema file or an explicit schema path from disk.
 *
 * @example
 * ```ts
 * const restSchema = getSchema('api.github.com.json');
 * ```
 */
export function getSchema(schemaFile: 'api.github.com.json'): OpenApiSchema;
export function getSchema(schemaFile: `${string}.json`): OpenApiSchema;
export function getSchema(schemaFile: string): OpenApiSchema;
export function getSchema(schemaFile: SchemaFile | string): OpenApiSchema {
  const root = path.join(import.meta.dirname, '..');
  const schemaPath = schemaDefaultNames.has(schemaFile) ? path.join(root, 'schema', schemaFile) : schemaFile;

  let fileString: string;
  try {
    fileString = fs.readFileSync(schemaPath, 'utf8');
  } catch (error) {
    throw new Error(
      `Failed to load schema ${schemaFile} from ${schemaPath}: ${error instanceof Error ? error.message : String(error)}`,
      {cause: error}
    );
  }

  try {
    const parsed = JSON.parse(fileString);
    const validated = openApiSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error(validated.error.message);
    }
    return validated.data;
  } catch (error) {
    throw new Error(
      `Failed to parse JSON schema from ${schemaPath}: ${error instanceof Error ? error.message : String(error)}`,
      {cause: error}
    );
  }
}
