import { validateAssistantAction, type AssistantAction } from './catalog';

export type AssistantExecutorCallbacks<TMovement> = {
  navigate: (destination: Extract<AssistantAction, { type: 'navigate' }>['destination']) => void;
  readRecentMovements: (limit: number) => Promise<readonly TMovement[]>;
  openReport: () => boolean;
};

export type AssistantExecution<TMovement> =
  | { ok: true; kind: 'navigated' | 'report_opened' }
  | { ok: true; kind: 'movements'; movements: readonly TMovement[] }
  | { ok: false; reason: 'invalid_action' | 'unsupported_version' | 'stale' | 'read_failed' | 'unavailable' };

/** Scope-bound local dispatcher; invalidate it whenever the view or active profile changes. */
export function createAssistantExecutor<TMovement>(callbacks: AssistantExecutorCallbacks<TMovement>) {
  let generation = 0;
  return {
    invalidate() {
      generation += 1;
    },
    async execute(input: unknown): Promise<AssistantExecution<TMovement>> {
      const parsed = validateAssistantAction(input);
      if (!parsed.ok) return parsed;
      const action = parsed.action;
      if (action.type === 'navigate') {
        callbacks.navigate(action.destination);
        return { ok: true, kind: 'navigated' };
      }
      if (action.type === 'open_report') {
        return callbacks.openReport() ? { ok: true, kind: 'report_opened' } : { ok: false, reason: 'unavailable' };
      }
      const requestGeneration = generation;
      let movements: readonly TMovement[];
      try { movements = await callbacks.readRecentMovements(action.limit); }
      catch { return requestGeneration === generation ? { ok: false, reason: 'read_failed' } : { ok: false, reason: 'stale' }; }
      if (requestGeneration !== generation) return { ok: false, reason: 'stale' };
      return { ok: true, kind: 'movements', movements: movements.slice(0, action.limit) };
    },
  };
}
