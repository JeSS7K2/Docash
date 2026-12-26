import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Database } from '@nozbe/watermelondb';
import type Category from '../../db/models/Category';
import type RecurringRule from '../../db/models/RecurringRule';
import { fetchForecastRaw, type ForecastRaw } from '../../db/forecast';
import {
  daysCoveredWithoutIncome,
  forecastAtHorizon,
  FORECAST_HORIZONS,
  type ForecastHorizon,
  summarizeForecast,
} from '../../utils/forecast';
import {
  buildHealthReport,
  type HealthReport,
  type HealthRecommendation,
} from '../../utils/health';
import { formatAmount, formatBpsAsPercent, formatSigned } from '../../utils/analytics';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { formatCents } from '../../utils/currency';
import { useTranslation, intlLocale } from '../../i18n';
import { translateForecast, type ForecastKey } from '../../i18n/forecast';
import { analysisT } from '../../i18n/screens/analysis';
import { categoryLabel } from '../categoryLabel';
import { Icon } from '../icons';
import ForecastChart, { type ChartDot } from './ForecastChart';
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
  const { t, locale } = useTranslation();
  const tc = useCallback(
    (key: ForecastKey, params?: Record<string, string | number>) =>
      translateForecast(locale, key, params),
    [locale],
  );

  const [horizon, setHorizon] = useState<ForecastHorizon>(30);
  const [raw, setRaw] = useState<ForecastRaw | null>(null);
  const [error, setError] = useState<ScopeError | null>(null);
  const [names, setNames] = useState<Map<string, { note: string; categoryId: string; category: string }>>(() => new Map());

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

  // Nombre de cada regla programada, para rotular sus saltos en la gráfica.
  useEffect(() => {
    if (!visible) {
      return;
    }
    let alive = true;
    Promise.all([
      db.get<RecurringRule>('recurring_rules').query().fetch(),
      db.get<Category>('categories').query().fetch(),
    ])
      .then(([rules, categories]) => {
        if (!alive) {
          return;
        }
        const byId = new Map(categories.map(category => [category.id, category.name]));
        setNames(new Map(rules.map(rule => [rule.id, {
          note: rule.note ?? '',
          categoryId: rule.categoryId ?? '',
          category: byId.get(rule.categoryId ?? '') ?? '',
        }])));
      })
      .catch(err => console.error('[forecast] rule names failed', err));
    return () => {
      alive = false;
    };
  }, [db, visible]);

  const forecasts = useMemo(() => {
    if (!raw) {
      return null;
    }
    const inputs = {
      nowMs: raw.nowMs,
      startBalanceCents: raw.startBalanceCents,
      transfers: raw.transfers, realUpcoming: raw.realUpcoming,
      scheduled: raw.scheduled,
      historyIncomeCents: raw.historyIncomeCents,
      historyExpenseCents: raw.historyExpenseCents,
      historyDays: raw.historyDays,
    };
    return {
      month: forecastAtHorizon(inputs, 30),
      year: forecastAtHorizon(inputs, 365),
      selected: forecastAtHorizon(inputs, horizon),
    };
  }, [raw, horizon]);
  const forecast = forecasts?.selected ?? null;
  const summary = useMemo(() => (forecast ? summarizeForecast(forecast) : null), [forecast]);

  const health: HealthReport | null = useMemo(() => {
    if (!forecasts) {
      return null;
    }
    const { assumptions } = forecasts.month;
    return buildHealthReport({
      currentBalanceCents: forecasts.month.currentBalanceCents,
      avgDailyIncomeCents: assumptions.avgDailyIncomeCents,
      avgDailyExpenseCents: assumptions.avgDailyExpenseCents,
      historyDays: assumptions.historyDays,
      projectedEndBalance30dCents: forecasts.month.endBalanceCents,
    });
  }, [forecasts]);

  const intl = intlLocale(locale);
  const scale = raw?.scale ?? 2;
  const money = useCallback(
    (cents: number) =>
      formatCents(cents, raw?.currency ?? 'USD', intl, raw?.scale ?? 2),
    [raw?.currency, raw?.scale, intl],
  );
  const amount = (cents: number) => `${cents < 0 ? '−' : ''}${formatAmount(Math.abs(cents), intl, scale)}`;
  const signed = (cents: number) => formatSigned(cents, intl, scale);
  const day = (ms: number, options: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString(intl, options);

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

  const renderForecast = () => {
    if (!forecast || !summary || !forecasts) {
      return null;
    }
    const last = forecast.days[forecast.days.length - 1].date;
    const endDate = day(last, {
      day: 'numeric', month: 'long', ...(forecast.horizonDays === 365 ? { year: 'numeric' } : {}),
    });
    // En un mes, el día de la semana y el número bastan para ubicarlo.
    const lowDate = forecast.horizonDays <= 30
      ? `${day(summary.lowest.date, { weekday: 'long' })} ${new Date(summary.lowest.date).getDate()}`
      : day(summary.lowest.date, { day: 'numeric', month: 'long' });

    const dots: ChartDot[] = summary.events.map(event => ({
      index: event.index + 1,
      kind: event.incomeCents >= event.expenseCents ? 'income' : 'expense',
    }));
    const from = forecast.windowFrom;
    for (const kind of ['income', 'expense'] as const) {
      const top = (raw?.scheduled ?? [])
        .filter(flow => flow.kind === kind && flow.at >= from && flow.at < last + 86400000)
        .reduce<{ amountCents: number; at: number; occurrenceKey?: string } | null>(
          (best, flow) => (!best || flow.amountCents > best.amountCents ? flow : best), null);
      if (!top) {
        continue;
      }
      const index = forecast.days.findIndex(d => new Date(d.date).toDateString() === new Date(top.at).toDateString()) + 1;
      const rule = names.get(top.occurrenceKey?.slice(0, top.occurrenceKey.lastIndexOf(':')) ?? '');
      const name = rule?.note || (rule?.category ? categoryLabel({ id: rule.categoryId, name: rule.category }, t) : '');
      const dot = dots.find(d => d.index === index);
      if (dot && name) {
        const value = `${kind === 'income' ? '+' : '−'}${formatAmount(top.amountCents, intl, scale, 0)}`;
        dot.kind = kind;
        dot.label = `${name} ${value}`;
      }
    }
    // En plazos largos cientos de puntos taparían la línea: solo los rotulados.
    const shownDots = dots.length > 40 ? dots.filter(dot => dot.label) : dots;

    const estimatedKey = summary.estimatedNetCents > 0 ? 'ifContinue' : 'ifSpend';
    const rows: {
      id: string; label: string; value: string; color?: string; total?: boolean; swatch?: string;
    }[] = [
      { id: 'today', label: analysisT(locale, 'todayBalance'), value: amount(forecast.currentBalanceCents) },
      { id: 'income', label: analysisT(locale, 'scheduledIncome'), value: signed(summary.upcomingIncomeCents), color: palette.income },
      { id: 'expense', label: analysisT(locale, 'scheduledPayments'), value: signed(-summary.upcomingExpenseCents), color: palette.expense },
      ...(summary.transferNetCents !== 0
        ? [{ id: 'transfers', label: analysisT(locale, 'scheduledTransfers'), value: signed(summary.transferNetCents) }]
        : []),
      {
        id: 'scheduled', label: analysisT(locale, 'withScheduled'), value: amount(summary.scheduledEndBalanceCents),
        total: true, swatch: palette.primary,
      },
      {
        id: 'estimated',
        label: analysisT(locale, estimatedKey, { days: forecast.assumptions.historyDays }),
        value: signed(summary.estimatedNetCents),
        color: summary.estimatedNetCents > 0 ? palette.income : palette.expense,
      },
      { id: 'likely', label: analysisT(locale, 'likely'), value: amount(forecast.endBalanceCents), total: true, swatch: palette.muted },
    ];

    const covered = daysCoveredWithoutIncome(forecasts.year);
    const spends = forecasts.year.assumptions.avgDailyExpenseCents > 0 || forecasts.year.scheduled.expenseCents > 0;

    return (
      <>
        <View style={styles.projected} testID="forecast-summary">
          <Text style={styles.projectedLabel}>{analysisT(locale, 'projectedOn', { date: endDate })}</Text>
          <Text
            testID="forecast-projected"
            style={[styles.projectedAmount, summary.scheduledEndBalanceCents < 0 && styles.negative]}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}>
            {money(summary.scheduledEndBalanceCents)}
          </Text>
          <Text style={styles.projectedLabel} testID="forecast-lowest">
            {summary.lowest.index === 0
              ? analysisT(locale, 'lowestToday', { amount: amount(summary.lowest.balanceCents) })
              : analysisT(locale, 'lowest', { amount: amount(summary.lowest.balanceCents), date: lowDate })}
          </Text>
        </View>

        <ForecastChart
          scheduled={[forecast.currentBalanceCents, ...summary.scheduledSeries]}
          likely={[forecast.currentBalanceCents, ...forecast.days.map(d => d.balanceCents)]}
          dots={shownDots}
          startLabel={analysisT(locale, 'today')}
          endLabel={day(last, { day: 'numeric', month: 'short' })}
          accessibilityLabel={analysisT(locale, 'chartA11y', {
            date: endDate,
            scheduled: money(summary.scheduledEndBalanceCents),
            likely: money(forecast.endBalanceCents),
          })}
        />

        {renderHorizons()}

        <View style={styles.breakdown} testID="forecast-breakdown">
          {rows.map((row, index) => (
            <View key={row.id} style={styles.breakdownRow}>
              <View
                testID={`forecast-line-${row.id}`}
                style={[styles.breakdownBody, index > 0 && (IOS || row.total) && styles.divider]}
                accessible
                accessibilityLabel={`${row.label}: ${row.value}`}>
                {row.swatch ? <Swatch color={row.swatch} dashed={row.id === 'scheduled'} /> : null}
                <Text style={[styles.breakdownLabel, row.total && styles.total]}>{row.label}</Text>
                <Text style={[styles.breakdownValue, row.total && styles.total, row.color ? { color: row.color } : null]}>
                  {row.value}
                </Text>
              </View>
            </View>
          ))}
        </View>

        {spends ? (
          <View style={styles.runway} testID="forecast-covered">
            <Icon name="Shield" color={palette.primary} size={IOS ? 28 : 24} />
            <Text style={styles.runwayText}>
              {covered === null
                ? analysisT(locale, 'coversMore', { days: forecasts.year.days.length })
                : analysisT(locale, 'covers', { days: covered })}
            </Text>
          </View>
        ) : null}

        {renderHealth()}
      </>
    );
  };

  const renderHealth = () => {
    if (!health || !forecast) {
      return null;
    }
    const { assumptions } = forecast;
    return (
      <View style={styles.card} testID="forecast-health">
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle} accessibilityRole="header">{tc('forecast.health')}</Text>
          <Text
            testID="forecast-health-score"
            style={[styles.score, health.overall === null ? styles.muted : health.overall >= 50 ? styles.good : styles.bad]}>
            {health.overall !== null
              ? tc('forecast.health.score', { score: health.overall })
              : tc('forecast.health.insufficient')}
          </Text>
        </View>
        {health.components.map(component => (
          <View key={component.id} style={styles.line} testID={`forecast-health-${component.id}`}>
            <Text style={styles.lineLabel}>
              {tc(
                component.id === 'runway'
                  ? 'forecast.health.runway'
                  : component.id === 'savingsRate'
                    ? 'forecast.health.savings'
                    : 'forecast.health.forecastRisk',
              )}
            </Text>
            <Text
              style={[
                styles.lineValue,
                component.score === null ? styles.muted : component.score >= 50 ? styles.good : styles.bad,
              ]}>
              {componentText(health, component.id)}
            </Text>
          </View>
        ))}
        {health.recommendations.length > 0 ? (
          <>
            <Text style={styles.lineLabel}>{tc('forecast.health.recommendations')}</Text>
            {health.recommendations.map(rec => (
              <Text key={rec.id} style={styles.recommendation} testID={`forecast-rec-${rec.id}`}>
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
            ))}
          </>
        ) : null}
        {health.uncertainty !== 'low' ? (
          <Text style={styles.meta}>
            {tc('forecast.health.uncertainty', { level: tc(UNCERTAINTY_KEY[health.uncertainty]) })}
          </Text>
        ) : null}
        <Text style={styles.meta}>
          {tc('forecast.avgHistory', {
            days: assumptions.historyDays,
            income: money(assumptions.avgDailyIncomeCents),
            expense: money(assumptions.avgDailyExpenseCents),
          })}
        </Text>
        <Text style={styles.meta}>
          {tc('forecast.scheduledAvg', {
            count: assumptions.scheduledCount,
            income: money(assumptions.scheduledIncomePerDayCents),
            expense: money(assumptions.scheduledExpensePerDayCents),
          })}
        </Text>
        <Text style={styles.meta}>{tc('forecast.estimatedFormula')}</Text>
        <Text style={styles.meta}>{tc('forecast.disclaimer')}</Text>
      </View>
    );
  };

  const renderHorizons = () => (
    <View testID="forecast-horizons" style={styles.horizons}>
      {FORECAST_HORIZONS.map((days, index) => (
        <Pressable
          key={days}
          testID={`forecast-horizon-${days}`}
          style={[
            styles.horizon,
            index === 0 && styles.horizonFirst,
            index === FORECAST_HORIZONS.length - 1 && styles.horizonLast,
            horizon === days && styles.horizonSelected,
          ]}
          hitSlop={IOS ? { top: 7, bottom: 7 } : undefined}
          accessibilityRole="button"
          accessibilityLabel={tc('forecast.projected', { days })}
          accessibilityState={{ selected: horizon === days }}
          onPress={() => setHorizon(days)}>
          <Text style={[styles.horizonText, horizon === days && styles.horizonTextSelected]} maxFontSizeMultiplier={1.4}>
            {analysisT(locale, 'horizonShort', { days })}
          </Text>
        </Pressable>
      ))}
    </View>
  );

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
      <View style={styles.body}>
        {error ? (
          <>
            {renderHorizons()}
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {error === 'mixedCurrency' ? tc('forecast.mixedCurrency') : error === 'noAccounts' ? tc('forecast.noAccounts') : tc('forecast.loadError')}
            </Text>
          </>
        ) : forecast ? renderForecast() : renderHorizons()}
      </View>
    </SheetScaffold>
  );
}

/** Muestra de la línea de la gráfica junto a su total. */
function Swatch({ color, dashed }: { color: string; dashed: boolean }) {
  return (
    <Svg width={IOS ? 24 : 20} height={3}>
      <Path d="M0 1.5H24" stroke={color} strokeWidth={2.5} strokeDasharray={dashed ? '5 3' : undefined} />
    </Svg>
  );
}
