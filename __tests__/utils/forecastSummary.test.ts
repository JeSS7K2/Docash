import { describe, expect, it } from '@jest/globals';
import { buildForecast, daysCoveredWithoutIncome, summarizeForecast } from '../../src/utils/forecast';
import { formatPercent, formatSigned } from '../../src/utils/analytics';

const NOW = new Date(2026, 11, 26, 12).getTime();
const at = (day: number) => new Date(2026, 11, 26 + day, 12).getTime();

const forecast = buildForecast({
  nowMs: NOW,
  horizonDays: 7,
  startBalanceCents: 1000,
  transfers: [{ at: at(2), signed: 50 }],
  realUpcoming: [{ kind: 'expense', amountCents: 100, at: NOW }],
  scheduled: [
    { kind: 'expense', amountCents: 400, at: at(1) },
    { kind: 'income', amountCents: 2000, at: at(3) },
  ],
  historyIncomeCents: 0,
  historyExpenseCents: 1400,
  historyDays: 14,
});

describe('summarizeForecast', () => {
  it('splits the projection into scheduled and estimated parts', () => {
    const summary = summarizeForecast(forecast);
    // Media histórica 100/día menos 400/7 programado = 43/día.
    expect(summary.estimatedNetCents).toBe(-301);
    expect(summary.upcomingIncomeCents).toBe(2000);
    expect(summary.upcomingExpenseCents).toBe(400);
    expect(summary.transferNetCents).toBe(50);
    expect(summary.scheduledSeries).toEqual([900, 500, 550, 2550, 2550, 2550, 2550]);
    expect(summary.scheduledEndBalanceCents).toBe(2550);
    expect(forecast.endBalanceCents).toBe(2249);
    expect(summary.lowest).toMatchObject({ index: 1, balanceCents: 500 });
    expect(summary.events.map(event => event.index)).toEqual([1, 3]);
  });

  it('counts the days the balance lasts without new income', () => {
    // 900 hoy; salen 43/día más 400 el día 1 y la transferencia no cuenta.
    expect(daysCoveredWithoutIncome(forecast)).toBeNull();
    expect(daysCoveredWithoutIncome({ ...forecast, currentBalanceCents: 450 })).toBe(1);
  });

  it('formats signed amounts and percentages', () => {
    expect(formatSigned(-138000, 'en-US')).toBe('−1,380.00');
    expect(formatSigned(0, 'en-US')).toBe('0.00');
    expect(formatPercent(2740, 'en-US')).toBe('27.4%');
  });
});
