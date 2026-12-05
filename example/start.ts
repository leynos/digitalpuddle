/** @file Example entry point that starts a simulation server locally. */
import {simulation} from '../src/index.ts';

const app = simulation();
const {PORT} = process.env;
const port = Number(PORT) || 3300;

try {
  await app.listen(port, () =>
    console.log(
      `DigitalPuddle baseline server started at http://localhost:${port}\nInspect http://localhost:${port}/_digitalpuddle/capabilities for the supported DigitalOcean operations.`
    )
  );
} catch (error) {
  const startupError = error instanceof Error ? error : new Error('Unknown startup error');
  console.error('Failed to start the DigitalPuddle baseline server', startupError);
  process.exitCode = 1;
}
