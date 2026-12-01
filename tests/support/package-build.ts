/**
 * @file Memoized package build shared by tests that read `dist/`.
 *
 * Several suites need the built bundles. Running `bun run build` from one
 * promise per test process keeps the build out of each test's timing budget
 * and stops concurrent suites from building over each other.
 */
import {spawn} from 'node:child_process';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..', '..');

const runBuild = () =>
  new Promise<void>((resolve, reject) => {
    const child = spawn('bun', ['run', 'build'], {
      cwd: projectRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';

    child.stdout.on('data', (data: Buffer) => {
      output += data.toString();
    });
    child.stderr.on('data', (data: Buffer) => {
      output += data.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`bun run build failed with exit code ${code}\n${output}`));
    });
  });

let buildPromise: Promise<void> | undefined;

/** Builds the package once per test process and reuses that result. */
export const ensurePackageBuild = (): Promise<void> => {
  buildPromise ??= runBuild();

  return buildPromise;
};
