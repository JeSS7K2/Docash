import {
  ASSISTANT_DESTINATIONS,
  MAX_RECENT_MOVEMENTS,
  validateAssistantAction,
} from '../../src/assistant/catalog';

describe('assistant catalog v1', () => {
  it.each(ASSISTANT_DESTINATIONS)('allows existing destination %s', destination => {
    expect(validateAssistantAction({ version: 1, type: 'navigate', destination })).toEqual({
      ok: true,
      action: { version: 1, type: 'navigate', destination },
    });
  });

  it('accepts bounded recent movement reads and report opening', () => {
    expect(validateAssistantAction({ version: 1, type: 'list_recent_movements', limit: 1 }).ok).toBe(true);
    expect(validateAssistantAction({ version: 1, type: 'list_recent_movements', limit: MAX_RECENT_MOVEMENTS }).ok).toBe(true);
    expect(validateAssistantAction({ version: 1, type: 'open_report' })).toEqual({
      ok: true,
      action: { version: 1, type: 'open_report' },
    });
  });

  it.each([0, -1, MAX_RECENT_MOVEMENTS + 1, 1.5, '3', null])('rejects invalid movement limit %p', limit => {
    expect(validateAssistantAction({ version: 1, type: 'list_recent_movements', limit }).ok).toBe(false);
  });

  it.each([null, [], 'action', 1, { version: 2, type: 'open_report' }, { version: 0, type: 'navigate', destination: 'home' }])(
    'rejects invalid input or version %p', input => {
      const result = validateAssistantAction(input);
      expect(result.ok).toBe(false);
    },
  );

  it.each([
    { version: 1, type: 'navigate', destination: 'settings' },
    { version: 1, type: 'delete_movement' },
    { version: 1, type: 'open_report', destination: 'home' },
  ])('rejects action outside the v1 contract %p', input => {
    expect(validateAssistantAction(input).ok).toBe(false);
  });
});
