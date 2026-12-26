import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { Q } from '@nozbe/watermelondb';
import type Category from '../../db/models/Category';
import type Account from '../../db/models/Account';
import type RecurringRule from '../../db/models/RecurringRule';
import type Subscription from '../../db/models/Subscription';
import { createRecurringRule, deleteRecurringRule, defaultScheduleDay } from '../../db/recurring';
import { fetchSubscriptions } from '../../db/subscriptions';
import type { Frequency, IntervalUnit } from '../../db/models/RecurringRule';
import type { EntryKind } from '../../db/operations';
import { toCents } from '../../utils/currency';
import { currencyScale, displayToBaseCents } from '../../utils/fx';
import { currencySymbol, formatPlainCents } from '../../utils/budgetDisplay';
import { dayLabel, localDayKey, projectOccurrences, weeksFrom, type CalendarRuleLike } from '../../utils/calendar';
import {
  cancelRecurringReminder,
  recurringReminderAt,
  scheduleRecurringReminder,
} from '../../notifications/reminders';
import { useSettings } from '../../state/useSettings';
import { translate, useTranslation, type TranslationKey } from '../../i18n';
import { cadenceLabel, planT, type PlanKey } from '../../i18n/screens/plan';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { CategoryIcon, Icon, MaterialIcon, type MaterialIconName } from '../icons';
import { categoryLabel } from '../categoryLabel';
import CategoryPickerModal from './CategoryPickerModal';
import AccountPicker from './AccountPicker';
import SheetScaffold from './SheetScaffold';
import CalendarSheet from './CalendarSheet';
import { Button, Chips, Field, Footer, Row, SectionLabel, Segmented } from './kit';
import { AddAction, BigAmount, EmptyCard, IconBadge, PlanPage, SheetTitle } from './BudgetsSheet.parts';
import { ACCOUNTS_UI } from '../../config/flags';
import { makeStyles } from './RecurringSheet.styles';
import { useToast } from '../Toast';
import { normalizeBuffer } from '../../utils/amountBuffer';

interface RecurringSheetProps {
  isOpen: boolean;
  onClose: () => void;
  db: Database;
  presentation?: 'sheet' | 'embedded';
  /** Abre el calendario a pantalla completa; sin él se monta aquí mismo. */
  onOpenCalendar?: (account: Account) => void;
  onOpenSubscriptions?: () => void;
  /** Abre directo el formulario, prellenado (p. ej. desde el registro de un movimiento). */
  initial?: { kind: EntryKind; categoryId?: string; amountText?: string };
}

type Phase = 'list' | 'form';
type Filter = 'all' | 'rules' | 'subs';

const FREQUENCIES: Frequency[] = ['daily', 'weekly', 'monthly', 'custom'];
const UNITS: IntervalUnit[] = ['day', 'week', 'month'];
const FILTERS: { id: Filter; label: PlanKey }[] = [
  { id: 'all', label: 'filterAll' }, { id: 'rules', label: 'filterRules' }, { id: 'subs', label: 'filterSubs' },
];
const WEEKS = 5;

interface AgendaItem {
  id: string;
  rule?: RecurringRule;
  title: string;
  categoryId?: string;
  kind: EntryKind;
  cents: number;
  scale: number;
  /** null = pausado, sin próxima fecha. */
  date: number | null;
  cadence: string;
}

export default function RecurringSheet({
  isOpen, onClose, db, presentation = 'sheet', initial, onOpenCalendar, onOpenSubscriptions,
}: RecurringSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl, locale } = useTranslation();
  const { showError, showToast } = useToast();
  const currency = useSettings(s => s.currency);
  const rate = useSettings(s => s.exchangeRate);
  const p = (key: PlanKey, params?: Record<string, string | number>) => planT(locale, key, params);

  const [phase, setPhase] = useState<Phase>('list');
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [agenda, setAgenda] = useState<Account | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [menu, setMenu] = useState<'filter' | 'calendar' | null>(null);
  const [selectedRule, setSelectedRule] = useState<AgendaItem | null>(null);
  const [kind, setKind] = useState<EntryKind>('expense');
  const [categoryId, setCategoryId] = useState<string>('');
  const [accountId, setAccountId] = useState<string>('');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [scheduleDay, setScheduleDay] = useState<number>(() => defaultScheduleDay('monthly'));
  const [dayText, setDayText] = useState(String(defaultScheduleDay('monthly')));
  const [intervalCount, setIntervalCount] = useState(1);
  const [intervalUnit, setIntervalUnit] = useState<IntervalUnit>('day');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [formError, setFormError] = useState('');

  const showSubs = Boolean(onOpenSubscriptions);

  const reload = async () => {
    const [nextRules, categories, allAccounts, subscriptions] = await Promise.all([
      db.get<RecurringRule>('recurring_rules').query(Q.sortBy('created_at', Q.desc)).fetch(),
      db.get<Category>('categories').query(Q.sortBy('sort_order', Q.asc)).fetch(),
      db.get<Account>('accounts').query().fetch(),
      showSubs ? fetchSubscriptions(db) : Promise.resolve([]),
    ]);
    setRules(nextRules);
    setCats(categories);
    setAccounts(allAccounts);
    setSubs(subscriptions.filter(sub => sub.status === 'active'));
    setLoaded(true);
  };

  const applyFrequency = (next: Frequency) => {
    setFrequency(next);
    const day = defaultScheduleDay(next);
    setScheduleDay(day);
    setDayText(String(day));
  };

  const resetForm = () => {
    setKind('expense');
    setCategoryId('');
    setAccountId('');
    setAmountText('');
    setNote('');
    applyFrequency('monthly');
    setIntervalCount(1);
    setIntervalUnit('day');
    setFormError('');
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (initial) {
      setKind(initial.kind);
      setCategoryId(initial.categoryId ?? '');
      setAmountText(initial.amountText ?? '');
      setFrequency('monthly');
      setPhase('form');
    } else {
      setPhase('list');
    }
    reload().catch(error => showError(error, 'errors.recurringLoad'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, db, initial]);

  const defaultAccount = accounts[0] ?? null;
  const account = accounts.find(item => item.id === accountId) ?? defaultAccount;
  // Solo cuentas con la misma divisa: el importe se convierte igual para todas.
  const pickable = ACCOUNTS_UI
    ? accounts.filter(item => !item.isArchived && item.currency === defaultAccount?.currency)
    : [];
  const active = accounts.filter(item => !item.isArchived);
  const calendarAccounts = ACCOUNTS_UI ? active : active.slice(0, 1);

  const openCalendarFor = (target: Account) => {
    setMenu(null);
    (onOpenCalendar ?? setAgenda)(target);
  };

  const labelFor = (catId?: string) => {
    const cat = cats.find(c => c.id === catId);
    return cat ? categoryLabel(cat, t) : '—';
  };

  const selectKind = (nextKind: EntryKind) => {
    if (kind === nextKind) {
      return;
    }
    setKind(nextKind);
    setCategoryId('');
    applyFrequency(nextKind === 'income' ? 'daily' : 'monthly');
  };

  const fail = (message: string) => {
    setFormError(message);
    showToast(message);
  };

  const add = async () => {
    if (!account || !categoryId || !amountText) {
      fail(t('errors.recurringRequired'));
      return;
    }
    let amountCents = 0;
    try {
      amountCents = displayToBaseCents(toCents(amountText), currency, rate);
    } catch {
      fail(t('errors.invalidAmount'));
      return;
    }
    try {
      const created = await createRecurringRule(db, {
        accountId: account.id,
        categoryId,
        kind,
        amountCents,
        note: note.trim(),
        frequency,
        scheduleDay: frequency === 'weekly' || frequency === 'monthly' ? scheduleDay : undefined,
        intervalCount: frequency === 'custom' ? intervalCount : undefined,
        intervalUnit: frequency === 'custom' ? intervalUnit : undefined,
      });
      const { reminderHour, locale: loc } = useSettings.getState();
      const notifyAt = recurringReminderAt(created.nextRun, reminderHour);
      if (notifyAt > Date.now()) {
        const key = `category.${categoryId}` as TranslationKey;
        const translated = translate(loc, key);
        const name = translated === key ? labelFor(categoryId) : translated;
        await scheduleRecurringReminder(
          created.id,
          notifyAt,
          'Docash',
          translate(loc, 'reminders.recurringBody', { name }),
        );
      }
      resetForm();
      if (initial) {
        onClose();
      } else {
        setPhase('list');
        await reload();
      }
    } catch (error) {
      showError(error, 'errors.recurringSave');
    }
  };

  const remove = (rule: RecurringRule) => {
    setSelectedRule(null);
    cancelRecurringReminder(rule.id);
    deleteRecurringRule(db, rule.id)
      .then(reload)
      .catch(error => showError(error, 'errors.recurringDelete'));
  };

  // ── Agenda ────────────────────────────────────────────────────────────────
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const grid = weeksFrom(todayStart, WEEKS);
  const last = new Date(grid[WEEKS - 1][6].date);
  const agendaWindow = { from: todayStart, to: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getTime() };

  const cadenceOf = (item: { frequency: Frequency; intervalCount?: number; intervalUnit?: IntervalUnit }) =>
    cadenceLabel(locale, item, t(`period.${item.intervalUnit ?? 'day'}` as 'period.day'));

  const ruleItems: AgendaItem[] = rules.map(rule => ({
    id: rule.id,
    rule,
    title: rule.note || labelFor(rule.categoryId),
    categoryId: rule.categoryId,
    kind: rule.kind,
    cents: rule.amountCents,
    scale: 2,
    date: rule.active ? rule.nextRun : null,
    cadence: cadenceOf(rule),
  }));
  const subItems: AgendaItem[] = subs.map(sub => ({
    id: sub.id,
    title: sub.name,
    categoryId: sub.categoryId,
    kind: 'expense',
    cents: sub.amountCents,
    scale: currencyScale(sub.currencyCode),
    date: sub.nextCharge,
    cadence: cadenceOf(sub),
  }));
  const items = [...(filter === 'subs' ? [] : ruleItems), ...(filter === 'rules' ? [] : subItems)]
    .sort((a, b) => (a.date ?? Infinity) - (b.date ?? Infinity));

  const projected: CalendarRuleLike[] = [
    ...rules.filter(rule => rule.active && filter !== 'subs').map(rule => ({
      id: rule.id, frequency: rule.frequency, scheduleDay: rule.scheduleDay, intervalCount: rule.intervalCount,
      intervalUnit: rule.intervalUnit, kind: rule.kind as 'expense' | 'income', amountCents: rule.amountCents,
      note: rule.note, categoryId: rule.categoryId, nextRun: rule.nextRun,
    })),
    ...subs.filter(() => filter !== 'rules').map(sub => ({
      id: sub.id, frequency: sub.frequency, scheduleDay: sub.scheduleDay, intervalCount: sub.intervalCount,
      intervalUnit: sub.intervalUnit, kind: 'expense' as const, amountCents: sub.amountCents,
      note: sub.name, categoryId: sub.categoryId ?? '', nextRun: sub.nextCharge,
    })),
  ];
  const marks = new Map<string, { income?: boolean; expense?: boolean }>();
  for (const occurrence of projectOccurrences(projected, agendaWindow)) {
    const key = localDayKey(occurrence.runAt);
    marks.set(key, { ...marks.get(key), [occurrence.kind]: true });
  }

  const detailOf = (item: AgendaItem) =>
    `${item.date === null ? p('paused') : dayLabel(item.date, intl, todayStart)}, ${item.cadence}`;
  const amountOf = (item: AgendaItem) =>
    `${item.kind === 'income' ? '+' : '−'}${formatPlainCents(item.cents, intl, item.scale)}`;
  const badgeOf = (item: AgendaItem) => {
    const income = item.kind === 'income';
    const color = income ? palette.income : palette.expense;
    const cat = cats.find(c => c.id === item.categoryId);
    const fallback: MaterialIconName = 'subscriptions';
    return (
      <IconBadge background={income ? palette.incomeSoft : palette.expenseSoft}
        name={cat || item.rule ? undefined : fallback} color={color}>
        {cat || item.rule ? <CategoryIcon id={item.categoryId} icon={cat?.icon} color={color} size={20} /> : null}
      </IconBadge>
    );
  };

  const calendarAction = () => {
    if (calendarAccounts.length === 1) {
      openCalendarFor(calendarAccounts[0]);
    } else if (calendarAccounts.length > 1) {
      setMenu('calendar');
    }
  };
  const calendarId = calendarAccounts.length === 1 ? calendarAccounts[0].id : 'pick';
  const nothing = loaded && rules.length === 0 && subs.length === 0;

  const miniCalendar = (
    <Pressable testID={`calendar-open-${calendarId}`} accessibilityRole="button"
      accessibilityLabel={p('openCalendar')} onPress={calendarAction}>
      <View style={styles.weekdays}>
        {grid[0].map(cell => (
          <Text key={cell.date} style={styles.weekday}>
            {new Date(cell.date).toLocaleDateString(intl, { weekday: 'narrow' })}
          </Text>
        ))}
      </View>
      {grid.map(week => (
        <View key={week[0].date} style={styles.week}>
          {week.map(cell => {
            const date = new Date(cell.date);
            const mark = marks.get(localDayKey(cell.date));
            const tone = mark?.expense ? 'expense' : mark?.income ? 'income' : null;
            const firstOfMonth = date.getDate() === 1;
            return (
              <View key={cell.date} style={styles.day}>
                <View style={[
                  styles.dayCircle,
                  !IOS && tone && { backgroundColor: tone === 'expense' ? palette.expenseSoft : palette.incomeSoft },
                  cell.isToday && (IOS ? styles.todayFill : styles.todayRing),
                ]}>
                  <Text style={[
                    styles.dayText,
                    cell.date < todayStart && styles.dayMuted,
                    !IOS && tone && styles.dayStrong,
                    !IOS && tone && { color: tone === 'expense' ? palette.expense : palette.income },
                    cell.isToday && (IOS ? styles.todayFillText : styles.todayRingText),
                  ]}>
                    {firstOfMonth ? date.toLocaleDateString(intl, { month: 'short' }) : date.getDate()}
                  </Text>
                </View>
                {IOS ? (
                  <View style={styles.dots}>
                    {mark?.expense ? <View style={[styles.dot, { backgroundColor: palette.expense }]} /> : null}
                    {mark?.income ? <View style={[styles.dot, { backgroundColor: palette.income }]} /> : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </Pressable>
  );

  const subsLink = onOpenSubscriptions ? (
    <Button kind="text" label={p('manageSubs')} testID="open-subscriptions" onPress={onOpenSubscriptions} />
  ) : null;

  const list = nothing ? (
    <>
      <EmptyCard icon="repeat" title={p('emptyRecurringTitle')} body={p('emptyRecurringBody')} action={p('addRecurring')}
        testID="recurring-add" onPress={() => { resetForm(); setPhase('form'); }} />
      {calendarAccounts.map(item => (
        <Button key={item.id} kind="text" testID={`calendar-open-${item.id}`}
          label={p('openCalendarOf', { name: `${item.name} (${item.currency})` })} onPress={() => openCalendarFor(item)} />
      ))}
      {subsLink}
    </>
  ) : (
    <>
      {miniCalendar}
      <View style={styles.legend}>
        {([['moneyIn', palette.income], ['moneyOut', palette.expense]] as const).map(([label, color]) => (
          <View key={label} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: color }]} />
            <Text style={styles.legendText}>{p(label)}</Text>
          </View>
        ))}
      </View>
      {showSubs && !IOS ? (
        <View style={styles.chips}>
          {FILTERS.map(option => {
            const selected = filter === option.id;
            return (
              <Pressable key={option.id} testID={`recurring-filter-${option.id}`} hitSlop={8}
                style={[styles.chip, selected && styles.chipSelected]} accessibilityRole="button"
                accessibilityState={{ selected }} accessibilityLabel={p(option.label)} onPress={() => setFilter(option.id)}>
                {selected ? <MaterialIcon name="check" color={palette.ink} size={18} /> : null}
                <Text style={styles.chipText}>{p(option.label)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View>
        <View style={styles.sectionLine}>
          <Text style={styles.sectionTitle} accessibilityRole="header">{p('comingUp')}</Text>
          {showSubs && IOS ? (
            <Pressable testID="recurring-filter" style={styles.filterLink} accessibilityRole="button"
              accessibilityLabel={p(FILTERS.find(f => f.id === filter)!.label)} onPress={() => setMenu('filter')}>
              <Text style={styles.filterText}>{`${p(FILTERS.find(f => f.id === filter)!.label)} ⌄`}</Text>
            </Pressable>
          ) : null}
        </View>
        {items.length > 0 ? (
          <View style={styles.list}>
            {items.map((item, index) => (
              <Row
                key={item.id}
                testID={`recurring-row-${item.id}`}
                divider={IOS && index > 0}
                leading={badgeOf(item)}
                title={item.title}
                detail={detailOf(item)}
                trailing={(
                  <Text style={[styles.amount, { color: item.kind === 'income' ? palette.income : palette.expense }]}>
                    {amountOf(item)}
                  </Text>
                )}
                onPress={() => (item.rule ? setSelectedRule(item) : onOpenSubscriptions?.())}
              />
            ))}
          </View>
        ) : <Text style={styles.legendText}>{p('nothingComing')}</Text>}
      </View>
      {filter === 'subs' ? subsLink : null}
      {IOS ? <AddAction label={p('newRecurring')} testID="recurring-add" onPress={() => { resetForm(); setPhase('form'); }} /> : null}
      <View style={styles.fabSpace} />
    </>
  );

  // ── Formulario ────────────────────────────────────────────────────────────
  const selectedCategory = cats.find(category => category.id === categoryId);
  const amountColor = kind === 'income' ? palette.income : palette.expense;
  const close = () => {
    if (!initial && phase === 'form') {
      setPhase('list');
      return;
    }
    onClose();
  };
  const value = (text: string) => (
    <View style={styles.value}>
      <Text style={styles.valueText}>{text}</Text>
      <MaterialIcon name="chevron_right" color={palette.muted} size={18} />
    </View>
  );
  const repeating = Boolean(initial?.categoryId || initial?.amountText);
  const formTitle = repeating ? t('entry.repeatMovement') : p('newRecurring');
  const weekdayOptions = Array.from({ length: 7 }, (_, i) => ({
    id: String(i + 1),
    label: new Date(2024, 0, 1 + i).toLocaleDateString(intl, { weekday: 'short' }),
  }));

  const form = (
    <PlanPage isOpen={isOpen && phase === 'form'} onClose={close}>
      <SheetScaffold
        isOpen={isOpen && phase === 'form'}
        onClose={close}
        title={formTitle}
        accent={palette.recurring}
        accentSoft={palette.recurringSoft}
        presentation="page"
        pageHeaderMode="close"
        closeTestID="recurring-close"
        footer={<Footer><Button label={t('common.save')} testID="recurring-save" onPress={add} /></Footer>}>
        <View style={styles.body}>
          <Segmented testIDPrefix="recurring-kind" value={kind} onChange={selectKind}
            options={[{ id: 'expense', label: t('entry.expense') }, { id: 'income', label: t('entry.income') }]} />
          <View style={styles.amountBlock}>
            <BigAmount
              testID="recurring-amount"
              size={40}
              prefix={kind === 'income' ? '+' : '−'}
              color={amountColor}
              symbol={currencySymbol(currency, intl)}
              value={amountText}
              onChangeText={text => setAmountText(normalizeBuffer(text))}
              accessibilityLabel={`${t('entry.amount')} · ${currency}`}
            />
          </View>
          <View style={styles.fields}>
            <Row
              testID="recurring-category"
              title={p('category')}
              leading={(
                <IconBadge>
                  <CategoryIcon id={selectedCategory?.id} icon={selectedCategory?.icon} color={palette.ink} size={20} />
                </IconBadge>
              )}
              trailing={value(selectedCategory ? categoryLabel(selectedCategory, t) : p('chooseCategory'))}
              onPress={() => {
                Keyboard.dismiss();
                setPickerOpen(true);
              }}
            />
            <Row
              testID="recurring-account"
              divider={IOS}
              title={p('account')}
              leading={<IconBadge name="payments" />}
              trailing={pickable.length > 1
                ? value(account?.name ?? currency)
                : <Text style={styles.valueText}>{account?.name ?? currency}</Text>}
              onPress={pickable.length > 1 ? () => setAccountPickerOpen(true) : undefined}
            />
          </View>

          <SectionLabel>{t('recurring.frequency')}</SectionLabel>
          <Chips testIDPrefix="recurring-freq" value={frequency} onChange={applyFrequency}
            options={FREQUENCIES.map(id => ({ id, label: t(`recurring.${id}` as 'recurring.monthly') }))} />
          {frequency === 'weekly' ? (
            <>
              <SectionLabel>{t('recurring.weekday')}</SectionLabel>
              <Chips testIDPrefix="recurring-wd" value={String(scheduleDay)} options={weekdayOptions}
                onChange={id => setScheduleDay(Number(id))} />
            </>
          ) : null}
          {frequency === 'monthly' ? (
            <Field
              label={t('recurring.dayOfMonth')}
              testID="recurring-dom"
              keyboardType="number-pad"
              value={dayText}
              onChangeText={text => {
                setDayText(text);
                const parsed = parseInt(text, 10);
                if (Number.isFinite(parsed)) {
                  setScheduleDay(Math.min(Math.max(parsed, 1), 31));
                }
              }}
            />
          ) : null}
          {frequency === 'custom' ? (
            <>
              <Field
                label={t('recurring.custom')}
                testID="recurring-count"
                keyboardType="number-pad"
                value={String(intervalCount)}
                onChangeText={text => {
                  const parsed = parseInt(text, 10);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    setIntervalCount(Math.min(parsed, 365));
                  }
                }}
              />
              <Chips testIDPrefix="recurring-unit" value={intervalUnit} onChange={setIntervalUnit}
                options={UNITS.map(id => ({ id, label: t(`period.${id}` as 'period.day') }))} />
            </>
          ) : null}
          <Field label={p('note')} testID="recurring-note" value={note} onChangeText={setNote} />
          {formError ? <Text style={styles.error} accessibilityLiveRegion="polite">{formError}</Text> : null}
        </View>
      </SheetScaffold>
    </PlanPage>
  );

  const menuTitle = menu === 'filter' ? p('comingUp') : p('openCalendar');

  return (
    <>
      <SheetScaffold
        isOpen={isOpen && !initial}
        onClose={close}
        title={t('recurring.title')}
        accent={palette.recurring}
        accentSoft={palette.recurringSoft}
        presentation={presentation}
        footer={!IOS && loaded && !nothing
          ? <AddAction label={p('newRecurring')} testID="recurring-add" onPress={() => { resetForm(); setPhase('form'); }} />
          : undefined}>
        <View style={styles.body}>{list}</View>
      </SheetScaffold>
      {agenda && isOpen && !initial ? (
        <PlanPage isOpen onClose={() => setAgenda(null)}>
          <CalendarSheet db={db} visible accountId={agenda.id} currency={agenda.currency}
            scale={agenda.currencyScale ?? 2} onClose={() => setAgenda(null)} />
        </PlanPage>
      ) : null}
      {form}
      <SheetScaffold isOpen={menu !== null} onClose={() => setMenu(null)} title={menuTitle}
        accent={palette.recurring} accentSoft={palette.recurringSoft} showSheetTitle={false}>
        <SheetTitle title={menuTitle} closeLabel={t('common.close')} closeTestID="recurring-menu-close" onClose={() => setMenu(null)} />
        <View style={styles.body}>
          <View>
            {menu === 'calendar' ? calendarAccounts.map(item => (
              <Row key={item.id} testID={`calendar-open-${item.id}`}
                title={p('openCalendarOf', { name: `${item.name} (${item.currency})` })}
                leading={<Icon name="Calendar" color={palette.ink} size={22} />}
                onPress={() => openCalendarFor(item)} />
            )) : FILTERS.map(option => (
              <Row key={option.id} testID={`recurring-filter-${option.id}`} title={p(option.label)}
                trailing={filter === option.id ? <MaterialIcon name="check" color={palette.primary} size={20} /> : null}
                onPress={() => { setFilter(option.id); setMenu(null); }} />
            ))}
          </View>
        </View>
      </SheetScaffold>
      <SheetScaffold isOpen={selectedRule !== null} onClose={() => setSelectedRule(null)} title={selectedRule?.title ?? ''}
        accent={palette.recurring} accentSoft={palette.recurringSoft} showSheetTitle={false}>
        <SheetTitle title={selectedRule?.title ?? ''} closeLabel={t('common.close')} closeTestID="recurring-detail-close"
          onClose={() => setSelectedRule(null)} />
        {selectedRule?.rule ? (
          <View style={styles.body}>
            <Row title={detailOf(selectedRule)} detail={labelFor(selectedRule.categoryId)} leading={badgeOf(selectedRule)}
              trailing={<Text style={styles.amount}>{amountOf(selectedRule)}</Text>} />
            <Button kind="danger" label={p('deleteRecurring')} testID={`recurring-delete-${selectedRule.id}`}
              onPress={() => remove(selectedRule.rule!)} />
          </View>
        ) : null}
      </SheetScaffold>
      <CategoryPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        selectedId={categoryId || null}
        kind={kind}
        db={db}
        categories={cats.filter(c => c.kind === kind && c.id !== 'cat_other_inc')}
        onSelect={setCategoryId}
        onChanged={reload}
      />
      {accountPickerOpen ? (
        <AccountPicker accounts={pickable} selectedId={account?.id ?? ''} visible onSelect={setAccountId}
          onClose={() => setAccountPickerOpen(false)} />
      ) : null}
    </>
  );
}
