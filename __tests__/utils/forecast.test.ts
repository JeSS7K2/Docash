// Pruebas del dominio puro de previsiones (P5-01). Sin DB: solo buildForecast.
import {
  buildForecast,
  forecastAtHorizon,
  type ForecastFlow,
  type ForecastInputs,
} from '../../src/utils/forecast';

const NOW = new Date(2026, 5, 15, 12, 0).getTime(); // lunes 15 jun 2026, hora local
const DAY = 24 * 60 * 60 * 1000;

function inputs(overrides: Partial<ForecastInputs> = {}): ForecastInputs {
  return {
    nowMs: NOW,
    horizonDays: 30,
    startBalanceCents: 10000,
    realUpcoming: [],
    scheduled: [],
    historyIncomeCents: 90000, // 1000/día
    historyExpenseCents: 45000, // 500/día
    historyDays: 90,
    ...overrides,
  };
}

describe('buildForecast', () => {
  it('includes everything registered today in the current balance, but nothing postdated', () => {
    const base = inputs({});
    const today = new Date(base.nowMs);
    const at = (days: number, hour: number) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour).getTime();
    const result = buildForecast(inputs({
      realUpcoming: [
        { kind: 'income', amountCents: 5000, at: at(0, 0) },
        { kind: 'expense', amountCents: 1200, at: at(0, 23) },
        { kind: 'income', amountCents: 700, at: at(1, 0) },
      ],
      transfers: [{ at: at(0, 9), signed: -300 }, { at: at(2, 9), signed: 999 }],
      scheduled: [{ kind: 'expense', amountCents: 800, at: at(0, 20) }],
    }));
    expect(result.startBalanceCents).toBe(10000);
    expect(result.currentBalanceCents).toBe(10000 + 5000 - 1200 - 300);
  });

  it('projects the horizon with real, scheduled and estimated layers, no overlap', () => {
    const realUpcoming: ForecastFlow[] = [
      { kind: 'income', amountCents: 500, at: new Date(2026, 5, 17, 9, 0).getTime() },
    ];
    const scheduled: ForecastFlow[] = [
      { kind: 'expense', amountCents: 900, at: new Date(2026, 5, 18, 10, 0).getTime() },
    ];
    const result = buildForecast(inputs({ realUpcoming, scheduled }));

    // Estimado = promedio histórico − media programada: 1000 − 0 = 1000/día
    // de ingreso y 500 − 30 = 470/día de gasto.
    expect(result.assumptions).toMatchObject({
      historyDays: 90,
      avgDailyIncomeCents: 1000,
      avgDailyExpenseCents: 500,
      scheduledIncomeCents: 0,
      scheduledExpenseCents: 900,
      scheduledIncomePerDayCents: 0,
      scheduledExpensePerDayCents: 30,
      estimatedIncomePerDayCents: 1000,
      estimatedExpensePerDayCents: 470,
      scheduledCount: 1,
    });
    expect(result.real).toEqual({ incomeCents: 500, expenseCents: 0 });
    expect(result.scheduled).toEqual({ incomeCents: 0, expenseCents: 900 });
    expect(result.estimated).toEqual({ incomeCents: 30000, expenseCents: 14100 });
    // 10000 + 500 − 900 + 30000 − 14100 = 25500
    expect(result.endBalanceCents).toBe(25500);
    // Primer día: solo estimado.
    expect(result.days[0].balanceCents).toBe(10000 + 1000 - 470);
    // El día de la ocurrencia programada suma su importe puntual (día índice 3
    // = 4 días de estimado acumulado).
    const day3 = result.days[3]; // 18 jun
    expect(new Date(day3.date).getDate()).toBe(18);
    expect(day3.scheduled).toEqual({ incomeCents: 0, expenseCents: 900 });
    expect(day3.balanceCents).toBe(10000 + 500 - 900 + 4 * (1000 - 470));
  });

  it('clamps the estimate at zero when scheduled exceeds the historical average', () => {
    const scheduled: ForecastFlow[] = Array.from({ length: 30 }, (_, i) => ({
      kind: 'expense' as const,
      amountCents: 600,
      at: new Date(2026, 5, 15 + i, 8, 0).getTime(), // 15 jun..14 jul: 30 dentro de [15 jun, 15 jul)
    }));
    const result = buildForecast(inputs({ scheduled }));
    expect(result.assumptions.scheduledExpensePerDayCents).toBe(600);
    expect(result.assumptions.estimatedExpensePerDayCents).toBe(0); // max(0, 500 − 600)
    expect(result.estimated.expenseCents).toBe(0);
    expect(result.scheduled.expenseCents).toBe(18000);
    // 10000 − 18000 + 30000 = 22000
    expect(result.endBalanceCents).toBe(22000);
  });

  it('ignores flows outside the horizon window', () => {
    const result = buildForecast(
      inputs({
        realUpcoming: [
          { kind: 'expense', amountCents: 700, at: NOW - 5 * DAY },
          { kind: 'income', amountCents: 200, at: NOW + 31 * DAY },
        ],
        scheduled: [{ kind: 'expense', amountCents: 100, at: NOW + 40 * DAY }],
      }),
    );
    expect(result.real).toEqual({ incomeCents: 0, expenseCents: 0 });
    expect(result.scheduled).toEqual({ incomeCents: 0, expenseCents: 0 });
    expect(result.assumptions.scheduledCount).toBe(0);
    // Solo el arrastre estimado: 10000 + 30000 − 30×500 = 25000
    expect(result.endBalanceCents).toBe(25000);
  });

  it('keeps day boundaries across a month end without DST drift', () => {
    const result = buildForecast(
      inputs({ nowMs: new Date(2026, 0, 28, 12, 0).getTime(), horizonDays: 7 }),
    );
    expect(result.days).toHaveLength(7);
    expect(new Date(result.days[0].date).getDate()).toBe(28);
    // 28 ene + 6 días = 3 feb (2026 no es bisiesto).
    expect(new Date(result.days[6].date).getDate()).toBe(3);
    expect(new Date(result.days[6].date).getMonth()).toBe(1);
  });

  it('treats zero history as no estimate and keeps the balance from real layers', () => {
    const result = buildForecast(
      inputs({
        historyIncomeCents: 0,
        historyExpenseCents: 0,
        historyDays: 0,
        scheduled: [{ kind: 'income', amountCents: 400, at: new Date(2026, 5, 16, 8, 0).getTime() }],
      }),
    );
    expect(result.assumptions.estimatedIncomePerDayCents).toBe(0);
    expect(result.estimated.incomeCents).toBe(0);
    // 10000 + 400 (programado único) + 0 = 10400
    expect(result.endBalanceCents).toBe(10400);
  });

  it('rejects non-integer amounts', () => {
    expect(() =>
      buildForecast(inputs({ realUpcoming: [{ kind: 'income', amountCents: 10.5, at: NOW }] })),
    ).toThrow();
  });

  it('produces the same result for a horizon through forecastAtHorizon', () => {
    expect(forecastAtHorizon(inputs(), 7).horizonDays).toBe(7);
    expect(forecastAtHorizon(inputs(), 90).endBalanceCents).toBe(
      buildForecast({ ...inputs(), horizonDays: 90 }).endBalanceCents,
    );
  });
});
