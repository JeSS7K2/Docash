import notifee from '@notifee/react-native';
import { syncSubscriptionReminders, subscriptionReminderAt, subscriptionReminderId } from '../../src/notifications/subscriptions';
import { createSubscription } from '../../src/db/subscriptions';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import { useSettings } from '../../src/state/useSettings';
import type { Database } from '@nozbe/watermelondb';
import type Subscription from '../../src/db/models/Subscription';

const notifeeMock = notifee as unknown as {
  requestPermission: jest.Mock;
  createTriggerNotification: jest.Mock;
  cancelTriggerNotification: jest.Mock;
};

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  const pending = new Map();
  jest.mocked(notifee.getTriggerNotifications).mockImplementation(async () => [...pending.values()]);
  notifeeMock.createTriggerNotification.mockImplementation(async (notification, trigger) => {
    pending.set(notification.id, { notification, trigger });
    return notification.id;
  });
  notifeeMock.cancelTriggerNotification.mockImplementation(async id => { pending.delete(id); });
  notifeeMock.createTriggerNotification.mockClear();
  notifeeMock.cancelTriggerNotification.mockClear();
  notifeeMock.requestPermission.mockClear();
  useSettings.setState({ notifySubscriptions: true, subscriptionRemindDaysBefore: 1, reminderHour: 20 });
});

afterEach(() => {
  useSettings.setState({ notifySubscriptions: false, subscriptionRemindDaysBefore: 1 });
});

const FUTURE_CHARGE = Date.now() + 10 * 24 * 60 * 60 * 1000;

async function activeSub(nextCharge = FUTURE_CHARGE): Promise<Subscription> {
  return createSubscription(db, {
    name: 'Spotify',
    amountCents: 999,
    currencyCode: 'USD',
    frequency: 'monthly',
    scheduleDay: new Date(nextCharge).getDate(),
    nextCharge,
  });
}

describe('subscriptionReminderAt', () => {
  it('lands daysBefore the charge date at the configured local hour', () => {
    const charge = new Date(2026, 5, 20, 9, 30).getTime();
    const at = subscriptionReminderAt(charge, 2, 20);
    expect(new Date(at).getDate()).toBe(18);
    expect(new Date(at).getHours()).toBe(20);
    expect(new Date(at).getMinutes()).toBe(0);
    // 0 días = el mismo día del cobro, a la hora elegida.
    const sameDay = subscriptionReminderAt(charge, 0, 8);
    expect(new Date(sameDay).getDate()).toBe(20);
    expect(new Date(sameDay).getHours()).toBe(8);
  });
});

describe('syncSubscriptionReminders', () => {
  it('schedules one private trigger per active subscription', async () => {
    const sub = await activeSub();
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).toHaveBeenCalledTimes(1);
    const [notification, trigger] = notifeeMock.createTriggerNotification.mock.calls[0];
    expect(notification.id).toBe(subscriptionReminderId(sub.id));
    expect(notification.body).not.toContain('Spotify');
    expect(notification.android.channelId).toBe('docash-subscriptions');
    expect(notification.android.visibility).toBe(-1); // SECRET: sin contenido en lockscreen
    expect(trigger.type).toBe(0);
    expect(trigger.timestamp).toBe(subscriptionReminderAt(FUTURE_CHARGE, 1, 20));
  });

  it('deduplicates: a second sync does not reschedule the same occurrence', async () => {
    await activeSub();
    await syncSubscriptionReminders(db);
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).toHaveBeenCalledTimes(1);
  });

  it('does not schedule when the reminder moment is already past', async () => {
    await createSubscription(db, {
      name: 'Soon',
      amountCents: 500,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: new Date().getDate(),
      nextCharge: Date.now() + 1 * 60 * 60 * 1000, // dentro de 1 h: aviso (ayer) ya pasó
    });
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).not.toHaveBeenCalled();
  });

  it('skips paused subscriptions and respects the opt-in', async () => {
    const sub = await activeSub();
    await db.write(() => sub.update(s => { s.status = 'paused'; }));
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).not.toHaveBeenCalled();

    useSettings.setState({ notifySubscriptions: false });
    await activeSub();
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).not.toHaveBeenCalled();
  });

  it('cancels the trigger when the opt-in is turned off', async () => {
    const sub = await activeSub();
    await syncSubscriptionReminders(db);
    useSettings.setState({ notifySubscriptions: false });
    await syncSubscriptionReminders(db);
    expect(notifeeMock.cancelTriggerNotification).toHaveBeenCalledWith(subscriptionReminderId(sub.id));
  });

  it('restores after opt-in and cancels after deletion', async () => {
    const sub = await activeSub();
    await syncSubscriptionReminders(db);
    useSettings.setState({ notifySubscriptions: false });
    await syncSubscriptionReminders(db);
    useSettings.setState({ notifySubscriptions: true });
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).toHaveBeenCalledTimes(2);
    await db.write(() => sub.destroyPermanently());
    await syncSubscriptionReminders(db);
    expect(await notifee.getTriggerNotifications()).toHaveLength(0);
  });

  it('does not schedule without permission', async () => {
    await activeSub();
    notifeeMock.requestPermission.mockResolvedValueOnce({ authorizationStatus: 0 });
    await syncSubscriptionReminders(db, Date.now(), true);
    expect(notifeeMock.createTriggerNotification).not.toHaveBeenCalled();
    expect(useSettings.getState().notifySubscriptions).toBe(false);
  });

  it('reschedules with a new dedupe key when next_charge changes', async () => {
    const sub = await activeSub();
    await syncSubscriptionReminders(db);
    await db.write(() => sub.update(s => { s.nextCharge = FUTURE_CHARGE + 24 * 60 * 60 * 1000; }));
    await syncSubscriptionReminders(db);
    expect(notifeeMock.createTriggerNotification).toHaveBeenCalledTimes(2);
  });
});
