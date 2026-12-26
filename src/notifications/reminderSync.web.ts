import type { Database } from '@nozbe/watermelondb';
import { cloudRequest } from '../cloud/api';
import { lastExpenseAt, localDay, readAgentMessage, scheduledReminders } from './agentReminders';

// La PWA no usa los tipos DOM: chocarían con los de React Native.
declare const window: any;
declare const navigator: any;
declare const Notification: any;

const supported = () => typeof Notification !== 'undefined' && Boolean(navigator.serviceWorker) && 'PushManager' in window;

export async function requestReminderPermission(): Promise<boolean> {
  if (!supported()) return false;
  if (Notification.permission === 'default') await Notification.requestPermission();
  return Notification.permission === 'granted';
}

const bytes = (text: string) => Uint8Array.from(window.atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char: string) => char.charCodeAt(0));

let queue: Promise<void> = Promise.resolve();

/** Con la app cerrada no se puede programar nada aquí: avisa el servidor (Web Push). */
export function syncReminders(db: Database, profile: string): Promise<void> {
  queue = queue.catch(() => {}).then(() => upload(db, profile));
  return queue;
}

async function upload(db: Database, profile: string): Promise<void> {
  // Sin sesión no hay a quién avisar.
  if (profile === 'local' || !supported() || Notification.permission !== 'granted') return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  let subscription = await registration.pushManager.getSubscription();
  const reminders = scheduledReminders(profile);
  // El mensaje periódico del agente también necesita la suscripción.
  if (!reminders.length && !readAgentMessage(profile)) {
    if (!subscription) return;
    await cloudRequest('/api/push', { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) });
    await subscription.unsubscribe();
    return;
  }
  if (!subscription) {
    const { publicKey } = await cloudRequest<{ publicKey: string }>('/api/push/key');
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  }
  const last = await lastExpenseAt(db);
  await cloudRequest('/api/push', {
    method: 'PUT',
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      lastExpenseDay: last === null ? null : localDay(last),
      reminders,
    }),
  });
}

// En la web la hora la pone el servidor.
export const exactAlarmsAllowed = async (): Promise<boolean> => true;
export const openExactAlarmSettings = async (): Promise<void> => {};
