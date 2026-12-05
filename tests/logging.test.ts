/** @file Unit tests for structured request logging. */
import {afterEach, beforeEach, describe, expect, it} from 'bun:test';
import type {NextFunction} from 'express';
import {z} from 'zod';
import {registerStructuredRequestLogger} from '../src/extend-api.ts';

type FoundationRouter = Parameters<typeof registerStructuredRequestLogger>[0];
type MockRequest = {
  method: string;
  path: string;
  originalUrl?: string;
  url?: string;
};
type MockResponse = {
  statusCode: number;
  on: (event: string, listener: () => void) => void;
  emitFinish: () => void;
};
type CapturedMiddleware = (request: MockRequest, response: MockResponse, next: NextFunction) => void;
type CapturingRouter = {use: (fn: CapturedMiddleware) => void};

// SAFETY: The request logger setup calls only `use`, which this fixture captures.
const asFoundationRouter = (router: CapturingRouter): FoundationRouter => router as FoundationRouter;

const noopNext: NextFunction = () => {};

const createMockResponse = (): MockResponse => {
  const finishListeners: Array<() => void> = [];
  return {
    statusCode: 200,
    on(event: string, listener: () => void) {
      if (event === 'finish') {
        finishListeners.push(listener);
      }
    },
    emitFinish() {
      for (const listener of finishListeners) {
        listener();
      }
    }
  };
};

const requireMiddleware = (middleware: CapturedMiddleware | undefined): CapturedMiddleware => {
  if (middleware === undefined) {
    throw new Error('request logger middleware was not registered');
  }
  return middleware;
};

const requireFirstLine = (lines: readonly string[]): string => {
  const [firstLine] = lines;
  if (firstLine === undefined) {
    throw new Error('expected a captured log line');
  }
  return firstLine;
};

const responseLogSchema = z.object({
  event: z.literal('digitalpuddle.http.response'),
  method: z.string(),
  path: z.string(),
  status: z.number(),
  durationMs: z.number()
});

describe('registerStructuredRequestLogger', () => {
  let previousRequestLog: string | undefined;
  let originalConsoleInfo: typeof console.info;

  beforeEach(() => {
    previousRequestLog = process.env.DIGITALPUDDLE_REQUEST_LOG;
    originalConsoleInfo = console.info.bind(console);
  });

  afterEach(() => {
    if (previousRequestLog === undefined) {
      delete process.env.DIGITALPUDDLE_REQUEST_LOG;
    } else {
      process.env.DIGITALPUDDLE_REQUEST_LOG = previousRequestLog;
    }

    console.info = originalConsoleInfo;
  });

  const createCaptureRouter = () => {
    let middleware: CapturedMiddleware | undefined;
    const router = {
      use: (fn: CapturedMiddleware) => {
        middleware = fn;
      }
    };
    return {
      router: asFoundationRouter(router),
      getMiddleware: () => middleware
    };
  };

  it('does not register middleware when DIGITALPUDDLE_REQUEST_LOG is unset', () => {
    delete process.env.DIGITALPUDDLE_REQUEST_LOG;
    let useCalls = 0;
    const router = {
      use: () => {
        useCalls++;
      }
    };
    registerStructuredRequestLogger(asFoundationRouter(router));
    expect(useCalls).toBe(0);
  });

  it('does not register middleware when DIGITALPUDDLE_REQUEST_LOG is "0"', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '0';
    let useCalls = 0;
    const router = {
      use: () => {
        useCalls++;
      }
    };
    registerStructuredRequestLogger(asFoundationRouter(router));
    expect(useCalls).toBe(0);
  });

  it('registers middleware when DIGITALPUDDLE_REQUEST_LOG is "1"', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    expect(getMiddleware()).toBeDefined();
  });

  it('registers middleware when DIGITALPUDDLE_REQUEST_LOG is "true"', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = 'true';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    expect(getMiddleware()).toBeDefined();
  });

  it('invokes next()', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    let nextCalls = 0;
    const next: NextFunction = () => {
      nextCalls++;
    };

    middleware({method: 'GET', path: '/x', url: '/x'}, createMockResponse(), next);

    expect(nextCalls).toBe(1);
  });

  it('logs a JSON line on response.finish with required keys', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    response.statusCode = 201;

    middleware({method: 'POST', path: '/items', url: '/items'}, response, noopNext);

    response.emitFinish();

    expect(logged).toHaveLength(1);
    const payload = responseLogSchema.parse(JSON.parse(requireFirstLine(logged)));
    expect(payload).toHaveProperty('event');
    expect(payload).toHaveProperty('method');
    expect(payload).toHaveProperty('path');
    expect(payload).toHaveProperty('status');
    expect(payload).toHaveProperty('durationMs');
  });

  it('sets event to digitalpuddle.http.response', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    middleware({method: 'GET', path: '/z', url: '/z'}, response, noopNext);
    response.emitFinish();

    const payload = responseLogSchema.parse(JSON.parse(requireFirstLine(logged)));
    expect(payload.event).toBe('digitalpuddle.http.response');
  });

  it('records non-negative durationMs', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    middleware({method: 'GET', path: '/z', url: '/z'}, response, noopNext);
    response.emitFinish();

    const payload = responseLogSchema.parse(JSON.parse(requireFirstLine(logged)));
    expect(payload.durationMs).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(payload.durationMs)).toBe(true);
  });

  it('uses request.path when non-empty', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    middleware({method: 'GET', path: '/explicit', originalUrl: '/ignored', url: '/ignored'}, response, noopNext);
    response.emitFinish();

    const firstLine = requireFirstLine(logged);
    const rawPayload = JSON.parse(firstLine);
    const payload = responseLogSchema.parse(rawPayload);
    expect(payload.path).toBe('/explicit');
  });

  it('uses pathname from originalUrl when path is empty', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    requireMiddleware(middleware)(
      {method: 'GET', path: '', originalUrl: '/from-original?x=1', url: '/fallback'},
      response,
      noopNext
    );
    response.emitFinish();

    const firstLine = requireFirstLine(logged);
    const rawPayload = JSON.parse(firstLine);
    const payload = responseLogSchema.parse(rawPayload);
    expect(payload.path).toBe('/from-original');
  });

  it('falls back to "/" when path and originalUrl are absent', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    middleware({method: 'GET', path: ''}, response, noopNext);
    response.emitFinish();

    const firstLine = requireFirstLine(logged);
    const rawPayload = JSON.parse(firstLine);
    const payload = responseLogSchema.parse(rawPayload);
    expect(payload.path).toBe('/');
  });

  it('falls back to "/" when originalUrl cannot be parsed', () => {
    process.env.DIGITALPUDDLE_REQUEST_LOG = '1';
    const {router, getMiddleware} = createCaptureRouter();
    registerStructuredRequestLogger(router);
    const middleware = requireMiddleware(getMiddleware());

    const logged: string[] = [];
    console.info = (message?: string) => {
      logged.push(message ?? '');
    };

    const response = createMockResponse();
    middleware({method: 'GET', path: '', originalUrl: 'http://%%bad%%', url: '/'}, response, noopNext);
    response.emitFinish();

    const firstLine = requireFirstLine(logged);
    const rawPayload = JSON.parse(firstLine);
    const payload = responseLogSchema.parse(rawPayload);
    expect(payload.path).toBe('/');
  });
});
