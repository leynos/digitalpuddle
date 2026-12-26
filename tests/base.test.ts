/** @file Integration tests for the private capability route and its payload provider. */
import {afterAll, beforeAll, describe, expect, it} from 'bun:test';
import express from 'express';
import {z} from 'zod';
import {createCapabilitiesPayloadProvider} from '../src/admin/capabilities.ts';
import {registerCapabilitiesRoute} from '../src/admin/routes.ts';
import {simulation} from '../src/index.ts';
import {buildCapabilityDocumentationMetadata} from '../src/openapi/projections.ts';

type SimulationServer = Awaited<ReturnType<ReturnType<typeof simulation>['listen']>>;
type CapabilitiesRouter = Parameters<typeof registerCapabilitiesRoute>[0];

const host = 'http://localhost';
const portSchema = z.number().int().min(0).max(65_535);
const listenAddressSchema = z.object({port: z.number()});

const closeServer = async (server: ReturnType<typeof express.application.listen>) =>
  new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });

describe('router extension tests', () => {
  let server: SimulationServer;
  let url = '';
  beforeAll(async () => {
    const app = simulation();
    server = await app.listen(0);
    url = `${host}:${portSchema.parse(server.port)}`;
  });
  afterAll(async () => {
    await server.ensureClose();
  });

  it('exposes the private DigitalPuddle capability matrix', async () => {
    const res: Response = await fetch(`${url}/_digitalpuddle/capabilities`);
    const body = await res.json();

    expect(res.ok).toBe(true);
    expect(body).toMatchSnapshot();
    expect(body.legend).toEqual(
      expect.objectContaining({
        scriptable: expect.any(String),
        'engine-backed': expect.any(String),
        stubbed: expect.any(String),
        unsupported: expect.any(String)
      })
    );
    expect(body.rows).toHaveLength(25);
    expect(body.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operationId: 'kubernetes_create_cluster',
          capability: 'engine-backed'
        }),
        expect.objectContaining({
          operationId: 'sshKeys_list',
          path: '/v2/account/keys'
        }),
        expect.objectContaining({
          operationId: 'droplets_list',
          capability: 'unsupported',
          unsupported: {behaviour: 'not-implemented'}
        })
      ])
    );
  });

  it('returns a structured 500 when the capabilities payload cannot be built', async () => {
    const app = express();
    const router: CapabilitiesRouter = express.Router();
    const originalConsoleError = console.error;
    const errorLogs: string[] = [];
    let errorServer: ReturnType<typeof app.listen> | undefined;

    registerCapabilitiesRoute(router, () => {
      throw new Error('capability projection failed');
    });
    app.use(router);

    console.error = (message?: string) => {
      errorLogs.push(message ?? '');
    };

    try {
      errorServer = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
        const listeningServer = app.listen(0, () => {
          resolve(listeningServer);
        });
      });
      const errorPort = listenAddressSchema.parse(errorServer.address()).port;
      const res: Response = await fetch(`${host}:${errorPort}/_digitalpuddle/capabilities`);
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body).toEqual({
        id: 'internal_error',
        message: 'Failed to build capabilities payload.'
      });
      expect(errorLogs.map((entry) => JSON.parse(entry))).toEqual([
        {
          event: 'digitalpuddle.admin.capabilities.error',
          reason: 'payload-provider-failed'
        }
      ]);
    } finally {
      console.error = originalConsoleError;
      if (errorServer) {
        await closeServer(errorServer);
      }
    }
  });

  it('serves a consistent cached capability payload to concurrent requests', async () => {
    const app = express();
    const router: CapabilitiesRouter = express.Router();
    const originalConsoleInfo = console.info;
    let callCount = 0;
    let concurrentServer: ReturnType<typeof app.listen> | undefined;

    console.info = () => {};
    registerCapabilitiesRoute(
      router,
      createCapabilitiesPayloadProvider(() => {
        callCount += 1;
        return buildCapabilityDocumentationMetadata();
      })
    );
    app.use(router);

    try {
      concurrentServer = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
        const listeningServer = app.listen(0, () => {
          resolve(listeningServer);
        });
      });
      const {port} = listenAddressSchema.parse(concurrentServer.address());
      const concurrentUrl = `${host}:${port}/_digitalpuddle/capabilities`;

      const responses = await Promise.all(Array.from({length: 8}, () => fetch(concurrentUrl)));
      const bodies = await Promise.all(responses.map((response) => response.json()));

      expect(responses.every((response) => response.status === 200)).toBe(true);
      expect(callCount).toBe(1);
      expect(bodies).toEqual(bodies.map(() => bodies[0]));
    } finally {
      console.info = originalConsoleInfo;
      if (concurrentServer) {
        await closeServer(concurrentServer);
      }
    }
  });
});

describe('capabilities payload provider', () => {
  it('lazily builds and independently caches capability payloads', () => {
    const originalConsoleInfo = console.info;
    console.info = () => {};

    try {
      let firstCallCount = 0;
      const firstBuilder = () => {
        firstCallCount += 1;
        return buildCapabilityDocumentationMetadata();
      };

      const firstProvider = createCapabilitiesPayloadProvider(firstBuilder);

      expect(firstCallCount).toBe(0);

      const firstPayload = firstProvider();

      expect(firstCallCount).toBe(1);
      expect(firstProvider()).toBe(firstPayload);
      expect(firstCallCount).toBe(1);

      let secondCallCount = 0;
      const secondBuilder = () => {
        secondCallCount += 1;
        return buildCapabilityDocumentationMetadata();
      };

      const secondProvider = createCapabilitiesPayloadProvider(secondBuilder);

      expect(secondCallCount).toBe(0);

      const secondPayload = secondProvider();

      expect(secondCallCount).toBe(1);
      expect(secondPayload).not.toBe(firstPayload);
      expect(secondProvider()).toBe(secondPayload);
      expect(secondCallCount).toBe(1);
    } finally {
      console.info = originalConsoleInfo;
    }
  });
});
