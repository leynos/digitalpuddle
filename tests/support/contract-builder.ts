/** @file Build compact synthetic registry inputs for focused tests.
 *
 * Exports operation, path, manifest, and registry fixture helpers without
 * loading the pinned artefact. Registry and diagnostics tests use these
 * fixtures to isolate validation and query behaviour.
 */
import type {CapabilityManifestEntry} from '../../src/openapi/capabilities.ts';
import {buildOperationRegistry} from '../../src/openapi/operation-registry.ts';
import {scriptableRuntime} from '../../src/openapi/v1-capability-manifest.ts';

export const project = '/v2/projects/{project_id}';
export const manifestEntry: CapabilityManifestEntry = {
  operationId: 'projects_get',
  method: 'GET',
  path: project,
  releaseStage: 'v1',
  productArea: 'Projects',
  capability: 'scriptable',
  runtime: scriptableRuntime,
  exposeInDocs: true
};
export const op = (operationId: string) => ({operationId});
export const paths = {
  [project]: {get: op('projects_get'), delete: op('projects_delete')},
  '/v2/projects/default': {
    put: op('replace'),
    patch: op('modify'),
    get: {...op('projects_get_default'), tags: ['Projects']}
  },
  '/v1/models': {get: op('models')}
};
export function build(
  contractPaths: Parameters<typeof buildOperationRegistry>[0]['contract']['paths'],
  classifications: readonly CapabilityManifestEntry[] = []
) {
  return buildOperationRegistry({
    contract: {paths: contractPaths},
    identity: {upstreamCommit: 'test', contractSha256: 'digest'},
    classifications,
    defaultReleaseStage: 'v1'
  });
}
export function registryFor(input: Parameters<typeof build>[0] = paths) {
  const result = build(input, [manifestEntry]);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.registry;
}
