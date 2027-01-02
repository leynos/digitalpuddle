/**
 * @file Release capability policy for DigitalPuddle OpenAPI operations.
 *
 * This module defines the domain vocabulary that says whether a known
 * DigitalOcean operation is scriptable, engine-backed, stubbed, or unsupported.
 * It solves the release-planning problem of keeping public operation
 * classifications in one validated source instead of scattering policy across
 * generated documentation, handlers, and prose.
 *
 * The public API exposes the capability and runtime behaviour schemas,
 * `CapabilityManifestEntry` types, `validateCapabilityManifest()`, stable
 * operation-key creation and capability predicates. Release data lives in
 * v1-capability-manifest.ts, which validates its entries on import.
 *
 * Sibling module `src/openapi/projections.ts` consumes these validated entries
 * to build documentation and lookup projections. Adapter module
 * `src/handlers/unsupported.ts` translates unsupported domain entries into
 * HTTP responses. This module deliberately depends only on schema validation
 * and pure policy data; it does not depend on Express, route objects, or engine
 * adapters.
 */
import {z} from 'zod';

export const capabilityValues = ['scriptable', 'engine-backed', 'stubbed', 'unsupported'] as const;

export type Capability = (typeof capabilityValues)[number];

export const capabilitySchema = z.enum(capabilityValues);

export const httpMethodValues = ['DELETE', 'GET', 'PATCH', 'POST', 'PUT'] as const;

export type HttpMethod = (typeof httpMethodValues)[number];

export const httpMethodSchema = z.enum(httpMethodValues);

export const runtimeBehaviourValues = ['handler', 'worker', 'fixture', 'not-implemented'] as const;

export type RuntimeBehaviour = (typeof runtimeBehaviourValues)[number];

export const runtimeBehaviourSchema = z.enum(runtimeBehaviourValues);

export const capabilityManifestEntrySchema = z
  .object({
    operationId: z.string().min(1),
    method: httpMethodSchema,
    path: z.string().min(1).startsWith('/v2/').or(z.literal('/v2')),
    capability: capabilitySchema,
    releaseStage: z.string().min(1),
    productArea: z.string().min(1),
    exposeInDocs: z.boolean().default(true),
    runtime: z.object({
      behaviour: runtimeBehaviourSchema,
      handlerRequired: z.boolean().default(false),
      workerRequired: z.boolean().default(false),
      enginePortRequired: z.boolean().default(false),
      deterministicFixture: z.boolean().default(false)
    }),
    followOnPhase: z.string().min(1).optional(),
    notes: z.string().min(1).optional()
  })
  .superRefine((entry, context) => {
    if (entry.capability === 'unsupported' && entry.runtime.behaviour !== 'not-implemented') {
      context.addIssue({
        code: 'custom',
        message: 'unsupported operations must use not-implemented runtime behaviour',
        path: ['runtime', 'behaviour']
      });
    }

    if (entry.capability !== 'unsupported' && entry.runtime.behaviour === 'not-implemented') {
      context.addIssue({
        code: 'custom',
        message: 'only unsupported operations may use not-implemented runtime behaviour',
        path: ['runtime', 'behaviour']
      });
    }

    if (entry.capability === 'engine-backed' && !entry.runtime.workerRequired) {
      context.addIssue({
        code: 'custom',
        message: 'engine-backed operations must require worker-owned orchestration',
        path: ['runtime', 'workerRequired']
      });
    }

    if (entry.capability === 'stubbed' && !entry.runtime.deterministicFixture) {
      context.addIssue({
        code: 'custom',
        message: 'stubbed operations must identify deterministic fixture behaviour',
        path: ['runtime', 'deterministicFixture']
      });
    }
  });

export type CapabilityManifestEntry = z.infer<typeof capabilityManifestEntrySchema>;
export type CapabilityManifestEntryInput = z.input<typeof capabilityManifestEntrySchema>;

export const isSupportedCapability = (capability: Capability): boolean => capability !== 'unsupported';

export const requiresEnginePort = (entry: CapabilityManifestEntry): boolean =>
  entry.capability === 'engine-backed' && entry.runtime.workerRequired && entry.runtime.enginePortRequired;

const normalizeOperationPath = (path: string): string => {
  const normalized = path.replaceAll(/\/+/g, '/');
  return normalized.length > 1 ? normalized.replace(/\/$/, '') : normalized;
};

export const createOperationKey = (method: HttpMethod | string, path: string): string =>
  `${method.toUpperCase()} ${normalizeOperationPath(path)}`;

export const validateCapabilityManifest = (
  entries: readonly CapabilityManifestEntryInput[]
): readonly CapabilityManifestEntry[] => {
  const parsedEntries = z.array(capabilityManifestEntrySchema).parse(entries);
  const seenKeys = new Set<string>();

  for (const entry of parsedEntries) {
    const key = createOperationKey(entry.method, entry.path);
    if (seenKeys.has(key)) {
      throw new Error(`duplicate capability operation key: ${key}`);
    }
    seenKeys.add(key);
  }

  return parsedEntries;
};
