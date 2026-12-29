/** @file Start a run-scoped simulator with a private worker. */
import {fixtureEngine} from './engines/fixture.ts';
import {simulation} from './control/admin.ts';
import {processEngine} from './engines/cluster.ts';
import {z} from 'zod';

const driver = z.enum(['kind', 'k3d', 'fixture']).default('kind').parse(process.env['DRIVER']);
const engine =
  driver === 'fixture' ? fixtureEngine : processEngine(driver, process.env['RUN_ID'] ?? 'local' + process.pid);
const app = simulation(engine, process.env['AUTO_DRAIN'] === '1');
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env['PORT'] ?? 0),
  fetch: app.fetch,
  idleTimeout: 0
});
console.log(JSON.stringify({event: 'listening', port: server.port}));
async function shutdown() {
  await server.stop(true);
  await app.close();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
