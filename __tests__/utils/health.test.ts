// Pruebas del dominio puro de salud financiera (P6-01): score versionado,
// mínimos de datos, incertidumbre y recomendaciones verificables.
import {
  buildHealthReport,
  HEALTH_MODEL_VERSION,
  HEALTH_MIN_HISTORY_DAYS,
  runwayScore,
  savingsScore,
  uncertaintyOf,
} from '../../src/utils/health';

const rich = {
  currentBalanceCents: 22500,
  avgDailyIncomeCents: 1000,
  avgDailyExpenseCents: 500,
  historyDays: 90,
  projectedEndBalance30dCents: 37700,
};

describe('buildHealthReport', () => {
  it('versions the model and scores all components with rich data', () => {
    const report = buildHealthReport(rich);
    expect(report.version).toBe(HEALTH_MODEL_VERSION);
    // Runway: floor(45000/500)=45 días → round(45/90*100)=50.
    // Ahorro: (1000−500)/1000 = 50% = 5000 bps → 5000/2000*100 = 100.
    // Pronóstico 30d ≥ 0 → 100. Global = round((50+100+100)/3) = 83.
    expect(report.runwayDays).toBe(45);
    expect(report.savingsRateBps).toBe(5000);
    expect(report.components).toEqual([
      { id: 'runway', score: 50, reasonCode: 'scored' },
      { id: 'savingsRate', score: 100, reasonCode: 'scored' },
      { id: 'forecastRisk', score: 100, reasonCode: 'scored' },
    ]);
    expect(report.overall).toBe(83);
    expect(report.uncertainty).toBe('low');
    // Todo dentro de umbral: sin recomendaciones (no se inventan).
    expect(report.recommendations).toEqual([]);
  });

  it('returns no score without data: never invents one', () => {
    const report = buildHealthReport({
      currentBalanceCents: 0,
      avgDailyIncomeCents: 0,
      avgDailyExpenseCents: 0,
      historyDays: 0,
      projectedEndBalance30dCents: null,
    });
    expect(report.overall).toBeNull();
    expect(report.uncertainty).toBe('high');
    expect(report.components).toEqual([
      { id: 'runway', score: null, reasonCode: 'no-expense-data' },
      { id: 'savingsRate', score: null, reasonCode: 'no-income-data' },
      { id: 'forecastRisk', score: null, reasonCode: 'forecast-flat' },
    ]);
    expect(report.recommendations).toEqual([]);
  });

  it('requires the minimum history before scoring at all', () => {
    const report = buildHealthReport({ ...rich, historyDays: HEALTH_MIN_HISTORY_DAYS - 1 });
    expect(report.overall).toBeNull();
    expect(report.uncertainty).toBe('high');
    // Los componentes individuales sí se muestran con su dato.
    expect(report.components[0].score).toBe(50);
  });

  it('exposes uncertainty by real history coverage', () => {
    expect(uncertaintyOf(0)).toBe('high');
    expect(uncertaintyOf(29)).toBe('high');
    expect(uncertaintyOf(30)).toBe('medium');
    expect(uncertaintyOf(59)).toBe('medium');
    expect(uncertaintyOf(60)).toBe('low');
  });

  it('emits verifiable recommendations with metric, actual and threshold', () => {
    const report = buildHealthReport({
      currentBalanceCents: 3000, // 3 días de runway (gasto 1000/día)
      avgDailyIncomeCents: 800,
      avgDailyExpenseCents: 1000, // déficit: −200/1000 = −2000 bps
      historyDays: 90,
      projectedEndBalance30dCents: -5000,
    });
    const ids = report.recommendations.map(r => r.id);
    expect(ids).toEqual(['build-runway', 'reduce-deficit', 'cover-scheduled']);
    expect(report.recommendations[0]).toEqual({
      id: 'build-runway',
      metric: 'runwayDays',
      actual: 3,
      threshold: 30,
    });
    expect(report.recommendations[1]).toEqual({
      id: 'reduce-deficit',
      metric: 'savingsRateBps',
      actual: -2500,
      threshold: 0,
    });
    expect(report.recommendations[2]).toEqual({
      id: 'cover-scheduled',
      metric: 'projectedEndBalance30dCents',
      actual: -5000,
      threshold: 0,
    });
    expect(report.overall).toBe(1); // round((3+0+0)/3): runway 3 días ≈ 3 puntos
  });

  it('suggests raising savings only between break even and target', () => {
    const report = buildHealthReport({
      ...rich,
      avgDailyIncomeCents: 1000,
      avgDailyExpenseCents: 900, // 10% = 1000 bps, positivo y bajo objetivo
    });
    const raise = report.recommendations.find(r => r.id === 'raise-savings');
    expect(raise).toMatchObject({
      metric: 'savingsRateBps',
      actual: 1000,
      threshold: 2000,
    });
  });

  it('scores runway and savings components in isolation', () => {
    expect(runwayScore(22500, 500)).toEqual({ score: 50, reasonCode: 'scored', runwayDays: 45 });
    expect(runwayScore(45000, 500).score).toBe(100);
    expect(runwayScore(0, 500)).toEqual({ score: 0, reasonCode: 'scored', runwayDays: 0 });
    expect(runwayScore(1000, 0).score).toBeNull();
    expect(savingsScore(1000, 500)).toEqual({ score: 100, reasonCode: 'scored', savingsRateBps: 5000 });
    expect(savingsScore(1000, 1500)).toEqual({ score: 0, reasonCode: 'scored', savingsRateBps: -5000 });
    expect(savingsScore(0, 500).score).toBeNull();
  });
});
