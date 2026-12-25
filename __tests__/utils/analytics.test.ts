import {
  bpsOf,
  compareTotals,
  deltaBps,
  fallbackCurrencyScale,
  formatBpsAsPercent,
  previousPeriodRange,
  savingsRateBps,
  topSlices,
  type CategorySlice,
} from '../../src/utils/analytics';

describe('previousPeriodRange', () => {
  it('computes the previous month as a half-open range', () => {
    const anchor = new Date(2026, 11, 24, 12).getTime();
    expect(previousPeriodRange('month', anchor)).toEqual({
      from: new Date(2026, 10, 1).getTime(),
      to: new Date(2026, 11, 1).getTime(),
    });
  });

  it('computes the previous year and keeps [from,to) boundaries', () => {
    const anchor = new Date(2026, 0, 15).getTime();
    expect(previousPeriodRange('year', anchor)).toEqual({
      from: new Date(2025, 0, 1).getTime(),
      to: new Date(2026, 0, 1).getTime(),
    });
  });

  it('computes the previous day across a month boundary', () => {
    const anchor = new Date(2026, 11, 1).getTime();
    expect(previousPeriodRange('day', anchor)).toEqual({
      from: new Date(2026, 10, 30).getTime(),
      to: new Date(2026, 11, 1).getTime(),
    });
  });

  it('has no previous period for "all"', () => {
    expect(previousPeriodRange('all', Date.now())).toBeNull();
  });
});

describe('bpsOf', () => {
  it('rounds half away from zero', () => {
    expect(bpsOf(1, 3)).toBe(3333);
    expect(bpsOf(2, 3)).toBe(6667);
    expect(bpsOf(-1, 3)).toBe(-3333);
    expect(bpsOf(3333, 10000)).toBe(3333);
  });

  it('rejects a non-positive or non-integer base', () => {
    expect(() => bpsOf(0, 0)).toThrow();
    expect(() => bpsOf(1, -5)).toThrow();
    expect(() => bpsOf(1.5, 10)).toThrow();
  });
});

describe('deltaBps and savingsRateBps', () => {
  it('measures relative change and refuses an unusable base', () => {
    expect(deltaBps(150, 100)).toBe(5000);
    expect(deltaBps(50, 100)).toBe(-5000);
    expect(deltaBps(100, 0)).toBeNull();
  });

  it('savings rate is null without income, never invented', () => {
    expect(savingsRateBps(1000, 400)).toBe(6000);
    expect(savingsRateBps(400, 1000)).toBe(-15000);
    expect(savingsRateBps(0, 400)).toBeNull();
  });
});

describe('compareTotals', () => {
  it('pairs currencies and never crosses them', () => {
    const current = [
      { currency: 'USD', scale: 2, income: 1000, expense: 400 },
      { currency: 'EUR', scale: 2, income: 0, expense: 500 },
    ];
    const previous = [{ currency: 'USD', scale: 2, income: 800, expense: 500 }];
    const deltas = compareTotals(current, previous);
    expect(deltas).toHaveLength(2);
    const usd = deltas.find(d => d.currency === 'USD')!;
    expect(usd.incomeDeltaBps).toBe(2500);
    expect(usd.expenseDeltaBps).toBe(-2000);
    const eur = deltas.find(d => d.currency === 'EUR')!;
    expect(eur.incomeDeltaBps).toBeNull();
    expect(eur.expenseDeltaBps).toBeNull();
  });
});

describe('topSlices', () => {
  const slice = (id: string, cents: number): CategorySlice => ({
    categoryId: id,
    name: id,
    color: '#BDBDBD',
    totalCents: cents,
  });

  it('sorts by amount and aggregates the tail into Others', () => {
    const input = [
      slice('a', 100),
      slice('b', 900),
      slice('c', 300),
      slice('d', 700),
      slice('e', 500),
    ];
    const result = topSlices(input, 3, 'Others');
    expect(result.map(s => s.categoryId)).toEqual(['b', 'd', 'others']);
    expect(result[2]).toMatchObject({ name: 'Others', totalCents: 900 });
    expect(result.reduce((acc, s) => acc + s.totalCents, 0)).toBe(2500);
  });

  it('returns input unchanged when under the limit', () => {
    const input = [slice('a', 100), slice('b', 900)];
    expect(topSlices(input, 8, 'Others')).toEqual([
      { categoryId: 'b', name: 'b', color: '#BDBDBD', totalCents: 900 },
      { categoryId: 'a', name: 'a', color: '#BDBDBD', totalCents: 100 },
    ]);
  });
});

describe('formatBpsAsPercent', () => {
  it('formats with at most one decimal, locale aware', () => {
    expect(formatBpsAsPercent(1234, 'en-US')).toBe('12.3');
    expect(formatBpsAsPercent(2500, 'en-US')).toBe('25');
    expect(formatBpsAsPercent(-1000, 'en-US')).toBe('-10');
  });
});

describe('fallbackCurrencyScale', () => {
  it('maps zero and three-decimal currencies deterministically', () => {
    expect(fallbackCurrencyScale('JPY')).toBe(0);
    expect(fallbackCurrencyScale('KWD')).toBe(3);
    expect(fallbackCurrencyScale('USD')).toBe(2);
    expect(fallbackCurrencyScale('EUR')).toBe(2);
    expect(fallbackCurrencyScale('ZZZ')).toBe(2);
  });
});
