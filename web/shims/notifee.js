// Avisos en la PWA: solo inmediatos y con permiso. El navegador no permite
// programar avisos locales con la app cerrada, así que los triggers no hacen nada.
const granted = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';
const status = () => ({ authorizationStatus: granted() ? 1 : 0 });

export default {
  async requestPermission() {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    return status();
  },
  async getNotificationSettings() { return status(); },
  async getTriggerNotifications() { return []; },
  async createChannel(channel) { return channel.id; },
  async createTriggerNotification() {},
  async cancelTriggerNotification() {},
  async displayNotification({ id, title, body }) {
    if (!granted() || !navigator.serviceWorker) { return; }
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.showNotification(title, { body, tag: id, icon: '/icons/icon-192.png' });
  },
};
export const TriggerType = { TIMESTAMP: 0 };
export const AlarmType = { SET_AND_ALLOW_WHILE_IDLE: 1, SET_EXACT_AND_ALLOW_WHILE_IDLE: 3 };
export const AndroidNotificationSetting = { DISABLED: 0, ENABLED: 1 };
export const RepeatFrequency = { NONE: -1, HOURLY: 0, DAILY: 1, WEEKLY: 2 };
export const AndroidVisibility = { SECRET: -1, PRIVATE: 0, PUBLIC: 1 };
