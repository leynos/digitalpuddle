/** @file Cluster state transitions and DigitalOcean response projections. */
import {credentials} from './credentials.ts';
import {decorate, type Scenario} from '../scenarios/policy.ts';
import {z} from 'zod';
import {finishAction, startAction} from './actions.ts';
import {dispatch, publicApi} from './api.ts';
import {page, problem, seedCatalogue, type Call} from './catalogue.ts';
import {
  initialise,
  record,
  settings,
  Store,
  timestamp,
  uuid,
  type Cluster,
  type Job,
  type State,
  type Settings
} from './store.ts';
import {enqueue, Scheduler} from '../worker/scheduler.ts';
import type {Access, ClusterEngine} from '../engines/cluster.ts';

const tags = z
  .array(z.string())
  .nullish()
  .transform((value) => value ?? []);
const pool = z.object({
  name: z.string().min(1),
  size: z.string().min(1),
  count: z.int().positive(),
  auto_scale: z.boolean().default(false),
  min_nodes: z.int().nonnegative().default(0),
  max_nodes: z.int().nonnegative().default(0),
  tags
});
const spec = z.object({
  surge_upgrade: z.boolean().default(true),
  name: z.string().min(1),
  region: z.string().min(1),
  version: z.string().min(1),
  tags,
  node_pools: z.array(pool).min(1)
});
function project(cluster: Cluster) {
  const {id, name, region, version, endpoint, phase, created, updated, pools} = cluster;
  return {
    id,
    name,
    region,
    version,
    endpoint,
    tags: cluster.tags,
    created_at: created,
    updated_at: updated,
    status: {state: phase},
    cluster_subnet: '10.244.0.0/16',
    service_subnet: '10.245.0.0/16',
    ipv4: '127.0.0.1',
    maintenance_policy: {start_time: '04:00', day: 'any', duration: '4h0m0s'},
    auto_upgrade: false,
    surge_upgrade: cluster.surge,
    ha: false,
    registry_enabled: false,
    node_pools: pools.map((item) => ({...item, nodes: [], labels: {}, taints: []}))
  };
}
function schedule(state: State, cluster: Cluster, type: 'create' | 'delete') {
  const action = startAction(state, type, cluster.id);
  enqueue(state, action.id);
  record(state, {kind: 'transition', correlationId: cluster.id, detail: cluster.phase, actionId: action.id});
  return {'X-Action-ID': String(action.id)};
}
function create(state: State, body: string) {
  const parsed = spec.safeParse(JSON.parse(body));
  if (!parsed.success) return problem(422, 'Invalid cluster specification');
  const {name, region, version, node_pools} = parsed.data;
  if ([...state.clusters.values()].some((cluster) => cluster.name === name)) return problem(422, 'Cluster name in use');
  const id = uuid(state);
  const created = timestamp(state);
  const pools = node_pools.map((item) => ({...item, id: uuid(state)}));
  const cluster: Cluster = {
    id,
    name,
    region,
    version,
    pools,
    created,
    updated: created,
    tags: parsed.data.tags,
    endpoint: '',
    surge: parsed.data.surge_upgrade,
    phase: 'provisioning'
  };
  state.clusters.set(id, cluster);
  const headers = schedule(state, cluster, 'create');
  return Response.json({kubernetes_cluster: project(cluster)}, {status: 201, headers});
}
function options(state: State) {
  const {regions, sizes} = state.catalogue;
  return Response.json({
    options: {regions, sizes, versions: [{slug: '1.33.1-do.3', kubernetes_version: '1.33.1', supported_features: []}]}
  });
}
function route(state: State, call: Call, access: Map<string, Access>) {
  const op = call.operation;
  if (op === 'kubernetes_list_options') return options(state);
  if (op === 'kubernetes_create_cluster') return create(state, call.body);
  if (op === 'kubernetes_list_clusters')
    return page(
      call.url,
      'kubernetes_clusters',
      [...state.clusters.values()].map((cluster) => project(cluster))
    );
  const id = call.params['cluster_id'];
  if (!id) return dispatch(state, call);
  const cluster = state.clusters.get(id);
  if (!cluster) return problem(404, 'Cluster not found');
  if (op === 'kubernetes_get_cluster') return Response.json({kubernetes_cluster: project(cluster)});
  if (op === 'kubernetes_get_kubeconfig' || op === 'kubernetes_get_credentials') {
    const connection = access.get(id);
    if (!connection || cluster.phase !== 'running') return problem(404, 'Cluster unavailable');
    if (op === 'kubernetes_get_credentials') return credentials(connection);
    return new Response(connection.kubeconfig, {headers: {'Content-Type': 'application/yaml'}});
  }
  if (op !== 'kubernetes_delete_cluster') return problem(501, 'Unsupported cluster operation');
  if (cluster.phase === 'provisioning' || cluster.phase === 'deleting') return problem(422, 'Cluster busy');
  cluster.phase = 'deleting';
  return new Response(null, {status: 204, headers: schedule(state, cluster, 'delete')});
}

function settle(state: State, job: Job, success: boolean, endpoint: string) {
  const action = state.actions.get(job.action);
  if (!action) throw new Error('Missing action');
  const id = action.resource_id;
  const cluster = state.clusters.get(id);
  if (!cluster) throw new Error('Missing cluster');
  cluster.updated = timestamp(state);
  cluster.phase = success ? 'running' : 'error';
  if (success && action.type === 'delete') {
    state.clusters.delete(id);
    state.engines.delete(id);
    state.tombstones.set(id, state.now + 60_000);
  } else if (success) {
    state.engines.add(id);
    cluster.endpoint = endpoint;
  }
  record(state, {kind: 'transition', correlationId: id, detail: state.clusters.has(id) ? cluster.phase : 'deleted'});
  finishAction(state, job.action, success);
}
function worker(store: Store, engine: ClusterEngine, access: Map<string, Access>) {
  return async (job: Job) => {
    const action = store.snapshot().actions.get(job.action);
    if (!action) throw new Error('Missing job action');
    const id = action.resource_id;
    store.update((state) =>
      record(state, {kind: 'engine-call', correlationId: id, actionId: action.id, detail: action.type})
    );
    try {
      if (action.type === 'create') access.set(id, await engine.create(id));
      else {
        await engine.destroy(id);
        access.delete(id);
      }
    } catch {
      store.update((state) => settle(state, job, false, ''));
      return;
    }
    store.update((state) => settle(state, job, true, access.get(id)?.endpoint ?? ''));
  };
}
export function controlPlane(engine: ClusterEngine, config: Settings = settings.parse({}), plan?: Scenario) {
  const initial = initialise(config);
  seedCatalogue(initial);
  const store = new Store(initial);
  const access = new Map<string, Access>();
  const scheduler = new Scheduler(store, worker(store, engine, access));
  const fetch = publicApi(
    store,
    decorate((state, call) => route(state, call, access), plan)
  );
  return {store, scheduler, fetch};
}
