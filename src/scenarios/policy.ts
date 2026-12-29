/** @file Resolve route, resource and global fault rules in descending priority. */
import {z} from 'zod';
import {record, type State} from '../control/store.ts';
import {problem, type Call} from '../control/catalogue.ts';
import type {Handler} from '../control/api.ts';

const duration = z
  .string()
  .regex(/^\d{1,7}(ms|s|m)$/)
  .transform((value) => {
    const scale = value.endsWith('m') ? 60_000 : 1000;
    if (value.endsWith('ms')) return Number(value.slice(0, -2));
    return Number(value.replace(/[a-z]+$/, '')) * scale;
  });
const positive = z.int().positive();
const behaviour = z.strictObject({
  fail_first_n: positive.optional(),
  status: z.int().min(400).max(599).optional(),
  body: z.record(z.string(), z.json()).optional(),
  delay: duration.optional(),
  stale_for: duration.optional(),
  post_delete_404: z.boolean().optional(),
  stuck_for: duration.optional(),
  rate_limit: z.int().nonnegative().optional(),
  mutate: z.record(z.string(), z.json()).optional()
});
const match = z.strictObject({
  method: z.string().optional(),
  path: z.string().optional(),
  resource: z.string().optional()
});
const rule = z.strictObject({match, behaviour});
export const scenario = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().min(1),
  seed: z.int().min(0).max(1_000_000).default(1),
  clock: z.strictObject({mode: z.literal('virtual'), tickMs: positive}).optional(),
  rateLimit: z.strictObject({hourlyLimit: positive, perMinuteLimit: positive.optional()}).optional(),
  defaults: z
    .strictObject({actionDelay: duration.optional(), eventualConsistencyWindow: duration.optional()})
    .optional(),
  faults: z.array(rule).default([])
});
export type Scenario = z.output<typeof scenario>;
export async function loadScenario(file: string): Promise<Scenario> {
  return scenario.parse(await Bun.file(file).json());
}
type Rule = z.output<typeof rule>;
function priority(item: Rule) {
  if (item.match.path) return 2;
  return item.match.resource ? 1 : 0;
}
function matches(item: Rule, call: Call) {
  const {method, path, resource} = item.match;
  if (method && method !== call.method) return false;
  if (resource && !call.operation.startsWith(resource + '_')) return false;
  if (!path) return true;
  const parts = call.url.pathname.split('/');
  const pattern = path.split('/');
  return parts.length === pattern.length && pattern.every((part, i) => part === '*' || parts[i] === part);
}
function choose(state: State, call: Call, plan: Scenario) {
  let selected: Rule | undefined;
  for (const [index, item] of [...plan.faults.entries()].toSorted(([, a], [, b]) => priority(b) - priority(a))) {
    const count = state.hits.get(index) ?? 0;
    const use = !selected && matches(item, call) && count < (item.behaviour.fail_first_n ?? Infinity);
    record(state, {
      kind: 'fault',
      correlationId: call.correlationId,
      detail: index + ' ' + (use ? 'applied' : 'skipped')
    });
    if (use) {
      state.hits.set(index, count + 1);
      selected = item;
    }
  }
  return selected?.behaviour;
}
export function decorate(handler: Handler, plan?: Scenario): Handler {
  if (!plan) return handler;
  return (state, call) => {
    const fault = choose(state, call, plan);
    const id = call.params['cluster_id'] ?? '';
    const cluster = state.clusters.get(id);
    const stale = fault?.stale_for ?? plan.defaults?.eventualConsistencyWindow ?? 0;
    if (call.method === 'GET' && cluster && Date.parse(cluster.created) + stale > Date.UTC(2025, 0, 1) + state.now)
      return problem(404, 'Pending visibility');
    if (fault?.post_delete_404 && state.tombstones.has(id)) return problem(404, 'Deleted');
    if (!fault) return handler(state, call);
    if (fault.rate_limit !== undefined) state.remaining = fault.rate_limit;
    if (fault.rate_limit === 0) return problem(429, 'Rate limit exceeded');
    if (fault.status || fault.fail_first_n)
      return Response.json(fault.body ?? {id: 'server_error', message: 'Injected failure'}, {
        status: fault.status ?? 500
      });
    const previous = state.config.delay;
    state.config.delay = (fault.delay ?? previous) + (fault.stuck_for ?? 0);
    try {
      const response = handler(state, call);
      if (fault.mutate && response.ok && response.status !== 204)
        return Response.json(fault.mutate, {status: response.status, headers: response.headers});
      return response;
    } finally {
      state.config.delay = previous;
    }
  };
}
