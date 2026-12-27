/** @file Dispatch public requests through the pinned contract and a state transaction. */
import {loadDigitalOceanOperationRegistry} from '../openapi/digitalocean-operation-registry.ts';
import {catalogue, problem, type Call} from './catalogue.ts';
import {record, type Store, type State} from './store.ts';
import {poll} from './actions.ts';

export type Handler = (state: State, call: Call) => Response;
export function dispatch(state: State, call: Call): Response {
  if (call.operation === 'actions_get') return poll(state, Number(call.params['action_id']));
  return catalogue(state, call);
}
function serve(state: State, call: Call, handler: Handler) {
  if (state.now >= state.resetAt) {
    state.remaining = state.config.limit;
    state.resetAt = state.now + 3_600_000;
  }
  if (state.remaining === 0) return problem(429, 'Rate limit exceeded');
  state.remaining--;
  return handler(state, call);
}
export function publicApi(store: Store, handler: Handler = dispatch) {
  const registry = loadDigitalOceanOperationRegistry();
  return async (request: Request) => {
    const url = new URL(request.url);
    const body = await request.text();
    const resolved = registry.resolveRequest(request.method, url.pathname);
    return store.update((state) => {
      const correlationId = String(++state.requests);
      const method = request.method;
      const path = url.pathname;
      record(state, {kind: 'request', correlationId, method, path});
      const call = {
        method,
        url,
        body,
        correlationId,
        operation: resolved.kind === 'operation' ? resolved.operation.operationId : '',
        params: resolved.kind === 'operation' ? resolved.pathParameters : {}
      };
      let response: Response;
      try {
        response = serve(state, call, handler);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        response = problem(400, 'Invalid JSON');
      }
      response.headers.set('RateLimit-Limit', String(state.config.limit));
      response.headers.set('RateLimit-Remaining', String(state.remaining));
      response.headers.set('RateLimit-Reset', String(1_735_689_600 + Math.ceil(state.resetAt / 1000)));
      record(state, {kind: 'response', correlationId, status: response.status, operationId: call.operation});
      return response;
    });
  };
}
