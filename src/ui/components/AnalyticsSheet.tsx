import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Canvas, Rect } from '@shopify/react-native-skia';
import type { Database } from '@nozbe/watermelondb';
import {
  fetchCategoryTotalsByCurrency,
  fetchPeriodComparison,
  type PeriodComparison,
} from '../../db/analytics';
import type { PieSlice } from '../../db/queries';
import { rangeForPeriod, shiftAnchor, labelForPeriod } from '../../utils/dateRange';
import {
  formatBpsAsPercent,
  savingsRateBps,
  topSlices,
  type TotalsDelta,
} from '../../utils/analytics';
import { usePalette, useThemedStyles } from '../../theme';
import { formatCents } from '../../utils/currency';
import { useTranslation, intlLocale } from '../../i18n';
import { translateAnalytics, type AnalyticsKey } from '../../i18n/analytics';
import { categoryLabel } from '../categoryLabel';
import { Icon } from '../icons';
import PieChart from '../PieChart';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './AnalyticsSheet.styles';

const PERIODS = ['month', 'year'] as const;
type DashboardPeriod = (typeof PERIODS)[number];

// El árbol integrado (P2) firma formatCents(cents, currency, locale, scale);
// el cast mantiene la llamada compatible en el árbol base (escala ignorada).
const formatMinor = (
  cents: number,
  currencyCode: string,
  scale: number,
  localeTag: string,
): string =>
  (formatCents as (c: number, currency: string, locale: string, scale?: number) => string)(
    cents,
    currencyCode,
    localeTag,
    scale,
  );

const LEGEND_MAX = 8;

export interface AnalyticsSheetProps {
  db: Database;
  visible: boolean;
  onClose: () => void;
  /** Cuenta enfocada (opcional); null = todas las cuentas visibles. */
  accountId?: string | null;
  accountIds?: string[];
  /** `embedded`: dentro de la pestaña Análisis. */
  presentation?: 'page' | 'embedded';
}

/** Barras Skia del periodo actual contra el anterior, por métrica. */
function CompareBarsImpl({
  delta,
  previousTotals,
  height = 120,
}: {
  delta: TotalsDelta;
  previousTotals: { income: number; expense: number } | null;
  height?: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { locale } = useTranslation();
  const money = (cents: number) =>
    formatMinor(cents, delta.currency, delta.scale, intlLocale(locale));
  const metrics = [
    {
      label: translateAnalytics(locale, 'analytics.income'),
      current: delta.income,
      previous: previousTotals?.income ?? 0,
      color: palette.income,
    },
    {
      label: translateAnalytics(locale, 'analytics.expense'),
      current: delta.expense,
      previous: previousTotals?.expense ?? 0,
      color: palette.expense,
    },
  ];
  const max = Math.max(1, ...metrics.flatMap(m => [m.current, m.previous]));
  const barMax = height - 24;
  const groupWidth = 72;
  const barWidth = 22;
  const totalWidth = metrics.length * groupWidth;
  const canvasStyle = { width: totalWidth, height, alignSelf: 'center' as const };
  const y = (h: number) => height - 12 - h;
  return (
    <View>
      <View
        accessible
        accessibilityLabel={translateAnalytics(locale, 'analytics.barsA11y', {
          incomeCurrent: money(delta.income),
          incomePrevious: previousTotals ? money(previousTotals.income) : '—',
          expenseCurrent: money(delta.expense),
          expensePrevious: previousTotals ? money(previousTotals.expense) : '—',
        })}>
        <Canvas style={canvasStyle} testID="analytics-bars">
          {metrics.map((metric, gi) => {
            const baseX = gi * groupWidth + (groupWidth - barWidth * 2 - 6) / 2;
            const currentH = Math.round((metric.current / max) * barMax);
            const previousH = previousTotals ? Math.round((metric.previous / max) * barMax) : 0;
            return (
              <React.Fragment key={metric.label}>
                {previousTotals ? (
                  <Rect
                    x={baseX}
                    y={y(previousH)}
                    width={barWidth}
                    height={previousH}
                    color={palette.track}
                  />
                ) : null}
                <Rect
                  x={baseX + barWidth + 6}
                  y={y(currentH)}
                  width={barWidth}
                  height={currentH}
                  color={metric.color}
                />
              </React.Fragment>
            );
          })}
        </Canvas>
      </View>
      <View style={styles.barsLegend}>
        {[
          { key: 'current', label: translateAnalytics(locale, 'analytics.current') },
          { key: 'previous', label: translateAnalytics(locale, 'analytics.previous') },
        ].map(item => (
          <View key={item.key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: item.key === 'current' ? palette.primary : palette.track }]} />
            <Text style={styles.legendText} maxFontSizeMultiplier={1.4}>
              {item.label}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.barsMetrics}>
        {metrics.map(metric => (
          <Text key={metric.label} style={styles.barsMetricLabel} maxFontSizeMultiplier={1.4}>
            {`${metric.label}: ${money(metric.current)}`}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Contrato de integración: props db/visible/onClose/accountId; Astra lo monta en Home. */
export default function AnalyticsSheet({ db, visible, onClose, accountId = null, accountIds, presentation = 'page' }: AnalyticsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const ta = useCallback(
    (key: AnalyticsKey, params?: Record<string, string | number>) =>
      translateAnalytics(locale, key, params),
    [locale],
  );

  const [period, setPeriod] = useState<DashboardPeriod>('month');
  const [anchorMs, setAnchorMs] = useState(() => Date.now());
  const [comparison, setComparison] = useState<PeriodComparison | null>(null);
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof fetchCategoryTotalsByCurrency>> | null>(null);
  const [currency, setCurrency] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const accountScope = useMemo(() => accountIds ?? (accountId ? [accountId] : null), [accountId, accountIds]);

  // Al abrir: periodo actual (nueva carga => recarga y reset de divisa).
  useEffect(() => {
    if (visible) {
      setAnchorMs(Date.now());
      setPeriod('month');
      setCurrency(null);
    }
  }, [visible]);

  // Comparativa acotada [from,to) actual + anterior; respuestas obsoletas descartadas.
  useEffect(() => {
    if (!visible) {
      return;
    }
    let alive = true;
    setError(false);
    fetchPeriodComparison(db, { period, anchorMs, accountIds: accountScope })
      .then(result => {
        if (alive) {
          setComparison(result);
        }
      })
      .catch(err => {
        console.error('[analytics] comparison failed', err);
        if (alive) {
          setComparison(null);
          setError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [db, visible, period, anchorMs, accountScope]);

  const currentRange = useMemo(
    () => (comparison ? rangeForPeriod(period, anchorMs)! : null),
    [comparison, period, anchorMs],
  );

  // Gasto por categoría del rango actual, por divisa.
  useEffect(() => {
    if (!visible || !currentRange) {
      return;
    }
    let alive = true;
    fetchCategoryTotalsByCurrency(db, currentRange, accountScope)
      .then(result => {
        if (alive) {
          setGroups(result);
        }
      })
      .catch(err => {
        console.error('[analytics] categories failed', err);
        if (alive) {
          setGroups(null);
        }
      });
    return () => {
      alive = false;
    };
  }, [db, visible, currentRange, accountScope]);

  const currencies = useMemo(
    () => (comparison?.current ?? []).map(t => t.currency),
    [comparison],
  );

  // Divisa por defecto: la primera; si desaparece, reset.
  useEffect(() => {
    if (currencies.length > 0 && (currency === null || !currencies.includes(currency))) {
      setCurrency(currencies[0]);
    }
  }, [currencies, currency]);

  const delta = useMemo(
    () => comparison?.deltas.find(d => d.currency === currency) ?? null,
    [comparison, currency],
  );
  const previousTotals = useMemo(() => {
    const prev = comparison?.previous.find(p => p.currency === currency);
    return prev ? { income: prev.income, expense: prev.expense } : null;
  }, [comparison, currency]);
  const categoryGroup = useMemo(
    () => groups?.find(g => g.currency === currency) ?? null,
    [groups, currency],
  );

  const money = useCallback(
    (cents: number, groupScale: number) =>
      formatMinor(cents, currency ?? 'USD', groupScale, intlLocale(locale)),
    [currency, locale],
  );

  const rateBps = useMemo(
    () => (delta ? savingsRateBps(delta.income, delta.expense) : null),
    [delta],
  );

  const slices = useMemo(() => {
    if (!categoryGroup) {
      return [] as PieSlice[];
    }
    const named = categoryGroup.slices.map(slice => ({
      ...slice, name: categoryLabel({ id: slice.categoryId, name: slice.name }, t),
    }));
    return topSlices(named, LEGEND_MAX, ta('analytics.others'));
  }, [categoryGroup, t, ta]);

  const expenseTotal = useMemo(
    () => slices.reduce((acc, s) => acc + s.totalCents, 0),
    [slices],
  );

  const periodLabel = useMemo(
    () => labelForPeriod(period, anchorMs, intlLocale(locale)),
    [period, anchorMs, locale],
  );

  const shift = (direction: 1 | -1) => {
    setAnchorMs(current => shiftAnchor(period, current, direction));
  };

  const isEmpty = Boolean(delta && delta.income === 0 && delta.expense === 0);
  const noAccounts = Boolean(comparison && comparison.current.length === 0);

  // Delta del periodo anterior como texto; null = sin base comparable.
  const deltaText = (changeBps: number | null): string | undefined =>
    changeBps === null
      ? ta('analytics.noPrevious')
      : `${changeBps >= 0 ? '+' : '-'}${formatBpsAsPercent(
          changeBps >= 0 ? changeBps : -changeBps,
          intlLocale(locale),
        )}% ${ta('analytics.vsPrevious')}`;

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={ta('analytics.title')}
      accent={palette.budget}
      accentSoft={palette.budgetSoft}
      presentation={presentation}
      pageHeaderMode="back"
      closeTestID="analytics-close"
      scrollTestID="analytics-scroll">
      <View>
        <View style={styles.nav}>
          <Pressable
            testID="analytics-prev"
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel={ta('analytics.prev')}
            onPress={() => shift(-1)}>
            <Icon name="ChevronLeft" color={palette.ink} size={24} strokeWidth={2.2} />
          </Pressable>
          <Text testID="analytics-period-label" style={styles.periodLabel} maxFontSizeMultiplier={1.4}>
            {periodLabel}
          </Text>
          <Pressable
            testID="analytics-next"
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel={ta('analytics.next')}
            onPress={() => shift(1)}>
            <Icon name="ChevronRight" color={palette.ink} size={24} strokeWidth={2.2} />
          </Pressable>
        </View>

        <View style={styles.periodRow}>
          {PERIODS.map(kind => (
            <Pressable
              key={kind}
              testID={`analytics-period-${kind}`}
              style={[styles.periodChip, period === kind && styles.periodChipActive]}
              accessibilityRole="button"
              accessibilityLabel={ta(`analytics.period.${kind}` as AnalyticsKey)}
              accessibilityState={{ selected: period === kind }}
              onPress={() => {
                setPeriod(kind);
                setAnchorMs(Date.now());
              }}>
              <Text
                style={[styles.periodChipText, period === kind && styles.periodChipTextActive]}
                maxFontSizeMultiplier={1.4}>
                {ta(`analytics.period.${kind}` as AnalyticsKey)}
              </Text>
            </Pressable>
          ))}
        </View>

        {currencies.length > 1 ? (
          <View style={styles.currencyRow}>
            {currencies.map(code => (
              <Pressable
                key={code}
                testID={`analytics-currency-${code}`}
                style={[styles.currencyChip, currency === code && styles.currencyChipActive]}
                accessibilityRole="button"
                accessibilityLabel={`${ta('analytics.title')} ${code}`}
                accessibilityState={{ selected: currency === code }}
                onPress={() => setCurrency(code)}>
                <Text
                  style={[styles.currencyChipText, currency === code && styles.currencyChipTextActive]}
                  maxFontSizeMultiplier={1.4}>
                  {code}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {error ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {ta('analytics.loadError')}
          </Text>
        ) : null}

        {noAccounts ? <Text style={styles.empty}>{ta('analytics.empty')}</Text> : null}

        {delta && !error ? (
          <>
            {isEmpty ? (
              <Text style={styles.empty}>{ta('analytics.empty')}</Text>
            ) : (
              <>
                <CompareBarsImpl delta={delta} previousTotals={previousTotals} />

                <View style={styles.summary}>
                  <SummaryRow
                    testID="analytics-income"
                    label={ta('analytics.income')}
                    amount={money(delta.income, delta.scale)}
                    color={palette.income}
                    meta={deltaText(delta.incomeDeltaBps)}
                  />
                  <SummaryRow
                    testID="analytics-expense"
                    label={ta('analytics.expense')}
                    amount={money(delta.expense, delta.scale)}
                    color={palette.expense}
                    meta={deltaText(delta.expenseDeltaBps)}
                  />
                  <SummaryRow
                    testID="analytics-net"
                    label={ta('analytics.net')}
                    amount={money(delta.income - delta.expense, delta.scale)}
                    color={delta.income - delta.expense >= 0 ? palette.income : palette.expense}
                  />
                  <SummaryRow
                    testID="analytics-savings"
                    label={ta('analytics.savingsRate')}
                    amount={rateBps === null ? '—' : `${formatBpsAsPercent(rateBps, intlLocale(locale))}%`}
                    amountColor={palette.ink}
                    meta={rateBps === null ? ta('analytics.noSavings') : undefined}
                  />
                </View>

                {slices.length > 0 ? (
                  <>
                    <Text style={styles.section}>{ta('analytics.categories')}</Text>
                    <View style={styles.donut}>
                      <PieChart slices={slices} size={160} />
                    </View>
                    {slices.map(slice => {
                      const shareBps = expenseTotal > 0
                        ? Math.round((slice.totalCents * 10000) / expenseTotal)
                        : 0;
                      return (
                        <View
                          key={slice.categoryId}
                          style={styles.legendRow}
                          testID={`analytics-legend-${slice.categoryId}`}
                          accessibilityRole="text"
                          accessibilityLabel={ta('analytics.legendA11y', {
                            name: slice.name,
                            amount: money(slice.totalCents, categoryGroup?.scale ?? delta.scale),
                            pct: formatBpsAsPercent(shareBps, intlLocale(locale)),
                          })}>
                          <View style={[styles.legendColorDot, { backgroundColor: slice.color }]} />
                          <Text style={styles.legendName} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                            {slice.name}
                          </Text>
                          <Text style={styles.legendPct} maxFontSizeMultiplier={1.4}>
                            {`${formatBpsAsPercent(shareBps, intlLocale(locale))}%`}
                          </Text>
                          <Text style={[styles.amount, { color: palette.ink }]} maxFontSizeMultiplier={1.4}>
                            {money(slice.totalCents, categoryGroup?.scale ?? delta.scale)}
                          </Text>
                        </View>
                      );
                    })}
                  </>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </View>
    </SheetScaffold>
  );
}

function SummaryRow({
  testID,
  label,
  amount,
  color,
  amountColor,
  meta,
}: {
  testID: string;
  label: string;
  amount: string;
  color?: string;
  amountColor?: string;
  meta?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row} testID={testID}>
      <Text style={styles.rowTitle} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
      {meta ? (
        <Text style={styles.rowMeta} maxFontSizeMultiplier={1.4}>
          {meta}
        </Text>
      ) : null}
      <Text style={[styles.amount, amountColor ? { color: amountColor } : color ? { color } : null]} maxFontSizeMultiplier={1.4}>
        {amount}
      </Text>
    </View>
  );
}
