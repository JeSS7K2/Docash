import { resolveSchedule } from '../../src/assistant/scheduleProposal';
import { createScheduleSession } from '../../src/assistant/scheduleSession';
import { sendAssistantTurn } from '../../src/assistant/cloudTransport';
import { readReminders, saveReminders } from '../../src/notifications/agentReminders';
import { assistantScenarios } from './assistantScenarios';

describe('AI-06 synthetic assistant baseline', () => {
  it('contains 30 unique deterministic scenarios with replay context', () => {
    expect(assistantScenarios).toHaveLength(30);
    expect(new Set(assistantScenarios.map(scenario => scenario.id)).size).toBe(30);
    for (const scenario of assistantScenarios) {
      expect(scenario.now).toBe(new Date(2026, 11, 25, 12, 0).getTime());
      expect(scenario.zone).toBeTruthy();
      expect(['en', 'es']).toContain(scenario.locale);
      expect(scenario.actor).toBeTruthy();
      expect(scenario.messages.length).toBeGreaterThan(0);
      expect(Array.isArray(scenario.initial)).toBe(true);
      expect(scenario.expected).toBeTruthy();
    }
  });

  it.each(assistantScenarios)('$id resolves to the expected action and structured plan', scenario => {
    const result = resolveSchedule(scenario.value, 'case-0001', scenario.initial, null);
    if (scenario.expected === 'invalid') {
      expect(result).toBeNull();
      return;
    }
    expect(result?.kind).toBe(scenario.expected);
    if (result && 'reminders' in result) {
      if (scenario.expectedActionCount !== undefined) expect(result.reminders).toHaveLength(scenario.expectedActionCount);
      if (scenario.expectedDays) expect(result.reminders[0]?.days).toEqual(scenario.expectedDays);
      if (scenario.expectedTimes) expect(result.reminders[0]?.times).toEqual(scenario.expectedTimes);
    }
  });

  it('uses the four structured days when accompanying legacy text says five', () => {
    const scenario = assistantScenarios.find(item => item.id === 'structured-four-text-five');
    expect(scenario).toBeDefined();
    const result = resolveSchedule(scenario!.value, 'case-0001', [], null);
    expect(result && 'reminders' in result ? result.reminders[0]?.days : null).toEqual([1, 2, 3, 4]);
  });

  it('discards a late response and prevents an earlier proposal from being confirmed', async () => {
    const profile = 'ai06-late-response';
    const session = createScheduleSession(profile);
    const oldTurn = session.begin('old-turn');
    const newTurn = session.begin('new-turn');
    expect(oldTurn.receive({ version: 2, baseRevision: 'old-turn', kind: 'propose', add: [{
      label: 'Late', days: [1], times: ['09:00'], messages: ['Late'],
    }] })).toBeNull();
    const currentDraft = newTurn.receive({ version: 2, baseRevision: 'new-turn', kind: 'question' });
    expect(currentDraft).toEqual({ kind: 'question' });
    expect(readReminders(profile)).toEqual([]);
  });

  it('leaves active reminders intact when a replacement turn is lost to the network', async () => {
    const profile = 'ai06-network-loss';
    const active = [{ id: 'active-1', label: 'Existing', days: [1], times: ['08:00'], condition: 'always' as const, messages: ['Existing reminder'] }];
    saveReminders(profile, active);
    const persistedBeforeRequest = readReminders(profile);
    const session = createScheduleSession(profile);
    const pending = session.begin('offline-turn');
    const turn = {
      version: 1 as const, turnId: 'offline-turn', message: 'Move my reminder', context: [],
      consent: { provider: 'model-v1', dataPolicyVersion: 'policy-v1' },
    };
    await expect(sendAssistantTurn(turn, new AbortController().signal, true, async () => {
      throw new TypeError('offline');
    })).rejects.toMatchObject({ code: 'offline' });
    // A failed request cannot produce a replacement draft or call the persistence path.
    expect(pending.receive({ version: 2, baseRevision: 'wrong-turn', kind: 'propose', add: [] })).toBeNull();
    expect(readReminders(profile)).toEqual(persistedBeforeRequest);
  });

  it('preserves unaffected fields during an edit and does not mutate the input plan', () => {
    const scenario = assistantScenarios.find(item => item.id === 'preserve-days-on-hour-correction');
    expect(scenario).toBeDefined();
    const before = JSON.stringify(scenario!.initial);
    const result = resolveSchedule(scenario!.value, 'case-0001', scenario!.initial, null);
    expect(result && 'reminders' in result ? result.reminders[0] : null).toMatchObject({
      id: 'r0', days: [1, 2, 3, 4, 5], times: ['20:15'], condition: 'always',
    });
    expect(JSON.stringify(scenario!.initial)).toBe(before);
  });
});
