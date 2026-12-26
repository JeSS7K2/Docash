import notifee, { AlarmType, AndroidNotificationSetting, TriggerType } from '@notifee/react-native';
import type { Database } from '@nozbe/watermelondb';
import { upcomingNotifications } from '../assistant/reminderPlan';
import { translate } from '../i18n';
import { useSettings } from '../state/useSettings';
import { lastExpenseAt, localDay, readAgentAvatar, scheduledReminders } from './agentReminders';

const PREFIX = 'docash-rem-';

/** Si el sistema deja mostrar avisos; pide permiso la primera vez. */
export async function requestReminderPermission(): Promise<boolean> {
  try {
    // Se pregunta antes: en Android, dos peticiones a la vez dejan una sin respuesta.
    if ((await notifee.getNotificationSettings()).authorizationStatus >= 1) return true;
    return (await notifee.requestPermission()).authorizationStatus >= 1;
  } catch {
    return false;
  }
}

/** Sin este permiso Android agrupa las alarmas y pueden llegar mucho más tarde. */
export async function exactAlarmsAllowed(): Promise<boolean> {
  try {
    return (await notifee.getNotificationSettings()).android?.alarm !== AndroidNotificationSetting.DISABLED;
  } catch {
    return true;
  }
}

export const openExactAlarmSettings = (): Promise<void> => notifee.openAlarmPermissionSettings().catch(() => {});

let queue: Promise<void> = Promise.resolve();

/** Reprograma en el teléfono los próximos avisos. Se llama al abrir y al cambiar algo. */
export function syncReminders(db: Database, profile: string): Promise<void> {
  // En fila: dos a la vez podrían dejar avisos duplicados o borrados.
  queue = queue.catch(() => {}).then(() => reschedule(db, profile));
  return queue;
}

async function reschedule(db: Database, profile: string): Promise<void> {
  const pending = await notifee.getTriggerNotificationIds();
  await Promise.all(pending.filter(id => id.startsWith(PREFIX)).map(id => notifee.cancelTriggerNotification(id)));
  const reminders = scheduledReminders(profile);
  if (!reminders.length || !(await requestReminderPermission())) return;
  const last = await lastExpenseAt(db);
  const spentToday = last !== null && localDay(last) === localDay(Date.now());
  const channelId = await notifee.createChannel({ id: 'docash-reminders', name: translate(useSettings.getState().locale, 'notif.daily') });
  const avatar = readAgentAvatar(profile);
  const alarm = await exactAlarmsAllowed() ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE : AlarmType.SET_AND_ALLOW_WHILE_IDLE;
  const byId = new Map(reminders.map(item => [item.id, item]));
  // Retry failed slots once with the same ids. One failure must not drop the rest of the week.
  const schedule = async (planned: ReturnType<typeof upcomingNotifications>[number]) => {
    const reminder = byId.get(planned.reminderId)!;
    await notifee.createTriggerNotification({
      id: `${PREFIX}${planned.id}`,
      title: reminder.title,
      body: planned.body,
      android: {
        channelId,
        pressAction: { id: 'default' },
        ...(reminder.agent && avatar ? { largeIcon: avatar, circularLargeIcon: true } : {}),
      },
    }, {
      type: TriggerType.TIMESTAMP,
      timestamp: planned.at,
      alarmManager: { type: alarm },
    });
  };
  const retry = [];
  for (const planned of upcomingNotifications(reminders, Date.now(), spentToday)) {
    try { await schedule(planned); } catch { retry.push(planned); }
  }
  // Un fallo repetido no deja sin programar a los demás; se informa al final.
  let failure: unknown;
  for (const planned of retry) {
    try { await schedule(planned); } catch (error) { failure ??= error; }
  }
  if (failure) throw failure;
}
