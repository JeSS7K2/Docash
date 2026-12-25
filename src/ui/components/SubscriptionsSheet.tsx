import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { Text } from '@gluestack-ui/themed';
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
import { usePalette, useThemedStyles } from '../../theme';
import { syncSubscriptionReminders } from '../../notifications/subscriptions';
import SheetScaffold from './SheetScaffold';
import Toggle from './Toggle';
import CurrencyPicker from './CurrencyPicker';
import { makeSheetUi } from './sheetUi.styles';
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
  const ui = useThemedStyles(makeSheetUi);
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl } = useTranslation();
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

  const statusLabel = (status: SubscriptionStatus) =>
    status === 'active' ? t('subs.statusActive') : status === 'paused' ? t('subs.statusPaused') : t('subs.statusCancelled');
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

  if (phase === 'form') {
    const needsDay = frequency === 'weekly' || frequency === 'monthly';
    return (
      <SheetScaffold
        isOpen={visible}
        onClose={onClose}
        title={editingId ? t('subs.title') : t('subs.add')}
        accent={palette.recurring}
        accentSoft={palette.recurringSoft}
        closeTestID="subs-form-close"
        scrollTestID="subs-form-scroll">
        <View style={styles.formBody}>
          <Text style={ui.section}>{t('subs.name')}</Text>
          <TextInput
            testID="subs-name"
            style={ui.input}
            value={name}
            onChangeText={setName}
            accessibilityLabel={t('subs.name')}
          />
          <Text style={ui.section}>{t('subs.amount')}</Text>
          <TextInput
            testID="subs-amount"
            style={ui.input}
            keyboardType="decimal-pad"
            value={amountText}
            onChangeText={setAmountText}
            accessibilityLabel={`${t('subs.amount')} · ${currency}`}
          />
          <Text style={ui.section}>{t('subs.frequency')}</Text>
          <View style={styles.rowChips}>
            {FREQUENCIES.map(f => (
              <Pressable
                key={f}
                testID={`subs-freq-${f}`}
                style={[ui.chip, frequency === f && ui.chipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: frequency === f }}
                accessibilityLabel={freqLabel(f)}
                onPress={() => {
                  setFrequency(f);
                  if ((f === 'weekly' || f === 'monthly') && !dayText) {
                    setDayText(String(new Date().getDate()));
                  }
                }}>
                <Text style={[ui.chipText, frequency === f && ui.chipTextActive]}>{freqLabel(f)}</Text>
              </Pressable>
            ))}
          </View>
          {needsDay ? (
            <>
              <Text style={ui.section}>{frequency === 'weekly' ? t('subs.weekday') : t('subs.day')}</Text>
              <TextInput
                testID="subs-day"
                style={ui.input}
                keyboardType="number-pad"
                value={dayText}
                onChangeText={setDayText}
                accessibilityLabel={frequency === 'weekly' ? t('subs.weekday') : t('subs.day')}
              />
            </>
          ) : null}
          {frequency === 'custom' ? (
            <>
              <Text style={ui.section}>{t('subs.every')}</Text>
              <TextInput
                testID="subs-interval-count"
                style={ui.input}
                keyboardType="number-pad"
                value={intervalCountText}
                onChangeText={setIntervalCountText}
                accessibilityLabel={t('subs.every')}
              />
              <View style={styles.rowChips}>
                {INTERVAL_UNITS.map(unit => (
                  <Pressable
                    key={unit}
                    testID={`subs-interval-${unit}`}
                    style={[ui.chip, intervalUnit === unit && ui.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: intervalUnit === unit }}
                    onPress={() => setIntervalUnit(unit)}>
                    <Text style={[ui.chipText, intervalUnit === unit && ui.chipTextActive]}>{unit}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          <Pressable
            testID="subs-currency"
            style={ui.chip}
            accessibilityRole="button"
            accessibilityLabel={`${t('subs.amount')}: ${currency}`}
            onPress={() => setCurrencyPickerOpen(true)}>
            <Text style={ui.chipText}>{currency}</Text>
          </Pressable>
          <CurrencyPicker
            selected={currency}
            onSelect={code => {
              setCurrency(code);
              setAmountText('');
            }}
            visible={currencyPickerOpen}
            onClose={() => setCurrencyPickerOpen(false)}
          />
          <Pressable testID="subs-save" style={ui.actionButton} accessibilityRole="button" onPress={save}>
            <Text style={ui.actionButtonText}>{t('common.save')}</Text>
          </Pressable>
          <Pressable
            testID="subs-form-cancel"
            style={ui.actionButton}
            accessibilityRole="button"
            onPress={() => {
              resetForm();
              setPhase('list');
            }}>
            <Text style={ui.actionButtonText}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
      </SheetScaffold>
    );
  }

  if (phase === 'history' && historySub) {
    return (
      <SheetScaffold
        isOpen={visible}
        onClose={onClose}
        title={historySub.name}
        accent={palette.recurring}
        accentSoft={palette.recurringSoft}
        closeTestID="subs-history-close"
        scrollTestID="subs-history-scroll">
        <Text style={styles.section}>{t('subs.history')}</Text>
        {charges.map(c => (
          <View key={c.id} style={styles.historyRow} testID={`subs-charge-${c.occurredOn}`}>
            <Text style={styles.historyDate}>{fmtDate(c.occurredOn)}</Text>
            <Text style={styles.amount}>{fmt(c.amountCents, c.currencyCode)}</Text>
          </View>
        ))}
        {charges.length === 0 ? <Text style={styles.empty}>{t('subs.historyEmpty')}</Text> : null}
        <Pressable
          testID="subs-history-back"
          style={[ui.actionButton, styles.addButton]}
          accessibilityRole="button"
          onPress={() => setPhase('list')}>
          <Text style={ui.actionButtonText}>{t('common.back')}</Text>
        </Pressable>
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
      scrollTestID="subs-scroll"
      fixedContent={
        <Pressable
          testID="subs-add"
          style={[ui.actionButton, styles.addButton]}
          accessibilityRole="button"
          accessibilityLabel={t('subs.add')}
          onPress={startCreate}>
          <Text style={ui.actionButtonText}>{t('subs.add')}</Text>
        </Pressable>
      }>
      <Text style={styles.section}>{t('subs.totalsMonthly')}</Text>
      {totalsList.map(group => {
        const equivalent = displayEquivalent(group.monthly, group.code, displayCurrency);
        const age = equivalent ? rateAgeLabel(equivalent.ageMs) : null;
        return (
          <View key={group.code} style={styles.totals} testID={`subs-totals-${group.code}`}>
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>{t('subs.totalsMonthly')}</Text>
              <Text style={styles.totalsValue}>{fmt(group.monthly, group.code)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={styles.totalsLabel}>{t('subs.totalsAnnual')}</Text>
              <Text style={styles.totalsValue}>{fmt(group.annual, group.code)}</Text>
            </View>
            {equivalent && age ? (
              <Text style={styles.totalsMeta} accessibilityLabel={t('subs.convertedAt', { value: `${age.value} ${age.unit}` })}>
                {`≈ ${fmt(equivalent.cents, equivalent.currency)} · ${t('subs.convertedAt', { value: `${age.value} ${age.unit}` })}`}
              </Text>
            ) : group.code !== displayCurrency ? (
              <Text style={styles.totalsMeta}>{t('subs.noRate', { code: group.code })}</Text>
            ) : null}
          </View>
        );
      })}

      <Text style={styles.section}>{t('subs.notifTitle')}</Text>
      <View style={[ui.toggleRow, styles.paddedRow]}>
        <Text style={ui.toggleLabel}>{t('subs.notifToggle')}</Text>
        <Toggle testID="subs-notify-toggle" value={notifySubscriptions} onValueChange={onToggleNotifications} />
      </View>
      <View style={[ui.toggleRow, styles.paddedRow]}>
        <Text style={ui.toggleLabel}>{t('subs.notifDaysBefore')}</Text>
        <TextInput
          testID="subs-days-before"
          style={[ui.input, styles.daysInput]}
          keyboardType="number-pad"
          defaultValue={String(remindDaysBefore)}
          onEndEditing={event => onDaysBeforeChanged(event.nativeEvent.text)}
          accessibilityLabel={t('subs.notifDaysBefore')}
        />
      </View>

      <Text style={styles.section}>{t('subs.title')}</Text>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{t('subs.errorLoad')}</Text> : null}
      {(subs ?? []).map(sub => (
        <View key={sub.id} style={styles.subRow} testID={`subs-item-${sub.id}`}>
          <View style={styles.subTop}>
            <Pressable
              onPress={() => openHistory(sub)}
              accessibilityRole="button"
              accessibilityLabel={`${sub.name}: ${t('subs.history')}`}
              style={styles.subName}
              testID={`subs-open-history-${sub.id}`}>
              <Text style={styles.subName} numberOfLines={1}>{sub.name}</Text>
            </Pressable>
            {sub.status !== 'active' ? (
              <Text style={[styles.badge, sub.status === 'cancelled' && styles.badgeCancelled]}>{statusLabel(sub.status)}</Text>
            ) : null}
            <Text style={styles.amount}>{fmt(sub.amountCents, sub.currencyCode)}</Text>
          </View>
          <Text style={styles.subMeta}>
            {`${freqLabel(sub.frequency)} · ${t('subs.nextCharge')}: ${fmtDate(sub.nextCharge)}`}
          </Text>
          <View style={styles.actions}>
            {sub.status !== 'cancelled' ? (
              <Pressable
                testID={`subs-charge-${sub.id}`}
                style={styles.miniButton}
                accessibilityRole="button"
                accessibilityLabel={t('subs.markCharged')}
                onPress={() => charge(sub)}>
                <Text style={styles.miniButtonText}>{t('subs.markCharged')}</Text>
              </Pressable>
            ) : null}
            {sub.status === 'active' ? (
              <Pressable
                testID={`subs-pause-${sub.id}`}
                style={styles.miniButton}
                accessibilityRole="button"
                onPress={() => changeStatus(sub, 'paused')}>
                <Text style={styles.miniButtonText}>{t('subs.pause')}</Text>
              </Pressable>
            ) : sub.status === 'paused' ? (
              <Pressable
                testID={`subs-resume-${sub.id}`}
                style={styles.miniButton}
                accessibilityRole="button"
                onPress={() => changeStatus(sub, 'active')}>
                <Text style={styles.miniButtonText}>{t('subs.resume')}</Text>
              </Pressable>
            ) : null}
            {sub.status !== 'cancelled' ? (
              <Pressable
                testID={`subs-cancel-${sub.id}`}
                style={styles.miniButton}
                accessibilityRole="button"
                onPress={() => confirmAnd(t('subs.cancelConfirm'), async () => {
                  await setSubscriptionStatus(db, sub.id, 'cancelled');
                })}>
                <Text style={styles.miniButtonText}>{t('subs.cancelSub')}</Text>
              </Pressable>
            ) : null}
            <Pressable
              testID={`subs-edit-${sub.id}`}
              style={styles.miniButton}
              accessibilityRole="button"
              onPress={() => startEdit(sub)}>
              <Text style={styles.miniButtonText}>{t('common.save')}</Text>
            </Pressable>
            <Pressable
              testID={`subs-delete-${sub.id}`}
              style={styles.miniButton}
              accessibilityRole="button"
              onPress={() => confirmAnd(t('subs.deleteConfirm'), async () => {
                await deleteSubscription(db, sub.id);
              })}>
              <Text style={[styles.miniButtonText, styles.miniButtonDanger]}>{t('subs.delete')}</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {(subs ?? []).length === 0 && !error ? <Text style={styles.empty}>{t('subs.empty')}</Text> : null}

      {duplicates.length > 0 || ruleSuggestions.length > 0 ? (
        <Text style={styles.section}>{t('subs.suggestionsTitle')}</Text>
      ) : null}
      {duplicates.map(([a, b]) => (
        <View key={`dup-${a.id}-${b.id}`} style={styles.suggestion} testID={`subs-dup-${a.id}-${b.id}`}>
          <View style={styles.suggestionText}>
            <Text style={styles.suggestionText}>{t('subs.suggestionDuplicate')}</Text>
            <Text style={styles.suggestionMeta}>{`${a.name} ↔ ${b.name}`}</Text>
          </View>
        </View>
      ))}
      {ruleSuggestions.map(rule => (
        <View key={`rule-${rule.id}`} style={styles.suggestion} testID={`subs-suggest-${rule.id}`}>
          <View style={styles.suggestionText}>
            <Text style={styles.suggestionText}>{t('subs.suggestionFromRule')}</Text>
            <Text style={styles.suggestionMeta}>{`${rule.name} · ${fmt(rule.amountCents, rule.currency)}`}</Text>
          </View>
          <Pressable
            testID={`subs-create-${rule.id}`}
            style={styles.miniButton}
            accessibilityRole="button"
            accessibilityLabel={t('subs.suggestionCreate')}
            onPress={() => createFromRule(rule)}>
            <Text style={styles.miniButtonText}>{t('subs.suggestionCreate')}</Text>
          </Pressable>
        </View>
      ))}
    </SheetScaffold>
  );
}
