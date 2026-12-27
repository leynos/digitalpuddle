/** @file Exercise the asynchronous HTTP lifecycle with an in-memory worker port. */
import {expect, test} from 'bun:test';
import {controlPlane} from '../src/control/clusters.ts';
import type {ClusterEngine} from '../src/engines/cluster.ts';

const base = 'http://localhost/v2/kubernetes/clusters';
const body = JSON.stringify({
  name: 'preview',
  region: 'nyc1',
  version: '1.33.1-do.3',
  node_pools: [{name: 'default', size: 's-2vcpu-2gb', count: 2}]
});
function fixture(fail = false) {
  const engine: ClusterEngine = {
    descriptor: {name: 'fixture', capability: 'kubernetes'},
    async create() {
      if (fail) throw new Error('unavailable');
      return {endpoint: 'https://localhost', kubeconfig: 'example-only'};
    },
    async destroy() {}
  };
  return controlPlane(engine);
}
async function create(plane: ReturnType<typeof fixture>) {
  const response = await plane.fetch(new Request(base, {method: 'POST', body}));
  const {kubernetes_cluster: cluster} = await response.json();
  expect(cluster.status.state).toBe('provisioning');
  return `${base}/${cluster.id}`;
}
test('only the worker makes credentials available and deletion creates a tombstone', async () => {
  const plane = fixture();
  const url = await create(plane);
  const config = new Request(`${url}/kubeconfig`);
  const early = await plane.fetch(config);
  expect(early.status).toBe(404);
  await plane.scheduler.run();
  const ready = await plane.fetch(config);
  expect(await ready.text()).toBe('example-only');
  const deleted = await plane.fetch(new Request(url, {method: 'DELETE'}));
  expect(deleted.status).toBe(204);
  const pending = await plane.fetch(new Request(url));
  expect(await pending.json()).toMatchObject({kubernetes_cluster: {status: {state: 'deleting'}}});
  await plane.scheduler.run();
  const missing = await plane.fetch(new Request(url));
  expect(missing.status).toBe(404);
  const state = plane.store.snapshot();
  expect(state.tombstones.size).toBe(1);
  expect(state.engines.size).toBe(0);
  expect(state.journal.some((entry) => entry.detail === 'deleted')).toBe(true);
});
test('worker failures leave a visible failed resource and terminal action', async () => {
  const plane = fixture(true);
  const url = await create(plane);
  await plane.scheduler.run();
  const response = await plane.fetch(new Request(url));
  expect(await response.json()).toMatchObject({kubernetes_cluster: {status: {state: 'error'}}});
  const actions = [...plane.store.snapshot().actions.values()];
  expect(actions[0]?.status).toBe('errored');
});
