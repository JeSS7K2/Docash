import { getMessaging, getToken, onMessage, setBackgroundMessageHandler, type FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';
import { cloudRequest } from '../cloud/api';
import { authHeaders } from '../cloud/session';
import { useCloud } from '../cloud/useCloud';
import { readAgentAvatar } from './agentReminders';
import { reminderChannel } from './channel';

let registered: string | undefined;

/** Registra el teléfono para push. Sin Firebase o sin Google Play no hace nada. */
export async function registerDevice(): Promise<void> {
  try {
    const token = await getToken(getMessaging());
    // Una sesión nueva vuelve a registrarse.
    const key = `${(await authHeaders()).Authorization}|${token}`;
    if (key === registered) return;
    await cloudRequest('/api/push/device', { method: 'PUT', body: JSON.stringify({ token }) });
    registered = key;
  } catch (error) {
    console.warn('[notifications] device registration', error);
  }
}

async function show(message: FirebaseMessagingTypes.RemoteMessage): Promise<void> {
  const { title, body } = message.data ?? {};
  if (typeof body !== 'string') return;
  const base = await reminderChannel();
  const avatar = readAgentAvatar(useCloud.getState().email ?? 'local');
  await notifee.displayNotification({
    id: 'docash-agent-message',
    title: typeof title === 'string' ? title : 'Docash',
    body,
    android: { ...base, ...(avatar ? { largeIcon: avatar, circularLargeIcon: true } : {}) },
  });
}

/** Se registra al cargar la app: Android la despierta para entregar el mensaje. */
export function listenForAgentPush(): void {
  try {
    setBackgroundMessageHandler(getMessaging(), show);
    onMessage(getMessaging(), show);
  } catch (error) {
    console.warn('[notifications] push unavailable', error);
  }
}
