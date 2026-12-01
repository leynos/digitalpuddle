/**
 * @file Express router extension hooks for the simulation server.
 *
 * This module registers DigitalPuddle's own routes on the router that
 * `createFoundationSimulationServer` supplies: the opt-in structured request
 * logger, `/health`, and the private admin routes.
 */
import type {FoundationRouter} from './admin/routes.ts';
import {extendDigitalPuddleAdminRoutes} from './admin/routes.ts';
export {registerCapabilitiesRoute} from './admin/routes.ts';

const isStructuredRequestLoggingEnabled = () => {
  const {DIGITALPUDDLE_REQUEST_LOG: requestLog} = process.env;

  return requestLog === '1' || requestLog === 'true';
};

const toRequestPath = (
  pathFromRequest: string,
  originalUrl: string | undefined,
  fallbackUrl: string | undefined
): string => {
  if (pathFromRequest) {
    return pathFromRequest;
  }

  try {
    const candidate = originalUrl ?? fallbackUrl ?? '';
    return new URL(candidate, 'http://localhost').pathname;
  } catch {
    return '/';
  }
};

export const registerStructuredRequestLogger = (router: FoundationRouter) => {
  if (!isStructuredRequestLoggingEnabled()) {
    return;
  }

  router.use((request, response, next) => {
    const startedAt = performance.now();
    const requestPath = toRequestPath(request.path, request.originalUrl, request.url);

    response.on('finish', () => {
      const durationMs = Math.round((performance.now() - startedAt) * 1000) / 1000;
      console.info(
        JSON.stringify({
          event: 'digitalpuddle.http.response',
          method: request.method,
          path: requestPath,
          status: response.statusCode,
          durationMs
        })
      );
    });

    next();
  });
};

/**
 * Registers DigitalPuddle's built-in routes on the Foundation router.
 *
 * @example
 * ```ts
 * const app = createFoundationSimulationServer({extendRouter})();
 * ```
 */
export const extendRouter = (router: FoundationRouter) => {
  registerStructuredRequestLogger(router);

  router.get('/health', (_, response) => {
    response.send({status: 'ok'});
  });

  extendDigitalPuddleAdminRoutes(router);
};
