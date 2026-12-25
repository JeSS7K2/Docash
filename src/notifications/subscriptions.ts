import notifee, { AndroidVisibility, TriggerType } from '@notifee/react-native';
import { Q, type Database } from '@nozbe/watermelondb';
import { useSettings } from '../state/useSettings';
import { translate } from '../i18n';
import type Subscription from '../db/models/Subscription';

// Recordatorios de suscripciones (P7-02). Opt-in por preferencia; el aviso es
// un trigger por suscripción (id estable => reprogramar reemplaza, no duplica)
export function subscriptionReminderId(subscriptionId: string): string {
  return `sub-remind-${subscriptionId}`;
}

/**
 * Momento local del aviso: `daysBefore` días antes de la fecha de cobro, a la
 * hora configurada (device local timezone, igual que el resto de avisos).
 */
export function subscriptionReminderAt(
  nextChargeMs: number,
  daysBefore: number,
  hour: number,
): number {
  const d = new Date(nextChargeMs);
  d.setDate(d.getDate() - daysBefore);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

export async function cancelSubscriptionReminder(subscriptionId: string): Promise<void> {
  try {
    await notifee.cancelTriggerNotification(subscriptionReminderId(subscriptionId));
  } catch (error) {
    console.error('[notifications] subscription cancel failed', error);
  }
}

// Serializar cambios rápidos de opt-in y edición.
let pending = Promise.resolve();
export function syncSubscriptionReminders(db: Database, now = Date.now(), ask = false): Promise<void> {
  const task = pending.then(() => reconcile(db, now, ask));
  pending = task.catch(() => {});
  return task;
}

async function reconcile(db: Database, now: number, ask: boolean) {
  const s = useSettings.getState();
  const scheduled = await notifee.getTriggerNotifications();
  const existing = new Map(scheduled.filter(item => item.notification.id?.startsWith('sub-remind-'))
    .map(item => [item.notification.id!, item]));
  let enabled = s.notifySubscriptions;
  if (enabled) {
    const permission = ask ? await notifee.requestPermission() : await notifee.getNotificationSettings();
    enabled = permission.authorizationStatus >= 1;
    if (!enabled && ask) s.setNotifySubscriptions(false);
  }
  const subs = enabled ? await db.get<Subscription>('subscriptions').query(Q.where('status', 'active')).fetch() : [];
  const desired = new Set(subs.map(sub => subscriptionReminderId(sub.id)));
  for (const id of existing.keys()) {
    if (!desired.has(id)) await notifee.cancelTriggerNotification(id);
  }
  if (!subs.length) return;
  const channelId = await notifee.createChannel({ id: 'docash-subscriptions', name: translate(s.locale, 'subs.title') });
  for (const sub of subs) {
    const at = subscriptionReminderAt(sub.nextCharge, s.subscriptionRemindDaysBefore, s.reminderHour);
    const id = subscriptionReminderId(sub.id);
    const prior = existing.get(id);
    if (at <= now) {
      if (prior) await cancelSubscriptionReminder(sub.id);
      continue;
    }
    const body = translate(s.locale, 'notif.subUpcoming');
    if (prior?.trigger?.type === TriggerType.TIMESTAMP && prior.trigger.timestamp === at &&
        prior.notification.body === body) continue;
    await notifee.createTriggerNotification({
      id, title: 'Docash', body, android: { channelId, visibility: AndroidVisibility.SECRET },
    }, { type: TriggerType.TIMESTAMP, timestamp: at });
  }
}
