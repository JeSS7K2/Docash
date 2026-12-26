import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type Transaction from '../../db/models/Transaction';
import { Q } from '@nozbe/watermelondb';
import type RecurringRule from '../../db/models/RecurringRule';
import { fetchCalendarData, fetchCategoryNames } from '../../db/calendar';
import {
  dayLabel,
  localDayKey,
  monthGrid,
  monthWindow,
  type CalendarOccurrence,
} from '../../utils/calendar';
import { usePalette, useThemedStyles } from '../../theme';
import { formatPlainCents } from '../../utils/budgetDisplay';
import { useTranslation, intlLocale, type TranslationKey } from '../../i18n';
import { cadenceLabel } from '../../i18n/screens/plan';
import { translateCalendar } from '../../i18n/calendar';
import { Icon } from '../icons';
import SheetScaffold from './SheetScaffold';
import { Row, SectionLabel } from './kit';
import { makeStyles } from './CalendarSheet.styles';

export interface CalendarSheetProps {
  db: Database;
  visible: boolean;
  onClose: () => void;
  /** Cuenta cuyo calendario/agenda se muestra (agenda real + previsto por cuenta). */
  accountId: string;
  currency?: string;
  scale?: number;
}

interface DayEvents {
  income: number;
  expense: number;
  scheduled: number;
  scheduledExpense: number;
}

/** Día seleccionado por defecto: hoy si cae en el mes visible, si no el día 1. */
function defaultDayKey(anchor: Date): string {
  const now = new Date();
  if (now.getFullYear() === anchor.getFullYear() && now.getMonth() === anchor.getMonth()) {
    return localDayKey(now.getTime());
  }
  return localDayKey(new Date(anchor.getFullYear(), anchor.getMonth(), 1).getTime());
}

function amountColorOf(kind: Transaction['kind'], palette: ReturnType<typeof usePalette>): string {
  return kind === 'expense'
    ? palette.expense
    : kind === 'income'
      ? palette.income
      : palette.transfer;
}

/** Contrato de integración: props db/visible/onClose/accountId; Astra lo monta en Home. */
export default function CalendarSheet({ db, visible, onClose, accountId, scale = 2 }: CalendarSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t: translate, locale } = useTranslation();
  const money = (amount: number) => formatPlainCents(amount, intlLocale(locale), scale);
  const tc = useCallback(
    (key: Parameters<typeof translateCalendar>[1], params?: Record<string, string | number>) =>
      translateCalendar(locale, key, params),
    [locale],
  );

  const [anchor, setAnchor] = useState(() => new Date());
  const [selected, setSelected] = useState<string>(() => defaultDayKey(new Date()));
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchCalendarData>> | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const [rules, setRules] = useState<RecurringRule[]>([]);

  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const monthRange = useMemo(() => monthWindow(year, month), [year, month]);

  // Al abrir: volver al mes actual (nueva instancia => recarga y selección por defecto).
  useEffect(() => {
    if (visible) {
      const now = new Date();
      setAnchor(now);
      setSelected(defaultDayKey(now));
    }
  }, [visible]);

  // Consulta acotada por ventana y cuenta; respuestas obsoletas descartadas.
  useEffect(() => {
    if (!visible) {
      return;
    }
    let alive = true;
    setError(false);
    Promise.all([
      fetchCalendarData(db, monthRange, accountId),
      db.get<RecurringRule>('recurring_rules').query(Q.where('account_id', accountId)).fetch(),
    ])
      .then(([result, accountRules]) => {
        if (alive) {
          setData(result);
          setRules(accountRules);
        }
      })
      .catch(err => {
        console.error('[calendar] fetch failed', err);
        if (alive) {
          setData(null);
          setError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [db, accountId, visible, monthRange]);

  // Nombres de categoría para la agenda (una consulta acotada por ids vistos).
  useEffect(() => {
    if (!data) {
      return;
    }
    const ids = [
      ...data.real.map(t => t.categoryId ?? ''),
      ...data.upcoming.map(o => o.categoryId),
    ];
    let alive = true;
    fetchCategoryNames(db, ids)
      .then(map => {
        if (alive) {
          setNames(map);
        }
      })
      .catch(err => {
        console.error('[calendar] category names failed', err);
      });
    return () => {
      alive = false;
    };
  }, [db, data]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, DayEvents>();
    const bump = (key: string, field: keyof DayEvents) => {
      const entry = map.get(key) ?? { income: 0, expense: 0, scheduled: 0, scheduledExpense: 0 };
      entry[field] += 1;
      map.set(key, entry);
    };
    for (const tx of data?.real ?? []) {
      if (tx.kind === 'income' || tx.kind === 'expense') {
        bump(localDayKey(tx.occurredOn), tx.kind);
      }
    }
    for (const o of data?.upcoming ?? []) {
      bump(localDayKey(o.runAt), 'scheduled');
      if (o.kind === 'expense') {
        bump(localDayKey(o.runAt), 'scheduledExpense');
      }
    }
    return map;
  }, [data]);

  const grid = useMemo(() => monthGrid(year, month, Date.now()), [year, month]);

  const dayReal = useMemo(
    () => (data?.real ?? []).filter(t => localDayKey(t.occurredOn) === selected),
    [data, selected],
  );
  // Previsto: lo del día elegido y, si no hay nada, lo siguiente que viene en el mes.
  const dayUpcoming = useMemo(() => {
    const upcoming = data?.upcoming ?? [];
    const next = upcoming.find(o => localDayKey(o.runAt) >= selected);
    return next ? upcoming.filter(o => localDayKey(o.runAt) === localDayKey(next.runAt)) : [];
  }, [data, selected]);

  const monthName = new Date(year, month, 1).toLocaleDateString(intlLocale(locale), {
    month: 'long',
    year: 'numeric',
  });
  const monthLabel = `${monthName.charAt(0).toLocaleUpperCase()}${monthName.slice(1)}`;
  const weekdayLabels = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        new Date(2026, 0, 5 + i) // 2026-01-05 es lunes (referencia fija)
          .toLocaleDateString(intlLocale(locale), { weekday: 'narrow' }),
      ),
    [locale],
  );

  const selectedDateLabel = new Date(
    Number(selected.slice(0, 4)),
    Number(selected.slice(5, 7)) - 1,
    Number(selected.slice(8, 10)),
  ).toLocaleDateString(intlLocale(locale), { weekday: 'long', day: 'numeric' });

  const categoryName = (id?: string | null) => {
    if (!id || !names[id]) {
      return undefined;
    }
    const key = `category.${id}` as TranslationKey;
    const translated = translate(key);
    return translated === key ? names[id] : translated;
  };

  const realTitle = (tx: Transaction) =>
    (tx.note || categoryName(tx.categoryId) || tc('calendar.noNote')).trim();

  const rowTitleFor = (o: CalendarOccurrence) =>
    (o.note || categoryName(o.categoryId) || tc('calendar.noNote')).trim();

  const scheduledDetail = (o: CalendarOccurrence) => {
    const rule = rules.find(item => item.id === o.ruleId);
    const day = dayLabel(o.runAt, intlLocale(locale), Date.now());
    return rule
      ? `${day}, ${cadenceLabel(locale, rule, translate(`period.${rule.intervalUnit ?? 'day'}` as 'period.day'))}`
      : day;
  };

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={tc('calendar.title')}
      accent={palette.recurring}
      accentSoft={palette.recurringSoft}
      presentation="page"
      pageHeaderMode="back"
      closeTestID="calendar-close"
      scrollTestID="calendar-scroll">
      <View style={styles.content}>
        <View style={styles.nav}>
          <Pressable
            testID="calendar-prev"
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel={tc('calendar.prevMonth')}
            onPress={() => setAnchor(new Date(year, month - 1, 1))}>
            <Icon name="ChevronLeft" color={palette.ink} size={24} strokeWidth={2.2} />
          </Pressable>
          <Text style={styles.monthLabel} maxFontSizeMultiplier={1.4}>
            {monthLabel}
          </Text>
          <Pressable
            testID="calendar-next"
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel={tc('calendar.nextMonth')}
            onPress={() => setAnchor(new Date(year, month + 1, 1))}>
            <Icon name="ChevronRight" color={palette.ink} size={24} strokeWidth={2.2} />
          </Pressable>
        </View>

        <View testID="calendar-grid" style={styles.grid}>
          <View style={styles.week}>
            {weekdayLabels.map((label, index) => (
              <Text key={index} style={styles.weekDay} maxFontSizeMultiplier={1.4}>
                {label}
              </Text>
            ))}
          </View>
          {grid.map((week, wi) => (
            <View key={wi} style={styles.week}>
              {week.map(cell => {
                const key = localDayKey(cell.date);
                const events = eventsByDay.get(key);
                const isSelected = key === selected;
                const a11yLabel = `${new Date(cell.date).toLocaleDateString(intlLocale(locale), {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}${cell.isToday ? ` (${tc('calendar.today')})` : ''}${
                  events
                    ? ' · ' +
                      tc('calendar.dayA11y', {
                        real: events.income + events.expense,
                        scheduled: events.scheduled,
                      })
                    : ''
                }`;
                return (
                  <Pressable
                    key={key}
                    testID={`calendar-day-${key}`}
                    style={[styles.cell, isSelected && styles.cellSelected]}
                    accessibilityRole="button"
                    accessibilityLabel={a11yLabel}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSelected(key)}>
                    <Text
                      style={[
                        styles.cellNumber,
                        !cell.inMonth && styles.cellNumberMuted,
                        cell.isToday && styles.cellNumberToday,
                      ]}
                      maxFontSizeMultiplier={1.4}>
                      {new Date(cell.date).getDate()}
                    </Text>
                    <View style={styles.dots} pointerEvents="none">
                      {events && events.expense + events.scheduledExpense > 0 ? (
                        <View style={[styles.dot, { backgroundColor: palette.expense }]} />
                      ) : null}
                      {events && events.income + events.scheduled - events.scheduledExpense > 0 ? (
                        <View style={[styles.dot, { backgroundColor: palette.income }]} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{tc('calendar.loadError')}</Text> : null}

        {dayReal.length > 0 ? (
          <>
            <SectionLabel>{`${tc('calendar.real')} · ${selectedDateLabel}`}</SectionLabel>
            <View style={styles.list}>
              {dayReal.map(tx => {
                const sign = tx.kind === 'expense' ? '−' : tx.kind === 'income' ? '+' : '';
                const category = categoryName(tx.categoryId);
                return (
                  <View key={`real-${tx.id}`} style={styles.card} testID={`calendar-row-${tx.id}`}>
                    <Row
                      title={realTitle(tx)}
                      detail={tx.note ? category : undefined}
                      trailing={(
                        <Text style={[styles.amount, { color: amountColorOf(tx.kind, palette) }]} maxFontSizeMultiplier={1.4}>
                          {`${sign}${money(tx.amountCents)}`}
                        </Text>
                      )}
                    />
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        {dayUpcoming.length > 0 ? (
          <>
            <SectionLabel>{tc('calendar.scheduled')}</SectionLabel>
            <View style={styles.list}>
              {dayUpcoming.map(o => (
                <View key={`up-${o.ruleId}-${o.runAt}`} style={styles.card} testID={`calendar-upcoming-${o.ruleId}-${o.runAt}`}>
                  <Row
                    title={rowTitleFor(o)}
                    detail={scheduledDetail(o)}
                    trailing={(
                      <Text
                        style={[styles.amount, { color: o.kind === 'income' ? palette.income : palette.expense }]}
                        maxFontSizeMultiplier={1.4}>
                        {`${o.kind === 'expense' ? '−' : '+'}${money(o.amountCents)}`}
                      </Text>
                    )}
                  />
                </View>
              ))}
            </View>
          </>
        ) : null}

        {dayReal.length === 0 && dayUpcoming.length === 0 ? (
          <Text style={styles.empty}>{tc('calendar.emptyDay')}</Text>
        ) : null}
      </View>
    </SheetScaffold>
  );
}
