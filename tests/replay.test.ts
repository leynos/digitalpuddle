/** @file Compare independent runs including asynchronous worker and teardown. */
import {test, expect} from 'bun:test';
import {simulation} from '../src/control/admin.ts';
import {fixtureEngine} from '../src/engines/fixture.ts';
async function replay() {
  const app = simulation(fixtureEngine);
  const call = (path: string, method = 'GET', body?: string) =>
    app.fetch(new Request('http://localhost' + path, body ? {method, body} : {method}));
  const admin = '/_digitalpuddle/';
  const path = '/v2/kubernetes/clusters';
  const drain = () => call(admin + 'clock/run-until-idle', 'POST');
  const plan = await Bun.file('scenarios/first-create.json').text();
  const loaded = await call(admin + 'scenario', 'POST', plan);
  expect(loaded.status).toBe(200);
  const spec = JSON.stringify({
    name: 'preview',
    region: 'nyc1',
    version: '1.33.1-do.3',
    node_pools: [{name: 'default', size: 's-2vcpu-2gb', count: 2}]
  });
  const failed = await call(path, 'POST', spec);
  expect(failed.status).toBe(500);
  const created = await call(path, 'POST', spec);
  const {kubernetes_cluster: cluster} = await created.json();
  expect(cluster.surge_upgrade).toBe(true);
  const item = path + '/' + cluster.id;
  await drain();
  const credentials = await call(item + '/credentials');
  expect(await credentials.json()).toMatchObject({token: 'fixture'});
  await call(item, 'DELETE');
  await drain();
  const report = await call(admin + 'resources/leaks');
  expect(await report.json()).toMatchObject({clean: true, tombstoned: [cluster.id]});
  const journal = await call(admin + 'journal');
  return journal.text();
}
test('scenario replay preserves journal bytes and omits credentials', async () => {
  const first = await replay();
  expect(first).toContain('engine-call');
  expect(first).not.toContain('fixture');
  expect(await replay()).toBe(first);
});
