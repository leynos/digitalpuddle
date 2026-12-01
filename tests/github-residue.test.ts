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

/**
 * Residue that remains until `EP-M3` removes the GitHub-only packages. The
 * REST schema file is deleted later, in `EP-M2`.
 */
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
  'file:schema/api.github.com.json',
  'override:@graphql-tools/executor-legacy-ws',
  'override:@graphql-tools/utils'
];

const confinedFamilyExamples = [
  'graphql',
  'graphql-yoga',
  '@graphql-tools/utils',
  '@graphql-codegen/cli',
  '@octokit/graphql',
  '@faker-js/faker',
  'assert-ts'
] as const;

describe('findGitHubResidue', () => {
  for (const name of confinedFamilyExamples) {
    it(`reports the confined package family named ${name}`, () => {
      expect(findGitHubResidue({dependencies: {[name]: '1.0.0'}}, [], false)).toEqual([`dependency:${name}`]);
    });
  }

  for (const fileName of CONFINED_SCHEMA_FILE_NAMES) {
    it(`reports the schema file named ${fileName}`, () => {
      expect(findGitHubResidue({}, [`schema/${fileName}`, 'src/index.ts'], false)).toEqual([`file:schema/${fileName}`]);
    });
  }

  it('reports the generated resolver directory', () => {
    expect(findGitHubResidue({}, [], true)).toEqual(['directory:src/__generated__']);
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
