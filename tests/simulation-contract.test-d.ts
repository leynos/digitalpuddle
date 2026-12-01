/** @file Compile-time tests for the package's simulation contract. */
import type {FoundationSimulator} from '@simulacrum/foundation-simulator';
import type {FoundationRouter} from '../src/admin/routes.ts';
import {extendRouter} from '../src/extend-api.ts';
import {simulation} from '../src/index.ts';
import type * as packageRoot from '../src/index.ts';

type SimulationListening = Awaited<ReturnType<ReturnType<typeof simulation>['listen']>>;

// `simulation()` takes no arguments and returns a Foundation simulator.
const simulationFactory: () => FoundationSimulator<SimulationListening['simulationStore']> = simulation;
void simulationFactory;

// @ts-expect-error -- simulation() takes no arguments.
simulation({});

// @ts-expect-error -- GitHubSimulatorArgs is no longer exported from the package root.
declare const removedGitHubArgs: packageRoot.GitHubSimulatorArgs;
void removedGitHubArgs;
// @ts-expect-error -- InitialState is no longer exported from the package root.
declare const removedInitialState: packageRoot.InitialState;
void removedInitialState;

// `extendRouter` accepts only the router; the caller-extension parameter is gone.
const routerExtension: (router: FoundationRouter) => void = extendRouter;
void routerExtension;
