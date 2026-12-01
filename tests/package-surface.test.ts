/**
 * @file Package-surface tests: the package root exposes only `simulation`.
 *
 * The deleted GitHub schemas were the only other run-time exports. Consumers
 * see the source entry through Bun's development condition and the built
 * CommonJS and ESM bundles in production, so all three surfaces are checked.
 */
import {describe, expect, it} from 'bun:test';
import {execFile} from 'node:child_process';
import path from 'node:path';
import {promisify} from 'node:util';
import {z} from 'zod';

import {ensurePackageBuild} from './support/package-build.ts';

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(import.meta.dirname, '..');
const EXPORTS_MARKER = 'package-exports:';
const expectedExports = ['simulation'];

/**
 * Reads the export names a Node command prints after the bundle has loaded.
 *
 * The bundle writes its capability-manifest log line to standard output on
 * import, so the marker keeps that diagnostic out of the parsed value.
 */
const readExportKeys = async (args: string[]): Promise<string[]> => {
  const {stdout} = await execFileAsync('node', args, {cwd: projectRoot});
  const markerLine = stdout.split('\n').find((line) => line.startsWith(EXPORTS_MARKER));

  if (markerLine === undefined) {
    throw new Error(`the command printed no ${EXPORTS_MARKER} line:\n${stdout}`);
  }

  return z.array(z.string()).parse(JSON.parse(markerLine.slice(EXPORTS_MARKER.length)));
};

describe('package surface', () => {
  it('exports only simulation from the source entry', async () => {
    const sourceModule = await import('../src/index.ts');

    expect(Object.keys(sourceModule).toSorted()).toEqual(expectedExports);
  });

  it('exports only simulation from the CommonJS bundle', async () => {
    await ensurePackageBuild();

    const keys = await readExportKeys([
      '-e',
      `console.log('${EXPORTS_MARKER}' + JSON.stringify(Object.keys(require('./dist/index.cjs'))))`
    ]);

    expect(keys.toSorted()).toEqual(expectedExports);
  }, 45_000);

  it('exports only simulation from the ESM bundle', async () => {
    await ensurePackageBuild();

    const keys = await readExportKeys([
      '--input-type=module',
      '-e',
      `import('./dist/index.mjs').then((module) => console.log('${EXPORTS_MARKER}' + JSON.stringify(Object.keys(module))))`
    ]);

    expect(keys.toSorted()).toEqual(expectedExports);
  }, 45_000);
});
