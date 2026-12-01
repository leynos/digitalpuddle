/**
 * @file Fitness tests that keep the deleted GitHub stack from creeping back.
 *
 * `findGitHubResidue` is a pure checker so its rules can be exercised against
 * synthetic manifests that contain one of every confined item. The repository
 * assertion then applies the same rules to the real `package.json`, the
 * tracked files, and the working tree.
 */
import {describe, expect, it} from 'bun:test';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {z} from 'zod';

const repositoryRoot = path.resolve(import.meta.dirname, '..');

const packageManifestSchema = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  overrides: z.record(z.string(), z.string()).optional()
});

type PackageManifest = z.infer<typeof packageManifestSchema>;

const CONFINED_SCHEMA_FILE_NAMES = ['api.github.com.json', 'schema.docs.graphql', 'schema.docs-enterprise.graphql'];

/** Package families that exist only for the deleted GitHub compatibility work. */
const isConfinedPackageName = (name: string): boolean =>
  name === 'graphql' ||
  name.startsWith('graphql-') ||
  name.startsWith('@graphql-tools/') ||
  name.startsWith('@graphql-codegen/') ||
  name.startsWith('@octokit/') ||
  name === '@faker-js/faker' ||
  name === 'assert-ts';

const packageFindings = (manifest: PackageManifest): string[] => {
  const sections = [
    ['dependency', manifest.dependencies],
    ['devDependency', manifest.devDependencies],
    ['override', manifest.overrides]
  ] as const;

  return sections.flatMap(([section, entries]) =>
    Object.keys(entries ?? {}).flatMap((name) => (isConfinedPackageName(name) ? [`${section}:${name}`] : []))
  );
};

const fileFindings = (trackedFiles: readonly string[]): string[] =>
  trackedFiles.flatMap((file) => (CONFINED_SCHEMA_FILE_NAMES.includes(path.basename(file)) ? [`file:${file}`] : []));

/**
 * Reports every trace of the deleted GitHub stack.
 *
 * @param manifest - Parsed `package.json` dependency sections.
 * @param trackedFiles - Repository-relative paths tracked by Git.
 * @param hasGeneratedDirectory - Whether `src/__generated__/` exists.
 * @returns Sorted findings, empty when no residue remains.
 *
 * @example
 * ```ts
 * findGitHubResidue({dependencies: {graphql: '^16.9.0'}}, [], false);
 * // ["dependency:graphql"]
 * ```
 */
export const findGitHubResidue = (
  manifest: PackageManifest,
  trackedFiles: readonly string[],
  hasGeneratedDirectory: boolean
): readonly string[] => {
  const directoryFindings = hasGeneratedDirectory ? ['directory:src/__generated__'] : [];

  return [...packageFindings(manifest), ...fileFindings(trackedFiles), ...directoryFindings].toSorted();
};

const readRepositoryManifest = (): PackageManifest => {
  const contents = readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8');

  return packageManifestSchema.parse(JSON.parse(contents));
};

const listTrackedFiles = (): readonly string[] =>
  execFileSync('git', ['ls-files', '-z'], {cwd: repositoryRoot, encoding: 'utf8'})
    .split('\0')
    .filter((file) => file.length > 0);

const hasGeneratedDirectory = (): boolean => existsSync(path.join(repositoryRoot, 'src', '__generated__'));

/** Residue that remains until `EP-M3` removes the GitHub-only packages. */
const expectedResidue = [
  'dependency:@faker-js/faker',
  'dependency:@graphql-tools/utils',
  'dependency:assert-ts',
  'dependency:graphql',
  'dependency:graphql-yoga',
  'devDependency:@graphql-codegen/cli',
  'devDependency:@graphql-codegen/typescript',
  'devDependency:@graphql-codegen/typescript-resolvers',
  'devDependency:@octokit/graphql',
  'override:@graphql-tools/executor-legacy-ws',
  'override:@graphql-tools/utils'
];

const syntheticManifest: PackageManifest = {
  dependencies: {
    '@faker-js/faker': '^10.6.0',
    '@graphql-tools/utils': '^12.0.4',
    graphql: '^16.9.0',
    'graphql-yoga': '^5.24.4',
    zod: '^4.6.7'
  },
  devDependencies: {
    '@graphql-codegen/cli': '^7.4.6',
    '@octokit/graphql': '^9.0.5',
    'assert-ts': '^0.3.4',
    typescript: '^6.0.3'
  },
  overrides: {'@graphql-tools/executor-legacy-ws': '1.1.37', lodash: '4.18.1'}
};

describe('findGitHubResidue', () => {
  it('reports one of every confined package, schema file, and the generated directory', () => {
    const trackedFiles = [...CONFINED_SCHEMA_FILE_NAMES.map((name) => `schema/${name}`), 'src/index.ts'];

    expect(findGitHubResidue(syntheticManifest, trackedFiles, true)).toEqual([
      'dependency:@faker-js/faker',
      'dependency:@graphql-tools/utils',
      'dependency:graphql',
      'dependency:graphql-yoga',
      'devDependency:@graphql-codegen/cli',
      'devDependency:@octokit/graphql',
      'devDependency:assert-ts',
      'directory:src/__generated__',
      'file:schema/api.github.com.json',
      'file:schema/schema.docs-enterprise.graphql',
      'file:schema/schema.docs.graphql',
      'override:@graphql-tools/executor-legacy-ws'
    ]);
  });

  it('leaves a clean repository with no residue', () => {
    expect(
      findGitHubResidue({dependencies: {zod: '^4.6.7'}, overrides: {lodash: '4.18.1'}}, ['src/index.ts'], false)
    ).toEqual([]);
  });
});

describe('repository residue', () => {
  it('contains only the residue this milestone still plans to remove', () => {
    expect(findGitHubResidue(readRepositoryManifest(), listTrackedFiles(), hasGeneratedDirectory())).toEqual(
      expectedResidue
    );
  });
});
