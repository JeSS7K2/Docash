import { MAX_REMINDER_DELAY, shiftedSchedule, upcomingNotifications, validateReminders } from '../../src/assistant/reminderPlan';
import type { Reminder } from '../../src/assistant/reminderPlan';
import { resolveSchedule as resolve } from '../../src/assistant/scheduleProposal';

function resolveSchedule(...args: Parameters<typeof resolve>) {
  const result = resolve(...args);
  return result && 'reminders' in result ? result : null;
}

const add = { label: 'Cierre', days: [5, 6, 0, 1, 2], times: ['00:40'], dayOffset: 1, condition: 'always', messages: ['uno', 'dos', 'tres'] };
const propose = (extra: Record<string, unknown> = {}) => ({ version: 2, baseRevision: 'rev-1', kind: 'propose', add: [{ ...add }], ...extra });
const tip = { times: ['17:00'], days: [1, 3, 5], topic: 'Un consejo de ahorro' };
/** Plan activo: ya está en días y horas de aviso. */
const active = () => [
  { id: 'r0', label: 'Cierre', times: ['00:40'], days: [0, 1, 2, 3, 6], condition: 'always' as const, messages: ['uno', 'dos', 'tres'] },
  { id: 'r1', label: 'Propinas', times: ['18:00'], days: [1, 2, 3, 4, 5], condition: 'no_expense' as const, messages: ['a', 'b', 'c'] },
];
const modify = (extra: Record<string, unknown> = {}) => ({ version: 2, baseRevision: 'rev-1', kind: 'modify', ...extra });

const closing = (extra: Record<string, unknown> = {}) => ({ id: 'r0', label: 'Cierre', times: ['00:40'], days: [0, 1, 2, 3, 6], condition: 'always' as const, messages: ['uno', 'dos', 'tres'], ...extra });

describe('schedule contract v2', () => {
  it('turns event days, a next-day closing and an accepted delay into the local times that will notify', () => {
    const plan = resolveSchedule(propose(), 'rev-1', [], null);
    expect(plan).toEqual({ kind: 'propose', reminders: [closing({ event: { days: [0, 1, 2, 5, 6], times: ['00:40'], dayOffset: 1, delayMinutes: 0 } })], agentMessage: null });
    expect(resolveSchedule(propose({ add: [{ ...add, delayMinutes: 5 }] }), 'rev-1', [], null)?.reminders[0].times).toEqual(['00:45']);
    // Sin demora ni desplazamiento pedidos, la hora explícita queda tal cual.
    expect(resolveSchedule(propose({ add: [{ ...add, dayOffset: 0 }] }), 'rev-1', [], null)?.reminders[0].days).toEqual([0, 1, 2, 5, 6]);
    expect(resolveSchedule(propose({ add: [{ ...add, dayOffset: 1, delayMinutes: 0 }] }), 'rev-1', [], null)?.reminders[0].times).toEqual(['00:40']);
  });

  it('keeps the periodic message when it is omitted, removes it on null and replaces it with a valid one', () => {
    expect(resolveSchedule(propose(), 'rev-1', [], tip)?.agentMessage).toBe(tip);
    expect(resolveSchedule(propose({ agentMessage: null }), 'rev-1', [], tip)).toMatchObject({ agentMessage: null });
    expect(resolveSchedule(propose({ agentMessage: { ...tip, topic: 'Ahorro' } }), 'rev-1', [], null)?.agentMessage).toEqual({ ...tip, topic: 'Ahorro' });
    expect(resolveSchedule(propose({ agentMessage: { ...tip, times: ['7:00'] } }), 'rev-1', [], null)).toBeNull();
    expect(resolveSchedule(propose({ agentMessage: { time: '17:00', days: [1], topic: 'x' } }), 'rev-1', [], null)).toBeNull();
    expect(resolveSchedule(propose({ agentMessage: { ...tip, topic: ' ' } }), 'rev-1', [], null)).toBeNull();
  });

  it.each(['question', 'info', 'cancel'] as const)('returns a bare %s and refuses one that carries changes', kind => {
    expect(resolve({ version: 2, baseRevision: 'rev-1', kind, add: [], remove: [] }, 'rev-1', active(), tip)).toEqual({ kind });
    expect(resolve({ version: 2, baseRevision: 'rev-1', kind, add: [{ ...add }] }, 'rev-1', active(), tip)).toBeNull();
    expect(resolve({ version: 2, baseRevision: 'rev-1', kind, remove: ['r0'] }, 'rev-1', active(), tip)).toBeNull();
    expect(resolve({ version: 2, baseRevision: 'rev-1', kind, agentMessage: null }, 'rev-1', active(), tip)).toBeNull();
  });
});

describe('groups that cannot share days and hours', () => {
  it('splits the times that spill past midnight into the next day instead of moving the whole group', () => {
    const plan = resolveSchedule(propose({ add: [{ ...add, dayOffset: 0, times: ['12:00', '23:58'], delayMinutes: 5 }] }), 'rev-1', [], null);
    expect(plan?.reminders.map(item => [item.id, item.days, item.times, item.label])).toEqual([
      ['r0', [0, 1, 2, 5, 6], ['12:05'], 'Cierre'],
      ['r1', [0, 1, 2, 3, 6], ['00:03'], 'Cierre'],
    ]);
    // El teléfono los programa en su día: viernes 25-12-2026 a las 12:05 y sábado 26 a las 00:03.
    const planned = upcomingNotifications(validateReminders(plan?.reminders), new Date(2026, 11, 25).getTime(), false, 2);
    expect(planned.map(item => [new Date(item.at).getDate(), new Date(item.at).getHours(), new Date(item.at).getMinutes()]))
      .toEqual([[25, 12, 5], [26, 0, 3], [26, 12, 5]]);
  });

  it('covers each shift once across the year boundary, including the Tuesday closing', () => {
    const plan = resolveSchedule(propose(), 'rev-1', [], null);
    const dates = upcomingNotifications(plan?.reminders ?? [], new Date(2026, 11, 31, 12).getTime(), false, 7);
    expect(dates.map(({ at }) => {
      const date = new Date(at);
      return [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()];
    })).toEqual([2, 3, 4, 5, 6].map(day => [2027, 1, day, 0, 40]));
  });

  it('applies the day offset and the delay in local calendar arithmetic', () => {
    // Domingo 23:30 con 45 minutos de demora: lunes 00:15.
    expect(shiftedSchedule([0], ['23:30'], 0, 45)).toEqual([{ days: [1], times: ['00:15'] }]);
    // Cierre al día siguiente: de viernes a martes pasa a sábado a miércoles.
    expect(shiftedSchedule([5, 6, 0, 1, 2], ['00:40'], 1, 5)).toEqual([{ days: [0, 1, 2, 3, 6], times: ['00:45'] }]);
    expect(shiftedSchedule([6], ['23:00'], 1, 0)).toEqual([{ days: [0], times: ['23:00'] }]);
  });

  it('blocks duplicates and plans larger than the limit instead of dropping entries', () => {
    expect(resolveSchedule(propose({ add: [{ ...add }, { ...add }] }), 'rev-1', [], null)).toBeNull();
    // El mismo día y hora al aplicar el desplazamiento también es un duplicado.
    expect(resolveSchedule(propose({ add: [
      { ...add, times: ['23:58'], dayOffset: 0, delayMinutes: 5 },
      { ...add, times: ['00:03'], dayOffset: 1, delayMinutes: 0 },
    ] }), 'rev-1', [], null)).toBeNull();
    // Seis recordatorios caben; al separarse en doce por el desplazamiento ya no.
    const six = Array.from({ length: 6 }, (_, day) => ({ ...add, days: [day], times: ['12:00'] }));
    expect(resolveSchedule(propose({ add: six }), 'rev-1', [], null)?.reminders).toHaveLength(6);
    expect(resolveSchedule(propose({ add: six.map(item => ({ ...item, times: ['12:00', '23:58'], delayMinutes: 5 })) }), 'rev-1', [], null)).toBeNull();
  });
});

describe('modifications', () => {
  it('changes only the corrected time and keeps days, condition, independent reminders and the periodic message', () => {
    expect(resolveSchedule(modify({ update: [{ id: 'r0', times: ['00:50'] }] }), 'rev-1', active(), tip))
      .toEqual({ kind: 'modify', reminders: [closing({ times: ['00:50'] }), active()[1]], agentMessage: tip });
    expect(resolveSchedule(modify({ update: [{ id: 'r0', dayOffset: 1 }] }), 'rev-1', active(), tip)?.reminders[0].days).toEqual([0, 1, 2, 3, 4]);
    expect(resolveSchedule(modify({ update: [{ id: 'r1', condition: 'always' }] }), 'rev-1', active(), tip)?.reminders[1])
      .toMatchObject({ id: 'r1', condition: 'always', times: ['18:00'], days: [1, 2, 3, 4, 5] });
  });

  it('adds with a free identifier, removes only what was asked and keeps the rest in order', () => {
    const extra = { label: 'Mañana', days: [1], times: ['08:00'], messages: ['uno', 'dos', 'tres'] };
    expect(resolveSchedule(modify({ add: [extra] }), 'rev-1', active(), tip)?.reminders.map(item => item.id)).toEqual(['r0', 'r1', 'r2']);
    expect(resolveSchedule(modify({ remove: ['r0'], add: [extra] }), 'rev-1', active(), tip)?.reminders.map(item => [item.id, item.label]))
      .toEqual([['r1', 'Propinas'], ['r2', 'Mañana']]);
    expect(resolveSchedule(modify({ agentMessage: null }), 'rev-1', active(), tip)).toEqual({ kind: 'modify', reminders: active(), agentMessage: null });
    expect(resolveSchedule(modify({ add: [extra], agentMessage: { ...tip, topic: 'Otro' } }), 'rev-1', [], null))
      .toMatchObject({ reminders: [{ id: 'r0', label: 'Mañana' }], agentMessage: { topic: 'Otro' } });
  });

  it('keeps the identifier of an updated reminder and adds the group that spills over', () => {
    const plan = resolveSchedule(modify({ update: [{ id: 'r0', times: ['12:00', '23:58'], dayOffset: 0, delayMinutes: 5 }] }), 'rev-1', active(), null);
    expect(plan?.reminders.map(item => [item.id, item.days, item.times])).toEqual([
      ['r0', [0, 1, 2, 3, 6], ['12:05']],
      ['r1', [1, 2, 3, 4, 5], ['18:00']],
      ['r2', [0, 1, 2, 3, 4], ['00:03']],
    ]);
  });
});

describe('fail closed', () => {
  it.each([
    ['not an object', null],

    ['an unsupported rotation', modify({ update: [{ id: 'r0', times: ['00:40'], rotation: 'alternating' }] })],
    ['null days', modify({ update: [{ id: 'r0', days: null }] })],
    ['an earlier version', propose({ version: 1 })],
    ['a missing version', { ...propose(), version: undefined }],
    ['another revision', propose({ baseRevision: 'rev-2' })],
    ['a missing revision', propose({ baseRevision: undefined })],
    ['an unknown kind', propose({ kind: 'delete' })],
    ['a proposal without additions', propose({ add: [] })],
    ['a proposal without the list of additions', propose({ add: undefined })],
    ['a proposal that removes', propose({ remove: ['r0'] })],
    ['a proposal that updates', propose({ update: [{ id: 'r0', times: ['09:00'] }] })],
    ['a change without a reminder', propose({ add: [{ ...add, days: [] }] })],
    ['an impossible day', propose({ add: [{ ...add, days: [7] }] })],
    ['a day that is not a number', propose({ add: [{ ...add, days: ['1'] }] })],
    ['an impossible hour', propose({ add: [{ ...add, times: ['24:00'] }] })],
    ['an hour without the format', propose({ add: [{ ...add, times: ['9:00'] }] })],
    ['a change without hours', propose({ add: [{ ...add, times: [] }] })],
    ['too many hours', propose({ add: [{ ...add, times: Array.from({ length: 25 }, (_, i) => `${String(i).padStart(2, '0')}:00`) }] })],
    ['an unknown condition', propose({ add: [{ ...add, condition: 'maybe' }] })],
    ['blank messages', propose({ add: [{ ...add, messages: [' '] }] })],
    ['a change without messages', propose({ add: [{ ...add, messages: [] }] })],
    ['too many messages', propose({ add: [{ ...add, messages: ['a', 'b', 'c', 'd', 'e', 'f'] }] })],
    ['a message that is not text', propose({ add: [{ ...add, messages: ['a', 1] }] })],
    ['a day offset out of range', propose({ add: [{ ...add, dayOffset: 2 }] })],
    ['a day offset that is not a number', propose({ add: [{ ...add, dayOffset: '1' }] })],
    ['a negative delay', propose({ add: [{ ...add, delayMinutes: -5 }] })],
    ['a fractional delay', propose({ add: [{ ...add, delayMinutes: 1.5 }] })],
    ['a delay over the limit', propose({ add: [{ ...add, delayMinutes: MAX_REMINDER_DELAY + 1 }] })],
    ['a label that is not text', propose({ add: [{ ...add, label: 5 }] })],
    ['additions that are not a list', propose({ add: 'x' })],
    ['an addition that is not an object', propose({ add: ['x'] })],
    ['removals that are not identifiers', modify({ remove: [1] })],
    ['a modification of an unknown reminder', modify({ update: [{ id: 'r9', times: ['09:00'] }] })],
    ['the removal of an unknown reminder', modify({ remove: ['r9'] })],
    ['an update without changes', modify({ update: [{ id: 'r0' }] })],
    ['an update repeated', modify({ update: [{ id: 'r0', times: ['09:00'] }, { id: 'r0', condition: 'always' }] })],
    ['a reminder updated and removed', modify({ update: [{ id: 'r0', times: ['09:00'] }], remove: ['r0'] })],
    ['a modification that changes nothing', modify()],
    ['a modification that changes nothing', modify({ add: [], update: [], remove: [] })],
  ])('rejects %s and leaves the active plan alone', (_name, value) => {
    expect(resolve(value, 'rev-1', value?.kind === 'propose' ? [] : active(), tip)).toBeNull();
  });

  it('rejects implicit replacement of active reminders', () => {
    expect(resolve(propose(), 'rev-1', active(), tip)).toBeNull();
  });

  it('accepts a delay at the limit and sorts and de-duplicates repeated values', () => {
    const plan = resolveSchedule(propose({ add: [{ ...add, days: [2, 5, 5, 0], times: ['00:40', '00:40'], dayOffset: 1, delayMinutes: MAX_REMINDER_DELAY }] }), 'rev-1', [], null);
    expect(plan?.reminders).toEqual([closing({ days: [1, 3, 6], times: ['12:40'], event: { days: [0, 2, 5], times: ['00:40'], dayOffset: 1, delayMinutes: MAX_REMINDER_DELAY } })]);
    expect(resolveSchedule(propose(), '', [], null)).toBeNull();
    expect(resolveSchedule(propose({ baseRevision: '' }), '', [], null)).toBeNull();
  });
});

describe('correcciones sobre un plan guardado', () => {
  const delayed = () => resolveSchedule(propose({ add: [{ ...add, delayMinutes: 5 }] }), 'rev-1', [], null)!;
  const change = (update: object, current = (delayed() as { reminders: Reminder[] }).reminders) =>
    resolveSchedule({ version: 2, baseRevision: 'rev-1', kind: 'modify', update: [{ id: 'r0', ...update }] }, 'rev-1', current, null) as { reminders: Reminder[] } | null;

  it('cambia la demora sobre el evento, sin sumarla a la anterior', () => {
    expect(change({ delayMinutes: 10 })?.reminders[0].times).toEqual(['00:50']);
  });
  it('conserva la demora al corregir la hora del evento', () => {
    expect(change({ times: ['01:00'] })?.reminders[0].times).toEqual(['01:05']);
  });
  it('no deja que un solape anterior impida cambiar otro aviso, pero sí crear uno nuevo', () => {
    const base: Reminder = { id: 'r0', label: 'a', days: [1], times: ['20:00'], condition: 'always', messages: ['x'] };
    const plan = [base, { ...base, id: 'r1', condition: 'no_expense' as const }, { ...base, id: 'r2', times: ['09:00'] }];
    const resolve = (times: string[]) => resolveSchedule({ version: 2, baseRevision: 'rev-1', kind: 'modify', update: [{ id: 'r2', times }] }, 'rev-1', plan, null);
    expect(resolve(['10:00'])).not.toBeNull();
    expect(resolve(['20:00'])).toBeNull();
  });
});
