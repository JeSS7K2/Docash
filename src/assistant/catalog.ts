/** Local assistant action contract. Keep this module free of UI and database imports. */
export const ASSISTANT_CATALOG_VERSION = 1 as const;
export const MAX_RECENT_MOVEMENTS = 20;

export const ASSISTANT_DESTINATIONS = ['home', 'movements', 'plan', 'analysis'] as const;
export type AssistantDestination = (typeof ASSISTANT_DESTINATIONS)[number];

export type AssistantAction =
  | { version: 1; type: 'navigate'; destination: AssistantDestination }
  | { version: 1; type: 'list_recent_movements'; limit: number }
  | { version: 1; type: 'open_report' };

export type AssistantValidation = { ok: true; action: AssistantAction } | { ok: false; reason: 'invalid_action' | 'unsupported_version' };

export function validateAssistantAction(input: unknown): AssistantValidation {
  if (!isRecord(input)) return { ok: false, reason: 'invalid_action' };
  if (input.version !== ASSISTANT_CATALOG_VERSION) return { ok: false, reason: 'unsupported_version' };

  if (input.type === 'navigate' && hasKeys(input, ['version', 'type', 'destination']) && typeof input.destination === 'string' && isDestination(input.destination)) {
    return { ok: true, action: { version: 1, type: 'navigate', destination: input.destination } };
  }
  if (input.type === 'list_recent_movements' && hasKeys(input, ['version', 'type', 'limit']) && typeof input.limit === 'number' && Number.isInteger(input.limit) && input.limit >= 1 && input.limit <= MAX_RECENT_MOVEMENTS) {
    return { ok: true, action: { version: 1, type: 'list_recent_movements', limit: input.limit } };
  }
  if (input.type === 'open_report' && hasKeys(input, ['version', 'type'])) return { ok: true, action: { version: 1, type: 'open_report' } };
  return { ok: false, reason: 'invalid_action' };
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isDestination(input: string): input is AssistantDestination {
  return (ASSISTANT_DESTINATIONS as readonly string[]).includes(input);
}

function hasKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(input).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(input, key));
}
