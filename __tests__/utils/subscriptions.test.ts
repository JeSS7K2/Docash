import { describe, expect, it } from '@jest/globals';
import {
  annualCentsOf,
  findDuplicateSubscriptionPairs,
  monthlyCentsOf,
  normalizeName,
  scheduleSignature,
  suggestSubscriptionsFromRules,
  type RuleLike,
  type SubscriptionLike,
} from '../../src/utils/subscriptions';

describe('annualCentsOf / monthlyCentsOf', () => {
  it('multiplies exact frequencies', () => {
    expect(annualCentsOf(1200, 'monthly')).toBe(14400);
    expect(annualCentsOf(1000, 'weekly')).toBe(52000);
    expect(annualCentsOf(100, 'daily')).toBe(36500);
    expect(monthlyCentsOf(1200, 'monthly')).toBe(1200);
  });

  it('normalizes custom intervals with explicit half-away rounding', () => {
    // cada 2 semanas: 1000 * 52 / 2 = 26000 anual, 26000/12 = 2166.67 → 2167
    expect(annualCentsOf(1000, 'custom', 2, 'week')).toBe(26000);
    expect(monthlyCentsOf(1000, 'custom', 2, 'week')).toBe(2167);
    // cada 3 meses: 900 * 12 / 3 = 3600
    expect(annualCentsOf(900, 'custom', 3, 'month')).toBe(3600);
    // cada 5 días: 100 * 365 / 5 = 7300
    expect(annualCentsOf(100, 'custom', 5, 'day')).toBe(7300);
  });

  it('rejects unsafe amounts', () => {
    expect(() => annualCentsOf(0, 'monthly')).toThrow();
    expect(() => annualCentsOf(1.5, 'monthly')).toThrow();
  });
});

describe('scheduleSignature / normalizeName', () => {
  it('encodes the schedule stably', () => {
    expect(scheduleSignature('monthly', 15)).toBe('monthly:15');
    expect(scheduleSignature('weekly', 3)).toBe('weekly:3');
    expect(scheduleSignature('custom', undefined, 2, 'week')).toBe('custom:2:week');
    expect(scheduleSignature('daily')).toBe('daily');
    expect(normalizeName('  Netflix  ')).toBe('netflix');
  });
});

const sub = (overrides: Partial<SubscriptionLike> & { id: string }): SubscriptionLike => ({
  name: 'Sub',
  amountCents: 999,
  currencyCode: 'USD',
  frequency: 'monthly',
  scheduleDay: 10,
  status: 'active',
  ...overrides,
});

describe('findDuplicateSubscriptionPairs', () => {
  it('pairs same amount + currency + schedule', () => {
    const a = sub({ id: 'a' });
    const b = sub({ id: 'b' });
    expect(findDuplicateSubscriptionPairs([a, b])).toEqual([[a, b]]);
  });

  it('pairs same canonical name even with different amounts', () => {
    const a = sub({ id: 'a', name: 'Netflix', amountCents: 1000 });
    const b = sub({ id: 'b', name: 'netflix', amountCents: 1550 });
    expect(findDuplicateSubscriptionPairs([a, b]).length).toBe(1);
  });

  it('ignores different schedules and cancelled rows', () => {
    const a = sub({ id: 'a', name: 'Alpha', scheduleDay: 10 });
    const b = sub({ id: 'b', name: 'Beta', scheduleDay: 12 });
    expect(findDuplicateSubscriptionPairs([a, b])).toEqual([]);
    const c = sub({ id: 'c', status: 'cancelled' });
    expect(findDuplicateSubscriptionPairs([a, c])).toEqual([]);
  });
});

describe('suggestSubscriptionsFromRules', () => {
  const rule = (overrides: Partial<RuleLike> & { id: string }): RuleLike => ({
    note: 'Gym',
    amountCents: 3000,
    frequency: 'monthly',
    scheduleDay: 5,
    ...overrides,
  });

  it('suggests rules not tracked by name and skips empty notes', () => {
    const gym = rule({ id: 'r1' });
    const silent = rule({ id: 'r2', note: '' });
    const tracked = rule({ id: 'r3', note: 'Spotify' });
    const suggestions = suggestSubscriptionsFromRules([gym, silent, tracked], [
      sub({ id: 's1', name: 'Spotify' }),
    ]);
    expect(suggestions.map(r => r.id)).toEqual(['r1']);
  });

  it('skips rules covered by an existing subscription with the same name', () => {
    const gym = rule({ id: 'r1', note: 'Gym' });
    const coverage = [sub({ id: 's1', name: '  gym ' })];
    expect(suggestSubscriptionsFromRules([gym], coverage)).toEqual([]);
  });
});
