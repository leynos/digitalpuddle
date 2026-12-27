/** @file Private loopback controls for a single isolated simulation. */
import {z} from 'zod';
import type {ClusterEngine} from '../engines/cluster.ts';
import {loadDigitalOceanOperationRegistry} from '../openapi/digitalocean-operation-registry.ts';
import {registryMatrix} from '../openapi/matrix.ts';
import {scenario, type Scenario} from '../scenarios/policy.ts';
import {settings, type State} from './store.ts';
import {controlPlane} from './clusters.ts';
import {problem} from './catalogue.ts';

export function leaks(state: State) {
  const clusters = [...state.clusters.keys()];
  const projects = [...state.projects.keys()];
  const actions = [...state.actions.values()].flatMap((action) => (action.status === 'in-progress' ? [action.id] : []));
  const engines = [...state.engines];
  const orphaned = engines.filter((id) => !state.clusters.has(id));
  const tombstoned = [...state.tombstones.keys()];
  const active = {clusters, projects, actions, engines};
  return {active, tombstoned, orphaned, clean: !Object.values(active).some((items) => items.length > 0)};
}
function read(path: string, state: State, driver: string) {
  switch (path) {
    case 'health': {
      return Response.json({ready: true});
    }
    case 'version': {
      return Response.json({schemaVersion: 1});
    }
    case 'capabilities': {
      return Response.json({driver, virtualTime: true, scenarios: true});
    }
    case 'openapi': {
      return Response.json(registryMatrix(loadDigitalOceanOperationRegistry()));
    }
    case 'journal': {
      return Response.json(state.journal);
    }
    case 'resources/leaks': {
      return Response.json(leaks(state));
    }
    case 'state': {
      return Response.json({
        now: state.now,
        config: state.config,
        queue: state.queue,
        clusters: [...state.clusters.values()],
        actions: [...state.actions.values()],
        projects: [...state.projects],
        keys: [...state.keys.keys()],
        resources: leaks(state)
      });
    }
    default: {
      return problem(404, 'Unknown control');
    }
  }
}
function configure(engine: ClusterEngine, plan?: Scenario) {
  const config = settings.parse({
    seed: plan?.seed,
    limit: plan?.rateLimit?.hourlyLimit,
    delay: plan?.defaults?.actionDelay
  });
  return controlPlane(engine, config, plan);
}
const tick = z.strictObject({ms: z.int().nonnegative()});
const prefix = '/_digitalpuddle/';
export function simulation(engine: ClusterEngine, automatic = false) {
  let plane = configure(engine);
  let pending = 0;
  async function write(path: string, request: Request) {
    const body = await request.text();
    if (plane.scheduler.busy || pending) return problem(409, 'Worker active');
    if (path === 'clock/tick' || path === 'clock/run-until-idle') {
      const delta = path === 'clock/tick' ? tick.parse(JSON.parse(body)).ms : undefined;
      await plane.scheduler.run(delta);
      return Response.json({now: plane.store.snapshot().now});
    }
    if (path !== 'reset' && path !== 'scenario') return problem(404, 'Unknown control');
    if (!leaks(plane.store.snapshot()).clean) return problem(409, 'Remove active resources first');
    plane = configure(engine, path === 'scenario' ? scenario.parse(JSON.parse(body)) : undefined);
    return Response.json({ready: true});
  }
  async function fetch(request: Request) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith(prefix)) {
      pending++;
      try {
        const response = await plane.fetch(request);
        if (automatic && !plane.scheduler.busy) void plane.scheduler.run();
        return response;
      } finally {
        pending--;
      }
    }
    const key = path.slice(prefix.length);
    if (request.method === 'GET') return read(key, plane.store.snapshot(), engine.descriptor.name);
    if (request.method !== 'POST') return problem(405, 'Method not allowed');
    try {
      return await write(key, request);
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError || error instanceof RangeError)
        return problem(400, 'Invalid control input');
      throw error;
    }
  }
  return {
    fetch,
    async close() {
      while (plane.scheduler.busy || pending) await Bun.sleep(100);
      for (const id of plane.store.snapshot().clusters.keys()) await engine.destroy(id);
    }
  };
}
