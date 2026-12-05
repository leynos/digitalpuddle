/** @file Compile-time tests for the package's simulation contract. */
import type {FoundationSimulator} from '@simulacrum/foundation-simulator';
import type {FoundationRouter} from '../src/admin/routes.ts';
import {extendRouter} from '../src/extend-api.ts';
import {simulation} from '../src/index.ts';
import type * as packageRoot from '../src/index.ts';

type SimulationListening = Awaited<ReturnType<ReturnType<typeof simulation>['listen']>>;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2 ? true : false;

simulation satisfies () => FoundationSimulator<SimulationListening['simulationStore']>;
extendRouter satisfies (router: FoundationRouter) => void;

// Exact tuples: an added optional parameter makes the `true` assignment fail.
const simulationArity: Equal<Parameters<typeof simulation>, []> = true;
const routerArity: Equal<Parameters<typeof extendRouter>, [FoundationRouter]> = true;
void simulationArity;
void routerArity;

// @ts-expect-error -- GitHubSimulatorArgs is no longer exported from the package root.
declare const removedGitHubArgs: packageRoot.GitHubSimulatorArgs;
void removedGitHubArgs;
// @ts-expect-error -- InitialState is no longer exported from the package root.
declare const removedInitialState: packageRoot.InitialState;
void removedInitialState;
