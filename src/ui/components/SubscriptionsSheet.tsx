import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type Subscription from '../../db/models/Subscription';
import type SubscriptionCharge from '../../db/models/SubscriptionCharge';
import {
  createSubscription,
  deleteSubscription,
  fetchSubscriptionCharges,
  fetchSubscriptionSuggestions,
  fetchSubscriptions,
  markSubscriptionCharged,
  setSubscriptionStatus,
  updateSubscription,
  type SubscriptionPatch,
} from '../../db/subscriptions';
import {
  annualCentsOf,
  monthlyCentsOf,
  type SubscriptionFrequency,
  type SubscriptionStatus,
} from '../../utils/subscriptions';
import { currencyScale, parseMinorUnits } from '../../utils/fx';
import { displayEquivalent, rateAgeLabel } from '../../utils/budgetDisplay';
import { formatCents, sumSafeCents } from '../../utils/currency';
import { useSettings } from '../../state/useSettings';
import { useTranslation } from '../../i18n';
import { planT, type PlanKey } from '../../i18n/screens/plan';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { formatPlainCents } from '../../utils/budgetDisplay';
import { CategoryIcon, MaterialIcon } from '../icons';
import { Button, Chips, Field, Footer, Row, SectionLabel, Stat } from './kit';
import { IconBadge } from './BudgetsSheet.parts';
import { syncSubscriptionReminders } from '../../notifications/subscriptions';
import SheetScaffold from './SheetScaffold';
import Toggle from './Toggle';
import CurrencyPicker from './CurrencyPicker';
import { makeStyles } from './SubscriptionsSheet.styles';
import { useToast } from '../Toast';

export interface SubscriptionsSheetProps {
  db: Database;
  visible: boolean;
  onClose: () => void;
}

const FREQUENCIES: SubscriptionFrequency[] = ['daily', 'weekly', 'monthly', 'custom'];
const INTERVAL_UNITS: Array<'day' | 'week' | 'month'> = ['day', 'week', 'month'];

type Phase = 'list' | 'form' | 'history';

/** Pantalla de suscripciones (P7). Contrato de integración: props db/visible/onClose; Astra la monta en Home tras SUBSCRIPTIONS_UI. */
export default function SubscriptionsSheet({ db, visible, onClose }: SubscriptionsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl, locale } = useTranslation();
  const p = (key: PlanKey) => planT(locale, key);
  const { showError } = useToast();
  const displayCurrency = useSettings(s => s.currency);
  const notifySubscriptions = useSettings(s => s.notifySubscriptions);
  const remindDaysBefore = useSettings(s => s.subscriptionRemindDaysBefore);

  const [phase, setPhase] = useState<Phase>('list');
  const [subs, setSubs] = useState<Subscription[] | null>(null);
  const [duplicates, setDuplicates] = useState<Array<[Subscription, Subscription]>>([]);
  const [ruleSuggestions, setRuleSuggestions] = useState<Array<{ id: string; name: string; amountCents: number; currency: string; frequency: SubscriptionFrequency; scheduleDay?: number; intervalCount?: number; intervalUnit?: 'day' | 'week' | 'month' }>>([]);
  const [error, setError] = useState(false);

  // Formulario (alta y edición comparten fase 'form').
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [frequency, setFrequency] = useState<SubscriptionFrequency>('monthly');
  const [dayText, setDayText] = useState('');
  const [intervalCountText, setIntervalCountText] = useState('1');
  const [intervalUnit, setIntervalUnit] = useState<'day' | 'week' | 'month'>('month');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  // Historial.
  const [historySub, setHistorySub] = useState<Subscription | null>(null);
  const [charges, setCharges] = useState<SubscriptionCharge[]>([]);

  const reload = useCallback(async () => {
    try {
      const [rows, suggestions] = await Promise.all([
        fetchSubscriptions(db),
        fetchSubscriptionSuggestions(db),
      ]);
      setSubs(rows);
      setDuplicates(suggestions.duplicatePairs as Array<[Subscription, Subscription]>);
      const accounts = await db.get('accounts').query().fetch();
      const currencyOf = (accountId: string) =>
        (accounts as unknown as Array<{ id: string; currency: string }>).find(a => a.id === accountId)?.currency ?? 'USD';
      setRuleSuggestions(
        suggestions.fromRules.map(rule => ({
          id: rule.id,
          name: rule.note,
          amountCents: rule.amountCents,
          currency: currencyOf(rule.accountId),
          frequency: rule.frequency,
          scheduleDay: rule.scheduleDay,
          intervalCount: rule.intervalCount,
          intervalUnit: rule.intervalUnit as 'day' | 'week' | 'month' | undefined,
        })),
      );
      setError(false);
    } catch (err) {
      console.error('[subscriptions] load failed', err);
      setSubs(null);
      setError(true);
    }
  }, [db]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setPhase('list');
    reload();
  }, [visible, reload]);

  const openHistory = async (sub: Subscription) => {
    setHistorySub(sub);
    setPhase('history');
    try {
      setCharges(await fetchSubscriptionCharges(db, sub.id));
    } catch {
      setCharges([]);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAmountText('');
    setCurrency('USD');
    setFrequency('monthly');
    setDayText('');
    setIntervalCountText('1');
    setIntervalUnit('month');
  };

  const startCreate = () => {
    resetForm();
    setPhase('form');
  };

  const startEdit = (sub: Subscription) => {
    setEditingId(sub.id);
    setName(sub.name);
    setAmountText(
      sub.currencyScale > 0
        ? `${Math.trunc(sub.amountCents / 10 ** sub.currencyScale)}.${String(sub.amountCents % 10 ** sub.currencyScale).padStart(sub.currencyScale, '0')}`
        : String(sub.amountCents),
    );
    setCurrency(sub.currencyCode);
    setFrequency(sub.frequency);
    setDayText(sub.scheduleDay != null ? String(sub.scheduleDay) : '');
    setIntervalCountText(sub.intervalCount != null ? String(sub.intervalCount) : '1');
    setIntervalUnit((sub.intervalUnit ?? 'month') as 'day' | 'week' | 'month');
    setPhase('form');
  };

  const scheduleDayNumber = (): number | undefined => {
    if (frequency !== 'weekly' && frequency !== 'monthly') {
      return undefined;
    }
    if (!dayText.trim()) {
      return undefined; // el motor aplica el día por defecto (hoy)
    }
    const parsed = Number(dayText);
    const max = frequency === 'weekly' ? 7 : 31;
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) {
      throw new Error('invalid day');
    }
    return parsed;
  };

  const parseAmount = (): number => {
    if (!amountText.trim()) {
      throw new Error('empty amount');
    }
    return parseMinorUnits(amountText, currencyScale(currency));
  };

  const save = async () => {
    try {
      const patch: SubscriptionPatch = {
        name,
        amountCents: parseAmount(),
        currencyCode: currency,
        frequency,
        scheduleDay: scheduleDayNumber(),
        intervalCount: frequency === 'custom' ? Number(intervalCountText) : undefined,
        intervalUnit: frequency === 'custom' ? intervalUnit : undefined,
      };
      if (editingId) {
        await updateSubscription(db, editingId, patch);
      } else {
        await createSubscription(db, {
          name,
          amountCents: patch.amountCents as number,
          currencyCode: currency,
          frequency,
          scheduleDay: patch.scheduleDay,
          intervalCount: patch.intervalCount,
          intervalUnit: patch.intervalUnit,
        });
      }
      resetForm();
      setPhase('list');
      await reload();
      syncSubscriptionReminders(db).catch(err => console.error('[subscriptions] resync failed', err));
    } catch (err) {
      showError(err, 'errors.subscriptionSave');
    }
  };

  const confirmAnd = (message: string, action: () => Promise<void>) => {
    Alert.alert(t('subs.title'), message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('subs.delete'),
        style: 'destructive',
        onPress: () => {
          action()
            .then(async () => {
              setPhase('list');
              await reload();
              syncSubscriptionReminders(db).catch(err => console.error('[subscriptions] resync failed', err));
            })
            .catch(err => showError(err, 'errors.subscriptionDelete'));
        },
      },
    ]);
  };

  const changeStatus = async (sub: Subscription, status: SubscriptionStatus) => {
    try {
      await setSubscriptionStatus(db, sub.id, status);
      await reload();
      syncSubscriptionReminders(db).catch(err => console.error('[subscriptions] resync failed', err));
    } catch (err) {
      showError(err, 'errors.subscriptionSave');
    }
  };

  const charge = async (sub: Subscription) => {
    try {
      await markSubscriptionCharged(db, sub.id);
      await reload();
      syncSubscriptionReminders(db).catch(err => console.error('[subscriptions] resync failed', err));
    } catch (err) {
      showError(err, 'errors.subscriptionSave');
    }
  };

  const createFromRule = async (suggestion: (typeof ruleSuggestions)[number]) => {
    try {
      await createSubscription(db, {
        name: suggestion.name,
        amountCents: suggestion.amountCents,
        currencyCode: suggestion.currency,
        frequency: suggestion.frequency,
        scheduleDay: suggestion.scheduleDay,
        intervalCount: suggestion.intervalCount,
        intervalUnit: suggestion.intervalUnit,
      });
      await reload();
    } catch (err) {
      showError(err, 'errors.subscriptionSave');
    }
  };

  const fmt = (cents: number, code: string) => formatCents(cents, code, intl, currencyScale(code));
  const fmtDate = (ms: number) =>
    new Date(ms).toLocaleDateString(intl, { day: 'numeric', month: 'short', year: 'numeric' });

  const freqLabel = (f: SubscriptionFrequency) =>
    t(`recurring.${f}` as 'recurring.monthly');

  // Totales de suscripciones activas, agrupados por divisa congelada (D-01):
  // solo informativo, nunca recalcula importes persistidos.
  const totalsList = Array.from(
    (subs ?? [])
      .filter(s => s.status === 'active')
      .reduce<Map<string, Subscription[]>>((map, sub) => {
        const group = map.get(sub.currencyCode) ?? [];
        group.push(sub);
        map.set(sub.currencyCode, group);
        return map;
      }, new Map())
      .entries(),
  ).map(([code, group]) => ({
    code,
    monthly: sumSafeCents(group.map(s => monthlyCentsOf(s.amountCents, s.frequency, s.intervalCount, s.intervalUnit))),
    annual: sumSafeCents(group.map(s => annualCentsOf(s.amountCents, s.frequency, s.intervalCount, s.intervalUnit))),
  }));

  const onToggleNotifications = (value: boolean) => {
    useSettings.getState().setNotifySubscriptions(value);
    // El toggle es el opt-in: al activar pide permiso y programa; al apagar cancela.
    syncSubscriptionReminders(db, Date.now(), value).catch(err => console.error('[subscriptions] sync failed', err));
  };

  const onDaysBeforeChanged = (text: string) => {
    const days = Number(text);
    if (Number.isFinite(days)) {
      useSettings.getState().setSubscriptionRemindDaysBefore(days);
      syncSubscriptionReminders(db).catch(err => console.error('[subscriptions] sync failed', err));
    }
  };

  const plain = (cents: number, code: string) => formatPlainCents(cents, intl, currencyScale(code));
  const shortDate = (ms: number) => new Date(ms).toLocaleDateString(intl, { day: 'numeric', month: 'short' });
  const chevron = <MaterialIcon name="chevron_right" color={palette.muted} size={18} />;
  const badge = (sub: Subscription) => (
    <IconBadge name={sub.categoryId ? undefined : 'subscriptions'}>
      {sub.categoryId ? <CategoryIcon id={sub.categoryId} color={palette.ink} size={20} /> : null}
    </IconBadge>
  );
  const link = (label: string, testID: string, onPress: () => void, danger = false) => (
    <Pressable testID={testID} style={styles.action} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      <Text style={[styles.actionText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );

  if (phase === 'form') {
    const needsDay = frequency === 'weekly' || frequency === 'monthly';
    const cancel = () => {
      resetForm();
      setPhase('list');
    };
    return (
      <>
        <SheetScaffold
          isOpen={visible}
          onClose={cancel}
          title={editingId ? p('edit') : t('subs.add')}
          accent={palette.recurring}
          accentSoft={palette.recurringSoft}
          presentation="page"
          pageHeaderMode="close"
          closeTestID="subs-form-close"
          scrollTestID="subs-form-scroll"
          footer={(
            <Footer>
              <Button label={t('common.save')} testID="subs-save" onPress={save} />
              <Button label={t('common.cancel')} kind="text" testID="subs-form-cancel" onPress={cancel} />
            </Footer>
          )}>
          <View style={styles.form}>
            <Field label={t('subs.name')} testID="subs-name" value={name} onChangeText={setName} />
            <Field
              label={t('subs.amount')}
              testID="subs-amount"
              keyboardType="decimal-pad"
              value={amountText}
              onChangeText={setAmountText}
              accessibilityLabel={`${t('subs.amount')} · ${currency}`}
            />
            <View style={styles.group}>
              <Row
                testID="subs-currency"
                title={p('currency')}
                leading={<IconBadge name="attach_money" />}
                trailing={<View style={styles.days}><Text style={styles.meta}>{currency}</Text>{chevron}</View>}
                onPress={() => setCurrencyPickerOpen(true)}
              />
            </View>
            <SectionLabel>{t('subs.frequency')}</SectionLabel>
            <Chips
              testIDPrefix="subs-freq"
              value={frequency}
              options={FREQUENCIES.map(id => ({ id, label: freqLabel(id) }))}
              onChange={next => {
                setFrequency(next);
                if ((next === 'weekly' || next === 'monthly') && !dayText) {
                  setDayText(String(new Date().getDate()));
                }
              }}
            />
            {needsDay ? (
              <Field
                label={frequency === 'weekly' ? t('subs.weekday') : t('subs.day')}
                testID="subs-day"
                keyboardType="number-pad"
                value={dayText}
                onChangeText={setDayText}
              />
            ) : null}
            {frequency === 'custom' ? (
              <>
                <Field
                  label={t('subs.every')}
                  testID="subs-interval-count"
                  keyboardType="number-pad"
                  value={intervalCountText}
                  onChangeText={setIntervalCountText}
                />
                <Chips
                  testIDPrefix="subs-interval"
                  value={intervalUnit}
                  onChange={setIntervalUnit}
                  options={INTERVAL_UNITS.map(id => ({ id, label: t(`period.${id}` as 'period.day') }))}
                />
              </>
            ) : null}
          </View>
        </SheetScaffold>
        <CurrencyPicker
          selected={currency}
          onSelect={code => {
            setCurrency(code);
            setAmountText('');
          }}
          visible={currencyPickerOpen}
          onClose={() => setCurrencyPickerOpen(false)}
        />
      </>
    );
  }

  if (phase === 'history' && historySub) {
    return (
      <SheetScaffold
        isOpen={visible}
        onClose={() => setPhase('list')}
        title={historySub.name}
        accent={palette.recurring}
        accentSoft={palette.recurringSoft}
        presentation="page"
        pageHeaderMode="back"
        closeTestID="subs-history-close"
        scrollTestID="subs-history-scroll">
        <View style={styles.content}>
          <View style={styles.stats}>
            <Stat value={fmt(historySub.amountCents, historySub.currencyCode)} label={freqLabel(historySub.frequency)} />
            <Stat value={historySub.status === 'active' ? shortDate(historySub.nextCharge) : '—'} label={p('nextCharge')} />
          </View>
          <SectionLabel>{t('subs.history')}</SectionLabel>
          {charges.length > 0 ? (
            <View style={styles.group}>
              {charges.map((c, index) => (
                <Row
                  key={c.id}
                  testID={`subs-charge-${c.occurredOn}`}
                  divider={IOS && index > 0}
                  title={fmtDate(c.occurredOn)}
                  trailing={<Text style={styles.amount}>{fmt(c.amountCents, c.currencyCode)}</Text>}
                />
              ))}
            </View>
          ) : <Text style={styles.empty}>{t('subs.historyEmpty')}</Text>}
        </View>
      </SheetScaffold>
    );
  }

  return (
    <SheetScaffold
      isOpen={visible}
      onClose={onClose}
      title={t('subs.title')}
      accent={palette.recurring}
      accentSoft={palette.recurringSoft}
      presentation="page"
      pageHeaderMode="back"
      closeTestID="subs-close"
      scrollTestID="subs-scroll">
      <View style={styles.content}>
        {totalsList.map(group => {
          const equivalent = displayEquivalent(group.monthly, group.code, displayCurrency);
          const age = equivalent ? rateAgeLabel(equivalent.ageMs) : null;
          return (
            <View key={group.code} testID={`subs-totals-${group.code}`}>
              <View style={styles.stats}>
                <Stat value={fmt(group.monthly, group.code)} label={t('subs.totalsMonthly')} />
                <Stat value={fmt(group.annual, group.code)} label={t('subs.totalsAnnual')} />
              </View>
              {equivalent && age ? (
                <Text style={styles.meta}>
                  {`≈ ${fmt(equivalent.cents, equivalent.currency)} · ${t('subs.convertedAt', { value: `${age.value} ${age.unit}` })}`}
                </Text>
              ) : group.code !== displayCurrency ? (
                <Text style={styles.meta}>{t('subs.noRate', { code: group.code })}</Text>
              ) : null}
            </View>
          );
        })}

        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{t('subs.errorLoad')}</Text> : null}
        {(subs ?? []).map(sub => {
          const title = sub.status === 'active' ? sub.name
            : `${sub.name} · ${sub.status === 'paused' ? t('subs.statusPaused') : p('cancelled')}`;
          return (
            <View key={sub.id} style={styles.card} testID={`subs-item-${sub.id}`}>
              <Row
                testID={`subs-open-history-${sub.id}`}
                leading={badge(sub)}
                title={title}
                detail={`${freqLabel(sub.frequency)} · ${t('subs.nextCharge')}: ${sub.status === 'active' ? shortDate(sub.nextCharge) : '—'}`}
                trailing={<Text style={styles.amount}>{plain(sub.amountCents, sub.currencyCode)}</Text>}
                onPress={() => openHistory(sub)}
              />
              <View style={styles.actions}>
                {sub.status === 'active' ? link(t('subs.markCharged'), `subs-charge-${sub.id}`, () => charge(sub)) : null}
                {sub.status === 'active' ? link(t('subs.pause'), `subs-pause-${sub.id}`, () => changeStatus(sub, 'paused')) : null}
                {sub.status === 'paused' ? link(t('subs.resume'), `subs-resume-${sub.id}`, () => changeStatus(sub, 'active')) : null}
                {link(p('edit'), `subs-edit-${sub.id}`, () => startEdit(sub))}
                {sub.status !== 'cancelled' ? link(t('subs.cancelSub'), `subs-cancel-${sub.id}`, () =>
                  confirmAnd(t('subs.cancelConfirm'), async () => {
                    await setSubscriptionStatus(db, sub.id, 'cancelled');
                  })) : null}
                {link(t('subs.delete'), `subs-delete-${sub.id}`, () =>
                  confirmAnd(t('subs.deleteConfirm'), async () => {
                    await deleteSubscription(db, sub.id);
                  }), true)}
              </View>
            </View>
          );
        })}
        {subs !== null && subs.length === 0 && !error ? <Text style={styles.empty}>{t('subs.empty')}</Text> : null}

        {duplicates.length > 0 || ruleSuggestions.length > 0 ? (
          <>
            <SectionLabel>{t('subs.suggestionsTitle')}</SectionLabel>
            <View style={styles.group}>
              {duplicates.map(([a, b]) => (
                <Row key={`dup-${a.id}-${b.id}`} testID={`subs-dup-${a.id}-${b.id}`}
                  leading={badge(a)} title={t('subs.suggestionDuplicate')} detail={`${a.name} ↔ ${b.name}`} />
              ))}
              {ruleSuggestions.map(rule => (
                <Row
                  key={`rule-${rule.id}`}
                  testID={`subs-suggest-${rule.id}`}
                  leading={<IconBadge name="repeat" />}
                  title={t('subs.suggestionFromRule')}
                  detail={`${rule.name} · ${fmt(rule.amountCents, rule.currency)}`}
                  trailing={(
                    <Pressable testID={`subs-create-${rule.id}`} style={styles.link} accessibilityRole="button"
                      accessibilityLabel={t('subs.suggestionCreate')} onPress={() => createFromRule(rule)}>
                      <Text style={styles.linkText}>{p('create')}</Text>
                    </Pressable>
                  )}
                />
              ))}
            </View>
          </>
        ) : null}

        <SectionLabel>{p('reminders')}</SectionLabel>
        <View style={styles.group}>
          <View style={styles.reminder}>
            <View style={styles.reminderCopy}>
              <Text style={styles.reminderTitle}>{t('subs.notifToggle')}</Text>
              <View style={styles.days}>
                <TextInput
                  testID="subs-days-before"
                  style={styles.daysInput}
                  keyboardType="number-pad"
                  defaultValue={String(remindDaysBefore)}
                  onEndEditing={event => onDaysBeforeChanged(event.nativeEvent.text)}
                  accessibilityLabel={t('subs.notifDaysBefore')}
                />
                <Text style={styles.meta}>{p(remindDaysBefore === 1 ? 'dayBefore' : 'daysBefore')}</Text>
              </View>
            </View>
            <Toggle testID="subs-notify-toggle" value={notifySubscriptions} onValueChange={onToggleNotifications} />
          </View>
        </View>

        <Button label={t('subs.add')} testID="subs-add" onPress={startCreate} style={styles.add} />
      </View>
    </SheetScaffold>
  );
}
