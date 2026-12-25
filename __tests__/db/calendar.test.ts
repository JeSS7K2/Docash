import type { Database } from '@nozbe/watermelondb';
import { createTransaction } from '../../src/db/operations';
import { fetchCalendarData, fetchCategoryNames } from '../../src/db/calendar';
import { createRecurringRule, setRecurringRuleActive } from '../../src/db/recurring';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import type Account from '../../src/db/models/Account';
import type Transaction from '../../src/db/models/Transaction';
import { monthKeyFromEpoch, dateKeyFromEpoch } from '../../src/utils/currency';
import { localDayKey, monthWindow, occurrenceKey } from '../../src/utils/calendar';

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
});

/** Movimiento crudo (para patas de transferencia y deduplicación). */
async function createRawTx(
  input: Partial<Transaction> & Pick<Transaction, 'kind' | 'occurredOn'>,
): Promise<Transaction> {
  const now = Date.now();
  return db.write(() =>
    db.get<Transaction>('transactions').create(t => {
      t.accountId = input.accountId ?? 'acc_cash';
      t.kind = input.kind;
      t.amountCents = input.amountCents ?? 100;
      t.amountSigned = input.amountSigned ?? (input.kind === 'income' ? 100 : -100);
      t.note = input.note ?? '';
      t.occurredOn = input.occurredOn;
      t.monthKey = monthKeyFromEpoch(input.occurredOn);
      t.dateKey = dateKeyFromEpoch(input.occurredOn);
      t.occurrenceKey = input.occurrenceKey;
      t.createdAt = now;
      t.updatedAt = now;
    }),
  );
}

async function createAccount(): Promise<Account> {
  const now = Date.now();
  return db.write(() =>
    db.get<Account>('accounts').create(a => {
      a.name = 'Bank';
      a.icon = '🏦';
      a.currency = 'USD';
      a.currencyScale = 2;
      a.initialBalance = 0;
      a.isArchived = false;
      a.sortOrder = 1;
      a.createdAt = now;
      a.updatedAt = now;
    }),
  );
}

const febWindow = monthWindow(2026, 1); // febrero 2026

describe('fetchCalendarData', () => {
  it('returns real transactions of the account inside the semi-open window', async () => {
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      note: 'Coffee',
      occurredOn: new Date(2026, 1, 3, 9, 0).getTime(),
    });
    // Fuera de ventana y de cuenta: no aparecen.
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 100,
      occurredOn: new Date(2026, 2, 3, 9, 0).getTime(),
    });
    const bank = await createAccount();
    await createTransaction(db, {
      accountId: bank.id,
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 700,
      occurredOn: new Date(2026, 1, 4, 9, 0).getTime(),
    });

    const data = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(data.real.length).toBe(1);
    expect(data.real[0].note).toBe('Coffee');
    expect(data.upcoming).toEqual([]);
  });

  it('includes transfer legs of the account', async () => {
    const day = new Date(2026, 1, 6, 12, 0).getTime();
    await createRawTx({ kind: 'transfer', amountCents: 100, amountSigned: -100, occurredOn: day });
    const data = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(data.real.length).toBe(1);
    expect(data.real[0].kind).toBe('transfer');
  });

  it('projects active rule occurrences and deduplicates materialized ones', async () => {
    const runAt = new Date(2026, 1, 10, 10, 0).getTime();
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 900,
      frequency: 'monthly',
      scheduleDay: 10,
      nextRun: runAt,
    });

    let data = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(data.real).toEqual([]);
    expect(data.upcoming.length).toBe(1);
    expect(data.upcoming[0].ruleId).toBe(rule.id);
    expect(localDayKey(data.upcoming[0].runAt)).toBe('2026-02-10');

    // El motor ya cobró esa ocurrencia: deja de ser previsto y pasa a real.
    await createRawTx({
      kind: 'expense',
      amountCents: 900,
      occurredOn: runAt,
      occurrenceKey: occurrenceKey(rule.id, runAt),
    });
    data = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(data.real.length).toBe(1);
    expect(data.upcoming).toEqual([]);
  });

  it('clamps monthly day 31 through the data layer (end of month)', async () => {
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 1200,
      frequency: 'monthly',
      scheduleDay: 31,
      nextRun: new Date(2026, 0, 31, 10, 0).getTime(),
    });
    const data = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(data.upcoming.length).toBe(1);
    expect(localDayKey(data.upcoming[0].runAt)).toBe('2026-02-28');
  });

  it('ignores paused rules and soft-deleted transactions', async () => {
    const rule = await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 900,
      frequency: 'monthly',
      scheduleDay: 10,
      nextRun: new Date(2026, 1, 10, 10, 0).getTime(),
    });
    await setRecurringRuleActive(db, rule.id, false);
    const tx = await createRawTx({ kind: 'expense', amountCents: 100, occurredOn: new Date(2026, 1, 10, 10, 0).getTime() });
    await db.write(() => tx.markAsDeleted());

    const data = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(data.real).toEqual([]);
    expect(data.upcoming).toEqual([]);
  });

  it('does not write anything: a second read yields the same result', async () => {
    await createRecurringRule(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_home',
      kind: 'expense',
      amountCents: 900,
      frequency: 'monthly',
      scheduleDay: 10,
      nextRun: new Date(2026, 1, 10, 10, 0).getTime(),
    });
    const first = await fetchCalendarData(db, febWindow, 'acc_cash');
    const second = await fetchCalendarData(db, febWindow, 'acc_cash');
    expect(second.upcoming.map(o => o.runAt)).toEqual(first.upcoming.map(o => o.runAt));
    const count = await db.get<Transaction>('transactions').query().fetchCount();
    expect(count).toBe(0); // ninguna ocurrencia materializada
  });
});

describe('fetchCategoryNames', () => {
  it('resolves names and skips unknown ids', async () => {
    const names = await fetchCategoryNames(db, ['cat_food', 'cat_gone', 'cat_food']);
    expect(names).toEqual({ cat_food: 'Food' });
  });
});
