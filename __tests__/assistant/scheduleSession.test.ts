import { MMKV } from 'react-native-mmkv';
import { createScheduleSession } from '../../src/assistant/scheduleSession';
import { readAgentMessage, readReminders, saveAgentMessage, saveReminders } from '../../src/notifications/agentReminders';

const tip = { label: 'Propinas', times: ['00:40'], days: [1, 2, 5, 6, 0], dayOffset: 1, delayMinutes: 0,
  condition: 'always', messages: ['¿Propinas?', 'Anota tus propinas', 'Fin del turno'] };
const propose = { version: 2, baseRevision: 'first', kind: 'propose', add: [tip] };
const grant = async () => true;
function setup(profile: string) {
  const session = createScheduleSession(profile);
  const draft = session.begin('first').receive(propose);
  if (!draft || !('revision' in draft)) { throw Error('Expected an actionable draft'); }
  return { session, draft };
}

it('invalidates the old button even if a correction fails, and ignores late replies', async () => {
  const { session, draft } = setup('correction');
  const slow = session.begin('slow');
  const retry = session.begin('retry');
  expect(slow.receive({ ...propose, baseRevision: 'slow' })).toBeNull();
  expect(retry.receive({ ...propose, baseRevision: 'retry', add: [{ ...tip, days: [8] }] })).toBeNull();
  expect(await session.confirm(draft, 'p', grant)).toBe('ignored');
  expect(readReminders('correction')).toEqual([]);
});

it('keeps the base after a question but never restores an old actionable card', async () => {
  const { session, draft } = setup('question');
  session.begin('q').receive({ version: 2, baseRevision: 'q', kind: 'question' });
  expect(await session.confirm(draft, 'p', grant)).toBe('ignored');
  const edit = session.begin('edit');
  expect(edit.request.reminders).toEqual(draft.reminders);
  expect(edit.receive({ version: 2, baseRevision: 'edit', kind: 'modify', update: [{ id: 'r0', times: ['00:45'] }] }))
    .toMatchObject({ reminders: [{ days: [0, 1, 2, 3, 6], times: ['00:45'] }] });
  session.begin('cancel').receive({ version: 2, baseRevision: 'cancel', kind: 'cancel' });
  expect(session.begin('after').request.reminders).toEqual([]);
});

it('blocks double taps and invalidates a pending permission on account change', async () => {
  const { session, draft } = setup('switch');
  const pending = session.confirm(draft, 'p', grant);
  const second = session.confirm(draft, 'p', grant);
  session.reset();
  expect(await Promise.all([pending, second])).toEqual(['ignored', 'ignored']);
  expect(readReminders('switch')).toEqual([]);
});

it('preserves active data on denial or concurrent edits and permits a safe retry', async () => {
  const { session, draft } = setup('retry');
  expect(await session.confirm(draft, 'p', async () => false)).toBe('blocked');
  expect(readReminders('retry')).toEqual([]);
  expect(await session.confirm(draft, 'p', grant)).toBe('saved');
  expect(await session.confirm(draft, 'p', grant)).toBe('ignored');
  expect(readReminders('retry')).toEqual(draft.reminders);
  expect(await createScheduleSession('retry').confirm(draft, 'p', grant)).toBe('ignored');
  const other = setup('stale');
  saveReminders('stale', draft.reminders);
  expect(await other.session.confirm(other.draft, 'p', grant)).toBe('stale');
});

it('rejects changes to a reviewed plan during the permission prompt', async () => {
  const { session, draft } = setup('mutated');
  const pending = session.confirm(draft, 'p', grant);
  draft.reminders[0].days.pop();
  expect(await pending).toBe('stale');
  expect(readReminders('mutated')).toEqual([]);
});

it('keeps ids aligned with the Worker when correcting after a removal', () => {
  const { session } = setup('remove-edit');
  const change = (revision: string, fields: object) => session.begin(revision).receive({
    version: 2, kind: 'modify', baseRevision: revision, ...fields,
  });
  change('more', { add: [{ ...tip, label: 'Lunch', times: ['13:00'] }, { ...tip, label: 'Dinner', times: ['21:00'] }] });
  expect(change('remove', { remove: ['r0'] })).toMatchObject({
    reminders: [{ id: 'r0', label: 'Lunch' }, { id: 'r1', label: 'Dinner' }],
  });
  expect(change('time', { update: [{ id: 'r1', times: ['21:30'] }] })).toMatchObject({
    reminders: [{ label: 'Lunch', times: ['13:00'] }, { label: 'Dinner', times: ['21:30'] }],
  });
});

it('reads both legacy keys and keeps the periodic message when editing reminders', () => {
  const storage = new MMKV({ id: 'docash-assistant' });
  const stored = { message: { times: ['12:00'], days: [1], topic: 'Consejo' }, dataPolicyVersion: 'old' };
  storage.set('agentMessage:v1:legacy-plan', JSON.stringify(stored));
  storage.set('reminders:v1:legacy-plan', JSON.stringify([tip]));
  expect(readReminders('legacy-plan')).toHaveLength(1);
  saveReminders('legacy-plan', []);
  expect(readAgentMessage('legacy-plan')).toEqual(stored);
  saveAgentMessage('legacy-plan', null);
  expect(readAgentMessage('legacy-plan')).toBeNull();
  expect(readReminders('legacy-plan')).toEqual([]);
});
