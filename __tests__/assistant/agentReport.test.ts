import { runQuery } from '../../src/assistant/agentData';
import type { ReportCardData } from '../../src/assistant/agentReport';
import { createAccount } from '../../src/db/accounts';
import { createCategory } from '../../src/db/categories';
import { createTransaction } from '../../src/db/operations';
import { buildReportRows } from '../../src/db/reportCsv';
import { createTestDatabase } from '../../src/db/testDb';
import { translate, type TranslationKey } from '../../src/i18n';

const t = (key: TranslationKey, params?: Record<string, string | number>) => translate('es', key, params);
const at = (month: number, day: number) => new Date(2026, month - 1, day, 12).getTime();
const now = at(12, 26);

async function setup() {
  const db = createTestDatabase();
  const bank = await createAccount(db, { name: 'Banco', currency: 'USD' });
  const euros = await createAccount(db, { name: 'Euros', currency: 'EUR' });
  const food = await createCategory(db, { name: 'Comida', icon: 'Tag', kind: 'expense' });
  const car = await createCategory(db, { name: 'Carro', icon: 'Tag', kind: 'expense' });
  const pay = await createCategory(db, { name: 'Sueldo', icon: 'Tag', kind: 'income' });
  const add = (accountId: string, categoryId: string, kind: 'expense' | 'income', amountCents: number, occurredOn: number) =>
    createTransaction(db, { accountId, categoryId, kind, amountCents, occurredOn });
  await add(bank.id, food.id, 'expense', 3000, at(12, 2));
  await add(bank.id, car.id, 'expense', 1000, at(12, 20));
  await add(bank.id, food.id, 'expense', 2000, at(11, 5));
  await add(bank.id, pay.id, 'income', 10000, at(12, 1));
  await add(euros.id, food.id, 'expense', 500, at(12, 3));
  const report = async (input: object) => {
    const result = await runQuery(db, { kind: 'report', ...input }, { t, locale: 'es', profile: 'ana', now });
    return result && { data: result.data as Record<string, never>, card: result.card as ReportCardData | undefined };
  };
  return { db, food, report };
}

it('este mes por categoría, sin sumar divisas', async () => {
  const { report } = await setup();
  const result = await report({});
  expect(result?.data).toMatchObject({ currency: 'USD', otherCurrencies: ['EUR'], total: 40, rows: [{ label: 'Comida', amount: 30 }, { label: 'Carro', amount: 10 }] });
  expect(result?.card).toMatchObject({ chart: 'bars', spec: { from: '2026-12-01', to: '2026-12-26', type: 'expense', groupBy: 'category' } });
  expect(result?.card?.totals.join(' ')).toContain('EUR');
});

it('compara con el periodo anterior', async () => {
  const { report } = await setup();
  const result = await report({ compare: { from: '2026-11-01', to: '2026-11-30' }, chart: 'donut' });
  expect(result?.data).toMatchObject({ total: 40, previousTotal: 20, changePercent: 100 });
  // La dona no puede mostrar dos series.
  expect(result?.card?.chart).toBe('bars');
  expect(result?.card?.legend).toHaveLength(2);
  expect(result?.card?.rows[0]).toMatchObject({ amount: 3000, otherAmount: 2000 });
});

it('ingresos contra gastos por mes, con los meses vacíos y en línea', async () => {
  const { report } = await setup();
  const result = await report({ from: '2026-09-01', type: 'both', groupBy: 'month', chart: 'line' });
  expect(result?.data).toMatchObject({ income: 100, expense: 60, net: 40 });
  expect(result?.card?.chart).toBe('line');
  expect(result?.card?.rows.map(row => [row.amount, row.otherAmount])).toEqual([[0, 0], [0, 0], [0, 2000], [10000, 4000]]);
});

it('agrupa más grueso lo que no se puede leer y rechaza fechas inválidas', async () => {
  const { report } = await setup();
  expect((await report({ from: '2026-01-01', groupBy: 'day' }))?.card?.spec.groupBy).toBe('month');
  expect(await report({ from: '2026-13-01' })).toBeNull();
  expect(await report({ from: '2026-12-30', to: '2026-12-01' })).toBeNull();
  expect((await report({ from: '2020-01-01', to: '2020-02-01' }))?.data).toMatchObject({ empty: true });
});

it('la exportación usa el mismo rango y filtros', async () => {
  const { db, food } = await setup();
  const rows = await buildReportRows(db, {
    period: 'month', anchorMs: now, range: { from: new Date(2026, 10, 1).getTime(), to: new Date(2026, 11, 27).getTime() },
    accountIds: [], categoryId: food.id, kinds: ['expense'],
  });
  expect(rows.map(row => row.amountCents)).toEqual([2000, 3000, 500]);
});
