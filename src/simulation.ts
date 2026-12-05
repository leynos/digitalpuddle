/**
 * @file Simulation assembly for building the DigitalPuddle server.
 *
 * This module owns the server assembly point used by the package facade. It
 * wires the Simulacrum Foundation backplane to DigitalPuddle's router
 * extensions. The DigitalPuddle store, handlers, and DigitalOcean OpenAPI
 * mount arrive with roadmap tasks 1.4.2 and 2.1.1.
 */
import {createFoundationSimulationServer, type FoundationSimulator} from '@simulacrum/foundation-simulator';

import {extendRouter} from './extend-api.ts';

type FoundationServer = ReturnType<ReturnType<typeof createFoundationSimulationServer>>;

/**
 * The store `createFoundationSimulationServer` builds when no `extendStore` is
 * supplied. It is an internal alias and is not part of the package surface.
 */
type DefaultFoundationStore = Awaited<ReturnType<FoundationServer['listen']>>['simulationStore'];

/**
 * Builds the DigitalPuddle simulation server on the Simulacrum backplane.
 *
 * @example
 * ```ts
 * const app = simulation();
 * const {port} = await app.listen(3300);
 * ```
 */
export const simulation = (): FoundationSimulator<DefaultFoundationStore> =>
  createFoundationSimulationServer({
    port: 3300, // default port
    simulationContextPage: '/simulation',
    extendRouter
  })();
