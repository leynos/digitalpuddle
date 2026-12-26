/** @file Define the hand-authored v1 operation classifications.
 *
 * Exports validated manifest rows and the default runtime metadata used when
 * building the DigitalOcean operation registry. Rows are keyed to the pinned
 * operation ID, method, and path. The registry builder applies these explicit
 * classifications and supplies the documented unsupported default for other
 * pinned `/v2` operations.
 */
import {
  validateCapabilityManifest,
  type CapabilityManifestEntry,
  type CapabilityManifestEntryInput
} from './capabilities.ts';

export const scriptableRuntime = {
  behaviour: 'handler',
  handlerRequired: true,
  workerRequired: false,
  enginePortRequired: false,
  deterministicFixture: false
} as const;

export const engineBackedRuntime = {
  behaviour: 'worker',
  handlerRequired: true,
  workerRequired: true,
  enginePortRequired: true,
  deterministicFixture: false
} as const;

export const stubbedRuntime = {
  behaviour: 'fixture',
  handlerRequired: true,
  workerRequired: false,
  enginePortRequired: false,
  deterministicFixture: true
} as const;

export const unsupportedRuntime = {
  behaviour: 'not-implemented',
  handlerRequired: false,
  workerRequired: false,
  enginePortRequired: false,
  deterministicFixture: false
} as const;

const validateV1CapabilityManifest = (
  entries: readonly CapabilityManifestEntryInput[]
): readonly CapabilityManifestEntry[] => {
  try {
    const manifest = validateCapabilityManifest(entries);
    console.info(
      JSON.stringify({
        event: 'digitalpuddle.manifest.validated',
        entryCount: manifest.length
      })
    );
    return manifest;
  } catch (error: unknown) {
    console.error(
      JSON.stringify({
        event: 'digitalpuddle.manifest.validation_failed',
        reason: 'capability-manifest-invalid'
      })
    );
    throw error;
  }
};

export const v1CapabilityManifest = validateV1CapabilityManifest([
  {
    operationId: 'account_get',
    method: 'GET',
    path: '/v2/account',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Account',
    runtime: scriptableRuntime
  },
  {
    operationId: 'regions_list',
    method: 'GET',
    path: '/v2/regions',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Regions',
    runtime: scriptableRuntime
  },
  {
    operationId: 'sizes_list',
    method: 'GET',
    path: '/v2/sizes',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Sizes',
    runtime: scriptableRuntime
  },
  {
    operationId: 'images_list',
    method: 'GET',
    path: '/v2/images',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Images',
    runtime: scriptableRuntime
  },
  {
    operationId: 'sshKeys_list',
    method: 'GET',
    path: '/v2/account/keys',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'SSH keys',
    runtime: scriptableRuntime
  },
  {
    operationId: 'sshKeys_create',
    method: 'POST',
    path: '/v2/account/keys',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'SSH keys',
    runtime: scriptableRuntime
  },
  {
    operationId: 'sshKeys_get',
    method: 'GET',
    path: '/v2/account/keys/{ssh_key_identifier}',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'SSH keys',
    runtime: scriptableRuntime
  },
  {
    operationId: 'sshKeys_delete',
    method: 'DELETE',
    path: '/v2/account/keys/{ssh_key_identifier}',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'SSH keys',
    runtime: scriptableRuntime
  },
  {
    operationId: 'projects_list',
    method: 'GET',
    path: '/v2/projects',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Projects',
    runtime: scriptableRuntime
  },
  {
    operationId: 'projects_create',
    method: 'POST',
    path: '/v2/projects',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Projects',
    runtime: scriptableRuntime
  },
  {
    operationId: 'projects_get',
    method: 'GET',
    path: '/v2/projects/{project_id}',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Projects',
    runtime: scriptableRuntime
  },
  {
    operationId: 'projects_assign_resources',
    method: 'POST',
    path: '/v2/projects/{project_id}/resources',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Projects',
    runtime: scriptableRuntime
  },
  {
    operationId: 'projects_list_resources',
    method: 'GET',
    path: '/v2/projects/{project_id}/resources',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Projects',
    runtime: scriptableRuntime
  },
  {
    operationId: 'actions_get',
    method: 'GET',
    path: '/v2/actions/{action_id}',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Actions',
    runtime: scriptableRuntime
  },
  {
    operationId: 'kubernetes_list_options',
    method: 'GET',
    path: '/v2/kubernetes/options',
    capability: 'stubbed',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: stubbedRuntime,
    notes: 'Static supported versions and options.'
  },
  {
    operationId: 'kubernetes_list_clusters',
    method: 'GET',
    path: '/v2/kubernetes/clusters',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: scriptableRuntime
  },
  {
    operationId: 'kubernetes_create_cluster',
    method: 'POST',
    path: '/v2/kubernetes/clusters',
    capability: 'engine-backed',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: engineBackedRuntime,
    notes: 'Provisions k3d-backed cluster.'
  },
  {
    operationId: 'kubernetes_get_cluster',
    method: 'GET',
    path: '/v2/kubernetes/clusters/{cluster_id}',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: scriptableRuntime,
    notes: 'Status reflects worker progression.'
  },
  {
    operationId: 'kubernetes_delete_cluster',
    method: 'DELETE',
    path: '/v2/kubernetes/clusters/{cluster_id}',
    capability: 'engine-backed',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: engineBackedRuntime,
    notes: 'Tears down k3d cluster.'
  },
  {
    operationId: 'kubernetes_get_kubeconfig',
    method: 'GET',
    path: '/v2/kubernetes/clusters/{cluster_id}/kubeconfig',
    capability: 'engine-backed',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: engineBackedRuntime,
    notes: 'Returns kubeconfig YAML.'
  },
  {
    operationId: 'kubernetes_list_nodePools',
    method: 'GET',
    path: '/v2/kubernetes/clusters/{cluster_id}/node_pools',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: scriptableRuntime,
    notes: 'Lists initial pool state created with the cluster.'
  },
  {
    operationId: 'kubernetes_get_nodePool',
    method: 'GET',
    path: '/v2/kubernetes/clusters/{cluster_id}/node_pools/{node_pool_id}',
    capability: 'scriptable',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: scriptableRuntime,
    notes: 'Retrieves initial pool state.'
  },
  {
    operationId: 'kubernetes_update_nodePool',
    method: 'PUT',
    path: '/v2/kubernetes/clusters/{cluster_id}/node_pools/{node_pool_id}',
    capability: 'unsupported',
    releaseStage: 'v1',
    productArea: 'Kubernetes',
    runtime: unsupportedRuntime,
    followOnPhase: 'node-pool scale operations',
    notes: 'Mutating node-pool operations are deferred by ADR 0006.'
  },
  {
    operationId: 'droplets_list',
    method: 'GET',
    path: '/v2/droplets',
    capability: 'unsupported',
    releaseStage: 'v1',
    productArea: 'Droplets',
    runtime: unsupportedRuntime,
    followOnPhase: 'Droplet slice',
    notes: 'Droplet routes and engines are deferred by ADR 0006.'
  },
  {
    operationId: 'spacesKey_list',
    method: 'GET',
    path: '/v2/spaces/keys',
    capability: 'unsupported',
    releaseStage: 'v1',
    productArea: 'Spaces',
    runtime: unsupportedRuntime,
    followOnPhase: 'Spaces access-key control plane',
    notes: 'Spaces object traffic goes directly to MinIO in v1.'
  }
] as const);
