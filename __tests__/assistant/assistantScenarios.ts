import type { Reminder } from '../../src/assistant/reminderPlan';

export type AssistantScenario = {
  id: string;
  category: string;
  now: number;
  zone: string;
  locale: 'en' | 'es';
  actor: string;
  messages: string[];
  initial: Reminder[];
  value: unknown;
  expected: 'propose' | 'modify' | 'question' | 'info' | 'cancel' | 'invalid';
  expectedDays?: number[];
  expectedTimes?: string[];
  expectedActionCount?: number;
};

const REVISION = 'case-0001';
const WEEKDAY_PLAN: Reminder = {
  id: 'r0', label: 'Shift end', days: [1, 2, 3, 4, 5], times: ['18:00'],
  condition: 'always', messages: ['Log your shift'],
};
const add = (fields: Record<string, unknown> = {}) => ({
  label: 'Shift end', days: [1, 2, 3, 4, 5], times: ['18:00'], dayOffset: 0,
  delayMinutes: 0, condition: 'always', messages: ['Log your shift'], ...fields,
});
const propose = (item: unknown = add(), fields: Record<string, unknown> = {}) => ({
  version: 2, baseRevision: REVISION, kind: 'propose', add: [item], ...fields,
});
const modify = (fields: Record<string, unknown>) => ({ version: 2, baseRevision: REVISION, kind: 'modify', ...fields });
const question = { version: 2, baseRevision: REVISION, kind: 'question' };
const info = { version: 2, baseRevision: REVISION, kind: 'info' };
const cancel = { version: 2, baseRevision: REVISION, kind: 'cancel' };
const now = new Date(2026, 11, 25, 12, 0).getTime();

/** Synthetic, provider-free baseline. Each row is a complete replay input and a behavioral oracle. */
export const assistantScenarios: AssistantScenario[] = [
  { id: 'shift-weekdays', category: 'routine', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Remind me after weekday shifts'], initial: [], value: propose(), expected: 'propose', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['18:00'], expectedActionCount: 1 },
  { id: 'night-shift-rollover', category: 'time', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['Trabajo de viernes a martes, cierro a las 00:40 del día siguiente'], initial: [], value: propose(add({ days: [5, 6, 0, 1, 2], times: ['00:40'], dayOffset: 1 })), expected: 'propose', expectedDays: [0, 1, 2, 3, 6], expectedTimes: ['00:40'], expectedActionCount: 1 },
  { id: 'night-shift-five-minute-delay', category: 'time', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['A las 00:40 y cinco minutos después'], initial: [], value: propose(add({ days: [5, 6, 0, 1, 2], times: ['00:40'], dayOffset: 1, delayMinutes: 5 })), expected: 'propose', expectedDays: [0, 1, 2, 3, 6], expectedTimes: ['00:45'], expectedActionCount: 1 },
  { id: 'late-evening-crosses-midnight', category: 'time', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['At 23:58, wait five minutes'], initial: [], value: propose(add({ days: [5], times: ['23:58'], delayMinutes: 5 })), expected: 'propose', expectedDays: [6], expectedTimes: ['00:03'], expectedActionCount: 1 },
  { id: 'split-shift-two-times', category: 'routine', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Lunch and end of shift'], initial: [], value: propose(add({ times: ['12:00', '18:00'] })), expected: 'propose', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['12:00', '18:00'], expectedActionCount: 1 },
  { id: 'variable-income-tip-independent', category: 'income', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['Las propinas cambian, pero recuérdame anotarlas'], initial: [], value: propose(add({ condition: 'no_expense' }), { agentMessage: { days: [1, 3, 5], times: ['17:00'], topic: 'Un consejo de ahorro' } }), expected: 'propose', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['18:00'], expectedActionCount: 1 },
  { id: 'structured-four-text-five', category: 'legacy-text-vs-data', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['The old summary says five days; the structured proposal specifies four.'], initial: [], value: propose(add({ days: [1, 2, 3, 4] })), expected: 'propose', expectedDays: [1, 2, 3, 4], expectedTimes: ['18:00'], expectedActionCount: 1 },
  { id: 'typo-still-explicit-time', category: 'language', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['remind me at 6pm aftr work'], initial: [], value: propose(add({ times: ['18:00'] })), expected: 'propose', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['18:00'], expectedActionCount: 1 },
  { id: 'ambiguous-one-oclock', category: 'ambiguity', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Remind me at one'], initial: [], value: question, expected: 'question' },
  { id: 'question-does-not-carry-plan', category: 'ambiguity', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['¿A la una de la tarde o de la mañana?'], initial: [], value: question, expected: 'question' },
  { id: 'negated-no-reminder', category: 'negation', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Actually do not remind me today'], initial: [WEEKDAY_PLAN], value: info, expected: 'info' },
  { id: 'keep-existing-on-cancel', category: 'correction', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['Cancela la propuesta nueva'], initial: [WEEKDAY_PLAN], value: cancel, expected: 'cancel' },
  { id: 'edit-time-only', category: 'correction', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Change it to 19:00'], initial: [WEEKDAY_PLAN], value: modify({ update: [{ id: 'r0', times: ['19:00'] }] }), expected: 'modify', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['19:00'], expectedActionCount: 1 },
  { id: 'edit-condition-only', category: 'correction', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['Solo si hoy no anoté gastos'], initial: [WEEKDAY_PLAN], value: modify({ update: [{ id: 'r0', condition: 'no_expense' }] }), expected: 'modify', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['18:00'], expectedActionCount: 1 },
  { id: 'edit-adds-independent-reminder', category: 'correction', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Also add a morning check'], initial: [WEEKDAY_PLAN], value: modify({ add: [add({ label: 'Morning', days: [1, 2, 3, 4, 5], times: ['08:00'] })] }), expected: 'modify', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['18:00'], expectedActionCount: 2 },
  { id: 'edit-removes-requested-only', category: 'correction', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Remove the shift reminder'], initial: [WEEKDAY_PLAN], value: modify({ remove: ['r0'] }), expected: 'modify', expectedActionCount: 0 },
  { id: 'preserve-days-on-hour-correction', category: 'correction', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['La hora era 20:15'], initial: [WEEKDAY_PLAN], value: modify({ update: [{ id: 'r0', times: ['20:15'] }] }), expected: 'modify', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['20:15'], expectedActionCount: 1 },
  { id: 'preserve-independent-existing-reminder', category: 'correction', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Move the shift reminder'], initial: [WEEKDAY_PLAN, { ...WEEKDAY_PLAN, id: 'r1', label: 'Bills', days: [1], times: ['09:00'] }], value: modify({ update: [{ id: 'r0', times: ['19:00'] }] }), expected: 'modify', expectedDays: [1, 2, 3, 4, 5], expectedTimes: ['19:00'], expectedActionCount: 2 },
  { id: 'partial-date-update', category: 'correction', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Only change Monday to Sunday'], initial: [WEEKDAY_PLAN], value: modify({ update: [{ id: 'r0', days: [0] }] }), expected: 'modify', expectedDays: [0], expectedTimes: ['18:00'], expectedActionCount: 1 },
  { id: 'invalid-day-list', category: 'invalid-list', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Some days'], initial: [], value: propose(add({ days: [1, 8] })), expected: 'invalid' },
  { id: 'invalid-time-list', category: 'invalid-list', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['A las nueve'], initial: [], value: propose(add({ times: ['9:00'] })), expected: 'invalid' },
  { id: 'empty-days', category: 'invalid-list', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['No days'], initial: [], value: propose(add({ days: [] })), expected: 'invalid' },
  { id: 'unknown-active-id', category: 'invalid-list', now, zone: 'America/New_York', locale: 'en', messages: ['Edit missing reminder'], actor: 'planner', initial: [WEEKDAY_PLAN], value: modify({ update: [{ id: 'r9', times: ['19:00'] }] }), expected: 'invalid' },
  { id: 'duplicate-slot', category: 'invalid-list', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['Dos avisos iguales'], initial: [], value: propose(add(), { add: [add(), add()] }), expected: 'invalid' },
  { id: 'unsupported-alternating-weeks', category: 'rotation', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Every other week'], initial: [], value: propose(add({ rotation: 'alternating' })), expected: 'invalid' },
  { id: 'stale-response-revision', category: 'stale-response', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Reply belongs to an older turn'], initial: [], value: { ...propose(), baseRevision: 'old-turn' }, expected: 'invalid' },
  { id: 'response-kind-question', category: 'response-shape', now, zone: 'America/New_York', locale: 'es', actor: 'planner', messages: ['Primero confirma la hora'], initial: [], value: question, expected: 'question' },
  { id: 'response-kind-info', category: 'response-shape', now, zone: 'America/New_York', locale: 'en', actor: 'coach', messages: ['Explain what active means'], initial: [WEEKDAY_PLAN], value: info, expected: 'info' },
  { id: 'response-kind-cancel', category: 'response-shape', now, zone: 'America/New_York', locale: 'en', actor: 'coach', messages: ['Discard this draft'], initial: [WEEKDAY_PLAN], value: cancel, expected: 'cancel' },
  { id: 'text-only-legacy-rejected', category: 'legacy-response', now, zone: 'America/New_York', locale: 'en', actor: 'planner', messages: ['Five weekday reminders are ready'], initial: [], value: { text: 'Five weekday reminders are ready' }, expected: 'invalid' },
];
