/** @file Drive administrative commands through the HTTP boundary. */
import {test, expect} from 'bun:test';
import {simulation, leaks} from '../src/control/admin.ts';
import {initialise, settings} from '../src/control/store.ts';

test('reset and clock commands validate before changing state', async () => {
  const app = simulation({
    descriptor: {name: 'stub', capability: 'kubernetes'},
    async create() {
      throw new Error('unexpected');
    },
    async destroy() {}
  });
  const call = (path: string, body?: string) =>
    app.fetch(new Request('http://localhost/_digitalpuddle/' + path, body === undefined ? {} : {method: 'POST', body}));
  const invalid = await call('scenario', '{}');
  expect(invalid.status).toBe(400);
  const advanced = await call('clock/tick', '{"ms":12}');
  expect(await advanced.json()).toEqual({now: 12});
  const reset = await call('reset', '');
  expect(reset.status).toBe(200);
  const state = await call('state');
  expect(await state.json()).toMatchObject({now: 0});
});
test('only tombstones are safe to leave behind', () => {
  const state = initialise(settings.parse({}));
  state.tombstones.set('deleted', 123);
  expect(leaks(state).clean).toBe(true);
  state.engines.add('missing');
  expect(leaks(state)).toMatchObject({clean: false, orphaned: ['missing']});
});
