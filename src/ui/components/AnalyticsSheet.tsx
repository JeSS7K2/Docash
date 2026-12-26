import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import {
  fetchCategoryTotalsByCurrency,
  fetchPeriodComparison,
  type PeriodComparison,
} from '../../db/analytics';
import type Category from '../../db/models/Category';
import { rangeForPeriod, shiftAnchor, labelForPeriod } from '../../utils/dateRange';
import {
  formatAmount,
  formatBpsAsPercent,
  formatPercent,
  formatSigned,
  savingsRateBps,
  topSlices,
} from '../../utils/analytics';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { formatCents } from '../../utils/currency';
import { useTranslation, intlLocale } from '../../i18n';
import { translateAnalytics, type AnalyticsKey } from '../../i18n/analytics';
import { analysisT } from '../../i18n/screens/analysis';
import { categoryLabel } from '../categoryLabel';
import { CategoryIcon, Icon } from '../icons';
import { Chips, Segmented } from './kit';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './AnalyticsSheet.styles';

const PERIODS = ['month', 'year'] as const;
type DashboardPeriod = (typeof PERIODS)[number];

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

/** Contrato de integración: props db/visible/onClose/accountId; Astra lo monta en Home. */
export default function AnalyticsSheet({ db, visible, onClose, accountId = null, accountIds, presentation = 'page' }: AnalyticsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const tag = intlLocale(locale);
  const ta = useCallback(
    (key: AnalyticsKey, params?: Record<string, string | number>) =>
      translateAnalytics(locale, key, params),
    [locale],
  );

  const [period, setPeriod] = useState<DashboardPeriod>('month');
  const [anchorMs, setAnchorMs] = useState(() => Date.now());
  const [comparison, setComparison] = useState<PeriodComparison | null>(null);
  const [groups, setGroups] = useState<Awaited<ReturnType<typeof fetchCategoryTotalsByCurrency>> | null>(null);
  const [icons, setIcons] = useState<Map<string, string>>(() => new Map());
  const [currency, setCurrency] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const accountScope = useMemo(() => accountIds ?? (accountId ? [accountId] : null), [accountId, accountIds]);

  // El icono de cada categoría no viene en los totales.
  useEffect(() => {
    if (!visible) {
      return;
    }
    let alive = true;
    db.get<Category>('categories').query().fetch()
      .then(categories => {
        if (alive) {
          setIcons(new Map(categories.map(category => [category.id, category.icon])));
        }
      })
      .catch(err => console.error('[analytics] icons failed', err));
    return () => {
      alive = false;
    };
  }, [db, visible]);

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
    () => (comparison?.current ?? []).map(totals => totals.currency),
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
  const previousTotals = useMemo(
    () => comparison?.previous.find(p => p.currency === currency) ?? null,
    [comparison, currency],
  );
  const categoryGroup = useMemo(
    () => groups?.find(g => g.currency === currency) ?? null,
    [groups, currency],
  );

  const money = useCallback(
    (cents: number, groupScale: number) => formatCents(cents, currency ?? 'USD', tag, groupScale),
    [currency, tag],
  );

  const slices = useMemo(() => {
    if (!categoryGroup) {
      return [];
    }
    const named = categoryGroup.slices.map(slice => ({
      ...slice, name: categoryLabel({ id: slice.categoryId, name: slice.name }, t),
    }));
    return topSlices(named, LEGEND_MAX, ta('analytics.others'));
  }, [categoryGroup, t, ta]);

  const expenseTotal = slices.reduce((acc, s) => acc + s.totalCents, 0);
  const largest = Math.max(1, ...slices.map(s => s.totalCents));

  const rawLabel = labelForPeriod(period, anchorMs, tag);
  const periodLabel = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
  // No hay nada que mirar más allá del periodo en curso.
  const atCurrent = rangeForPeriod(period, anchorMs)!.to > Date.now();

  const shift = (direction: 1 | -1) => {
    setAnchorMs(current => shiftAnchor(period, current, direction));
  };

  const isEmpty = Boolean(delta && delta.income === 0 && delta.expense === 0);
  const noAccounts = Boolean(comparison && comparison.current.length === 0);

  const renderArrow = (direction: 1 | -1) => {
    const disabled = direction === 1 && atCurrent;
    return (
      <Pressable
        testID={direction === 1 ? 'analytics-next' : 'analytics-prev'}
        style={styles.navButton}
        accessibilityRole="button"
        accessibilityLabel={ta(direction === 1 ? 'analytics.next' : 'analytics.prev')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => shift(direction)}>
        <Icon
          name={direction === 1 ? 'ChevronRight' : 'ChevronLeft'}
          color={disabled ? palette.outline : IOS ? palette.primary : palette.ink}
          size={24}
          strokeWidth={IOS ? 2.6 : 2.2}
        />
      </Pressable>
    );
  };
  const label = (
    <Text testID="analytics-period-label" style={styles.periodLabel} maxFontSizeMultiplier={1.4}>
      {periodLabel}
    </Text>
  );

  const renderSummary = () => {
    if (!delta) {
      return null;
    }
    const { income, expense, scale } = delta;
    const net = income - expense;
    const rate = savingsRateBps(income, expense);
    const flowMax = Math.max(1, income, expense);
    // Subir ingresos es bueno; subir gastos, no.
    const change = (bps: number | null, good: 1 | -1) => ({
      value: bps === null ? '—' : `${bps > 0 ? '+' : bps < 0 ? '−' : ''}${formatPercent(Math.abs(bps), tag)}`,
      color: bps === null || bps === 0 ? palette.ink : bps * good > 0 ? palette.income : palette.expense,
    });
    const before = (cents: number | undefined) =>
      cents === undefined ? ta('analytics.noPrevious') : analysisT(locale, 'previousValue', { amount: money(cents, scale) });
    const lines = [
      { id: 'income-change', name: ta('analytics.income'), ...change(delta.incomeDeltaBps, 1), hint: before(previousTotals?.income) },
      { id: 'expense-change', name: ta('analytics.expense'), ...change(delta.expenseDeltaBps, -1), hint: before(previousTotals?.expense) },
      { id: 'net', name: ta('analytics.net'), value: formatSigned(net, tag, scale), color: palette.ink },
      { id: 'savings', name: ta('analytics.savingsRate'), value: rate === null ? '—' : formatPercent(rate, tag), color: palette.ink },
    ];
    return (
      <>
        <View style={styles.saved}>
          <Text style={styles.savedLabel}>{analysisT(locale, net < 0 ? 'overspent' : 'saved')}</Text>
          <Text testID="analytics-saved" style={styles.savedAmount} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
            {money(Math.abs(net), scale)}
          </Text>
          <Text style={styles.savedLabel}>
            {rate === null ? ta('analytics.noSavings') : net < 0 ? null : analysisT(locale, 'ofIncome', { pct: formatPercent(rate, tag) })}
          </Text>
        </View>

        <View style={styles.flows}>
          {([
            ['income', 'moneyIn', income, palette.income, '+'],
            ['expense', 'moneyOut', expense, palette.expense, '−'],
          ] as const).map(([id, key, cents, color, sign]) => (
            <View
              key={id}
              testID={`analytics-${id}`}
              style={styles.flow}
              accessible
              accessibilityLabel={`${analysisT(locale, key)}: ${money(cents, scale)}`}>
              <View style={styles.flowLine}>
                <Text style={styles.flowName}>{analysisT(locale, key)}</Text>
                <Text style={[styles.flowAmount, { color }]}>{`${sign}${formatAmount(cents, tag, scale)}`}</Text>
              </View>
              <View style={[styles.flowBar, { backgroundColor: color, width: `${(cents / flowMax) * 100}%` }]} />
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">{analysisT(locale, 'compare')}</Text>
          {lines.map(line => (
            <View
              key={line.id}
              testID={`analytics-${line.id}`}
              style={styles.line}
              accessible
              accessibilityLabel={`${line.name}: ${line.value}${'hint' in line ? `. ${line.hint}` : ''}`}>
              <Text style={styles.lineLabel}>{line.name}</Text>
              <Text style={[styles.lineValue, { color: line.color }]}>{line.value}</Text>
            </View>
          ))}
          {delta.incomeDeltaBps === null && delta.expenseDeltaBps === null ? (
            <Text style={styles.meta}>{ta('analytics.noPrevious')}</Text>
          ) : null}
        </View>

        {slices.length > 0 ? (
          <View style={styles.categories}>
            <View style={styles.categoriesHeader}>
              <Text style={styles.categoriesTitle} accessibilityRole="header">{ta('analytics.categories')}</Text>
            </View>
            <View style={styles.categoryList}>
              {slices.map((slice, index) => {
                const shareBps = expenseTotal > 0 ? Math.round((slice.totalCents * 10000) / expenseTotal) : 0;
                const groupScale = categoryGroup?.scale ?? scale;
                return (
                  <View
                    key={slice.categoryId}
                    style={styles.categoryRow}
                    testID={`analytics-legend-${slice.categoryId}`}
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={ta('analytics.legendA11y', {
                      name: slice.name,
                      amount: money(slice.totalCents, groupScale),
                      pct: formatBpsAsPercent(shareBps, tag),
                    })}>
                    <CategoryIcon id={slice.categoryId} icon={icons.get(slice.categoryId)} color={palette.expense} size={24} />
                    <View style={[styles.categoryBody, index > 0 && styles.categoryDivider]}>
                      <View style={styles.categoryLine}>
                        <Text style={styles.categoryName} numberOfLines={1} maxFontSizeMultiplier={1.4}>{slice.name}</Text>
                        <Text style={styles.categoryShare} maxFontSizeMultiplier={1.4}>{formatPercent(shareBps, tag)}</Text>
                        <Text style={styles.categoryAmount} maxFontSizeMultiplier={1.4}>{`−${formatAmount(slice.totalCents, tag, groupScale)}`}</Text>
                      </View>
                      <View style={[styles.categoryBar, { width: `${(slice.totalCents / largest) * 100}%` }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </>
    );
  };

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
      <View style={styles.body}>
        <Segmented
          testIDPrefix="analytics-period"
          options={PERIODS.map(kind => ({ id: kind, label: ta(`analytics.period.${kind}` as AnalyticsKey) }))}
          value={period}
          onChange={kind => {
            setPeriod(kind);
            setAnchorMs(Date.now());
          }}
        />

        <View style={styles.nav}>
          {IOS ? (
            <>
              {label}
              <View style={styles.arrows}>{renderArrow(-1)}{renderArrow(1)}</View>
            </>
          ) : (
            <>
              {renderArrow(-1)}
              {label}
              {renderArrow(1)}
            </>
          )}
        </View>

        {currencies.length > 1 ? (
          <Chips
            testIDPrefix="analytics-currency"
            options={currencies.map(code => ({ id: code, label: code }))}
            value={currency ?? ''}
            onChange={setCurrency}
          />
        ) : null}

        {error ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {ta('analytics.loadError')}
          </Text>
        ) : null}

        {noAccounts || (isEmpty && !error) ? <Text style={styles.empty}>{ta('analytics.empty')}</Text> : null}

        {delta && !error && !isEmpty ? renderSummary() : null}
      </View>
    </SheetScaffold>
  );
}
