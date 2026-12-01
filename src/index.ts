/**
 * Public entry point for the DigitalPuddle package.
 *
 * The package root exposes only the simulation factory. Server assembly and
 * the runtime contracts stay internal so later roadmap tasks can change them
 * without a public-surface break.
 *
 * @module
 */
export {simulation} from './simulation.ts';
