import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { fetchForecastRaw, type ForecastRaw } from '../../db/forecast';
import {
  forecastAtHorizon,
  FORECAST_HORIZONS,
  type ForecastHorizon,
  type ForecastResult,
} from '../../utils/forecast';
import {
  buildHealthReport,
  type HealthReport,
  type HealthRecommendation,
} from '../../utils/health';
import { formatBpsAsPercent } from '../../utils/analytics';
import { usePalette, useThemedStyles } from '../../theme';
import { formatCents } from '../../utils/currency';
import { useTranslation, intlLocale } from '../../i18n';
import { translateForecast, type ForecastKey } from '../../i18n/forecast';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './ForecastSheet.styles';

export interface ForecastSheetProps {
  db: Database;
  visible: boolean;
  onClose: () => void;
  /**
   * Cuentas del alcance, TODAS de la misma divisa (por diseño D-02).
   * Vacío = todas las cuentas visibles. Nunca se mezclan divisas.
   */
  accountIds: string[];
  /** `embedded`: dentro de la pestaña Análisis. */
  presentation?: 'page' | 'embedded';
}

type ScopeError = 'load' | 'mixedCurrency' | 'noAccounts';

const REC_KEY: Record<string, ForecastKey> = {
  'build-runway': 'forecast.rec.buildRunway',
  'reduce-deficit': 'forecast.rec.reduceDeficit',
  'raise-savings': 'forecast.rec.raiseSavings',
  'cover-scheduled': 'forecast.rec.coverScheduled',
};

const UNCERTAINTY_KEY: Record<string, ForecastKey> = {
  low: 'forecast.health.uncertainty.low',
  medium: 'forecast.health.uncertainty.medium',
  high: 'forecast.health.uncertainty.high',
};

const REASON_KEY: Record<string, ForecastKey> = {
  'no-expense-data': 'forecast.health.noExpenseData',
  'no-income-data': 'forecast.health.noIncomeData',
  'forecast-flat': 'forecast.health.forecastFlat',
};

function lastProjectedDay(forecast: ForecastResult): number {
  // Última medianoche proyectada (cierre del día horizon-1).
  const d = new Date(forecast.days[forecast.days.length - 1].date);
  return d.getTime();
}

function recommendationValue(
  rec: HealthRecommendation,
  locale: string,
  money: (cents: number) => string,
): string {
  if (rec.metric === 'savingsRateBps') {
    return formatBpsAsPercent(rec.actual, locale);
  }
  if (rec.metric === 'projectedEndBalance30dCents') {
    return money(rec.actual);
  }
  return String(rec.actual);
}

/**
 * Contrato de integración: props db/visible/onClose/accountIds; Astra lo
 * monta en Home. Previsiones (P5-01) + salud financiera (P6-01) en una sola
 * pantalla: proyección 7/30/90/180/365 con supuestos visibles y score
 * versionado, nunca convertido en movimientos.
 */
export default function ForecastSheet({ db, visible, onClose, accountIds, presentation = 'page' }: ForecastSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { locale } = useTranslation();
  const tc = useCallback(
    (key: ForecastKey, params?: Record<string, string | number>) =>
      translateForecast(locale, key, params),
    [locale],
  );

  const [horizon, setHorizon] = useState<ForecastHorizon>(30);
  const [raw, setRaw] = useState<ForecastRaw | null>(null);
  const [error, setError] = useState<ScopeError | null>(null);

  useEffect(() => {
    if (visible) {
      setHorizon(30);
      setRaw(null);
      setError(null);
    }
  }, [visible]);

  // Una sola carga acotada (ventana completa de 365 días); el horizonte se
  // selecciona en memoria con el dominio puro. Respuestas obsoletas descartadas.
  useEffect(() => {
    if (!visible) {
      return;
    }
    let alive = true;
    setError(null);
    fetchForecastRaw(db, accountIds, Date.now())
      .then(result => {
        if (alive) {
          setRaw(result);
        }
      })
      .catch(err => {
        console.error('[forecast] fetch failed', err);
        if (!alive) {
          return;
        }
        setRaw(null);
        const message = err instanceof Error ? err.message : String(err);
        setError(
          message.includes('mixes currencies')
            ? 'mixedCurrency'
            : message.includes('no visible accounts')
              ? 'noAccounts'
              : 'load',
        );
      });
    return () => {
      alive = false;
    };
  }, [db, accountIds, visible]);

  const forecast30 = useMemo(() => {
    if (!raw) {
      return null;
    }
    return forecastAtHorizon(
      {
        nowMs: raw.nowMs,
        startBalanceCents: raw.startBalanceCents,
        transfers: raw.transfers, realUpcoming: raw.realUpcoming,
        scheduled: raw.scheduled,
        historyIncomeCents: raw.historyIncomeCents,
        historyExpenseCents: raw.historyExpenseCents,
        historyDays: raw.historyDays,
      },
      30,
    );
  }, [raw]);

  const forecast = useMemo(() => (raw && horizon === 30 ? forecast30 : raw ? forecastAtHorizon(
    {
      nowMs: raw.nowMs,
      startBalanceCents: raw.startBalanceCents,
      transfers: raw.transfers, realUpcoming: raw.realUpcoming,
      scheduled: raw.scheduled,
      historyIncomeCents: raw.historyIncomeCents,
      historyExpenseCents: raw.historyExpenseCents,
      historyDays: raw.historyDays,
    },
    horizon,
  ) : null), [raw, horizon, forecast30]);

  const health: HealthReport | null = useMemo(() => {
    if (!forecast30) {
      return null;
    }
    const { assumptions } = forecast30;
    return buildHealthReport({
      currentBalanceCents: forecast30.currentBalanceCents,
      avgDailyIncomeCents: assumptions.avgDailyIncomeCents,
      avgDailyExpenseCents: assumptions.avgDailyExpenseCents,
      historyDays: assumptions.historyDays,
      projectedEndBalance30dCents: forecast30.endBalanceCents,
    });
  }, [forecast30]);

  const intl = intlLocale(locale);
  const money = useCallback(
    (cents: number) =>
      formatCents(cents, raw?.currency ?? 'USD', intl, raw?.scale ?? 2),
    [raw?.currency, raw?.scale, intl],
  );

  const asOfDate = (ms: number) =>
    new Date(ms).toLocaleDateString(intl, { day: 'numeric', month: 'short', year: 'numeric' });

  const componentText = (report: HealthReport, id: HealthReport['components'][number]['id']) => {
    const component = report.components.find(c => c.id === id);
    if (!component || component.score === null) {
      return tc(REASON_KEY[component?.reasonCode ?? 'forecast-flat']);
    }
    if (id === 'runway') {
      return tc('forecast.health.runwayDays', { days: report.runwayDays ?? 0 });
    }
    if (id === 'savingsRate') {
      return tc('forecast.health.savingsRate', {
        rate: formatBpsAsPercent(report.savingsRateBps ?? 0, intl),
      });
    }
    return report.projectedEndBalance30dCents !== null && report.projectedEndBalance30dCents >= 0
      ? tc('forecast.health.forecastOk')
      : tc('forecast.health.forecastNegative');
  };

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={tc('forecast.title')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      presentation={presentation}
      pageHeaderMode="back"
      closeTestID="forecast-close"
      scrollTestID="forecast-scroll">
      <View testID="forecast-horizons" style={styles.horizons}>
        {FORECAST_HORIZONS.map(days => (
          <Pressable
            key={days}
            testID={`forecast-horizon-${days}`}
            style={[styles.chip, horizon === days && styles.chipSelected]}
            accessibilityRole="button"
            accessibilityLabel={tc('forecast.projected', { days })}
            accessibilityState={{ selected: horizon === days }}
            onPress={() => setHorizon(days)}>
            <Text
              style={[styles.chipText, horizon === days && styles.chipTextSelected]}
              maxFontSizeMultiplier={1.4}>
              {days}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error === 'mixedCurrency' ? tc('forecast.mixedCurrency') : error === 'noAccounts' ? tc('forecast.noAccounts') : tc('forecast.loadError')}
        </Text>
      ) : null}

      {forecast ? (
        <View>
          <View style={styles.card} testID="forecast-summary">
            <Text style={styles.label} maxFontSizeMultiplier={1.4}>
              {tc('forecast.currentBalance')}
            </Text>
            <Text style={styles.big} maxFontSizeMultiplier={1.4}>
              {money(forecast.currentBalanceCents)}
            </Text>
            <Text style={styles.label} maxFontSizeMultiplier={1.4}>
              {tc('forecast.projected', { days: forecast.horizonDays })}
              {` · ${asOfDate(lastProjectedDay(forecast))}`}
            </Text>
            <Text
              style={[styles.big, forecast.endBalanceCents < 0 && styles.bigNegative]}
              testID="forecast-projected"
              maxFontSizeMultiplier={1.4}>
              {money(forecast.endBalanceCents)}
            </Text>
          </View>

          <Text style={styles.section}>{tc('forecast.assumptions')}</Text>
          <View style={styles.card} testID="forecast-breakdown">
            <View style={styles.gridHeader}>
              <Text style={[styles.gridCell, styles.gridCellFirst]} maxFontSizeMultiplier={1.4}>
                {tc('forecast.balance')}
              </Text>
              <Text style={styles.gridCell} maxFontSizeMultiplier={1.4}>
                {tc('forecast.real')}
              </Text>
              <Text style={styles.gridCell} maxFontSizeMultiplier={1.4}>
                {tc('forecast.scheduled')}
              </Text>
              <Text style={styles.gridCell} maxFontSizeMultiplier={1.4}>
                {tc('forecast.estimated')}
              </Text>
            </View>
            {(['incomeCents', 'expenseCents'] as const).map(field => {
              const label = field === 'incomeCents' ? tc('forecast.income') : tc('forecast.expense');
              const color =
                field === 'incomeCents' ? { color: palette.income } : { color: palette.expense };
              return (
                <View key={field} style={styles.gridRow}>
                  <Text style={styles.gridRowLabel} maxFontSizeMultiplier={1.4}>
                    {label}
                  </Text>
                  <Text style={[styles.gridRowCell, color]} testID={`forecast-real-${field}`} maxFontSizeMultiplier={1.4}>
                    {money(forecast.real[field])}
                  </Text>
                  <Text style={[styles.gridRowCell, color]} testID={`forecast-scheduled-${field}`} maxFontSizeMultiplier={1.4}>
                    {money(forecast.scheduled[field])}
                  </Text>
                  <Text style={[styles.gridRowCell, color]} testID={`forecast-estimated-${field}`} maxFontSizeMultiplier={1.4}>
                    {money(forecast.estimated[field])}
                  </Text>
                </View>
              );
            })}
            <Text style={styles.assumption} maxFontSizeMultiplier={1.4}>
              {tc('forecast.avgHistory', {
                days: forecast.assumptions.historyDays,
                income: money(forecast.assumptions.avgDailyIncomeCents),
                expense: money(forecast.assumptions.avgDailyExpenseCents),
              })}
            </Text>
            <Text style={styles.assumption} maxFontSizeMultiplier={1.4}>
              {tc('forecast.scheduledAvg', {
                count: forecast.assumptions.scheduledCount,
                income: money(forecast.assumptions.scheduledIncomePerDayCents),
                expense: money(forecast.assumptions.scheduledExpensePerDayCents),
              })}
            </Text>
            <Text style={styles.assumption} maxFontSizeMultiplier={1.4}>
              {tc('forecast.estimatedFormula')}
            </Text>
            <Text style={styles.disclaimer} maxFontSizeMultiplier={1.4}>
              {tc('forecast.disclaimer')}
            </Text>
          </View>

          {health ? (
            <View>
              <Text style={styles.section}>{tc('forecast.health')}</Text>
              <View style={styles.card} testID="forecast-health">
                <Text style={styles.label} maxFontSizeMultiplier={1.4}>
                  {tc('forecast.health.uncertainty', {
                    level: tc(UNCERTAINTY_KEY[health.uncertainty]),
                  })}
                </Text>
                <Text
                  style={styles.big}
                  testID="forecast-health-score"
                  maxFontSizeMultiplier={1.4}>
                  {health.overall !== null
                    ? tc('forecast.health.score', { score: health.overall })
                    : tc('forecast.health.insufficient')}
                </Text>
                {health.components.map(component => (
                  <View
                    key={component.id}
                    style={styles.row}
                    testID={`forecast-health-${component.id}`}>
                    <Text style={styles.rowTitle} maxFontSizeMultiplier={1.4}>
                      {tc(
                        component.id === 'runway'
                          ? 'forecast.health.runway'
                          : component.id === 'savingsRate'
                            ? 'forecast.health.savings'
                            : 'forecast.health.forecastRisk',
                      )}
                    </Text>
                    <Text
                      style={
                        component.score === null
                          ? styles.mutedValue
                          : [
                              styles.rowValue,
                              component.score >= 50 ? styles.rowValueGood : styles.rowValueBad,
                            ]
                      }
                      maxFontSizeMultiplier={1.4}>
                      {componentText(health, component.id)}
                    </Text>
                  </View>
                ))}
                <Text style={styles.label} maxFontSizeMultiplier={1.4}>
                  {tc('forecast.health.recommendations')}
                </Text>
                {health.recommendations.length === 0 ? (
                  <Text style={styles.assumption} maxFontSizeMultiplier={1.4}>
                    {tc('forecast.health.noRecommendations')}
                  </Text>
                ) : (
                  health.recommendations.map(rec => (
                    <Text
                      key={rec.id}
                      style={styles.assumption}
                      testID={`forecast-rec-${rec.id}`}
                      maxFontSizeMultiplier={1.4}>
                      {tc(REC_KEY[rec.id], {
                        actual: recommendationValue(rec, intl, money),
                        threshold:
                          rec.metric === 'savingsRateBps'
                            ? formatBpsAsPercent(rec.threshold, intl)
                            : rec.metric === 'projectedEndBalance30dCents'
                              ? money(rec.threshold)
                              : String(rec.threshold),
                      })}
                    </Text>
                  ))
                )}
              </View>
            </View>
          ) : null}
        </View>
      ) : !error ? null : null}
    </SheetScaffold>
  );
}
