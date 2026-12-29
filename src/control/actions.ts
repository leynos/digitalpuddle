/** @file Model action lifecycle without exposing engine handles in API payloads. */
import {allocate, record, timestamp, type Action, type State} from './store.ts';
import {problem} from './catalogue.ts';

export function startAction(state: State, type: Action['type'], resource: string): Action {
  const action: Action = {
    id: allocate(state),
    type,
    status: 'in-progress',
    resource_id: resource,
    started_at: timestamp(state)
  };
  state.actions.set(action.id, action);
  record(state, {kind: 'transition', correlationId: resource, actionId: action.id, detail: action.status});
  return action;
}
export function finishAction(state: State, id: number, success: boolean): void {
  const action = state.actions.get(id);
  if (action?.status !== 'in-progress') throw new Error('Expected an active action');
  action.status = success ? 'completed' : 'errored';
  action.completed_at = timestamp(state);
  record(state, {kind: 'transition', correlationId: action.resource_id, actionId: id, detail: action.status});
}
export function poll(state: State, id: number) {
  const action = state.actions.get(id);
  if (!action) return problem(404, 'Action not found');
  return Response.json({
    action: {...action, resource_id: null, resource_type: 'kubernetes', completed_at: action.completed_at ?? null}
  });
}
