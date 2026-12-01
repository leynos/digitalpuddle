/**
 * @file Behavioural tests for the DigitalPuddle HTTP route surface.
 *
 * DigitalPuddle serves only its own spine. A property test with an independent
 * allowlist oracle checks every request: a route in the registered set answers
 * with its documented response, and every other request, including each former
 * GitHub route, receives Foundation's `404 {"error":"not found"}`.
 */
import {afterAll, beforeAll, describe, expect, it} from 'bun:test';
import fc from 'fast-check';
import {z} from 'zod';

import {simulation} from '../src/index.ts';
import {propertyTestSeed} from './support/property-test-seed.ts';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type HttpMethod = (typeof HTTP_METHODS)[number];

type ExpectedResponse =
  | {readonly kind: 'json'; readonly status: number; readonly json: unknown}
  | {readonly kind: 'capabilities'; readonly status: number}
  | {readonly kind: 'html'; readonly status: number}
  | {readonly kind: 'redirect'; readonly status: number; readonly location: string};

type RouteCase = {
  readonly method: HttpMethod;
  readonly path: string;
  readonly expected: ExpectedResponse;
};

const HEALTH_RESPONSE: ExpectedResponse = {kind: 'json', status: 200, json: {status: 'ok'}};
const CAPABILITIES_RESPONSE: ExpectedResponse = {kind: 'capabilities', status: 200};
const NOT_FOUND_RESPONSE: ExpectedResponse = {kind: 'json', status: 404, json: {error: 'not found'}};
const CONTEXT_PAGE_RESPONSE: ExpectedResponse = {kind: 'html', status: 200};
const CONTEXT_PAGE_UPDATE_RESPONSE: ExpectedResponse = {kind: 'redirect', status: 302, location: '/simulation'};

/** Routes DigitalPuddle registers itself; paths are canonical lower case. */
const registeredRoutes: readonly RouteCase[] = [
  {method: 'GET', path: '/health', expected: HEALTH_RESPONSE},
  {method: 'GET', path: '/_digitalpuddle/capabilities', expected: CAPABILITIES_RESPONSE},
  {method: 'GET', path: '/simulation', expected: CONTEXT_PAGE_RESPONSE},
  {method: 'POST', path: '/simulation', expected: CONTEXT_PAGE_UPDATE_RESPONSE}
];

/** Former GitHub routes that must no longer be served. */
const formerGitHubRoutes: readonly RouteCase[] = [
  {method: 'POST', path: '/graphql', expected: NOT_FOUND_RESPONSE},
  {
    method: 'GET',
    path: '/login/oauth/authorize?redirect_uri=https://example.test/callback',
    expected: NOT_FOUND_RESPONSE
  },
  {method: 'POST', path: '/login/oauth/access_token', expected: NOT_FOUND_RESPONSE},
  {method: 'POST', path: '/api/v3/app/installations/1/access_tokens', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/user', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/user/memberships/orgs', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/orgs/frontside/repos', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/repos/frontside/simulacat/branches', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/installation/repositories', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/app/installations', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/repos/frontside/simulacat/git/trees/sha', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/repos/frontside/simulacat/contents/path', expected: NOT_FOUND_RESPONSE},
  {method: 'GET', path: '/repos/frontside/simulacat/git/blobs/sha', expected: NOT_FOUND_RESPONSE}
];

/** Path segments the former GitHub surface used; keep the oracle adversarial. */
const FORMER_GITHUB_SEGMENTS = [
  'graphql',
  'user',
  'users',
  'orgs',
  'repos',
  'login',
  'oauth',
  'authorize',
  'access_token',
  'installation',
  'app',
  'api',
  'v3',
  'git',
  'trees',
  'blobs',
  'branches',
  'contents',
  'memberships'
] as const;

const portSchema = z.number().int().min(0).max(65_535);
const capabilityRowSchema = z.object({operationId: z.string()}).loose();
const capabilitiesPayloadSchema = z.object({
  legend: z.record(z.string(), z.string()),
  rows: z.array(capabilityRowSchema)
});

/** The pathname the server routes on, without any query string. */
const requestPathname = (path: string): string => {
  const queryStart = path.indexOf('?');

  return queryStart === -1 ? path : path.slice(0, queryStart);
};

/** Express matches case-insensitively and ignores one trailing slash. */
const normalizePath = (path: string): string => {
  const lowered = requestPathname(path).toLowerCase();

  return lowered.endsWith('/') ? lowered.slice(0, -1) : lowered;
};

const findRegisteredRoute = (method: HttpMethod, path: string): RouteCase | undefined =>
  registeredRoutes.find((route) => route.method === method && route.path === normalizePath(path));

/**
 * The route browser changes response codes by posting a URL-encoded form. A
 * body-less POST reaches Foundation's form handler, which dereferences the
 * missing body and fails, so that request shape is outside the modelled
 * domain; every other request is sent without a body.
 */
const requestInit = (method: HttpMethod, expected: ExpectedResponse): RequestInit => {
  if (expected.kind === 'redirect') {
    return {
      method,
      redirect: 'manual',
      headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: ''
    };
  }

  return {method, redirect: 'manual'};
};

const expectResponse = async (baseUrl: string, method: HttpMethod, path: string, expected: ExpectedResponse) => {
  const response = await fetch(`${baseUrl}${path}`, requestInit(method, expected));

  expect(response.status).toBe(expected.status);

  switch (expected.kind) {
    case 'json': {
      expect(await response.json()).toEqual(expected.json);
      break;
    }
    case 'capabilities': {
      const payload = capabilitiesPayloadSchema.parse(await response.json());
      expect(payload.rows.length).toBeGreaterThan(0);
      break;
    }
    case 'html': {
      expect(response.headers.get('content-type')).toContain('text/html');
      const body = await response.text();
      expect(body).toContain('/health');
      expect(body).toContain('/_digitalpuddle/capabilities');
      break;
    }
    case 'redirect': {
      expect(response.headers.get('location')).toBe(expected.location);
      break;
    }
    default: {
      const unhandled: never = expected;
      throw new Error(`Unhandled expected response: ${String(unhandled)}`);
    }
  }
};

const GENERATED_BRANCHES = ['former-github', 'random', 'registered', 'v2-prefix'] as const;
type GeneratedBranch = (typeof GENERATED_BRANCHES)[number];

/** The exact path, the trailing-slash variant, and the upper-cased variant. */
const pathVariants = (path: string) => fc.constantFrom(path, `${path}/`, path.toUpperCase());

const formerGitHubRequests = fc
  .constantFrom(...formerGitHubRoutes)
  .chain((route) =>
    pathVariants(route.path).map((path) => ({branch: 'former-github' as const, method: route.method, path}))
  );

const randomSegment = fc.oneof(fc.constantFrom(...FORMER_GITHUB_SEGMENTS), fc.stringMatching(/^[a-z0-9]{1,12}$/));

const randomRequests = fc
  .tuple(fc.constantFrom(...HTTP_METHODS), fc.array(randomSegment, {minLength: 1, maxLength: 5}))
  .chain(([method, segments]) =>
    pathVariants(`/${segments.join('/')}`).map((path) => ({branch: 'random' as const, method, path}))
  );

const registeredRequests = fc
  .constantFrom(...registeredRoutes)
  .chain((route) =>
    pathVariants(route.path).map((path) => ({branch: 'registered' as const, method: route.method, path}))
  );

/**
 * DigitalOcean `/v2` paths. The contract is not mounted until roadmap task
 * 2.1.1, so a stub that answers any `/v2` request must be caught even though
 * the random branch only samples such a prefix by chance.
 */
const v2Requests = fc
  .tuple(fc.constantFrom(...HTTP_METHODS), fc.array(randomSegment, {minLength: 0, maxLength: 4}))
  .chain(([method, segments]) =>
    pathVariants(`/${['v2', ...segments].join('/')}`).map((path) => ({branch: 'v2-prefix' as const, method, path}))
  );

const generatedRequests = fc.oneof(formerGitHubRequests, randomRequests, registeredRequests, v2Requests);

const PROPERTY_RUNS = 150;

let baseUrl = '';
let closeServer: () => Promise<void> = async () => {};

beforeAll(async () => {
  const started = await simulation().listen(0);
  baseUrl = `http://localhost:${portSchema.parse(started.port)}`;
  closeServer = async () => started.ensureClose();
});

afterAll(async () => {
  await closeServer();
});

describe('registered DigitalPuddle routes', () => {
  for (const route of registeredRoutes) {
    it(`answers ${route.method} ${route.path}`, async () => {
      await expectResponse(baseUrl, route.method, route.path, route.expected);
    });
  }
});

describe('former GitHub routes', () => {
  for (const route of formerGitHubRoutes) {
    it(`does not serve ${route.method} ${route.path}`, async () => {
      await expectResponse(baseUrl, route.method, route.path, route.expected);
    });
  }
});

describe('route closure', () => {
  it('answers the registered set and returns the Foundation 404 for everything else', async () => {
    const counts: Record<GeneratedBranch, number> = {'former-github': 0, random: 0, registered: 0, 'v2-prefix': 0};
    let registeredVariants = 0;

    await fc.assert(
      fc.asyncProperty(generatedRequests, async (request) => {
        counts[request.branch] += 1;

        const registered = findRegisteredRoute(request.method, request.path);
        if (registered !== undefined && request.path !== registered.path) {
          registeredVariants += 1;
        }

        await expectResponse(baseUrl, request.method, request.path, registered?.expected ?? NOT_FOUND_RESPONSE);
      }),
      {numRuns: PROPERTY_RUNS, seed: propertyTestSeed}
    );

    // Non-vacuity: every branch must exercise the server, and the run must
    // include former GitHub routes and case or slash variants of registered
    // routes rather than only canonical paths. Four equal branches share the
    // runs unevenly (the observed minimum was 30 of 150), so the threshold
    // keeps headroom below the ideal quarter rather than sitting on it.
    for (const branch of GENERATED_BRANCHES) {
      expect(counts[branch] / PROPERTY_RUNS).toBeGreaterThanOrEqual(0.15);
    }
    expect(counts['former-github']).toBeGreaterThan(0);
    expect(counts['v2-prefix']).toBeGreaterThan(0);
    expect(registeredVariants).toBeGreaterThan(0);
  }, 60_000);
});
