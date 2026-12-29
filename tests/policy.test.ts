/** @file Validate deterministic scenario loading and fault exhaustion. */
import {expect, test} from 'bun:test';
import {loadScenario, scenario, decorate} from '../src/scenarios/policy.ts';
import {initialise, settings, Store} from '../src/control/store.ts';
import {publicApi} from '../src/control/api.ts';
test('invalid or ambiguous scenario input fails validation', () => {
  expect(scenario.safeParse({schemaVersion: 1, name: 'bad', unknown: true}).success).toBe(false);
});
test('only first matching create fails', async () => {
  for (const name of ['happy', 'stale', 'stuck']) {
    const example = await loadScenario('scenarios/' + name + '.json');
    expect(example.name).toBe(name);
  }
  const plan = await loadScenario('scenarios/first-create.json');
  const store = new Store(initialise(settings.parse({})));
  const send = publicApi(
    store,
    decorate(() => Response.json({}), plan)
  );
  const create = () => send(new Request('http://localhost/v2/kubernetes/clusters', {method: 'POST'}));
  const first = await create();
  const second = await create();
  expect(first.status).toBe(500);
  expect(second.status).toBe(200);
  const events = store.snapshot().journal.filter((event) => event.kind === 'fault');
  expect(events.map((event) => event.detail)).toEqual(['0 applied', '0 skipped']);
});
