/** @file Check narrowing and immutability at the OpenAPI registry export boundary.
 *
 * The type checker must reject invalid classifications, unavailable fields
 * and attempts to replace queries or mutate registry-owned collections.
 */
import type {
  Capability,
  HttpMethod,
  OperationClassification,
  OperationRegistry,
  RegisteredOperation,
  RequestResolution
} from '../src/openapi/index.ts';

declare const resolution: RequestResolution;
switch (resolution.kind) {
  case 'operation': {
    resolution.operation satisfies RegisteredOperation;
    resolution.pathParameters satisfies Readonly<Record<string, string>>;
    break;
  }
  case 'method-not-allowed': {
    resolution.allow satisfies readonly HttpMethod[];
    // @ts-expect-error the winning path's method list is immutable.
    resolution.allow.push('GET');
    break;
  }
  case 'not-found': {
    // @ts-expect-error an unmatched request has no operation.
    void resolution.operation;
    break;
  }
  default: {
    resolution satisfies never;
  }
}

declare const capability: Capability;
capability satisfies OperationClassification['capability'];
// @ts-expect-error classifications use the closed capability vocabulary.
const invalid: OperationClassification['capability'] = 'mocked';
void invalid;

declare const registry: OperationRegistry;
declare const replacement: OperationRegistry;
// @ts-expect-error callers cannot replace the resolver.
registry.resolveRequest = replacement.resolveRequest;
// @ts-expect-error callers cannot replace the ID lookup.
registry.findByOperationId = replacement.findByOperationId;
// @ts-expect-error callers cannot replace the template lookup.
registry.findByMethodAndTemplate = replacement.findByMethodAndTemplate;
// @ts-expect-error callers cannot replace the capability query.
registry.listByCapability = replacement.listByCapability;
// @ts-expect-error operation order is fixed at construction.
registry.operations.reverse();
// @ts-expect-error excluded operation keys cannot be removed.
registry.excludedOperations.pop();
// @ts-expect-error capability lists are read-only views.
registry.listByCapability('scriptable').pop();
