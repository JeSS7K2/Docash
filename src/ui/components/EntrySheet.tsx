import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Platform, TextInput, Vibration, View, type StyleProp, type ViewStyle } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Calendar, ChevronDown, ChevronRight, CreditCard, Repeat } from 'react-native-feather';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import type { Database } from '@nozbe/watermelondb';
import { Q } from '@nozbe/watermelondb';
import { createTransaction, deleteTransaction, updateTransaction, type EntryKind } from '../../db/operations';
import { createCategory } from '../../db/categories';
import { formatCents } from '../../utils/currency';
import { minorToBuffer } from '../../utils/amountBuffer';
import {
  convertCents,
  currencyScale,
  parseMinorUnits,
  parseRateString,
  rateToString,
  type RationalRate,
} from '../../utils/fx';
import { getRateForPair, inspectRate, saveManualRate, type RateRecord } from '../../services/fxRates';
import { useTranslation, type TranslationKey } from '../../i18n';
import { useEntry } from '../../state/useEntry';
import { useSettings } from '../../state/useSettings';
import { playSound } from '../../services/sound';
import { usePalette, useThemedStyles } from '../../theme';
import { useToast } from '../Toast';
import { CategoryIcon, type FeatherName } from '../icons';
import CategoryPickerModal from './CategoryPickerModal';
import CurrencyPicker from './CurrencyPicker';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './EntrySheet.styles';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import type Transaction from '../../db/models/Transaction';
import AccountPicker from './AccountPicker';
import { useFilters } from '../../state/useFilters';
import { ACCOUNTS_UI } from '../../config/flags';
import { openingAccountFilterId, resolveEntryAccountSelection } from '../../state/accountSelection';

interface EntrySheetProps {
  db: Database;
  presentation?: 'sheet' | 'page';
  onOpenRecurring?: (payload: { kind: EntryKind; categoryId?: string; amountText?: string }) => void;
}

// Parseos "best effort" para la vista previa en vivo: nunca lanzan.
function safeParseRate(text: string): RationalRate | null {
  try {
    return parseRateString(text);
  } catch {
    return null;
  }
}

function safeParseMinor(text: string, scale: number): number | null {
  try {
    const value = parseMinorUnits(text, scale);
    return value > 0 ? value : null;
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

/** Entrada de importe consciente de escala (D-02): rechaza decimales sobrantes. */
function parseCaptureAmount(text: string, scale: number): number {
  return parseMinorUnits(text.replace(',', '.'), scale);
}
/**
 * Flujo en dos pasos: monto + categoría, después confirmación explícita.
 */
export default function EntrySheet({ db, presentation = 'sheet', onOpenRecurring }: EntrySheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale, intl } = useTranslation();
  const currency = useSettings(s => s.currency);
  const noteHistory = useSettings(s => s.noteHistory);
  const addNoteToHistory = useSettings(s => s.addNoteToHistory);
  const clearNoteHistory = useSettings(s => s.clearNoteHistory);
  const {
    open,
    kind,
    buffer,
    note,
    editingId,
    editingCategoryId,
    editingOccurredOn,
    closeSheet,
    setBuffer,
    setNote,
    switchKind,
  } = useEntry();
  const { showError, showToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [accountName, setAccountName] = useState('');
  const [accountTargetId, setAccountTargetId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const accountTargetInitialized = useRef(false);
  const setSelectedAccountId = useFilters(s => s.setAccountId);
  const [amountText, setAmountText] = useState('0');
  const [occurredOn, setOccurredOn] = useState(() => Date.now());
  const [iosDatePickerOpen, setIosDatePickerOpen] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Captura FX (P2-03): divisa de captura (null = la de la cuenta), tasa manual
  // o cacheada, y el modelo en edición para el snapshot antes/después (D-05).
  const [fxCurrency, setFxCurrency] = useState<string | null>(null);
  const [fxRateText, setFxRateText] = useState('');
  const [fxRateTouched, setFxRateTouched] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Cuenta activa del borrador/edición y su divisa nativa (D-01).
  const activeAccountId = editingTx?.accountId ?? accountTargetId;
  const activeAccount = accounts.find(item => item.id === activeAccountId) ?? null;
  const accountCurrency = activeAccount?.currency ?? 'USD';
  const accountScale = activeAccount
    ? activeAccount.currencyScale ?? (activeAccount.currency === 'JPY' ? 0 : activeAccount.currency === 'KWD' ? 3 : 2)
    : 2;

  useEffect(() => {
    if (open) {
      setAmountText(buffer);
      setSelectedCategoryId(editingId ? editingCategoryId : null);
      setOccurredOn(editingId && editingOccurredOn ? editingOccurredOn : Date.now());
      setIosDatePickerOpen(false);
      // El modelo en edición se recarga: nunca reutilizar el anterior.
      setEditingTx(null);
    } else {
      resetFxState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingCategoryId, editingId, editingOccurredOn, kind, open]);

  const handleClose = () => {
    setBuffer(amountText);
    resetAccountTarget();
    resetFxState();
    closeSheet();
  };

  const resetAccountTarget = () => {
    accountTargetInitialized.current = false;
    setAccountTargetId(null);
    setAccountName('');
  };

  const resetFxState = () => {
    setFxCurrency(null);
    setFxRateText('');
    setFxRateTouched(false);
    setCurrencyPickerOpen(false);
    setEditingTx(null);
  };

  useEffect(() => {
    if (!open) {
      accountTargetInitialized.current = false;
      setAccountTargetId(null);
      setAccountName('');
      return;
    }
    let cancelled = false;
    const openingFilterAccountId = openingAccountFilterId(ACCOUNTS_UI, useFilters.getState().accountId);
    Promise.all([
      db.get<Category>('categories').query(Q.where('kind', kind), Q.sortBy('sort_order', Q.asc)).fetch(),
      db.get<Account>('accounts').query().fetch(),
    ])
      .then(async ([cats, rows]) => {
        if (!cancelled) {
          setCategories(cats.filter(c => c.id !== 'cat_other_inc'));
          const active = rows.filter(account => !account.isArchived);
          setAccounts(active);
          let accountId = openingFilterAccountId;
          if (editingId) {
            try {
              const tx = await db.get<Transaction>('transactions').find(editingId);
              accountId = tx.accountId;
              if (!cancelled) {
                setEditingTx(tx);
                // Edición de un movimiento convertido (D-05): el importe
                // editable es el ORIGINAL, y la tasa parte del snapshot.
                if (tx.originalCurrencyCode != null && tx.originalAmountCents != null) {
                  setAmountText(minorToBuffer(tx.originalAmountCents, tx.originalCurrencyScale ?? 2));
                  setFxCurrency(tx.originalCurrencyCode);
                  if (tx.rateNum != null && tx.rateDen != null) {
                    setFxRateText(rateToString({ num: tx.rateNum, den: tx.rateDen }));
                    setFxRateTouched(false);
                  }
                }
              }
            } catch { /* Mantiene fallback legacy si la fila desapareció. */ }
          }
          if (cancelled) return;
          const account = editingId
            ? rows.find(item => item.id === accountId) ?? active[0]
            : resolveEntryAccountSelection(active, openingFilterAccountId);
          if (!editingId && !accountTargetInitialized.current) {
            accountTargetInitialized.current = true;
            setAccountTargetId(account?.id ?? null);
            setAccountName(account?.name ?? '');
          }
          if (cancelled) return;
          if (editingId) setAccountName(account?.name ?? '');
        }
      })
      .catch(error => showError(error, 'errors.categoriesLoad'));
    return () => {
      cancelled = true;
    };
  }, [db, kind, open, showError, editingId]);

  // Prefill de la tasa cacheada del par elegido (solo alta; en edición el
  // snapshot manda y se rellena arriba).
  useEffect(() => {
    if (!open || editingId || !fxCurrency) {
      return;
    }
    if (fxCurrency === accountCurrency) {
      setFxRateText('');
      setFxRateTouched(false);
      return;
    }
    try {
      const inspected = inspectRate(fxCurrency, accountCurrency);
      setFxRateText(inspected ? rateToString(inspected.record.rate) : '');
    } catch {
      setFxRateText('');
    }
    setFxRateTouched(false);
  }, [fxCurrency, accountCurrency, open, editingId]);

  // Derivados de captura FX.
  const editingConverted = editingTx != null
    && editingTx.originalCurrencyCode != null
    && editingTx.originalAmountCents != null;
  const captureCurrency = editingId
    ? editingConverted ? editingTx.originalCurrencyCode! : accountCurrency
    : fxCurrency ?? accountCurrency;
  const isFx = editingId ? editingConverted : captureCurrency !== accountCurrency;
  const captureScale = isFx
    ? editingConverted
      ? editingTx.originalCurrencyScale!
      : currencyScale(captureCurrency)
    : accountScale;
  const formatInstant = (ms: number) =>
    new Date(ms).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  const formatCapture = (cents: number, code: string, scale: number) =>
    formatCents(cents, code, intl, scale);

  // Tasa efectiva para la vista previa: tecleada > snapshot (edición) > caché.
  const typedRate = fxRateTouched ? safeParseRate(fxRateText.trim()) : null;
  const previewRate: RationalRate | null = typedRate
    ?? (isFx && editingConverted && editingTx.rateNum != null && editingTx.rateDen != null
      ? { num: editingTx.rateNum, den: editingTx.rateDen }
      : safeInspectRate(captureCurrency, accountCurrency)?.record.rate ?? null);
  const previewOriginal = isFx
    ? safeParseMinor(amountText.replace(',', '.'), captureScale)
    : null;
  const equivalentCents = previewOriginal != null && previewRate != null
    ? safeConvert(previewOriginal, previewRate, captureScale, accountScale)
    : null;
  let fxMetaLabel = '';
  if (isFx) {
    if (typedRate) {
      fxMetaLabel = t('fx.method.manual');
    } else if (editingConverted && editingTx.rateAt != null) {
      const methodKey: TranslationKey = editingTx.rateMethod === 'provider'
        ? 'fx.method.provider'
        : 'fx.method.manual';
      fxMetaLabel = `${t(methodKey)} · ${t('fx.rateFresh', { date: formatInstant(editingTx.rateAt) })}`;
    } else {
      const inspected = safeInspectRate(captureCurrency, accountCurrency);
      if (inspected) {
        const methodKey: TranslationKey = inspected.record.method === 'provider'
          ? 'fx.method.provider'
          : 'fx.method.manual';
        const dateKey: TranslationKey = inspected.fresh ? 'fx.rateFresh' : 'fx.rateStale';
        fxMetaLabel = `${t(methodKey)} · ${t(dateKey, { date: formatInstant(inspected.record.fetchedAt) })}`;
      }
    }
  }

  const finishSave = (editing: boolean) => {
    playSound(editing ? 'confirm' : kind);
    Vibration.vibrate([0, 25, 50, 25]);
    addNoteToHistory(note);
    resetAccountTarget();
    resetFxState();
    closeSheet({ preserveDraft: false });
  };

  /** Tasa del par: manual tecleada, cacheada fresca o stale con confirmación (D-04). */
  const resolveFxRate = async (
    onResolved: (rate: RationalRate, record: RateRecord) => Promise<void>,
  ): Promise<void> => {
    const from = captureCurrency;
    const to = accountCurrency;
    const typed = fxRateTouched ? fxRateText.trim() : '';
    if (typed) {
      const rate = parseRateString(typed);
      const record = saveManualRate(from, to, rate);
      await onResolved(rate, record);
      return;
    }
    let resolved: ReturnType<typeof getRateForPair> | undefined;
    try {
      resolved = getRateForPair(from, to);
    } catch {
      resolved = undefined; // stale
    }
    if (resolved === undefined) {
      // Tasa stale: solo usable tras confirmación explícita (D-04).
      const inspected = inspectRate(from, to);
      if (!inspected) {
        showToast(t('fx.rateRequired'));
        return;
      }
      Alert.alert(
        t('fx.staleTitle'),
        t('fx.staleBody', { date: formatInstant(inspected.record.fetchedAt) }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('fx.useAnyway'),
            onPress: () => {
              try {
                const stale = getRateForPair(from, to, { confirmStale: true });
                if (stale) {
                  onResolved(stale.record.rate, stale.record)
                    .catch(error => {
                      playSound('error');
                      showError(error, 'errors.entrySave');
                    });
                }
              } catch (error) {
                playSound('error');
                showError(error, 'errors.entrySave');
              }
            },
          },
        ],
      );
      return;
    }
    if (!resolved) {
      showToast(t('fx.rateRequired'));
      return;
    }
    await onResolved(resolved.record.rate, resolved.record);
  };

  const commitCreate = async (categoryId: string) => {
    const latestAccounts = await db.get<Account>('accounts').query().fetch();
    const requestedId = accountTargetId;
    const account = requestedId
      ? latestAccounts.find(item => item.id === requestedId && !item.isArchived) ?? null
      : null;
    if (!account) {
      const active = latestAccounts.filter(item => !item.isArchived);
      setAccounts(active);
      setAccountPickerOpen(active.length > 0);
      showToast(t('errors.accountSelectionRequired'));
      return;
    }
    const originalAmountCents = parseCaptureAmount(amountText, captureScale);
    const saveWithFx = async (rate: RationalRate, record: RateRecord) => {
      await createTransaction(db, {
        accountId: account.id,
        categoryId,
        kind,
        note,
        occurredOn,
        fx: {
          originalAmountCents,
          originalCurrencyCode: captureCurrency,
          rateNum: rate.num,
          rateDen: rate.den,
          rateAt: record.fetchedAt,
          rateMethod: record.method,
        },
      });
      finishSave(false);
    };
    if (isFx) {
      await resolveFxRate(saveWithFx);
    } else {
      await createTransaction(db, {
        accountId: account.id,
        categoryId,
        kind,
        amountCents: originalAmountCents,
        note,
        occurredOn,
      });
      finishSave(false);
    }
  };

  /** Edición de un movimiento convertido: antes/después + confirmación (D-05). */
  const commitConvertedEdit = async (tx: Transaction, categoryId: string) => {
    const account = accounts.find(item => item.id === tx.accountId)
      ?? await db.get<Account>('accounts').find(tx.accountId);
    const toCurrency = account.currency;
    const originalCurrency = tx.originalCurrencyCode!;
    const originalScale = tx.originalCurrencyScale
      ?? (originalCurrency === 'JPY' ? 0 : originalCurrency === 'KWD' ? 3 : 2);
    const originalAmountCents = parseCaptureAmount(amountText, originalScale);
    const amountChanged = originalAmountCents !== tx.originalAmountCents;
    const typed = fxRateTouched ? fxRateText.trim() : '';
    let newRate: RationalRate | null = null;
    let rateChanged = false;
    if (typed) {
      newRate = parseRateString(typed);
      rateChanged = newRate.num !== tx.rateNum || newRate.den !== tx.rateDen;
    }
    const metadataOnly = !amountChanged && !rateChanged;

    const apply = async (confirmMonetaryChange: boolean) => {
      if (metadataOnly) {
        // Nota/categoría/fecha: el snapshot de conversión es inmutable (D-05).
        await updateTransaction(db, tx.id, { categoryId, note, occurredOn });
      } else {
        const rate = newRate ?? { num: tx.rateNum!, den: tx.rateDen! };
        const record = newRate ? saveManualRate(originalCurrency, toCurrency, rate) : null;
        await updateTransaction(db, tx.id, {
          categoryId,
          note,
          occurredOn,
          confirmMonetaryChange,
          fx: {
            originalAmountCents,
            originalCurrencyCode: originalCurrency,
            rateNum: rate.num,
            rateDen: rate.den,
            rateAt: record ? record.fetchedAt : tx.rateAt ?? 0,
            rateMethod: record ? record.method : tx.rateMethod ?? 'manual',
          },
        });
      }
      finishSave(true);
    };

    if (metadataOnly) {
      await apply(false);
      return;
    }
    Alert.alert(
      t('fx.editConfirmTitle'),
      t('fx.editConfirmBody', {
        before: formatCents(tx.originalAmountCents!, originalCurrency, intl, originalScale),
        after: formatCents(originalAmountCents, originalCurrency, intl, originalScale),
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('fx.confirmChange'),
          onPress: () => {
            apply(true).catch(error => {
              playSound('error');
              showError(error, 'errors.entrySave');
            });
          },
        },
      ],
    );
  };

  const commit = async (categoryId: string) => {
    if (!editingId && !accountTargetInitialized.current) return;
    try {
      if (editingId) {
        const tx = editingTx?.id === editingId
          ? editingTx
          : await db.get<Transaction>('transactions').find(editingId);
        if (tx.originalCurrencyCode != null && tx.originalAmountCents != null) {
          await commitConvertedEdit(tx, categoryId);
        } else {
          // Movimiento ordinario: la edición del importe no exige confirmación FX.
          const account = accounts.find(item => item.id === tx.accountId)
            ?? await db.get<Account>('accounts').find(tx.accountId);
          const scale = account.currencyScale
            ?? (account.currency === 'JPY' ? 0 : account.currency === 'KWD' ? 3 : 2);
          const amountCents = parseCaptureAmount(amountText, scale);
          await updateTransaction(db, editingId, { amountCents, categoryId, note, occurredOn });
          finishSave(true);
        }
      } else {
        await commitCreate(categoryId);
      }
    } catch (error) {
      playSound('error');
      showError(error, 'errors.entrySave');
    }
  };

  const onDateChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (selectedDate) {
      const current = new Date(occurredOn);
      selectedDate.setHours(current.getHours(), current.getMinutes(), 0, 0);
      setOccurredOn(selectedDate.getTime());
    }
    setIosDatePickerOpen(false);
  };

  const openDatePicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: new Date(occurredOn),
        mode: 'date',
        onChange: onDateChange,
      });
    } else {
      setIosDatePickerOpen(true);
    }
  };

  const confirmDelete = () => {
    if (!editingId) {
      return;
    }
    Alert.alert(t('entry.delete'), t('tx.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('entry.delete'),
        style: 'destructive',
        onPress: () => {
          playSound('delete');
          deleteTransaction(db, editingId)
            .then(() => { resetAccountTarget(); closeSheet({ preserveDraft: false }); })
            .catch(error => showError(error, 'errors.entryDelete'));
        },
      },
    ]);
  };

  const createCustomCategory = async (name: string, icon: FeatherName): Promise<boolean> => {
    try {
      const category = await createCategory(db, { name, icon, kind });
      setCategories(current =>
        [...current, category].sort((a, b) => a.sortOrder - b.sortOrder),
      );
      setSelectedCategoryId(category.id);
      showToast(t('entry.categoryCreated'), 'success');
      return true;
    } catch (error) {
      showError(error, 'errors.categoryCreate');
      return false;
    }
  };

  const accent = kind === 'income' ? palette.income : palette.expense;
  const accentSoft = kind === 'income' ? palette.incomeSoft : palette.expenseSoft;
  const title = editingId
    ? t('tx.edit')
    : kind === 'expense'
      ? t('entry.newExpense')
      : t('entry.newIncome');
  const selectedCategory = categories.find(category => category.id === selectedCategoryId);
  const selectedLabel = selectedCategory
    ? (() => {
        const key = `category.${selectedCategory.id}` as TranslationKey;
        const translated = t(key);
        return translated === key ? selectedCategory.name : translated;
      })()
    : t('entry.chooseCategoryPlaceholder');
  const date = new Date(occurredOn);
  const today = new Date();
  const dateLabel = date.toDateString() === today.toDateString()
    ? t('entry.today')
    : date.toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

  return (
    <>
      <SheetScaffold
        isOpen={open}
        onClose={handleClose}
        title={title}
        accent={accent}
        accentSoft={accentSoft}
        closeTestID="entry-close"
        presentation={presentation}
        pageHeaderMode="close"
        showSheetTitle={false}>
        {!editingId ? (
          <AnimatedBlock delay={0} style={styles.kindSegment}>
            {(['expense', 'income'] as const).map(option => {
              const selected = kind === option;
              return (
                <Pressable
                  key={option}
                  testID={`entry-kind-${option}`}
                    style={[
                      styles.kindOption,
                      selected && (option === 'expense' ? styles.kindOptionExpense : styles.kindOptionIncome),
                    ]}
                  onPress={() => { setBuffer(amountText); switchKind(option); }}>
                    <Text style={[styles.kindOptionText, selected && styles.kindOptionSelectedText]}>
                    {t(option === 'expense' ? 'entry.expense' : 'entry.income')}
                  </Text>
                </Pressable>
              );
            })}
          </AnimatedBlock>
        ) : null}
        <AnimatedBlock key={kind} delay={55} style={styles.amountPanel}>
          <View style={styles.amountLabelRow}>
            <Text style={styles.amountLabel}>{`${t('entry.amount')} · `}</Text>
            {!editingId ? (
              <Pressable
                testID="fx-currency"
                accessibilityRole="button"
                accessibilityLabel={`${t('fx.currency')}: ${captureCurrency}`}
                hitSlop={8}
                onPress={() => setCurrencyPickerOpen(true)}>
                <Text style={[styles.amountLabel, styles.amountCurrencyLabel]}>
                  {captureCurrency}
                </Text>
              </Pressable>
            ) : (
              <Text style={[styles.amountLabel, styles.amountCurrencyLabel]}>{captureCurrency}</Text>
            )}
          </View>
          <TextInput
            testID="entry-amount"
            style={styles.amountInput}
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            autoFocus={open && !pickerOpen}
            selectTextOnFocus={false}
            textAlign="center"
          />
          {isFx ? (
            <View style={styles.fxBlock} testID="fx-block">
              <View style={styles.fxRateRow}>
                <Text style={styles.fxRateLabel}>{t('fx.rateLabel', { from: captureCurrency })}</Text>
                <TextInput
                  testID="fx-rate"
                  style={styles.fxRateInput}
                  value={fxRateText}
                  onChangeText={text => { setFxRateText(text); setFxRateTouched(true); }}
                  placeholder={t('fx.ratePlaceholder')}
                  placeholderTextColor={palette.muted}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  textAlign="right"
                />
                <Text style={styles.fxRateTo}>{accountCurrency}</Text>
              </View>
              {equivalentCents != null ? (
                <Text testID="fx-equivalent" style={styles.fxEquivalent}>
                  {t('fx.equivalent', { amount: formatCapture(equivalentCents, accountCurrency, accountScale) })}
                </Text>
              ) : null}
              {fxMetaLabel ? (
                <Text testID="fx-rate-meta" style={styles.fxMeta}>{fxMetaLabel}</Text>
              ) : null}
            </View>
          ) : null}
        </AnimatedBlock>
        <AnimatedBlock delay={105}>
          <Pressable
            testID="category-select"
            accessibilityRole="button"
            accessibilityLabel={selectedLabel}
            style={styles.categorySelect}
            onPress={() => {
              Keyboard.dismiss();
              setPickerOpen(true);
            }}>
            {selectedCategory ? (
              <CategoryIcon
                id={selectedCategory.id}
                icon={selectedCategory.icon}
                color={accent}
                size={22}
              />
            ) : null}
            <Text style={[styles.categorySelectText, !selectedCategory && styles.placeholder]}>
              {selectedLabel}
            </Text>
            <ChevronDown width={24} height={24} color={accent} strokeWidth={2.5} />
          </Pressable>
        </AnimatedBlock>
        <AnimatedBlock delay={155} style={styles.dateRow}>
          <Pressable
            testID="entry-date"
            accessibilityRole="button"
            style={styles.dateControl}
            onPress={openDatePicker}>
            <Calendar width={22} height={22} color={palette.primary} strokeWidth={2} />
            <Box>
              <Text style={styles.dateLabel}>{t('entry.date')}</Text>
              <Text style={styles.dateValue}>{dateLabel}</Text>
            </Box>
          </Pressable>
          <Pressable testID="entry-account" style={styles.dateControl} accessibilityRole={ACCOUNTS_UI && !editingId && accounts.length > 0 ? 'button' : undefined} accessibilityLabel={ACCOUNTS_UI && !editingId && accounts.length > 0 ? `${t('entry.account')}: ${accountName}` : undefined} onPress={() => { if (ACCOUNTS_UI && !editingId && accounts.length > 0) setAccountPickerOpen(true); }}>
            <CreditCard width={22} height={22} color={palette.primary} strokeWidth={2} />
            <Box>
              <Text style={styles.dateLabel}>{t('entry.account')}</Text>
              <Text style={styles.dateValue}>{accountName || currency}</Text>
            </Box>
          </Pressable>
        </AnimatedBlock>
        <AnimatedBlock delay={205}>
          <TextInput
            testID="entry-note"
            style={styles.noteInput}
            value={note}
            onChangeText={setNote}
            placeholder={t('entry.note')}
            placeholderTextColor={palette.muted}
            maxLength={280}
          />
        </AnimatedBlock>
        {noteHistory.length > 0 ? (
          <AnimatedBlock delay={225}>
            <Box style={styles.noteHistoryRow}>
              {noteHistory.map(item => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  style={styles.noteHistoryChip}
                  onPress={() => setNote(item)}>
                  <Text style={styles.noteHistoryChipText} numberOfLines={1}>{item}</Text>
                </Pressable>
              ))}
              <Pressable
                testID="entry-clear-notes"
                accessibilityRole="button"
                style={styles.noteClearButton}
                onPress={clearNoteHistory}>
                <Text style={styles.noteClearText}>{t('entry.clearNotes')}</Text>
              </Pressable>
            </Box>
          </AnimatedBlock>
        ) : null}
        <AnimatedBlock delay={255}>
          <Pressable
            testID="entry-repeat"
            accessibilityRole="button"
            accessibilityLabel={t('entry.repeat')}
            style={styles.repeatRow}
            onPress={() =>
              onOpenRecurring?.({
                kind,
                categoryId: selectedCategoryId ?? undefined,
                amountText: buffer,
              })
            }>
            <Repeat width={22} height={22} color={palette.muted} strokeWidth={2} />
            <Box style={styles.repeatCopy}>
              <Text style={styles.repeatLabel}>{t('entry.repeat')}</Text>
              <Text style={styles.repeatValue}>{t('entry.noRepeat')}</Text>
            </Box>
            <ChevronRight width={24} height={24} color={palette.muted} strokeWidth={2.5} />
          </Pressable>
        </AnimatedBlock>
        <AnimatedBlock delay={305}>
          <Pressable
            testID="entry-submit"
            accessibilityRole="button"
            accessibilityState={{ disabled: !selectedCategoryId || (!editingId && !accountTargetInitialized.current) }}
            disabled={!selectedCategoryId || (!editingId && !accountTargetInitialized.current)}
            style={[
              styles.submitButton,
              (!selectedCategoryId || (!editingId && !accountTargetInitialized.current)) && styles.submitButtonDisabled,
            ]}
            onPress={() => selectedCategoryId && commit(selectedCategoryId)}>
            <Text style={styles.submitText}>{t('entry.save')}</Text>
          </Pressable>
        </AnimatedBlock>
        {editingId ? (
          <AnimatedBlock delay={355}>
            <Pressable
              testID="entry-delete"
              style={styles.deleteButton}
              accessibilityRole="button"
              accessibilityLabel={t('entry.delete')}
              onPress={confirmDelete}>
              <Text style={styles.deleteText}>{t('entry.delete')}</Text>
            </Pressable>
          </AnimatedBlock>
        ) : null}
      </SheetScaffold>
      {Platform.OS !== 'android' && iosDatePickerOpen ? (
        <DateTimePicker value={date} mode="date" onChange={onDateChange} />
      ) : null}
      <CategoryPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        categories={categories}
        selectedId={selectedCategoryId}
        kind={kind}
        onSelect={setSelectedCategoryId}
        onCreate={createCustomCategory}
        presentation="sheet"
      />
      {ACCOUNTS_UI && !editingId && accountPickerOpen ? <AccountPicker accounts={accounts} selectedId={accountTargetId ?? ''} visible={accountPickerOpen} onSelect={id => { const account = accounts.find(item => item.id === id); setAccountTargetId(id); setAccountName(account?.name ?? ''); setSelectedAccountId(id); setFxCurrency(null); setFxRateText(''); setFxRateTouched(false); }} onClose={() => setAccountPickerOpen(false)} /> : null}
      {!editingId && currencyPickerOpen ? <CurrencyPicker selected={captureCurrency} visible={currencyPickerOpen} onSelect={code => setFxCurrency(code)} onClose={() => setCurrencyPickerOpen(false)} /> : null}
    </>
  );
}

function AnimatedBlock({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 12 }],
  }));

  useEffect(() => {
    progress.value = withDelay(delay, withTiming(1, { duration: 220 }));
  }, [delay, progress]);

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}
