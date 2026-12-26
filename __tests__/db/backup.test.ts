import type { Database } from '@nozbe/watermelondb';
import { exportData, importData, type ImportCounts } from '../../src/db/backup';
import { createAccount } from '../../src/db/accounts';
import { setBudget } from '../../src/db/budgets';
import { createGoal } from '../../src/db/goals';
import { createTransaction, deleteTransaction, updateTransaction } from '../../src/db/operations';
import { createRecurringRule } from '../../src/db/recurring';
import { createSubscription, markSubscriptionCharged } from '../../src/db/subscriptions';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransfer, deleteTransfer, updateTransfer } from '../../src/db/transfers';
import { useSettings } from '../../src/state/useSettings';
import type DailyReview from '../../src/db/models/DailyReview';
import type MilestoneUnlock from '../../src/db/models/MilestoneUnlock';
import type StreakSettings from '../../src/db/models/StreakSettings';

const TABLES = [
  'accounts',
  'categories',
  'transactions',
  'transfers',
  'budgets',
  'recurring_rules',
  'goals',
  'users',
  'streak_settings',
  'daily_reviews',
  'milestone_unlocks',
  'transaction_fx_edits',
  'transfer_fx_edits',
  'subscriptions',
  'subscription_charges',
] as const;

const BASE_PREFS = {
  locale: 'en' as const,
  theme: 'system' as const,
  currency: 'USD' as const,
  exchangeRate: 0.92,
  currencyAuto: true,
  rateUpdatedAt: 0,
  installedAt: 0,
  userName: '',
  securityEnabled: false,
  biometricEnabled: false,
  reminderEnabled: false,
  reminderHour: 20,
  notifyRecurring: true,
  notifyBudget: true,
  notifyGoal: true,
  notifySummary: false,
  notifyInactive: false,
  inactivityDays: 3,
  soundEnabled: true,
  soundKeypad: true,
  noteHistory: [] as string[],
  widgetShowBalance: true,
};

async function count(db: Database, table: string): Promise<number> {
  return db.get(table).query().fetchCount();
}

async function tableCounts(db: Database): Promise<Record<string, number>> {
  const entries = await Promise.all(
    TABLES.map(async table => [table, await count(db, table)] as const),
  );
  return Object.fromEntries(entries);
}

/** BD origen con seed + una fila en cada tabla y preferencias conocidas. */
async function buildSource(): Promise<Database> {
  const db = createTestDatabase();
  await seedDatabase(db);
  const second = await createAccount(db, { name: 'Bank', initialBalanceCents: 100000 });
  const expense = await createTransaction(db, {
    accountId: 'acc_cash',
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 1234,
    note: 'lunch',
    occurredOn: new Date(2026, 11, 24, 12, 0, 0).getTime(),
  });
  await createTransfer(db, {
    fromAccountId: 'acc_cash',
    toAccountId: second.id,
    amountCents: 5000,
    feeCents: 100,
    note: 'to bank',
    occurredOn: expense.occurredOn,
  });
  await setBudget(db, 'cat_food', 50000, 'monthly');
  await createRecurringRule(db, {
    accountId: 'acc_cash',
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 1000,
    frequency: 'monthly',
    nextRun: Date.now() + 86400000,
  });
  await createGoal(db, { name: 'Trip', targetCents: 100000, includeBalance: true });

  const now = Date.now();
  await db.write(async () => {
    await db.batch([
      db.get<StreakSettings>('streak_settings').prepareCreate(r => {
        r.enabled = true;
        r.reviewTimeZone = 'UTC';
        r.activatedAtUtc = now;
        r.showHomeCard = true;
        r.celebrationsEnabled = true;
        r.reminderEnabled = false;
        r.schemaVersion = 1;
      }),
      db.get<DailyReview>('daily_reviews').prepareCreate(r => {
        r.localDate = '2026-12-24';
        r.confirmedAtUtc = now;
        r.timezoneAtConfirmation = 'UTC';
        r.method = 'reviewed';
      }),
      db.get<MilestoneUnlock>('milestone_unlocks').prepareCreate(r => {
        r.milestone = 'first';
        r.unlockedAtUtc = now;
      }),
    ]);
  });
  return db;
}

function parse(json: string): Record<string, any> {
  return JSON.parse(json);
}

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  useSettings.setState(BASE_PREFS);
});

afterEach(() => {
  useSettings.setState(BASE_PREFS);
});

describe('backup v4', () => {
  it('exports all tables + preferences and restores into a clean install', async () => {
    const source = await buildSource();
    useSettings.setState({
      locale: 'es',
      theme: 'dark',
      currency: 'EUR',
      exchangeRate: 1.23,
      noteHistory: ['rent', 'coffee'],
      userName: 'Eliot',
    });
    const sourceCounts = await tableCounts(source);
    const json = await exportData(source);
    const dump = parse(json);
    expect(dump.app).toBe('docash');
    expect(dump.version).toBe(6);
    expect(dump.preferences.locale).toBe('es');
    expect(dump.preferences.noteHistory).toEqual(['rent', 'coffee']);
    for (const table of TABLES) {
      expect(Array.isArray(dump[table])).toBe(true);
      expect(dump[table].length).toBe(sourceCounts[table]);
    }

    useSettings.setState(BASE_PREFS);
    const target = createTestDatabase();
    await seedDatabase(target);
    const counts = await importData(target, json);

    expect(counts.accounts).toBe(1);
    expect(counts.categories).toBe(0);
    expect(counts.transactions).toBe(3);
    expect(counts.transfers).toBe(1);
    expect(counts.budgets).toBe(1);
    expect(counts.recurring_rules).toBe(1);
    expect(counts.goals).toBe(1);
    expect(counts.users).toBe(0);
    expect(counts.streak_settings).toBe(1);
    expect(counts.daily_reviews).toBe(1);
    expect(counts.milestone_unlocks).toBe(1);
    expect(await tableCounts(target)).toEqual(sourceCounts);

    expect(useSettings.getState().locale).toBe('es');
    expect(useSettings.getState().theme).toBe('dark');
    expect(useSettings.getState().currency).toBe('EUR');
    expect(useSettings.getState().exchangeRate).toBe(1.23);
    expect(useSettings.getState().noteHistory).toEqual(['rent', 'coffee']);
    expect(useSettings.getState().userName).toBe('Eliot');

    // Idempotente: reimportar no duplica
    const again = await importData(target, json);
    for (const table of TABLES) {
      expect(again[table]).toBe(0);
    }
    expect(await tableCounts(target)).toEqual(sourceCounts);
  });

  it('accepts legacy v2 backups without newer tables or preferences', async () => {
    const source = await buildSource();
    const full = parse(await exportData(source));
    const v2 = {
      app: 'docash',
      version: 2,
      exportedAt: full.exportedAt,
      accounts: full.accounts,
      categories: full.categories,
      transactions: full.transactions,
      transfers: full.transfers,
      streak_settings: full.streak_settings,
      daily_reviews: full.daily_reviews,
      milestone_unlocks: full.milestone_unlocks,
    };
    const counts = await importData(db, JSON.stringify(v2));
    expect(counts.transactions).toBe(3);
    expect(counts.transfers).toBe(1);
    expect(counts.budgets).toBe(0);
    expect(counts.recurring_rules).toBe(0);
    expect(counts.goals).toBe(0);
    expect(await count(db, 'transactions')).toBe(3);
  });

  it('exports schema v4 currency snapshots and imports schema v3 with deterministic account currency', async () => {
    const source = await buildSource();
    const dump = parse(await exportData(source));
    expect(dump.version).toBe(6);
    expect(dump.transactions.every((row: Record<string, unknown>) => typeof row.currency_code === 'string' && Number.isInteger(row.currency_scale))).toBe(true);
    const legacy: Record<string, any> = { ...dump, version: 3 };
    delete legacy.transaction_fx_edits;
    legacy.transactions = (legacy.transactions as Array<Record<string, unknown>>).map(({ currency_code: _cc, currency_scale: _cs, rate_num: _rn, rate_den: _rd, rate_at: _ra, rate_method: _rm, ...row }) => row);
    legacy.accounts = (legacy.accounts as Array<Record<string, unknown>>).map(({ currency_scale: _scale, ...row }) => row);
    const target = createTestDatabase();
    await seedDatabase(target);
    await importData(target, JSON.stringify(legacy));
    const rows = parse(await exportData(target)).transactions;
    expect(rows).toHaveLength(3);
    expect(rows.every((row: Record<string, unknown>) => row.currency_code === 'USD' && row.currency_scale === 2)).toBe(true);
  });

  it('exports and reimports FX capture snapshots (v4) and rejects incomplete ones', async () => {
    const source = await buildSource();
    await createTransaction(source, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', note: 'eur',
      fx: { originalAmountCents: 1000, originalCurrencyCode: 'EUR', rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' },
    });
    const dump = parse(await exportData(source));
    const fxRow = (dump.transactions as Array<Record<string, unknown>>).find(row => row.note === 'eur');
    expect(fxRow).toMatchObject({
      currency_code: 'USD', currency_scale: 2,
      original_currency_code: 'EUR', original_currency_scale: 2, original_amount_cents: 1000,
      rate_num: 23, rate_den: 25, rate_method: 'manual',
    });
    const target = createTestDatabase();
    await seedDatabase(target);
    await importData(target, JSON.stringify(dump));
    const imported = (parse(await exportData(target)).transactions as Array<Record<string, unknown>>)
      .find(row => row.note === 'eur');
    expect(imported).toMatchObject({ original_currency_code: 'EUR', original_amount_cents: 1000 });

    // Snapshot incompleto: se rechaza antes de escribir nada.
    delete fxRow?.original_currency_code;
    const before = await tableCounts(target);
    await expect(importData(target, JSON.stringify(dump))).rejects.toThrow(/incomplete FX capture/);
    expect(await tableCounts(target)).toEqual(before);
  });

  it('rejects malformed backups before writing anything', async () => {
    const source = await buildSource();
    const valid = parse(await exportData(source));
    const before = await tableCounts(db);

    const rejects = async (payload: unknown) => {
      const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
      await expect(importData(db, text)).rejects.toThrow();
      expect(await tableCounts(db)).toEqual(before);
    };

    await rejects('not json');
    await rejects({ ...valid, app: 'other' });
    await rejects({ ...valid, version: 7 });
    await rejects({ ...valid, transaction_fx_edits: undefined });
    for (const patch of [
      { amount_cents: 1.5, amount_signed: -1.5 },
      { amount_cents: 2 ** 53, amount_signed: -(2 ** 53) },
      { kind: 'expense', amount_signed: 1 },
      { account_id: '' },
    ]) {
      await rejects({ ...valid, transactions: valid.transactions.map((row: object, i: number) =>
        i === 0 ? { ...row, ...patch } : row,
      ) });
    }
    await rejects({ ...valid, transfers: [] });
    await rejects({ ...valid, transfers: [{ ...valid.transfers[0], fee_cents: 98765 }] });
    // La pareja debe coincidir en id de grupo, cuenta y cantidades firmadas;
    // probar cada pata por separado evita aceptar un backup parcialmente editado.
    for (const patch of [
      { account_id: 'acc_cash' },
      { amount_cents: 5001 },
      { amount_signed: 5001 },
      { transfer_group_id: 'other_group' },
    ]) {
      const brokenLeg = parse(JSON.stringify(valid));
      const transfer = brokenLeg.transfers[0];
      const txId = transfer.to_tx_id;
      brokenLeg.transactions = brokenLeg.transactions.map((row: Record<string, unknown>) =>
        row.id === txId ? { ...row, ...patch } : row,
      );
      await rejects(brokenLeg);
    }
    await rejects({ ...valid, accounts: {} });
    await rejects({ ...valid, transactions: undefined });
    const noId = parse(JSON.stringify(valid));
    noId.accounts[0].id = '';
    await rejects(noId);
    const badType = parse(JSON.stringify(valid));
    badType.accounts[0].is_archived = 'yes';
    await rejects(badType);
    const dup = parse(JSON.stringify(valid));
    dup.goals.push({ ...dup.goals[0] });
    await rejects(dup);
    const brokenRef = parse(JSON.stringify(valid));
    brokenRef.transactions.push({
      ...brokenRef.transactions[0],
      id: 'tx_broken_ref',
      account_id: 'missing_account',
    });
    await rejects(brokenRef);
    const badBudgetRef = parse(JSON.stringify(valid));
    badBudgetRef.budgets[0].category_id = 'missing_cat';
    await rejects(badBudgetRef);
  });

  it('sanitizes preferences, ignores unknown/invalid fields and never restores security flags', async () => {
    const source = await buildSource();
    const dump = parse(await exportData(source));
    dump.preferences = {
      securityEnabled: true,
      biometricEnabled: true,
      locale: 'fr',
      theme: 'dark',
      reminderHour: 99,
      inactivityDays: 0,
      userName: 'x'.repeat(100),
      noteHistory: ['rent', 'rent', ' coffee ', 3, ''],
      unknownField: 'nope',
    };
    useSettings.setState(BASE_PREFS);
    await importData(db, JSON.stringify(dump));
    const state = useSettings.getState();
    expect(state.securityEnabled).toBe(false);
    expect(state.biometricEnabled).toBe(false);
    expect(state.locale).toBe('en');
    expect(state.theme).toBe('dark');
    expect(state.reminderHour).toBe(20);
    expect(state.inactivityDays).toBe(3);
    expect(state.userName).toBe('x'.repeat(40));
    expect(state.noteHistory).toEqual(['rent', 'coffee']);
  });

  it('keeps DB intact and skips preferences if the batch fails', async () => {
    const source = await buildSource();
    useSettings.setState({ ...BASE_PREFS, locale: 'es', theme: 'dark' });
    const dump = parse(await exportData(source));
    useSettings.setState(BASE_PREFS);
    const before = await tableCounts(db);
    const spy = jest.spyOn(db, 'batch').mockRejectedValueOnce(new Error('disk full'));
    await expect(importData(db, JSON.stringify(dump))).rejects.toThrow('disk full');
    spy.mockRestore();
    expect(await tableCounts(db)).toEqual(before);
    expect(useSettings.getState().locale).toBe('en');
    expect(useSettings.getState().theme).toBe('system');
  });

  it('skips a transaction whose occurrence_key already exists under another id', async () => {
    const now = Date.now();
    await createTransaction(db, {
      accountId: 'acc_cash',
      categoryId: 'cat_food',
      kind: 'expense',
      amountCents: 500,
      occurredOn: now,
      occurrenceKey: 'rule_1:1000',
    });
    const empty: ImportCounts = {
      accounts: 0,
      categories: 0,
      transactions: 0,
      transfers: 0,
      budgets: 0,
      recurring_rules: 0,
      goals: 0,
      users: 0,
      streak_settings: 0,
      daily_reviews: 0,
      milestone_unlocks: 0,
      transaction_fx_edits: 0,
      transfer_fx_edits: 0,
      subscriptions: 0,
      subscription_charges: 0,
      chat_threads: 0,
      chat_messages: 0,
      agent_memories: 0,
      agent_feedback: 0,
    };
    const backup = {
      app: 'docash',
      version: 3,
      exportedAt: now,
      preferences: {},
      accounts: [],
      categories: [],
      budgets: [],
      recurring_rules: [],
      goals: [],
      users: [],
      streak_settings: [],
      daily_reviews: [],
      milestone_unlocks: [],
      transfers: [],
      transactions: [
        {
          id: 'tx_other_id',
          account_id: 'acc_cash',
          category_id: 'cat_food',
          kind: 'expense',
          amount_cents: 500,
          amount_signed: -500,
          note: '',
          occurred_on: now,
          month_key: '2026-12',
          date_key: '2026-12-24',
          created_at: now,
          updated_at: now,
          occurrence_key: 'rule_1:1000',
        },
      ],
    };
    const counts = await importData(db, JSON.stringify(backup));
    expect(counts).toEqual(empty);
    expect(await count(db, 'transactions')).toBe(1);
  });

  it('rejects duplicate occurrence_key values inside one backup before writing', async () => {
    const source = await buildSource();
    const dump = parse(await exportData(source));
    dump.transactions[0].occurrence_key = 'rule_same:1000';
    dump.transactions.push({
      ...dump.transactions[0],
      id: 'tx_duplicate_occurrence',
    });
    const before = await tableCounts(db);

    await expect(importData(db, JSON.stringify(dump))).rejects.toThrow(
      'duplicate occurrence_key rule_same:1000',
    );
    expect(await tableCounts(db)).toEqual(before);
  });

  it('serializes concurrent imports without duplicating rows or occurrence keys', async () => {
    const source = await buildSource();
    const dump = parse(await exportData(source));
    dump.transactions[0].occurrence_key = 'rule_concurrent:1000';
    const json = JSON.stringify(dump);
    const before = await tableCounts(db);

    const [first, second] = await Promise.all([
      importData(db, json),
      importData(db, json),
    ]);

    expect(first.transactions + second.transactions).toBe(3);
    for (const table of TABLES) {
      const created = (first as any)[table] + (second as any)[table];
      expect(created).toBe((await count(db, table)) - before[table]);
    }
    expect(await count(db, 'transactions')).toBe(3);
  });

  it('exports and reimports an FX transfer with frozen amounts, rate and fee (P2-04 · D-06)', async () => {
    const source = await buildSource();
    const eur = await createAccount(source, { name: 'Euro', currency: 'EUR' });
    await createTransfer(source, {
      fromAccountId: 'acc_cash',
      toAccountId: eur.id,
      amountCents: 1000,
      feeCents: 25,
      note: 'fx send',
      fx: { rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' },
    });
    const dump = parse(await exportData(source));
    expect(dump.version).toBe(6);
    const fxTransfer = (dump.transfers as Array<Record<string, unknown>>).find(row => row.to_currency_code === 'EUR');
    expect(fxTransfer).toMatchObject({
      from_currency_code: 'USD', from_currency_scale: 2,
      to_currency_code: 'EUR', to_currency_scale: 2,
      rate_num: 23, rate_den: 25, rate_method: 'manual',
    });
    // La pata destino lleva el importe convertido exacto (1000 × 23/25).
    const toLeg = (dump.transactions as Array<Record<string, unknown>>).find(row => row.id === fxTransfer?.to_tx_id);
    expect(toLeg).toMatchObject({ amount_cents: 920, amount_signed: 920, currency_code: 'EUR' });

    const target = createTestDatabase();
    await seedDatabase(target);
    await importData(target, JSON.stringify(dump));
    expect(await count(target, 'transfers')).toBe(2);
    expect(await tableCounts(target)).toEqual(await tableCounts(source));

    // Importe destino manipulado: rechazado antes de escribir nada.
    const broken = parse(JSON.stringify(dump));
    broken.transactions = broken.transactions.map((row: Record<string, unknown>) =>
      row.id === fxTransfer?.to_tx_id ? { ...row, amount_cents: 999, amount_signed: 999 } : row,
    );
    const clean = createTestDatabase();
    await seedDatabase(clean);
    const cleanBefore = await tableCounts(clean);
    await expect(importData(clean, JSON.stringify(broken))).rejects.toThrow(/incoherent|inconsistent/);
    expect(await tableCounts(clean)).toEqual(cleanBefore);
  });

  it('keeps audit trace of an edited and deleted movement across export/restore (P2-03 · R-03)', async () => {
    const source = await buildSource();
    const converted = await createTransaction(source, {
      accountId: 'acc_cash', categoryId: 'cat_food', kind: 'expense', note: 'eur',
      fx: { originalAmountCents: 1000, originalCurrencyCode: 'EUR', rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' },
    });
    // Editar el convertido audita en append-only.
    await updateTransaction(source, converted.id, {
      fx: { originalAmountCents: 1200, originalCurrencyCode: 'EUR', rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' },
      confirmMonetaryChange: true,
    });
    // Borrarlo destruye el movimiento y marca la auditoría en el mismo batch.
    await deleteTransaction(source, converted.id);
    expect(await count(source, 'transactions')).toBe(3);
    const dump = parse(await exportData(source));
    const traces = dump.transaction_fx_edits as Array<Record<string, unknown>>;
    expect(traces).toHaveLength(1);
    expect(traces[0]).toMatchObject({
      transaction_id: converted.id,
      before_amount_cents: 920,
      after_amount_cents: 1104,
      after_original_amount_cents: 1200,
    });
    expect(typeof traces[0].transaction_deleted_at).toBe('number');
    // El movimiento ya no viaja en el backup (sin resurrección posible).
    expect((dump.transactions as Array<Record<string, unknown>>).some(row => row.id === converted.id)).toBe(false);

    const target = createTestDatabase();
    await seedDatabase(target);
    const counts = await importData(target, JSON.stringify(dump));
    expect(counts.transaction_fx_edits).toBe(1);
    expect(counts.transactions).toBe(3);
    expect(await count(target, 'transactions')).toBe(3);
    expect(await tableCounts(target)).toEqual(await tableCounts(source));

    // Sin marca explícita, una auditoría huérfana se rechaza.
    const orphan = parse(JSON.stringify(dump));
    delete orphan.transaction_fx_edits[0].transaction_deleted_at;
    const before = await tableCounts(target);
    await expect(importData(target, JSON.stringify(orphan))).rejects.toThrow(/references missing transaction/);
    expect(await tableCounts(target)).toEqual(before);
  });

  it('exports and reimports scoped budgets/goals and defaults legacy rows to consolidated USD (P2-05 · D-11)', async () => {
    const source = await buildSource();
    const eur = await createAccount(source, { name: 'Euro', currency: 'EUR' });
    await setBudget(source, 'cat_food', 8000, 'monthly', 1, 'day', { accountId: eur.id, currency: 'EUR' });
    await createGoal(source, { name: 'Euro trip', targetCents: 50000, accountId: eur.id, currency: 'EUR' });
    const dump = parse(await exportData(source));
    const scopedBudget = (dump.budgets as Array<Record<string, unknown>>).find(row => row.account_id === eur.id);
    expect(scopedBudget).toMatchObject({ currency_code: 'EUR', amount_cents: 8000 });
    const scopedGoal = (dump.goals as Array<Record<string, unknown>>).find(row => row.account_id === eur.id);
    expect(scopedGoal).toMatchObject({ currency_code: 'EUR', target_cents: 50000 });

    const target = createTestDatabase();
    await seedDatabase(target);
    await importData(target, JSON.stringify(dump));
    const reexported = parse(await exportData(target));
    expect((reexported.budgets as Array<Record<string, unknown>>).find(row => row.account_id === eur.id))
      .toMatchObject({ currency_code: 'EUR', amount_cents: 8000 });
    expect((reexported.goals as Array<Record<string, unknown>>).find(row => row.account_id === eur.id))
      .toMatchObject({ currency_code: 'EUR', target_cents: 50000 });

    // Un presupuesto de cuenta con referencia rota se rechaza antes de escribir.
    const broken = parse(JSON.stringify(dump));
    (broken.budgets[0] as Record<string, unknown>).account_id = 'missing_account';
    const before = await tableCounts(target);
    await expect(importData(target, JSON.stringify(broken))).rejects.toThrow(/references missing account/);
    expect(await tableCounts(target)).toEqual(before);

    // Fila legacy sin campos de alcance (backup v5 previo a P2-05): queda como
    // consolidado (account_id/currency_code NULL) y los lectores la tratan
    // como USD (D-11).
    const legacy = parse(JSON.stringify(dump));
    for (const row of legacy.budgets as Array<Record<string, unknown>>) {
      delete row.account_id;
      delete row.currency_code;
    }
    for (const row of legacy.goals as Array<Record<string, unknown>>) {
      delete row.account_id;
      delete row.currency_code;
    }
    const legacyTarget = createTestDatabase();
    await seedDatabase(legacyTarget);
    await importData(legacyTarget, JSON.stringify(legacy));
    const imported = parse(await exportData(legacyTarget));
    expect((imported.budgets as Array<Record<string, unknown>>).every(row => row.account_id == null && row.currency_code == null)).toBe(true);
    expect((imported.goals as Array<Record<string, unknown>>).every(row => row.account_id == null && row.currency_code == null)).toBe(true);
  });

  it('keeps audit trace of a deleted transfer (P2-04 · R-03)', async () => {
    const source = await buildSource();
    const eur = await createAccount(source, { name: 'Euro', currency: 'EUR' });
    const transfer = await createTransfer(source, {
      fromAccountId: 'acc_cash',
      toAccountId: eur.id,
      amountCents: 1000,
      fx: { rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' },
    });
    await updateTransfer(source, transfer.groupId, {
      amountCents: 2000, feeCents: 0, note: '', occurredOn: Date.now(),
      fx: { rateNum: 23, rateDen: 25, rateAt: 1766534400000, rateMethod: 'manual' },
      confirmMonetaryChange: true,
    });
    await deleteTransfer(source, transfer.groupId);
    const dump = parse(await exportData(source));
    const traces = dump.transfer_fx_edits as Array<Record<string, unknown>>;
    expect(traces).toHaveLength(1);
    expect(traces[0]).toMatchObject({
      transfer_id: transfer.groupId,
      before_amount_cents: 1000,
      after_amount_cents: 2000,
      before_to_amount_cents: 920,
      after_to_amount_cents: 1840,
    });
    expect(typeof traces[0].transfer_deleted_at).toBe('number');
    const target = createTestDatabase();
    await seedDatabase(target);
    await importData(target, JSON.stringify(dump));
    expect(await count(target, 'transfer_fx_edits')).toBe(1);
  });

  it('exports and reimports subscriptions and charges (P7-01)', async () => {
    const source = await buildSource();
    const sub = await createSubscription(source, {
      name: 'Spotify',
      amountCents: 999,
      currencyCode: 'EUR',
      frequency: 'monthly',
      scheduleDay: 10,
    });
    await markSubscriptionCharged(source, sub.id);

    const dump = parse(await exportData(source));
    expect(dump.version).toBe(6);
    expect((dump.subscriptions as Array<Record<string, unknown>>)[0]).toMatchObject({
      name: 'Spotify',
      currency_code: 'EUR',
      currency_scale: 2,
      status: 'active',
    });
    expect((dump.subscription_charges as Array<Record<string, unknown>>)[0]).toMatchObject({
      subscription_id: sub.id,
      amount_cents: 999,
    });

    const target = createTestDatabase();
    await seedDatabase(target);
    const counts = await importData(target, JSON.stringify(dump));
    expect(counts.subscriptions).toBe(1);
    expect(counts.subscription_charges).toBe(1);
    const reexported = parse(await exportData(target));
    expect((reexported.subscription_charges as Array<Record<string, unknown>>)[0]).toMatchObject({
      subscription_id: sub.id,
      amount_cents: 999,
    });

    // Un cargo con referencia rota se rechaza antes de escribir.
    const broken = parse(JSON.stringify(dump));
    (broken.subscription_charges[0] as Record<string, unknown>).subscription_id = 'missing_sub';
    const before = await tableCounts(target);
    await expect(importData(target, JSON.stringify(broken))).rejects.toThrow(/references missing subscription/);
    expect(await tableCounts(target)).toEqual(before);
  });

  it('accepts a v5 backup without subscription tables (backwards compatible)', async () => {
    const source = await buildSource();
    await createSubscription(source, {
      name: 'Spotify',
      amountCents: 999,
      currencyCode: 'USD',
      frequency: 'monthly',
      scheduleDay: 10,
    });
    const dump = parse(await exportData(source));
    delete dump.subscriptions;
    delete dump.subscription_charges;
    dump.version = 5;

    const target = createTestDatabase();
    await seedDatabase(target);
    const counts = await importData(target, JSON.stringify(dump));
    expect(counts.subscriptions).toBe(0);
    expect(counts.subscription_charges).toBe(0);
    expect(await count(target, 'accounts')).toBeGreaterThan(0);
  });
});
