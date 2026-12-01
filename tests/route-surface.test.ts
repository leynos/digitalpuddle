/**
 * @file Behavioural tests for the DigitalPuddle HTTP route surface.
 *
 * DigitalPuddle serves only its own spine. Every former GitHub route must fall
 * through to Foundation's catch-all and answer `404 {"error":"not found"}`,
 * while the kept DigitalPuddle routes answer with their documented responses.
 */
import {afterAll, beforeAll, describe, expect, it} from 'bun:test';
import {z} from 'zod';

import {simulation} from '../src/index.ts';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type HttpMethod = (typeof HTTP_METHODS)[number];

type ExpectedResponse =
  | {readonly kind: 'json'; readonly status: number; readonly json: unknown}
  | {readonly kind: 'capabilities'; readonly status: number};

type RouteCase = {
  readonly method: HttpMethod;
  readonly path: string;
  readonly expected: ExpectedResponse;
};

const HEALTH_RESPONSE = {kind: 'json', status: 200, json: {status: 'ok'}} as const;
const CAPABILITIES_RESPONSE = {kind: 'capabilities', status: 200} as const;
const NOT_FOUND_RESPONSE = {kind: 'json', status: 404, json: {error: 'not found'}} as const;

/** Routes DigitalPuddle registers itself; paths are canonical lower case. */
const registeredRoutes: readonly RouteCase[] = [
  {method: 'GET', path: '/health', expected: HEALTH_RESPONSE},
  {method: 'GET', path: '/_digitalpuddle/capabilities', expected: CAPABILITIES_RESPONSE}
];

/** Former GitHub routes that must no longer be served. */
const formerGitHubRoutes: readonly RouteCase[] = [{method: 'POST', path: '/graphql', expected: NOT_FOUND_RESPONSE}];

const capabilityRowSchema = z.object({operationId: z.string()}).loose();
const capabilitiesPayloadSchema = z.object({
  legend: z.record(z.string(), z.string()),
  rows: z.array(capabilityRowSchema)
});

const portSchema = z.number().int().min(0).max(65_535);

const startServer = async () => {
  const started = await simulation().listen(0);
  const port = portSchema.parse(started.port);

  return {
    baseUrl: `http://localhost:${port}`,
    close: async () => started.ensureClose()
  };
};

const expectResponse = async (baseUrl: string, route: RouteCase) => {
  const response = await fetch(`${baseUrl}${route.path}`, {
    method: route.method,
    redirect: 'manual'
  });

  expect(response.status).toBe(route.expected.status);

  switch (route.expected.kind) {
    case 'json': {
      expect(await response.json()).toEqual(route.expected.json);
      break;
    }
    case 'capabilities': {
      const payload = capabilitiesPayloadSchema.parse(await response.json());
      expect(payload.rows.length).toBeGreaterThan(0);
      break;
    }
  }
};

let baseUrl = '';
let closeServer: () => Promise<void> = async () => {};

beforeAll(async () => {
  const server = await startServer();
  baseUrl = server.baseUrl;
  closeServer = server.close;
});

afterAll(async () => {
  await closeServer();
});

describe('registered DigitalPuddle routes', () => {
  for (const route of registeredRoutes) {
    it(`answers ${route.method} ${route.path}`, async () => {
      await expectResponse(baseUrl, route);
    });
  }
});

describe('former GitHub routes', () => {
  for (const route of formerGitHubRoutes) {
    it(`does not serve ${route.method} ${route.path}`, async () => {
      await expectResponse(baseUrl, route);
    });
  }
});
