/** @file Verify isolation, repeatable allocation and queue ordering. */
import {expect, test} from 'bun:test';
import {initialise, jsonLines, record, settings, Store, uuid} from '../src/control/store.ts';
import {enqueue, Scheduler} from '../src/worker/scheduler.ts';

function fixture() {
  const config = settings.parse({seed: 42});
  return new Store(initialise(config));
}
test('rollback includes IDs and the journal', () => {
  const store = fixture();
  expect(() =>
    store.update((state) => {
      uuid(state);
      throw new Error('abort');
    })
  ).toThrow('abort');
  const other = fixture();
  expect(store.update(uuid)).toBe(other.update(uuid));
  const copy = store.snapshot();
  copy.projects.set('x', 'y');
  expect(store.snapshot().projects.size).toBe(0);
});
async function replay() {
  const store = fixture();
  const worker = new Scheduler(store, async (job) => {
    store.update((state) => record(state, {kind: 'transition', correlationId: 'test', actionId: job.action}));
  });
  store.update((state) => {
    enqueue(state, 1, 25);
    enqueue(state, 2, 10);
    enqueue(state, 3, 10);
    state.tombstones.set('old', 15);
  });
  await worker.run(10);
  expect(store.snapshot().queue).toHaveLength(1);
  await worker.run();
  const state = store.snapshot();
  expect(state.journal.map((entry) => entry.actionId)).toEqual([2, 3, 1]);
  expect(state.tombstones.size).toBe(0);
  return jsonLines(state.journal);
}
test('ticks, expiry and JSON Lines replay exactly', async () => {
  const first = await replay();
  expect(await replay()).toBe(first);
});
