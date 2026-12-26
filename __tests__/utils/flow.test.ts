import { budgetLeft, buildBalanceSeries, buildDailyFlow } from '../../src/utils/flow';

describe('buildDailyFlow', () => {
  it.each([new Date(2026, 2, 11), new Date(2026, 10, 4)])(
    'keeps seven local calendar days around %s',
    end => {
      const txs = Array.from({ length: 7 }, (_, i) => ({
        occurredOn: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6 + i, 12).getTime(),
        amountCents: i + 1,
        kind: 'expense',
      }));
      const points = buildDailyFlow('1W', txs, 'en', end.getTime());
      expect(points.map(p => p.expenseCents)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(new Set(points.map(p => p.label)).size).toBe(7);
    },
  );

  it('sums income and expense per day inside the range', () => {
    const now = new Date(2026, 9, 18, 12).getTime(); // Oct 18 2026, mediodía local
    const txs = [
      { occurredOn: new Date(2026, 9, 18, 9).getTime(), amountCents: 1000, kind: 'expense' },
      { occurredOn: new Date(2026, 9, 18, 10).getTime(), amountCents: 500, kind: 'expense' },
      { occurredOn: new Date(2026, 9, 18, 11).getTime(), amountCents: 2000, kind: 'income' },
      { occurredOn: new Date(2026, 8, 1, 10).getTime(), amountCents: 9999, kind: 'expense' }, // fuera de 1W
    ];
    const points = buildDailyFlow('1W', txs, 'en', now);
    expect(points).toHaveLength(7);
    const last = points[points.length - 1];
    expect(last.expenseCents).toBe(1500);
    expect(last.incomeCents).toBe(2000);
    expect(points.some(p => p.expenseCents === 9999)).toBe(false);
  });
});

describe('buildBalanceSeries', () => {
  it('walks the balance back day by day and leaves future-dated movements out of today', () => {
    const now = new Date(2026, 11, 26, 12).getTime();
    const at = (day: number) => new Date(2026, 11, day, 9).getTime();
    const series = buildBalanceSeries('1W', 1000, [
      { occurredOn: at(26), signedCents: -200 },
      { occurredOn: at(24), signedCents: 500 },
      { occurredOn: at(30), signedCents: 300 },
    ], now);
    expect(series.map(point => point.cents)).toEqual([400, 400, 400, 400, 900, 900, 700]);
  });
});

describe('budgetLeft', () => {
  it('splits what is left across the remaining days of the month', () => {
    const left = budgetLeft([{ amountCents: 10000, spentCents: 4000 }], new Date(2026, 11, 26, 12).getTime());
    expect(left).toMatchObject({ leftCents: 6000, perDayCents: 1000, spentRatio: 0.4 });
    expect(new Date(left!.until).getDate()).toBe(31);
  });

  it('is hidden without budgets and never offers a negative daily amount', () => {
    expect(budgetLeft([])).toBeNull();
    expect(budgetLeft([{ amountCents: 100, spentCents: 300 }])).toMatchObject({ leftCents: -200, perDayCents: 0, spentRatio: 1 });
  });
});
