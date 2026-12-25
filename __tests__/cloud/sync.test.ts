import { Q, type Database } from '@nozbe/watermelondb';
import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { CloudError } from '../../src/cloud/api';
import { linkDatabase, syncDatabase, type Transport } from '../../src/cloud/sync';
import { createAccount, deleteAccount, updateAccount } from '../../src/db/accounts';
import { exportData, importData } from '../../src/db/backup';
import { getBudgets, setBudget } from '../../src/db/budgets';
import { hideCategory, restoreCategory } from '../../src/db/categories';
import type Account from '../../src/db/models/Account';
import type Category from '../../src/db/models/Category';
import type RecurringRule from '../../src/db/models/RecurringRule';
import type Subscription from '../../src/db/models/Subscription';
import type Transaction from '../../src/db/models/Transaction';
import { createTransaction, deleteTransaction, updateTransaction } from '../../src/db/operations';
import { createRecurringRule, deleteRecurringRule, runDueRecurring } from '../../src/db/recurring';
import { findRecord, plainRow } from '../../src/db/records';
import { seedDatabase } from '../../src/db/seed';
import { createSubscription, deleteSubscription, markSubscriptionCharged } from '../../src/db/subscriptions';
import { createTestDatabase } from '../../src/db/testDb';
import { createTransfer, deleteTransfer, updateTransfer } from '../../src/db/transfers';

/** El mismo contrato que cloud/src/sync.ts, en memoria. */
class FakeCloud {
  seq = 1;
  rows = new Map<string, [number, string, string, 0 | 1, any]>();
  chunks: any[] = [];
  pageSize = 500;
  pushes = 0;
  loseNextAnswer = false;
  beforePush: (() => Promise<void>) | null = null;

  request: Transport = async <T>(path: string, init?: { body?: string }): Promise<T> => {
    const url = new URL(path, 'http://x');
    const get = (name: string) => url.searchParams.get(name);
    if (url.pathname === '/api/sync/pull') {
      const since = Number(get('since'));
      if (since > this.seq) { throw new CloudError(409, 'reset'); }
      const head = Number(get('head') ?? this.seq);
      const key = (r: [number, string, string]) => `${String(r[0]).padStart(9, '0')}|${r[1]}|${r[2]}`;
      const after = get('seq') ? key([Number(get('seq')), get('tbl')!, get('id')!]) : '';
      const rows = [...this.rows.values()]
        .filter(r => r[0] > since && r[0] <= head && key(r as any) > after && (since > 0 || !r[3]))
        .sort((a, b) => (key(a as any) < key(b as any) ? -1 : 1)).slice(0, this.pageSize);
      return JSON.parse(JSON.stringify({ head, page: this.pageSize, rows }));
    }
    const hook = this.beforePush;
    this.beforePush = null;
    if (hook) { await hook(); }
    if (Number(get('base')) !== this.seq) { throw new CloudError(409, 'conflict'); }
    if (get('idx') === '0') { this.chunks = []; }
    this.chunks.push(...JSON.parse(init!.body!));
    if (Number(get('idx')) < Number(get('n')) - 1) { return {} as T; }
    this.seq += 1;
    this.pushes += 1;
    for (const [table, id, deleted, data] of this.chunks) {
      this.rows.set(`${table}#${id}`, [this.seq, table, id, deleted, JSON.parse(data)]);
    }
    if (this.loseNextAnswer) { this.loseNextAnswer = false; throw new CloudError(0, 'offline'); }
    return { seq: this.seq } as T;
  };
}

const CASH = 'acc_cash';
let cloud: FakeCloud;
let a: Database;
let b: Database;

const sync = (db: Database) => syncDatabase(db, cloud.request, 0);
const syncAll = async () => { await sync(a); await sync(b); await sync(a); };
const spend = (db: Database, amountCents: number, extra = {}) =>
  createTransaction(db, { accountId: CASH, categoryId: 'cat_food', kind: 'expense', amountCents, ...extra });

async function snapshot(db: Database) {
  const out: Record<string, unknown[]> = {};
  for (const table of Object.keys(db.schema.tables)) {
    out[table] = (await db.get(table).query().fetch())
      .map(r => plainRow(r._raw))
      .sort((x, y) => (x.id < y.id ? -1 : 1));
  }
  return out;
}
const expectSame = async () => {
  expect(await snapshot(b)).toEqual(await snapshot(a));
  expect(await hasUnsyncedChanges({ database: a })).toBe(false);
  expect(await hasUnsyncedChanges({ database: b })).toBe(false);
};

beforeEach(async () => {
  cloud = new FakeCloud();
  a = createTestDatabase();
  b = createTestDatabase();
  for (const db of [a, b]) {
    await seedDatabase(db);
    await linkDatabase(db, 'user');
  }
});

it('un equipo nuevo recibe todo y sus datos de fábrica no pisan los de la nube', async () => {
  await updateAccount(a, CASH, { name: 'Mi efectivo' });
  await hideCategory(a, 'cat_fun');
  const tx = await spend(a, 1234, { note: 'pan ñ 🥖' });
  await syncAll();
  expect((await findRecord<Account>(b, 'accounts', CASH)).name).toBe('Mi efectivo');
  expect((await findRecord<Category>(b, 'categories', 'cat_fun')).isHidden).toBe(true);
  expect((await findRecord<Transaction>(b, 'transactions', tx.id)).note).toBe('pan ñ 🥖');
  await expectSame();
});

it('sin cambios no sube nada y lo propio no se vuelve a bajar', async () => {
  await syncAll();
  const { pushes, seq } = cloud;
  await syncAll();
  expect([cloud.pushes, cloud.seq]).toEqual([pushes, seq]);
});

it('suma los datos que ya tenía cada equipo', async () => {
  await spend(a, 100);
  await spend(b, 200);
  await syncAll();
  expect(await a.get('transactions').query().fetchCount()).toBe(2);
  await expectSame();
});

it('retira la cuenta de fábrica sin usar cuando la persona ya la había borrado', async () => {
  const bank = await createAccount(a, { name: 'Banco' });
  await deleteAccount(a, CASH);
  await syncAll();
  expect(await b.get('accounts').query().fetchIds()).toEqual([bank.id]);
  await expectSame();
});

it('ediciones a la vez: se conservan las dos si tocan campos distintos', async () => {
  const tx = await spend(a, 1000, { note: 'uno' });
  await syncAll();
  await updateTransaction(a, tx.id, { amountCents: 2000 });
  await updateTransaction(b, tx.id, { categoryId: 'cat_salary', note: 'dos' });
  await syncAll();
  const merged = await findRecord<Transaction>(a, 'transactions', tx.id);
  expect([merged.amountCents, merged.kind, merged.categoryId, merged.note]).toEqual([2000, 'income', 'cat_salary', 'dos']);
  expect(merged.amountSigned).toBe(2000); // nunca un signo de una versión y un importe de otra
  await expectSame();
});

it('la fecha y sus claves de mes y día viajan juntas', async () => {
  const day = (month: number, date: number) => new Date(2026, month, date, 12).getTime();
  const tx = await spend(a, 1000, { occurredOn: day(0, 5) });
  await syncAll();
  await updateTransaction(a, tx.id, { occurredOn: day(1, 3) });
  await updateTransaction(b, tx.id, { occurredOn: day(0, 6) });
  await syncAll();
  const merged = await findRecord<Transaction>(b, 'transactions', tx.id);
  expect([merged.occurredOn, merged.dateKey, merged.monthKey]).toEqual([day(0, 6), '2026-01-06', '2026-01']);
  await expectSame();
});

it('borrar gana a editar y llega al otro equipo', async () => {
  const tx = await spend(a, 1000);
  await syncAll();
  await deleteTransaction(a, tx.id);
  await updateTransaction(b, tx.id, { note: 'editado' });
  await syncAll();
  expect(await b.get('transactions').query().fetchCount()).toBe(0);
  await expect(findRecord(b, 'transactions', tx.id)).rejects.toThrow();
  await expectSame();
});

it('transferencias: importes coherentes tras editar en los dos y borrado completo', async () => {
  const bank = await createAccount(a, { name: 'Banco' });
  const { groupId, fromTxId, toTxId } = await createTransfer(a, { fromAccountId: CASH, toAccountId: bank.id, amountCents: 1000, feeCents: 10 });
  await syncAll();
  const when = Date.now();
  await updateTransfer(a, groupId, { amountCents: 2000, feeCents: 10, occurredOn: when });
  await updateTransfer(b, groupId, { amountCents: 1000, feeCents: 50, occurredOn: when });
  await syncAll();
  await sync(b);
  const [from, to, record] = await Promise.all([
    findRecord<Transaction>(a, 'transactions', fromTxId), findRecord<Transaction>(a, 'transactions', toTxId), a.get<any>('transfers').find(groupId)]);
  expect(from.amountSigned).toBe(-(record.amountCents + record.feeCents));
  expect(from.amountCents).toBe(record.amountCents);
  expect(to.amountSigned).toBe(record.amountCents);
  await expectSame();
  // La copia local de un equipo sincronizado sigue siendo válida.
  await importData(createTestDatabase(), await exportData(b));
  await deleteTransfer(b, groupId);
  await syncAll();
  await sync(b);
  expect(await a.get('transactions').query().fetchCount()).toBe(0);
  await expectSame();
});

it('una regla recurrente anotada en los dos equipos sale una sola vez', async () => {
  const start = Date.now() - 3 * 86_400_000;
  const rule = await createRecurringRule(a, { accountId: CASH, categoryId: 'cat_rent', kind: 'expense', amountCents: 500, frequency: 'daily', nextRun: start });
  await syncAll();
  const now = Date.now();
  expect(await runDueRecurring(a, now - 86_400_000)).toBeGreaterThan(0);
  const created = await runDueRecurring(b, now);
  await syncAll();
  expect(await a.get('transactions').query().fetchCount()).toBe(created);
  expect((await findRecord<RecurringRule>(a, 'recurring_rules', rule.id)).nextRun).toBeGreaterThan(now);
  expect(await runDueRecurring(a, now)).toBe(0);
  await expectSame();
  // Quitada en un equipo, el otro deja de anotarla.
  await deleteRecurringRule(a, rule.id);
  await syncAll();
  expect(await runDueRecurring(b, now + 5 * 86_400_000)).toBe(0);
});

it('ocurrencias con ids antiguos no chocan con la clave única', async () => {
  const rule = await createRecurringRule(a, { accountId: CASH, categoryId: 'cat_rent', kind: 'expense', amountCents: 500, frequency: 'daily', nextRun: Date.now() + 1e9 });
  const key = `${rule.id}:1`;
  await spend(a, 500, { occurrenceKey: key });
  await spend(b, 500, { occurrenceKey: key });
  await syncAll();
  expect(await b.get('transactions').query().fetchCount()).toBe(1);
  await expectSame();
});

it('suscripciones: cobro único y sin cobros huérfanos', async () => {
  const sub = await createSubscription(a, { name: 'Música', amountCents: 999, currencyCode: 'USD', frequency: 'monthly', scheduleDay: 5 });
  await syncAll();
  await markSubscriptionCharged(a, sub.id);
  await markSubscriptionCharged(a, sub.id);
  await markSubscriptionCharged(b, sub.id);
  await syncAll();
  expect(await a.get('subscription_charges').query().fetchCount()).toBe(2);
  const [inA, inB] = await Promise.all([a, b].map(db => findRecord<Subscription>(db, 'subscriptions', sub.id)));
  expect(inB.nextCharge).toBe(inA.nextCharge);
  await deleteSubscription(a, sub.id);
  await markSubscriptionCharged(b, sub.id);
  await syncAll();
  await sync(b);
  expect(await b.get('subscription_charges').query().fetchCount()).toBe(0);
  await expectSame();
});

it('el mismo presupuesto creado en los dos equipos queda en uno: el último', async () => {
  await setBudget(a, 'cat_food', 10000);
  await new Promise(resolve => setTimeout(resolve, 5));
  await setBudget(b, 'cat_food', 20000);
  await syncAll();
  await sync(b);
  expect((await getBudgets(a)).map(x => x.amountCents)).toEqual([20000]);
  await expectSame();
});

it.each(['el borrado se subió antes', 'el movimiento se subió antes'])('una cuenta borrada mientras otro equipo anota en ella vuelve (%s)', async order => {
  const bank = await createAccount(a, { name: 'Banco' });
  await syncAll();
  await deleteAccount(a, bank.id);
  await spend(b, 700, { accountId: bank.id });
  if (order === 'el borrado se subió antes') { await sync(a); } else { await sync(b); }
  await syncAll();
  await sync(b);
  expect((await findRecord<Account>(a, 'accounts', bank.id)).name).toBe('Banco');
  expect(await a.get('transactions').query(Q.where('account_id', bank.id)).fetchCount()).toBe(1);
  await expectSame();
});

it('si otro equipo sube en medio, reintenta sin perder nada', async () => {
  await syncAll();
  await spend(a, 100);
  await spend(b, 200);
  cloud.beforePush = () => sync(b);
  await sync(a);
  await sync(b);
  expect(await a.get('transactions').query().fetchCount()).toBe(2);
  await expectSame();
});

it('si se pierde la respuesta de una subida, una edición posterior no se deshace', async () => {
  const bank = await createAccount(a, { name: 'Banco' });
  await syncAll();
  const tx = await spend(a, 100);
  const { groupId } = await createTransfer(a, { fromAccountId: CASH, toAccountId: bank.id, amountCents: 1000 });
  cloud.loseNextAnswer = true;
  await expect(sync(a)).rejects.toThrow('offline');
  await new Promise(resolve => setTimeout(resolve, 5));
  await updateTransaction(a, tx.id, { amountCents: 300 });
  await updateTransfer(a, groupId, { amountCents: 1500, occurredOn: Date.now() });
  await syncAll();
  expect((await findRecord<Transaction>(b, 'transactions', tx.id)).amountCents).toBe(300);
  expect((await b.get<any>('transfers').find(groupId)).amountCents).toBe(1500);
  await expectSame();
});

it('deshacer y restaurar una copia recuperan lo borrado en todos los equipos', async () => {
  await setBudget(a, 'cat_fun', 5000);
  const tx = await spend(a, 100);
  await syncAll();
  const backup = await exportData(a);
  const removed = await hideCategory(a, 'cat_fun');
  await restoreCategory(a, 'cat_fun', removed);
  await deleteTransaction(a, tx.id);
  await syncAll();
  expect(await getBudgets(b)).toHaveLength(1);
  await importData(a, backup);
  await syncAll();
  expect((await findRecord<Transaction>(b, 'transactions', tx.id)).amountCents).toBe(100);
  await expectSame();
});

it('otra cuenta, o una nube restaurada a un punto anterior, reciben todo de nuevo', async () => {
  await syncAll();
  await spend(a, 100);
  await syncAll();
  await updateAccount(a, CASH, { name: 'Mi efectivo' });
  await syncAll();
  cloud = new FakeCloud();
  await syncAll(); // la nube va por detrás: «reset»
  expect([...cloud.rows.values()].filter(r => r[1] === 'transactions')).toHaveLength(1);
  await expectSame();
  cloud = new FakeCloud();
  await linkDatabase(a, 'otra');
  await sync(a);
  expect([...cloud.rows.values()].filter(r => r[1] === 'transactions')).toHaveLength(1);
});

it('historial grande: varias páginas y trozos', async () => {
  cloud.pageSize = 50;
  for (let i = 0; i < 20; i += 1) { await spend(a, i + 1, { note: 'x'.repeat(280) }); }
  await syncAll();
  expect(await b.get('transactions').query().fetchCount()).toBe(20);
  await expectSame();
});
