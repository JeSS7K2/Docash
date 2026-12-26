import notifee from '@notifee/react-native';
import { upcomingNotifications, validateReminders } from '../../src/assistant/reminderPlan';
import { localDay, saveReminders, scheduledReminders, setPlusActive } from '../../src/notifications/agentReminders';
import { syncReminders } from '../../src/notifications/reminderSync';
import { savePersona } from '../../src/assistant/persona';
import { useSettings } from '../../src/state/useSettings';
import { createTestDatabase } from '../../src/db/testDb';

const reminder = { label: 'Noche', times: ['20:00'], days: [0, 1, 2, 3, 4, 5, 6], condition: 'no_expense', messages: ['uno', 'dos'] };
// Viernes 25-12-2026 a las 12:00 locales.
const noon = new Date(2026, 11, 25, 12, 0).getTime();

it('retries a failed alarm with its stable id after scheduling the remaining slots', async () => {
  const create = jest.mocked(notifee.createTriggerNotification);
  create.mockClear().mockRejectedValueOnce(new Error('temporary'));
  useSettings.setState({ reminderEnabled: true, reminderHour: 20 });
  await syncReminders(createTestDatabase(), 'retry-device');
  const ids = create.mock.calls.map(([item]) => item.id);
  expect(ids[0]).toBeDefined();
  expect(ids[ids.length - 1]).toBe(ids[0]);
  expect(new Set(ids).size).toBe(ids.length - 1);
  expect(ids.length).toBeGreaterThan(12);
});

it('keeps only usable reminders from the AI', () => {
  expect(validateReminders([{ ...reminder, times: ['25:00'] }, { ...reminder, days: [9] }, { ...reminder, messages: [' '] }, 'x'])).toEqual([]);
  expect(validateReminders([{ ...reminder, times: ['20:00', '09:00', '20:00'], condition: 'otra' }])[0])
    .toMatchObject({ id: 'r0', times: ['09:00', '20:00'], condition: 'always' });
});

it('plans local times, skips today when there is already an expense and alternates texts', () => {
  const list = validateReminders([reminder]);
  const planned = upcomingNotifications(list, noon, false, 3);
  expect(planned.map(item => new Date(item.at).getDate())).toEqual([25, 26, 27]);
  expect(new Date(planned[0].at).getHours()).toBe(20);
  expect(planned[0].body).not.toBe(planned[1].body);
  expect(upcomingNotifications(list, noon, true, 3).map(item => new Date(item.at).getDate())).toEqual([26, 27]);
  expect(upcomingNotifications(validateReminders([{ ...reminder, days: [6] }]), noon, false, 7)).toHaveLength(1);
});

it('speaks as the agent only for Plus and drops the basic one it replaces', () => {
  const profile = 'plan@example.test';
  useSettings.setState({ reminderEnabled: true, reminderHour: 20, locale: 'es' });
  savePersona(profile, { id: 'friendly', name: 'Sol' });
  saveReminders(profile, validateReminders([reminder]));
  expect(scheduledReminders(profile)).toMatchObject([{ id: 'basic', title: 'Docash', agent: false }]);
  setPlusActive(profile, true);
  expect(scheduledReminders(profile)).toMatchObject([{ id: 'r0', title: 'Sol', agent: true }]);
  saveReminders(profile, validateReminders([{ ...reminder, condition: 'always' }]));
  expect(scheduledReminders(profile).map(item => [item.id, item.title])).toEqual([['r0', 'Sol'], ['basic', 'Sol']]);
});

it('replaces the alarms on the phone, each with a channel', async () => {
  const create = jest.mocked(notifee.createTriggerNotification);
  create.mockClear();
  jest.mocked(notifee.getTriggerNotificationIds).mockResolvedValueOnce(['docash-rem-old', 'recurring-1']);
  useSettings.setState({ reminderEnabled: true, reminderHour: 20 });
  await syncReminders(createTestDatabase(), 'local');
  expect(notifee.cancelTriggerNotification).toHaveBeenCalledWith('docash-rem-old');
  expect(notifee.cancelTriggerNotification).not.toHaveBeenCalledWith('recurring-1');
  expect(create.mock.calls.length).toBeGreaterThanOrEqual(13);
  expect(create.mock.calls[0][0]).toMatchObject({ title: 'Docash', android: { channelId: 'docash-reminders' } });
  create.mockClear();
  useSettings.setState({ reminderEnabled: false });
  await syncReminders(createTestDatabase(), 'local');
  expect(create).not.toHaveBeenCalled();
  expect(localDay(noon)).toBe('2026-12-25');
});
