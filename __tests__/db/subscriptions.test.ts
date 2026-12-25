import type { Database } from '@nozbe/watermelondb';
import {
  createSubscription,
  deleteSubscription,
  fetchSubscriptions,
  fetchSubscriptionCharges,
  fetchSubscriptionSuggestions,
  markSubscriptionCharged,
  setSubscriptionStatus,
  updateSubscription,
} from '../../src/db/subscriptions';
import { createRecurringRule } from '../../src/db/recurring';
import { createTestDatabase } from '../../src/db/testDb';
import { seedDatabase } from '../../src/db/seed';
import type Subscription from '../../src/db/models/Subscription';

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

const NOW = new Date(2026, 5, 15, 10, 0).getTime(); // 2026-06-15 10:00 local

describe('createSubscription', () => {
  it('freezes currency/scale, sets status and computes the next charge', async () => {
    const sub = await createSubscription(
      db,
      { name: 'Spotify', amountCents: 999, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 20 },
      NOW,
    );
    expect(sub.status).toBe('active');
    expect(sub.currencyCode).toBe('USD');
    expect(sub.currencyScale).toBe(2);
    expect(sub.nextCharge).toBe(new Date(2026, 5, 20, 10, 0).getTime());
    expect((await fetchSubscriptions(db)).length).toBe(1);
  });

  it('defaults the schedule day to today and validates input', async () => {
    const sub = await createSubscription(
      db,
      { name: 'Gym', amountCents: 3000, currencyCode: 'EUR', frequency: 'monthly' },
      NOW,
    );
    expect(sub.scheduleDay).toBe(15);
    expect(sub.nextCharge).toBe(new Date(2026, 6, 15, 10, 0).getTime());

    await expect(createSubscription(db, { name: '  ', amountCents: 100, currencyCode: 'USD', frequency: 'monthly' }, NOW)).rejects.toThrow();
    await expect(createSubscription(db, { name: 'X', amountCents: 0, currencyCode: 'USD', frequency: 'monthly' }, NOW)).rejects.toThrow();
    await expect(createSubscription(db, { name: 'X', amountCents: 100, currencyCode: 'AAA', frequency: 'monthly' }, NOW)).rejects.toThrow();
    await expect(createSubscription(db, { name: 'X', amountCents: 100, currencyCode: 'USD', frequency: 'nope' as 'daily' }, NOW)).rejects.toThrow();
  });

  it('supports custom intervals and honors a nextCharge override', async () => {
    const sub = await createSubscription(
      db,
      { name: 'Insurance', amountCents: 50000, currencyCode: 'USD', frequency: 'custom', intervalCount: 3, intervalUnit: 'month', nextCharge: NOW },
      NOW,
    );
    expect(sub.intervalCount).toBe(3);
    expect(sub.intervalUnit).toBe('month');
    expect(sub.nextCharge).toBe(NOW);
  });
});

describe('updateSubscription', () => {
  it('edits fields and recomputes next charge only when the schedule changes', async () => {
    const sub = await createSubscription(
      db,
      { name: 'Old', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 20 },
      NOW,
    );
    const edited = await updateSubscription(db, sub.id, { name: 'New', amountCents: 2000 }, NOW + 1000);
    expect(edited.name).toBe('New');
    expect(edited.amountCents).toBe(2000);
    expect(edited.nextCharge).toBe(new Date(2026, 5, 20, 10, 0).getTime());

    const rescheduled = await updateSubscription(db, sub.id, { scheduleDay: 1 }, NOW + 1000);
    expect(rescheduled.nextCharge).toBe(new Date(2026, 6, 1, 10, 0).getTime());
  });

  it('requires the amount when changing currency (no silent re-denomination)', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 20 },
      NOW,
    );
    await expect(updateSubscription(db, sub.id, { currencyCode: 'EUR' })).rejects.toThrow();
    const changed = await updateSubscription(db, sub.id, { currencyCode: 'EUR', amountCents: 900 });
    expect(changed.currencyCode).toBe('EUR');
    expect(changed.currencyScale).toBe(2);
    expect(changed.amountCents).toBe(900);
  });
});

describe('setSubscriptionStatus', () => {
  it('pauses, resumes without retroactive catch-up beyond the schedule, and cancels', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 10, nextCharge: new Date(2026, 5, 10, 10, 0).getTime() },
      NOW,
    );
    await setSubscriptionStatus(db, sub.id, 'paused', NOW);
    expect((await fetchSubscriptions(db))[0].status).toBe('paused');

    // next_charge quedó en el pasado: reanudar avanza sin crear cargos.
    const resumed = await setSubscriptionStatus(db, sub.id, 'active', NOW);
    expect(resumed.nextCharge).toBe(new Date(2026, 6, 10, 10, 0).getTime());
    expect(await fetchSubscriptionCharges(db, sub.id)).toEqual([]);

    const cancelled = await setSubscriptionStatus(db, sub.id, 'cancelled', NOW);
    expect(cancelled.status).toBe('cancelled');
    expect(await db.get('subscription_charges').query().fetchCount()).toBe(0);
  });
});

describe('markSubscriptionCharged', () => {
  it('appends a charge with the frozen snapshot and advances next_charge', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 15, nextCharge: NOW },
      NOW,
    );
    const result = await markSubscriptionCharged(db, sub.id, NOW);
    expect(result?.charge.amountCents).toBe(1000);
    expect(result?.charge.currencyCode).toBe('USD');
    expect(result?.charge.occurredOn).toBe(NOW);
    expect(result?.nextCharge).toBe(new Date(2026, 6, 15, 10, 0).getTime());
    const charges = await fetchSubscriptionCharges(db, sub.id);
    expect(charges.length).toBe(1);
  });

  it('is idempotent per (subscription, date): repeating does not duplicate or advance twice', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 15, nextCharge: NOW },
      NOW,
    );
    await markSubscriptionCharged(db, sub.id, NOW, NOW);
    const second = await markSubscriptionCharged(db, sub.id, NOW, NOW);
    expect(second).toBeNull();
    const charges = await fetchSubscriptionCharges(db, sub.id);
    expect(charges.length).toBe(1);
    expect((await fetchSubscriptions(db))[0].nextCharge).toBe(new Date(2026, 6, 15, 10, 0).getTime());
  });

  it('clamps month-end charges (day 31 through February) without skipping', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 31, nextCharge: new Date(2026, 0, 31, 10, 0).getTime() },
      NOW,
    );
    const result = await markSubscriptionCharged(db, sub.id, NOW, new Date(2026, 0, 31, 10, 0).getTime());
    expect(result?.nextCharge).toBe(new Date(2026, 1, 28, 10, 0).getTime());
    await markSubscriptionCharged(db, sub.id, NOW, new Date(2026, 1, 28, 10, 0).getTime());
    const charges = await fetchSubscriptionCharges(db, sub.id);
    expect(charges.length).toBe(2);
  });

  it('refuses cancelled subscriptions and never writes ledger transactions', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 15 },
      NOW,
    );
    await setSubscriptionStatus(db, sub.id, 'cancelled', NOW);
    await expect(markSubscriptionCharged(db, sub.id, NOW)).rejects.toThrow();
    expect(await db.get('transactions').query().fetchCount()).toBe(0);
  });
});

describe('deleteSubscription', () => {
  it('removes the subscription and its history atomically', async () => {
    const sub = await createSubscription(
      db,
      { name: 'X', amountCents: 1000, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 15, nextCharge: NOW },
      NOW,
    );
    await markSubscriptionCharged(db, sub.id, NOW);
    await deleteSubscription(db, sub.id);
    expect(await db.get('subscriptions').query().fetchCount()).toBe(0);
    expect(await db.get('subscription_charges').query().fetchCount()).toBe(0);
  });
});

describe('fetchSubscriptionSuggestions', () => {
  it('only suggests: duplicate pairs and untracked recurring rules, never merging', async () => {
    await createSubscription(
      db,
      { name: 'Netflix', amountCents: 999, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 10 },
      NOW,
    );
    await createSubscription(
      db,
      { name: 'netflix', amountCents: 999, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 10 },
      NOW,
    );
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 1500,
      note: 'Gym',
      frequency: 'monthly',
      scheduleDay: 5,
    });
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 999,
      note: 'Netflix',
      frequency: 'monthly',
      scheduleDay: 10,
    });

    const { duplicatePairs, fromRules } = await fetchSubscriptionSuggestions(db);
    expect(duplicatePairs.length).toBe(1);
    // 'Netflix' ya está cubierto por una suscripción con ese nombre; 'Gym' no.
    expect(fromRules.length).toBe(1);
    expect(fromRules[0].note).toBe('Gym');
    // La detección no escribe: ni fusiona ni materializa movimientos.
    expect(await db.get('transactions').query().fetchCount()).toBe(0);
    expect(await db.get<Subscription>('subscriptions').query().fetchCount()).toBe(2);
  });
});
