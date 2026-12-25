import type { Database } from '@nozbe/watermelondb';
import { createTransaction } from '../../src/db/operations';
import { buildReportRows, exportReportCsv } from '../../src/db/reportCsv';
import { createTransfer } from '../../src/db/transfers';
import { seedDatabase } from '../../src/db/seed';
import { createTestDatabase } from '../../src/db/testDb';
import { CSV_HEADER, parseCsv } from '../../src/utils/reportCsv';
import type Account from '../../src/db/models/Account';

let db: Database;
let bankAccountId: string;

const OCT = (day: number, hour = 13) => new Date(2026, 9, day, hour, 0, 0).getTime();
const NOV = (day: number) => new Date(2026, 10, day, 13, 0, 0).getTime();
const monthAnchor = OCT(15);

beforeEach(async () => {
  db = createTestDatabase();
  await seedDatabase(db);
  const bank = await db.write(() =>
    db.get<Account>('accounts').create(a => {
      a.name = 'Bank, "Savings"';
      a.icon = '🏦';
      a.currency = 'EUR';
      a.initialBalance = 0;
      a.isArchived = false;
      a.sortOrder = 1;
      a.createdAt = 0;
      a.updatedAt = 0;
    }),
  );
  bankAccountId = bank.id;
});

const expense = (overrides = {}) =>
  createTransaction(db, {
    accountId: 'acc_cash',
    categoryId: 'cat_food',
    kind: 'expense',
    amountCents: 1000,
    note: 'lunch',
    occurredOn: OCT(5),
    ...overrides,
  });

describe('buildReportRows / exportReportCsv', () => {
  it('golden fixture: month export → exact deterministic CSV', async () => {
    await expense();
    await expense({
      accountId: 'acc_cash',
      categoryId: 'cat_salary',
      kind: 'income',
      amountCents: 200000,
      note: 'pay',
      occurredOn: OCT(6),
    });
    await expense({ occurredOn: NOV(1), note: 'next month' });

    const csv = await exportReportCsv(db, { period: 'month', anchorMs: monthAnchor, accountIds: [] });
    const expected =
      '\uFEFFdate_key,kind,account,currency,rate,category,note,amount_cents,amount_signed,currency_scale,original_currency,original_minor,rate_at,rate_method,rate_target\r\n' +
      '2026-10-05,expense,Cash,USD,1,Food,lunch,1000,-1000,2,,,,,USD\r\n' +
      '2026-10-06,income,Cash,USD,1,Salary,pay,200000,200000,2,,,,,USD\r\n';
    expect(csv).toBe(expected);
  });

  it('is reproducible: two builds give identical output incl. rate column', async () => {
    await expense();
    await expense({ occurredOn: OCT(6), note: '=SUM(A1)' });
    const options = { period: 'month' as const, anchorMs: monthAnchor, accountIds: [] };
    const first = await exportReportCsv(db, options);
    const second = await exportReportCsv(db, options);
    expect(first).toBe(second);
    expect(first).toContain(',USD,1,');
    expect(first).toContain("'=SUM(A1)");
  });

  it('filters by accounts and includes transfer destination leg', async () => {
    await expense();
    await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: bankAccountId,
      fx: { rateNum: 9, rateDen: 10, rateAt: OCT(5), rateMethod: 'manual' },
      amountCents: 5000,
      occurredOn: OCT(10),
    });

    const rows = await buildReportRows(db, { period: 'month', anchorMs: monthAnchor, accountIds: [bankAccountId] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'transfer',
      account: 'Bank, "Savings"',
      currency: 'EUR',
      rate: '9/10',
      originalCurrency: 'USD',
      rateTarget: 'EUR',
      originalAmount: 5000,
      amountCents: 4500,
      amountSigned: 4500,
      dateKey: '2026-10-10',
    });

    // Escapado del nombre con coma/comillas en el CSV.
    const csv = await exportReportCsv(db, { period: 'month', anchorMs: monthAnchor, accountIds: [bankAccountId] });
    expect(csv).toContain('"Bank, ""Savings"""');
  });

  it('keeps both transfer legs unfiltered, sorted by occurred_on', async () => {
    await expense({ occurredOn: OCT(6) });
    await createTransfer(db, {
      fromAccountId: 'acc_cash',
      toAccountId: bankAccountId,
      fx: { rateNum: 9, rateDen: 10, rateAt: OCT(5), rateMethod: 'manual' },
      amountCents: 5000,
      occurredOn: OCT(10),
    });
    const rows = await buildReportRows(db, { period: 'month', anchorMs: monthAnchor, accountIds: [] });
    expect(rows).toHaveLength(3);
    // Ambas patas comparten occurredOn: el desempate es por id (aleatorio),
    // así que se comparan como conjunto ordenado por monto.
    expect(rows.map(r => r.amountSigned).sort((a, b) => a - b)).toEqual([-5000, -1000, 4500]);
    expect(rows.every(r => r.dateKey.startsWith('2026-10'))).toBe(true);
  });

  it('exports empty period as header-only CSV that parses cleanly', async () => {
    await expense();
    const csv = await exportReportCsv(db, { period: 'month', anchorMs: NOV(20), accountIds: [] });
    const parsed = parseCsv(csv);
    expect(parsed).toEqual([[...CSV_HEADER]]);
  });
});
