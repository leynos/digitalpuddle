/** @file Run scheduled effects in virtual deadline and insertion order. */
import type {Job, State, Store} from '../control/store.ts';

export function enqueue(state: State, action: number, delay = state.config.delay): void {
  if (!Number.isSafeInteger(delay) || delay < 0) throw new RangeError('Invalid job delay');
  const due = state.now + delay;
  if (!Number.isSafeInteger(due)) throw new RangeError('Deadline overflow');
  state.queue.push({action, due, order: state.next++});
  state.queue = state.queue.toSorted((a, b) => a.due - b.due || a.order - b.order);
}
function advance(state: State, now: number): void {
  state.now = now;
  for (const [id, expiry] of state.tombstones) if (expiry <= now) state.tombstones.delete(id);
}
export class Scheduler {
  #busy = false;
  constructor(
    readonly store: Store,
    readonly execute: (job: Job) => Promise<void>
  ) {}
  get busy(): boolean {
    return this.#busy;
  }
  async run(delta?: number): Promise<void> {
    if (this.#busy) throw new Error('Worker already active');
    const start = this.store.snapshot().now;
    const end = delta === undefined ? undefined : start + delta;
    if (end !== undefined && (!Number.isSafeInteger(end) || end < start)) throw new RangeError('Invalid clock tick');
    this.#busy = true;
    try {
      for (;;) {
        const next = this.store.snapshot().queue[0];
        if (!next || (end !== undefined && next.due > end)) break;
        this.store.update((state) => advance(state, next.due));
        await this.execute(next);
        this.store.update((state) => {
          state.queue = state.queue.filter((job) => job.order !== next.order);
        });
      }
      if (end !== undefined) this.store.update((state) => advance(state, end));
    } finally {
      this.#busy = false;
    }
  }
}
