import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { randomId } from '@nozbe/watermelondb/utils/common';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type Transaction from '../../db/models/Transaction';
import type TransferRecord from '../../db/models/TransferRecord';
import { createTransfer, deleteTransfer, updateTransfer, type TransferFxInput } from '../../db/transfers';
import { convertCents, parseMinorUnits, parseRateString, rateToString, type RationalRate } from '../../utils/fx';
import { BASE_CURRENCY, formatCents } from '../../utils/currency';
import { getRateForPair, inspectRate, saveManualRate, type RateRecord } from '../../services/fxRates';
import { useTranslation } from '../../i18n';
import { intlLocale } from '../../i18n';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { useToast } from '../Toast';
import { entryT } from '../../i18n/screens/entry';
import { MaterialIcon } from '../icons';
import { Body, Button, Field, SectionLabel } from './kit';
import { consumeTransferForm } from './TransfersSheet.intent';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './TransfersSheet.styles';
import { findRecord } from '../../db/records';
import { commitTransfer, prepareTransferConfirmation } from '../../assistant/commitTransfer';

type Item = {
  id: string;
  from: string;
  to: string;
  fromCurrency: string;
  toCurrency: string;
  amount: number;
  toAmount: number;
  fee: number;
  note: string;
  occurredOn: number;
  rateNum: number | null;
  rateDen: number | null;
  rateAt: number | null;
  rateMethod: string | null;
};

const localeOf = (locale: string): string => (locale === 'es' ? 'es-ES' : 'en-US');
const fallbackScale = (currency: string): number => (currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2);
const scaleOf = (account: Account): number => account.currencyScale ?? fallbackScale(account.currency);

function safeParseRate(text: string): RationalRate | null {
  try {
    return parseRateString(text);
  } catch {
    return null;
  }
}

function safeInspectRate(from: string, to: string): ReturnType<typeof inspectRate> {
  try {
    return inspectRate(from, to);
  } catch {
    return null;
  }
}

function safeConvert(cents: number, rate: RationalRate, fromScale: number, toScale: number): number | null {
  try {
    return convertCents(cents, rate, fromScale, toScale);
  } catch {
    return null;
  }
}

export default function TransfersSheet({ db, visible, onClose, presentation = 'page', assisted = false, scope = 'local-assistant' }: { db: Database; visible: boolean; onClose: () => void; presentation?: 'page' | 'sheet'; assisted?: boolean; scope?: string }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const { showError, showToast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('0');
  const [note, setNote] = useState('');
  const [occurredOn, setOccurredOn] = useState(Date.now());
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fxRateText, setFxRateText] = useState('');
  const [fxRateTouched, setFxRateTouched] = useState(false);
  const [iosDateOpen, setIosDateOpen] = useState(false);
  const pending = useRef(false);
  const idempotencyKey = useRef(randomId());
  const activeReview = useRef<object | null>(null);
  // Dos pantallas: el historial y el formulario. La revisión asistida va al formulario.
  const [formOpen, setFormOpen] = useState(assisted);
  useEffect(() => {
    if (visible) {
      setFormOpen(consumeTransferForm() || assisted);
    }
  }, [visible, assisted]);
  useEffect(() => () => { activeReview.current = null; }, [scope, visible]);

  const load = useCallback(async () => {
    const [allAccounts, records] = await Promise.all([
      db.get<Account>('accounts').query().fetch(),
      db.get<TransferRecord>('transfers').query().fetch(),
    ]);
    const active = allAccounts.filter(a => !a.isArchived);
    setAccounts(active);
    const next = await Promise.all(records.map(async r => {
      const from = allAccounts.find(a => a.id === r.fromAccountId);
      const to = allAccounts.find(a => a.id === r.toAccountId);
      const [fromLeg, toLeg] = await Promise.all([
        findRecord<Transaction>(db, 'transactions', r.fromTxId).catch(() => null),
        findRecord<Transaction>(db, 'transactions', r.toTxId).catch(() => null),
      ]);
      if (!from || !to || !fromLeg || !toLeg) { return null; }
      return {
        id: r.id,
        from: from.name,
        to: to.name,
        fromCurrency: from.currency,
        toCurrency: to.currency,
        amount: r.amountCents,
        toAmount: toLeg.amountCents,
        fee: r.feeCents,
        note: fromLeg.note,
        occurredOn: fromLeg.occurredOn,
        rateNum: r.rateNum ?? null,
        rateDen: r.rateDen ?? null,
        rateAt: r.rateAt ?? null,
        rateMethod: r.rateMethod ?? null,
      };
    }));
    setItems(next.filter((x): x is Item => x !== null).sort((a, b) => b.occurredOn - a.occurredOn));
    if (!editing) {
      setFromId(current => (active.some(a => a.id === current) ? current : active[0]?.id ?? ''));
      setToId(current => (active.some(a => a.id === current && a.id !== fromId) ? current : active.find(a => a.id !== fromId)?.id ?? ''));
    }
    setLoaded(true);
  }, [db, editing, fromId]);

  const clear = () => {
    setEditing(null);
    setAmount('');
    setFee('0');
    setNote('');
    setOccurredOn(Date.now());
    setFxRateText('');
    setFxRateTouched(false);
    idempotencyKey.current = randomId();
  };

  useEffect(() => {
    if (visible) {
      load().catch(e => showError(e, 'errors.transferLoad'));
    } else {
      setLoaded(false);
    }
  }, [visible, load, showError]);

  const source = accounts.find(a => a.id === fromId);
  const target = accounts.find(a => a.id === toId);
  const fromCurrency = source?.currency;
  const toCurrency = target?.currency;
  const isFx = Boolean(source && target && source.currency !== target.currency);
  const fromScale = source ? scaleOf(source) : 2;
  const toScale = target ? scaleOf(target) : 2;

  // Tasa del par: cacheada del servicio offline; se precarga al cambiar el
  // par. En edición no se toca: el pareo congelado manda (D-06).
  useEffect(() => {
    if (editing || !fromCurrency || !toCurrency || fromCurrency === toCurrency) {
      return;
    }
    const inspected = safeInspectRate(fromCurrency, toCurrency);
    setFxRateText(inspected ? rateToString(inspected.record.rate) : '');
    setFxRateTouched(false);
  }, [editing, fromCurrency, toCurrency]);

  const typedRate = fxRateTouched ? safeParseRate(fxRateText.trim()) : null;
  const editingItem = editing ? items.find(item => item.id === editing) ?? null : null;
  const previewRate: RationalRate | null = typedRate
    ?? (isFx && editingItem && editingItem.rateNum != null && editingItem.rateDen != null
      ? { num: editingItem.rateNum, den: editingItem.rateDen }
      : fromCurrency && toCurrency ? safeInspectRate(fromCurrency, toCurrency)?.record.rate ?? null : null);
  const previewAmount = (() => {
    try {
      return parseMinorUnits(amount || '0', fromScale);
    } catch {
      return null;
    }
  })();
  const convertedPreview = isFx && previewRate && previewAmount != null
    ? safeConvert(previewAmount, previewRate, fromScale, toScale)
    : previewAmount;

  let fxMetaLabel = '';
  if (isFx) {
    if (typedRate) {
      fxMetaLabel = t('fx.method.manual');
    } else if (editingItem && editingItem.rateMethod) {
      const methodKey: 'fx.method.manual' | 'fx.method.provider' = editingItem.rateMethod === 'provider' ? 'fx.method.provider' : 'fx.method.manual';
      fxMetaLabel = `${t(methodKey)}${editingItem.rateAt ? ` · ${t('fx.rateFresh', { date: new Date(editingItem.rateAt).toLocaleDateString(localeOf(locale)) })}` : ''}`;
    } else if (fromCurrency && toCurrency) {
      const inspected = safeInspectRate(fromCurrency, toCurrency);
      if (inspected) {
        const methodKey: 'fx.method.manual' | 'fx.method.provider' = inspected.record.method === 'provider' ? 'fx.method.provider' : 'fx.method.manual';
        const dateKey: 'fx.rateFresh' | 'fx.rateStale' = inspected.fresh ? 'fx.rateFresh' : 'fx.rateStale';
        fxMetaLabel = `${t(methodKey)} · ${t(dateKey, { date: new Date(inspected.record.fetchedAt).toLocaleDateString(localeOf(locale)) })}`;
      }
    }
  }

  const writeTransfer = async (
    fromAccount: Account,
    toAccount: Account,
    amountCents: number,
    feeCents: number,
    rate: RationalRate,
    rateRecord: RateRecord,
    fxInput: TransferFxInput | null,
  ) => {
    const converted = isFx ? safeConvert(amountCents, rate, fromScale, toScale) : amountCents;
    if (converted == null) {
      showToast(t('fx.rateRequired'));
      return;
    }
    const confirmNeeded = Boolean(editing && (fxInput || amountCents !== (editingItem?.amount ?? amountCents) || feeCents !== (editingItem?.fee ?? feeCents)));
    Alert.alert(
      t('transfer.fxConfirmTitle'),
      t('transfer.fxConfirmBody', {
        before: formatCents(amountCents, fromAccount.currency, intlLocale(locale)),
        after: formatCents(converted, toAccount.currency, intlLocale(locale)),
        rate: rateToString(rate),
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: editing ? t('common.save') : t('transfer.create'),
          onPress: async () => {
            try {
              if (editing) {
                await updateTransfer(db, editing, {
                  amountCents,
                  feeCents,
                  note,
                  occurredOn,
                  ...(fxInput ? { fx: fxInput, confirmMonetaryChange: true } : confirmNeeded ? { confirmMonetaryChange: true } : {}),
                });
              } else {
                await createTransfer(db, {
                  fromAccountId: fromAccount.id,
                  toAccountId: toAccount.id,
                  amountCents,
                  feeCents,
                  note,
                  occurredOn,
                  idempotencyKey: idempotencyKey.current,
                  ...(fxInput ? { fx: fxInput } : {}),
                });
              }
              finish();
              await load();
            } catch (e) {
              showError(e, 'errors.transferSave');
            }
          },
        },
      ],
    );
  };

  /** Guardada: se vuelve al historial con el formulario limpio. */
  function finish() {
    clear();
    setFormOpen(false);
  }

  const save = async () => {
    if (pending.current || !loaded) { return; }
    pending.current = true;
    setBusy(true);
    try {
      const selectedSource = accounts.find(a => a.id === fromId);
      const selectedTarget = accounts.find(a => a.id === toId);
      if (!selectedSource || !selectedTarget || selectedSource.id === selectedTarget.id) {
        throw new Error(t('transfer.validation'));
      }
      // Importes en la escala de la divisa de ORIGEN (D-02): se rechazan
      // decimales sobrantes en lugar de redondear.
      const amountCents = parseMinorUnits(amount, fromScale);
      const feeCents = fee.trim() ? parseMinorUnits(fee, fromScale) : 0;
      if (assisted) {
        if (editing || selectedSource.currency !== selectedTarget.currency) throw new Error(t('assistant.transferSameCurrency'));
        const proposal = { version: 1 as const, kind: 'transfer' as const, fromAccountId: selectedSource.id, toAccountId: selectedTarget.id, amountCents, feeCents, note: note.trim(), occurredOn };
        const confirmation = prepareTransferConfirmation(proposal, scope);
        if (!confirmation) throw new Error(t('transfer.validation'));
        const review = {};
        activeReview.current = review;
        const executionId = idempotencyKey.current;
        Alert.alert(t('assistant.transferReview'), `${selectedSource.name} · ${formatCents(amountCents, selectedSource.currency, intlLocale(locale))}\n${selectedTarget.name} · ${formatCents(amountCents, selectedTarget.currency, intlLocale(locale))}\n${t('transfer.fee')}: ${formatCents(feeCents, selectedSource.currency, intlLocale(locale))}`, [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('assistant.transferConfirm'), onPress: () => {
            if (activeReview.current !== review) return;
            activeReview.current = null;
            commitTransfer(db, proposal, scope, confirmation, executionId).then(result => {
              if (!result.ok) { showError(new Error(result.reason), 'errors.transferSave'); return; }
              clear(); onClose();
            }).catch(error => showError(error, 'errors.transferSave'));
          } },
        ]);
        return;
      }
      if (!isFx) {
        if (editing) {
          await updateTransfer(db, editing, { amountCents, feeCents, note, occurredOn });
        } else {
          await createTransfer(db, {
            fromAccountId: selectedSource.id,
            toAccountId: selectedTarget.id,
            amountCents,
            feeCents,
            note,
            occurredOn,
            idempotencyKey: idempotencyKey.current,
          });
        }
        finish();
        await load();
        return;
      }
      // Transferencia entre divisas (D-06): la tasa manual manda; si no, la
      // cacheada del servicio offline; una tasa stale exige confirmación
      // explícita y el pareo siempre se confirma antes de congelar.
      const resolveRate = async (onResolved: (rate: RationalRate, record: RateRecord) => Promise<void>) => {
        const typed = fxRateTouched ? fxRateText.trim() : '';
        if (typed) {
          const rate = parseRateString(typed);
          const record = saveManualRate(selectedSource.currency, selectedTarget.currency, rate);
          await onResolved(rate, record);
          return;
        }
        let resolved: ReturnType<typeof getRateForPair> | undefined;
        try {
          resolved = getRateForPair(selectedSource.currency, selectedTarget.currency);
        } catch {
          resolved = undefined; // stale
        }
        if (resolved) {
          await onResolved(resolved.record.rate, resolved.record);
          return;
        }
        const inspected = safeInspectRate(selectedSource.currency, selectedTarget.currency);
        if (!inspected) {
          showToast(t('fx.rateRequired'));
          return;
        }
        Alert.alert(
          t('fx.staleTitle'),
          t('fx.staleBody', { date: new Date(inspected.record.fetchedAt).toLocaleDateString(localeOf(locale)) }),
          [
            { text: t('common.cancel'), style: 'cancel' },
            {
              text: t('fx.useAnyway'),
              onPress: () => {
                const stale = getRateForPair(selectedSource.currency, selectedTarget.currency, { confirmStale: true });
                if (stale) {
                  const useStale = getRateForPair(selectedSource.currency, selectedTarget.currency, { confirmStale: true });
                  if (useStale) {
                    onResolved(useStale.record.rate, useStale.record).catch(error => showError(error, 'errors.transferSave'));
                  }
                }
              },
            },
          ],
        );
      };
      const editingRecord = editing ? await findRecord<TransferRecord>(db, 'transfers', editing) : null;
      await resolveRate(async (rate, rateRecord) => {
        if (editing && editingRecord && !fxRateTouched && editingRecord.rateNum != null && editingRecord.rateDen != null) {
          // Tasa congelada del pareo: se reutiliza tal cual (D-06).
          await writeTransfer(selectedSource, selectedTarget, amountCents, feeCents, { num: editingRecord.rateNum, den: editingRecord.rateDen }, { ...rateRecord, fetchedAt: editingRecord.rateAt ?? 0, method: (editingRecord.rateMethod ?? 'manual') as RateRecord['method'] }, null);
          return;
        }
        await writeTransfer(selectedSource, selectedTarget, amountCents, feeCents, rate, rateRecord, { rateNum: rate.num, rateDen: rate.den, rateAt: rateRecord.fetchedAt, rateMethod: rateRecord.method });
      });
    } catch (e) {
      showError(e, 'errors.transferSave');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const edit = async (item: Item) => {
    const record = await findRecord<TransferRecord>(db, 'transfers', item.id).catch(() => null);
    setFromId(record?.fromAccountId ?? '');
    setToId(record?.toAccountId ?? '');
    const editScale = scaleFromCode(item.fromCurrency);
    setAmount((item.amount / 10 ** editScale).toFixed(editScale));
    setFee((item.fee / 10 ** editScale).toFixed(editScale));
    setNote(item.note);
    setEditing(item.id);
    setOccurredOn(item.occurredOn);
    if (item.rateNum != null && item.rateDen != null) {
      setFxRateText(rateToString({ num: item.rateNum, den: item.rateDen }));
      setFxRateTouched(false);
    }
    setFormOpen(true);
  };

  const remove = (id: string) => Alert.alert(t('transfer.deleteTitle'), t('transfer.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('transfer.delete'), style: 'destructive', onPress: async () => {
      if (pending.current) { return; }
      pending.current = true;
      setBusy(true);
      try {
        await deleteTransfer(db, id);
        if (editing === id) { clear(); }
        await load();
      } catch (e) {
        showError(e, 'errors.transferDelete');
      } finally {
        pending.current = false;
        setBusy(false);
      }
    } },
  ]);

  const close = () => { clear(); onClose(); };
  const back = () => {
    if (assisted) {
      close();
      return;
    }
    clear();
    setFormOpen(false);
  };
  const loc = intlLocale(locale);
  const chips = (testIDPrefix: string, list: Account[], selectedId: string, choose: (id: string) => void) => (
    <View style={styles.chips}>
      {list.map(a => (
        <Pressable
          key={a.id}
          testID={`${testIDPrefix}-${a.name}`}
          accessibilityRole="button"
          accessibilityLabel={`${a.name} · ${a.currency}`}
          accessibilityState={{ selected: selectedId === a.id }}
          hitSlop={4}
          style={[styles.chip, selectedId === a.id && styles.chipSelected]}
          onPress={() => choose(a.id)}>
          <Text style={styles.chipText}>{a.currency === BASE_CURRENCY ? a.name : `${a.name} ${a.currency}`}</Text>
        </Pressable>
      ))}
    </View>
  );
  const pickDate = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: new Date(occurredOn), mode: 'date', onChange: (_event, date) => date && setOccurredOn(new Date(date.getFullYear(), date.getMonth(), date.getDate(), new Date(occurredOn).getHours(), new Date(occurredOn).getMinutes()).getTime()) });
    } else {
      setIosDateOpen(true);
    }
  };
  const dateLabel = new Date(occurredOn).toDateString() === new Date().toDateString()
    ? t('entry.today')
    : new Date(occurredOn).toLocaleDateString(localeOf(locale));

  const form = (
    <Body style={styles.form}>
      <SectionLabel>{t('transfer.from')}</SectionLabel>
      {chips('transfer-from', accounts, fromId, id => {
        setFromId(id);
        if (!accounts.some(x => x.id === toId && x.id !== id)) { setToId(accounts.find(x => x.id !== id)?.id ?? ''); }
      })}
      <SectionLabel>{t('transfer.to')}</SectionLabel>
      {chips('transfer-to', accounts.filter(a => a.id !== fromId), toId, setToId)}
      <Field testID="transfer-amount" label={t('transfer.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Field testID="transfer-fee" label={t('transfer.fee')} value={fee} onChangeText={setFee} keyboardType="decimal-pad" />
      {isFx ? <>
        <Field testID="transfer-rate" label={t('fx.rateLabel', { from: fromCurrency ?? '' })} value={fxRateText} onChangeText={value => { setFxRateText(value); setFxRateTouched(true); }} keyboardType="decimal-pad" />
        {fxMetaLabel ? <Text style={styles.summary}>{fxMetaLabel}</Text> : null}
      </> : null}
      <View style={styles.dateCard}>
        <Pressable testID="transfer-date" accessibilityRole="button" accessibilityLabel={`${t('transfer.date')}: ${dateLabel}`} style={styles.row} onPress={pickDate}>
          <View style={styles.leading}><MaterialIcon name="calendar_today" color={palette.ink} size={20} /></View>
          <Text style={[styles.rowTitle, styles.copy]}>{t('transfer.date')}</Text>
          <Text style={styles.value}>{dateLabel}</Text>
          <MaterialIcon name="chevron_right" color={palette.muted} size={18} />
        </Pressable>
      </View>
      {Platform.OS !== 'android' && iosDateOpen ? <DateTimePicker value={new Date(occurredOn)} mode="date" onChange={(_event, date) => {
        if (date) {
          setOccurredOn(new Date(date.getFullYear(), date.getMonth(), date.getDate(), new Date(occurredOn).getHours(), new Date(occurredOn).getMinutes()).getTime());
        }
        setIosDateOpen(false);
      }} /> : null}
      <Field testID="transfer-note" label={entryT(locale, 'noteLabel')} value={note} onChangeText={setNote} maxLength={280} />
      {convertedPreview != null && convertedPreview > 0 && fromCurrency ? <Text style={styles.received}>{t('transfer.received', { amount: formatCents(convertedPreview, (isFx ? toCurrency : fromCurrency) ?? fromCurrency, loc) })}</Text> : null}
      <Button testID="transfer-save" disabled={busy || !loaded} label={assisted ? t('assistant.transferReview') : editing ? t('common.save') : t('transfer.create')} onPress={save} />
      {editing ? <Button kind="text" label={t('common.cancel')} onPress={back} /> : null}
    </Body>
  );

  const history = (
    <Body>
      <Button testID="transfer-new" label={t('transfer.create')} onPress={() => { clear(); setFormOpen(true); }} />
      <SectionLabel>{t('transfer.history')}</SectionLabel>
      {!items.length ? <Text style={styles.empty}>{t('transfer.empty')}</Text> : (
        <View style={styles.list}>
          {items.map((item, index) => {
            const fx = item.fromCurrency !== item.toCurrency;
            const heading = `${item.from} → ${item.to} · ${formatCents(item.amount, item.fromCurrency, loc)}${fx ? ` → ${formatCents(item.toAmount, item.toCurrency, loc)}` : ''}`;
            const detail = [
              new Date(item.occurredOn).toLocaleDateString(localeOf(locale)),
              fx && item.rateNum && item.rateDen ? t('transfer.rate', { rate: rateToString({ num: item.rateNum, den: item.rateDen }) }) : '',
              item.fee ? t('transfer.feeWithAmount', { amount: formatCents(item.fee, item.fromCurrency, loc) }) : '',
              item.note,
            ].filter(Boolean).join(' · ');
            return (
              <View key={item.id} testID={`transfer-row-${item.id}`} style={[styles.historyRow, IOS && index > 0 && styles.divider]}>
                <Pressable testID={`transfer-edit-${item.id}`} accessibilityRole="button" accessibilityLabel={`${t('transfer.edit')}: ${heading}`} style={styles.rowMain} onPress={() => { edit(item).catch(error => showError(error, 'errors.transferLoad')); }}>
                  <View style={styles.leading}><MaterialIcon name="sync_alt" color={palette.ink} size={20} /></View>
                  <View style={styles.copy}>
                    <Text style={styles.rowTitle}>{heading}</Text>
                    <Text style={styles.rowMeta}>{detail}</Text>
                  </View>
                </Pressable>
                <Pressable testID={`transfer-delete-${item.id}`} accessibilityRole="button" accessibilityLabel={t('transfer.delete')} style={styles.trash} onPress={() => remove(item.id)}>
                  <MaterialIcon name="delete" color={palette.muted} size={20} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
      {items.length ? <Text style={styles.hint}>{entryT(locale, 'deleteBothHint')}</Text> : null}
    </Body>
  );

  return <SheetScaffold isOpen={visible} onClose={formOpen ? back : close} title={formOpen ? entryT(locale, 'transferTitle') : t('transfer.title')} accent={palette.transfer} accentSoft={palette.faint} presentation={presentation} pageHeaderMode={formOpen ? 'close' : 'back'} closeTestID="transfers-close">
    {formOpen ? form : history}
  </SheetScaffold>;
}

function scaleFromCode(currency: string): number {
  return currency === 'JPY' ? 0 : currency === 'KWD' ? 3 : 2;
}
