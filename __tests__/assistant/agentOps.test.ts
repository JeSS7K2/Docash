import { Q } from '@nozbe/watermelondb';
import { appContext, fit, runQuery } from '../../src/assistant/agentData';
import { applyMemoryOps, listMemories } from '../../src/assistant/agentMemory';
import { planOps, runOps, toMinor } from '../../src/assistant/agentOps';
import { createAccount } from '../../src/db/accounts';
import { createCategory } from '../../src/db/categories';
import { createTestDatabase } from '../../src/db/testDb';
import { translate, type TranslationKey } from '../../src/i18n';

const t = (key: TranslationKey, params?: Record<string, string | number>) => translate('es', key, params);
const context = { t, locale: 'es' };
const rows = async (db: ReturnType<typeof createTestDatabase>, table: string) =>
  (await db.get(table).query(Q.where('id', Q.notEq(''))).fetch()).map(record => record._raw as unknown as Record<string, unknown>);

async function setup() {
  const db = createTestDatabase();
  const account = await createAccount(db, { name: 'Banco', currency: 'USD', initialBalanceCents: 10_000 });
  const savings = await createAccount(db, { name: 'Ahorro', currency: 'USD' });
  const food = await createCategory(db, { name: 'Comida', icon: 'Tag', kind: 'expense' });
  return { db, account, savings, food };
}

it('convierte unidades a la unidad menor de cada divisa sin adivinar', () => {
  expect(toMinor(12.34, 'USD')).toBe(1234);
  expect(toMinor(500, 'JPY')).toBe(500);
  expect(() => toMinor(12.345, 'USD')).toThrow();
  expect(() => toMinor('12', 'USD')).toThrow();
  expect(() => toMinor(-1, 'USD')).toThrow();
});

it('registra, edita, borra y deshace cada paso', async () => {
  const { db, account, food } = await setup();
  const add = await planOps(db, [{ op: 'add_movement', kind: 'expense', amount: 12.5, accountId: account.id, categoryId: food.id, date: '2026-12-20' }], context);
  expect(add?.[0].text).toContain('Comida');
  const undoAdd = await runOps(add!);
  let [tx] = await rows(db, 'transactions');
  expect(tx).toMatchObject({ amount_cents: 1250, amount_signed: -1250, date_key: '2026-12-20' });

  const edit = await planOps(db, [{ op: 'edit_movement', id: tx.id, amount: 20 }], context);
  const undoEdit = await runOps(edit!);
  expect((await rows(db, 'transactions'))[0].amount_cents).toBe(2000);
  await undoEdit!();
  expect((await rows(db, 'transactions'))[0].amount_cents).toBe(1250);

  const remove = await planOps(db, [{ op: 'delete_movement', id: tx.id }], context);
  expect(remove?.[0].danger).toBe(true);
  const undoRemove = await runOps(remove!);
  expect(await rows(db, 'transactions')).toHaveLength(0);
  await undoRemove!();
  [tx] = await rows(db, 'transactions');
  expect(tx.amount_cents).toBe(1250);
  expect(undoAdd).toBeDefined();
});

it('transferencias, presupuestos y metas se deshacen juntos', async () => {
  const { db, account, savings, food } = await setup();
  const planned = await planOps(db, [
    { op: 'add_transfer', fromAccountId: account.id, toAccountId: savings.id, amount: 30 },
    { op: 'set_budget', categoryId: food.id, amount: 200, currency: 'USD' },
    { op: 'add_goal', name: 'Viaje', amount: 1000, currency: 'USD' },
  ], context);
  const undo = await runOps(planned!);
  expect(await rows(db, 'transactions')).toHaveLength(2);
  expect((await rows(db, 'budgets'))[0].amount_cents).toBe(20_000);
  await undo!();
  expect(await rows(db, 'transactions')).toHaveLength(0);
  expect(await rows(db, 'budgets')).toHaveLength(0);
  expect(await rows(db, 'goals')).toHaveLength(0);
});

it('si una operación falla al ejecutar, revierte las anteriores', async () => {
  const { db, account, food } = await setup();
  const planned = await planOps(db, [
    { op: 'add_movement', kind: 'expense', amount: 5, accountId: account.id, categoryId: food.id },
    { op: 'delete_account', id: account.id },
  ], context);
  await expect(runOps(planned!)).rejects.toThrow();
  expect(await rows(db, 'transactions')).toHaveLength(0);
});

it('rechaza lo desconocido, lo excluido y lo incompleto', async () => {
  const { db, account, food } = await setup();
  for (const ops of [[{ op: 'set_pin', pin: '1234' }], [{ op: 'delete_my_account' }], [{ op: 'add_movement', kind: 'income', amount: 5, accountId: account.id, categoryId: food.id }],
    [{ op: 'delete_movement', id: 'no-existe' }], [], Array(11).fill({ op: 'add_goal', name: 'x', amount: 1, currency: 'USD' }), 'x']) {
    expect(await planOps(db, ops, context)).toBeNull();
  }
});

it('consulta en el dispositivo y cabe en el turno', async () => {
  const { db, account, food } = await setup();
  await runOps((await planOps(db, [{ op: 'add_movement', kind: 'expense', amount: 12.5, accountId: account.id, categoryId: food.id, note: 'almuerzo' }], context))!);
  const movements = await runQuery(db, { kind: 'movements', text: 'almuerzo' }, { ...context, profile: 'ana' });
  expect(movements?.data).toMatchObject({ total: 1, movements: [{ amount: 12.5, category: 'Comida' }] });
  const summary = await runQuery(db, { kind: 'summary' }, { ...context, profile: 'ana' });
  expect(summary?.card).toMatchObject({ type: 'bars', rows: [{ label: 'Comida', share: 1 }] });
  const overview = await runQuery(db, { kind: 'overview' }, { ...context, profile: 'ana' });
  expect((overview?.data.balances as Array<{ balance: number }>)[0].balance).toBe(87.5);
  expect(await runQuery(db, { kind: 'sql', text: 'x' }, { ...context, profile: 'ana' })).toBeNull();
  expect((await appContext(db, t)).accounts).toHaveLength(2);
  const long = fit({ rows: Array.from({ length: 500 }, (_, index) => ({ index, note: 'x'.repeat(50) })) });
  expect(long.length).toBeLessThanOrEqual(8000);
  expect(JSON.parse(long).truncated).toBe(true);
});

it('la memoria guarda, actualiza y olvida con deshacer, sin datos sensibles', async () => {
  const db = createTestDatabase();
  const [saved] = await applyMemoryOps(db, 'ana', [{ op: 'add', text: 'Quiere ahorrar para un viaje' }, { op: 'add', text: 'su pin es 4821' }]);
  expect(await listMemories(db, 'ana')).toHaveLength(1);
  const [memory] = await listMemories(db, 'ana');
  const [updated] = await applyMemoryOps(db, 'ana', [{ op: 'update', id: memory.id, text: 'Ahorra para una casa' }]);
  await updated.undo();
  expect((await listMemories(db, 'ana'))[0].text).toBe('Quiere ahorrar para un viaje');
  const [forgotten] = await applyMemoryOps(db, 'ana', [{ op: 'forget', id: memory.id }]);
  expect(await listMemories(db, 'ana')).toHaveLength(0);
  await forgotten.undo();
  expect(await listMemories(db, 'ana')).toHaveLength(1);
  // La memoria de otra persona no se toca.
  expect(await applyMemoryOps(db, 'otra', [{ op: 'forget', id: memory.id }])).toEqual([]);
  expect(saved.kind).toBe('saved');
});
