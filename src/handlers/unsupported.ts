/**
 * @file Pure helpers for DigitalOcean-shaped unsupported operation responses.
 *
 * This module is the adapter boundary that translates an unsupported
 * capability classification into the HTTP response shape DigitalOcean clients
 * expect. It solves the architecture problem of keeping transport details,
 * such as the response status code and JSON envelope, out of the OpenAPI
 * capability domain model.
 *
 * The public API exposes `UnsupportedOperationResponse` and
 * `toUnsupportedOperationResponse()`. Callers pass a registered operation
 * classified as `unsupported`, and the helper returns the response status and
 * body that a route handler can send.
 *
 * Sibling module `src/openapi/operation-registry.ts` owns the registered domain
 * policy, while `src/openapi/projections.ts` builds documentation
 * views from that policy. This module depends on those domain entries but is
 * consumed by HTTP-facing adapters, keeping the broader system's unsupported
 * route behaviour explicit at the boundary.
 */
import type {RegisteredOperation} from '../openapi/operation-registry.ts';

export type UnsupportedOperationResponse = {
  status: 501;
  json: {
    id: 'not_implemented';
    message: string;
    request_id?: string;
  };
};

export const toUnsupportedOperationResponse = (
  operation: Pick<RegisteredOperation, 'operationKey' | 'classification'>,
  requestId?: string
): UnsupportedOperationResponse => {
  if (operation.classification.capability !== 'unsupported') {
    throw new Error(`operation is not classified as unsupported: ${operation.operationKey}`);
  }

  const response: UnsupportedOperationResponse = {
    status: 501,
    json: {
      id: 'not_implemented',
      message: `${operation.operationKey} is not implemented by DigitalPuddle ${operation.classification.releaseStage}.`
    }
  };
  if (requestId) {
    response.json.request_id = requestId;
  }
  return response;
};
