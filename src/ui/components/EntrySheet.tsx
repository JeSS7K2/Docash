import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, Vibration, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import type { Database } from '@nozbe/watermelondb';
import { createTransaction, deleteTransaction, MAX_AMOUNT_CENTS, updateTransaction, type EntryKind } from '../../db/operations';
import { validateExpenseProposal, type ExpenseMovementProposal } from '../../assistant/movementProposal';
import type { EditableReceiptCandidate } from '../../assistant/receiptExtraction';
import { getCategoriesByUsage } from '../../db/categories';
import { formatCents } from '../../utils/currency';
import { applyKey, minorToBuffer, type NumpadKey } from '../../utils/amountBuffer';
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
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { useToast } from '../Toast';
import { currencyName, entryT } from '../../i18n/screens/entry';
import { budgetScopeOf, budgetWindowFor, getBudgetProgressCents, getBudgets } from '../../db/budgets';
import { getAccountBalance } from '../../db/queries';
import { createRepeatingEntry, RepeatSheet, type RepeatChoice } from './EntrySheet.repeat';
import { requestTransferForm } from './TransfersSheet.intent';
import { Segmented } from './kit';
import { categoryLabel } from '../categoryLabel';
import { Icon, categoryIconName, MaterialIcon, type MaterialIconName } from '../icons';
import CategoryPickerModal from './CategoryPickerModal';
import CategoryTile from './CategoryTile';
import CurrencyPicker from './CurrencyPicker';
import Numpad from './Numpad';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './EntrySheet.styles';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import type Transaction from '../../db/models/Transaction';
import AccountPicker from './AccountPicker';
import { useFilters } from '../../state/useFilters';
import { ACCOUNTS_UI, TRANSFERS_UI } from '../../config/flags';
import { openingAccountFilterId, resolveEntryAccountSelection } from '../../state/accountSelection';
import { findRecord } from '../../db/records';

interface EntrySheetProps {
  receiptDraft?: EditableReceiptCandidate;
  onReviewExpense?: (draft: ExpenseMovementProposal, currency: string) => void;
  onReviewEdit?: (draft: { amountCents: number; categoryId: string; note: string; occurredOn: number }) => void;
  db: Database;
  presentation?: 'sheet' | 'page';
  onOpenRecurring?: (payload: { kind: EntryKind; categoryId?: string; amountText?: string }) => void;
  /** Cambia el registro por una transferencia entre cuentas. */
  onOpenTransfer?: () => void;
}

/** Categorías a la vista antes de "Ver más". */
const QUICK_CATEGORIES = 4;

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
 * Una sola pantalla: importe con teclado propio, categorías más usadas y guardar.
 */
export default function EntrySheet({ db, presentation = 'sheet', onOpenRecurring, onOpenTransfer, onReviewExpense, onReviewEdit, receiptDraft }: EntrySheetProps) {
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
  const [noteFocused, setNoteFocused] = useState(false);
  // El teclado del sistema (nota, tasa) sustituye al propio mientras está abierto.
  const [systemKeyboard, setSystemKeyboard] = useState(false);
  const [rateFocused, setRateFocused] = useState(false);
  // Captura FX (P2-03): divisa de captura (null = la de la cuenta), tasa manual
  // o cacheada, y el modelo en edición para el snapshot antes/después (D-05).
  const [fxCurrency, setFxCurrency] = useState<string | null>(null);
  const [fxRateText, setFxRateText] = useState('');
  const [fxRateTouched, setFxRateTouched] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [repeat, setRepeat] = useState<RepeatChoice>(null);
  const [repeatOpen, setRepeatOpen] = useState(false);
  /** Límite de la categoría o saldo de la cuenta antes de este movimiento. */
  const [context, setContext] = useState<{ categoryId: string | null; budget: number | null; balance: number | null } | null>(null);

  // Cuenta activa del borrador/edición y su divisa nativa (D-01).
  const activeAccountId = editingTx?.accountId ?? accountTargetId;
  const activeAccount = accounts.find(item => item.id === activeAccountId) ?? null;
  const accountCurrency = activeAccount?.currency ?? 'USD';
  const accountScale = activeAccount
    ? activeAccount.currencyScale ?? (activeAccount.currency === 'JPY' ? 0 : activeAccount.currency === 'KWD' ? 3 : 2)
    : 2;

  useEffect(() => {
    if (open) {
      setAmountText(receiptDraft ? '0' : buffer);
      setRepeat(null);
      setRepeatOpen(false);
      setSelectedCategoryId(editingId ? editingCategoryId : null);
      const receiptDate = !editingId && kind === 'expense' && receiptDraft?.purchaseDate &&
        !receiptDraft.discrepancies.some(item => item.field === 'purchaseDate')
        ? Date.parse(`${receiptDraft.purchaseDate}T12:00:00`) : NaN;
      setOccurredOn(editingId && editingOccurredOn ? editingOccurredOn : Number.isFinite(receiptDate) ? receiptDate : Date.now());
      setIosDatePickerOpen(false);
      // El modelo en edición se recarga: nunca reutilizar el anterior.
      setEditingTx(null);
    } else {
      resetFxState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingCategoryId, editingId, editingOccurredOn, kind, open]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setSystemKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setSystemKeyboard(false);
      // Atrás cierra el teclado sin quitar el foco: soltarlo del todo.
      Keyboard.dismiss();
    });
    return () => { show.remove(); hide.remove(); };
  }, []);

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
      getCategoriesByUsage(db, kind),
      db.get<Account>('accounts').query().fetch(),
    ])
      .then(async ([cats, rows]) => {
        if (!cancelled) {
          setCategories(cats);
          const active = rows.filter(account => !account.isArchived);
          setAccounts(active);
          let accountId = openingFilterAccountId;
          if (editingId) {
            try {
              const tx = await findRecord<Transaction>(db, 'transactions', editingId);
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
            const receiptAmount = receiptDraft?.amountMinor;
            if (kind === 'expense' && receiptDraft?.amountKind === 'total' && receiptAmount != null &&
                receiptAmount <= MAX_AMOUNT_CENTS && account && receiptDraft.currencyCode === account.currency &&
                !receiptDraft.discrepancies.some(item => item.field === 'amountMinor' || item.field === 'currencyCode')) {
              const scale = account.currencyScale ?? currencyScale(account.currency);
              if (scale === currencyScale(account.currency)) {
                setAmountText(current => current === '0' ? minorToBuffer(receiptAmount, scale) : current);
              }
            }
          }
          if (cancelled) return;
          if (editingId) setAccountName(account?.name ?? '');
        }
      })
      .catch(error => showError(error, 'errors.categoriesLoad'));
    return () => {
      cancelled = true;
    };
  }, [db, kind, open, showError, editingId, receiptDraft]);

  useEffect(() => {
    setContext(null);
    if (!open || editingId || !activeAccount) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      if (kind === 'income') {
        const balance = await getAccountBalance(db, activeAccount);
        return { categoryId: null, budget: null, balance };
      }
      if (!selectedCategoryId) {
        return null;
      }
      // El de la cuenta manda sobre el consolidado de su divisa (D-11).
      const scoped = (await getBudgets(db))
        .filter(item => item.categoryId === selectedCategoryId)
        .map(item => ({ item, scope: budgetScopeOf(item) }))
        .filter(({ scope }) => scope.currency === activeAccount.currency && (!scope.accountId || scope.accountId === activeAccount.id))
        .sort((a, b) => Number(Boolean(b.scope.accountId)) - Number(Boolean(a.scope.accountId)))[0]?.item;
      if (!scoped) {
        return { categoryId: selectedCategoryId, budget: null, balance: null };
      }
      const window = budgetWindowFor(scoped, occurredOn);
      // Fuera del periodo en curso no hay un "te quedarán" que enseñar.
      if (Date.now() < window.from || Date.now() >= window.to) {
        return null;
      }
      const spent = await getBudgetProgressCents(db, scoped, occurredOn);
      return { categoryId: selectedCategoryId, budget: scoped.amountCents - spent, balance: null };
    };
    load()
      .then(value => { if (!cancelled) setContext(value); })
      .catch(error => showError(error, 'errors.categoriesLoad'));
    return () => { cancelled = true; };
  }, [db, open, editingId, kind, selectedCategoryId, activeAccount, occurredOn, showError]);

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
    if (onReviewExpense) {
      if (kind !== 'expense' || isFx || note.trim()) {
        showToast(t('assistant.expenseReviewUnsupported'));
        return;
      }
      const draft = validateExpenseProposal({
        version: 1,
        kind,
        accountId: account.id,
        categoryId,
        amountCents: originalAmountCents,
        occurredOn,
      });
      if (!draft.ok) {
        showToast(t('assistant.expenseReviewUnsupported'));
        return;
      }
      onReviewExpense(draft.proposal, account.currency);
      closeSheet({ preserveDraft: false });
      return;
    }
    const save = async (input: Parameters<typeof createTransaction>[1]) => {
      if (repeat) {
        await createRepeatingEntry(db, input, repeat);
      } else {
        await createTransaction(db, input);
      }
    };
    const saveWithFx = async (rate: RationalRate, record: RateRecord) => {
      await save({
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
      await save({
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
      ?? await findRecord<Account>(db, 'accounts', tx.accountId);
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
          : await findRecord<Transaction>(db, 'transactions', editingId);
        if (onReviewEdit) {
          if (tx.kind !== 'expense' || tx.transferGroupId || tx.originalCurrencyCode || tx.rateNum != null) {
            showToast(t('assistant.expenseReviewUnsupported'));
            return;
          }
          onReviewEdit({ amountCents: parseCaptureAmount(amountText, captureScale), categoryId, note, occurredOn });
          closeSheet({ preserveDraft: false });
          return;
        }
        if (tx.originalCurrencyCode != null && tx.originalAmountCents != null) {
          await commitConvertedEdit(tx, categoryId);
        } else {
          // Movimiento ordinario: la edición del importe no exige confirmación FX.
          const account = accounts.find(item => item.id === tx.accountId)
            ?? await findRecord<Account>(db, 'accounts', tx.accountId);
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

  const reloadCategories = async () => {
    const list = await getCategoriesByUsage(db, kind);
    setCategories(list);
    // Quitar la elegida la deselecciona; al editar se respeta la del movimiento.
    setSelectedCategoryId(current =>
      current && current !== editingCategoryId && list.some(c => c.id === current && c.isHidden) ? null : current);
  };

  const pressKey = (key: NumpadKey) => {
    // '10.' tecleado a mano y '10,' son el mismo borrador.
    setAmountText(current => applyKey(current.trim().replace(',', '.') || '0', key, captureScale));
  };

  const accent = kind === 'income' ? palette.income : palette.expense;
  const accentSoft = kind === 'income' ? palette.incomeSoft : palette.expenseSoft;
  const title = editingId
    ? t('tx.edit')
    : kind === 'expense'
      ? t('entry.newExpense')
      : t('entry.newIncome');
  const selectedCategory = categories.find(category => category.id === selectedCategoryId);
  const mostUsed = categories.filter(category => !category.isHidden).slice(0, QUICK_CATEGORIES);
  // La elegida en la lista completa pasa a verse primera en la fila.
  const quickCategories = selectedCategory && !mostUsed.includes(selectedCategory)
    ? [selectedCategory, ...mostUsed.slice(0, QUICK_CATEGORIES - 1)]
    : mostUsed;
  const canSubmit = Boolean(selectedCategoryId) && (Boolean(editingId) || accountTargetInitialized.current);
  const canPickAccount = ACCOUNTS_UI && !editingId && accounts.length > 0;
  const decimalSeparator = locale === 'es' ? ',' : '.';
  const date = new Date(occurredOn);
  const today = new Date();
  const dateLabel = date.toDateString() === today.toDateString()
    ? t('entry.today')
    : date.toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

  const kindOptions: { id: EntryKind | 'transfer'; label: string }[] = [
    { id: 'expense', label: t('entry.expense') },
    { id: 'income', label: t('entry.income') },
    ...(TRANSFERS_UI && onOpenTransfer ? [{ id: 'transfer' as const, label: t('entry.transfer') }] : []),
  ];

  const selectKind = (id: EntryKind | 'transfer') => {
    if (id === 'transfer') {
      handleClose();
      requestTransferForm();
      onOpenTransfer?.();
      return;
    }
    setBuffer(amountText);
    switchKind(id);
  };

  // En otra divisa cambia la pantalla: campos y teclado del sistema.
  const repeatLabel = repeat ? entryT(locale, repeat) : IOS ? entryT(locale, 'never') : t('entry.noRepeat');
  const openRecurring = () => onOpenRecurring?.({ kind, categoryId: selectedCategoryId ?? undefined, amountText });
  // Al editar o revisar no hay "repetir esto": se abre el alta de recurrentes.
  const openRepeat = () => {
    if (editingId || onReviewExpense) {
      openRecurring();
      return;
    }
    Keyboard.dismiss();
    setRepeatOpen(true);
  };
  const openCategories = () => {
    Keyboard.dismiss();
    setPickerOpen(true);
  };

  const contextAmount = safeParseMinor(amountText.replace(',', '.'), accountScale) ?? 0;
  let contextLine = '';
  if (!isFx && !editingId && context) {
    const money = (cents: number) => formatCapture(cents, accountCurrency, accountScale);
    if (kind === 'income' && context.balance != null) {
      contextLine = entryT(locale, 'balanceAfter', { amount: money(context.balance + contextAmount) });
    } else if (kind === 'expense' && selectedCategory && context.categoryId === selectedCategory.id) {
      const name = categoryLabel(selectedCategory, t);
      const left = context.budget == null ? null : context.budget - contextAmount;
      contextLine = left == null
        ? entryT(locale, 'noLimit', { name })
        : entryT(locale, left < 0 ? 'overIn' : 'remainingIn', { amount: money(Math.abs(left)), name });
    }
  }

  const chip = (testID: string, icon: MaterialIconName, label: string, name: string, onPress?: () => void) => (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${name}: ${label}`}
      hitSlop={8}
      style={styles.chip}
      onPress={onPress}>
      <MaterialIcon name={icon} color={palette.primary} size={18} />
      <Text style={styles.chipText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );

  const groupRow = (testID: string, label: string, value: string, onPress?: () => void) => (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}`}
      disabled={!onPress}
      style={styles.groupRow}
      onPress={onPress}>
      <Text style={styles.groupLabel}>{label}</Text>
      <Text style={styles.groupValue} numberOfLines={1}>{value}</Text>
      {onPress ? <Icon name="ChevronRight" color={palette.muted} size={18} /> : null}
    </Pressable>
  );

  const fieldRow = (testID: string, icon: MaterialIconName, label: string, value: string, onPress?: () => void, divider = true) => (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}`}
      disabled={!onPress}
      style={[styles.fieldRow, IOS && divider && styles.fieldRowDivider]}
      onPress={onPress}>
      <View style={styles.fieldRowIcon}><MaterialIcon name={icon} color={palette.ink} size={20} /></View>
      <Text style={styles.fieldRowLabel}>{label}</Text>
      <Text style={styles.fieldRowValue} numberOfLines={1}>{value}</Text>
      {onPress ? <MaterialIcon name="chevron_right" color={palette.muted} size={18} /> : null}
    </Pressable>
  );

  const amountInput = (large: boolean) => (
    <TextInput
      testID="entry-amount"
      accessibilityLabel={t('entry.amount')}
      style={[large ? styles.amountText : styles.fxAmountText, styles.amountInput, { color: accent },
        large && amountText.length > 7 && styles.amountTextLong,
        // En la web el campo no se ajusta a su texto y descentraría el importe.
        Platform.OS === 'web' && { width: amountText.length * (amountText.length > 7 ? 21 : large ? 34 : 27) + 4 }]}
      value={amountText.replace('.', decimalSeparator)}
      onChangeText={text => setAmountText(text.replace(',', '.'))}
      keyboardType="decimal-pad"
      showSoftInputOnFocus={!large}
      // Safari no atiende lo anterior y abriría su teclado sobre el nuestro.
      {...(IOS && large ? { inputMode: 'none' as const } : {})}
      caretHidden={large}
      selectTextOnFocus={false}
    />
  );

  const noteSuggestions = noteFocused && noteHistory.length > 0 ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.noteHistoryRow}>
      {noteHistory.map(item => (
        <Pressable
          key={item}
          accessibilityRole="button"
          hitSlop={8}
          style={styles.chip}
          onPress={() => setNote(item)}>
          <Text style={styles.chipText} numberOfLines={1}>{item}</Text>
        </Pressable>
      ))}
      <Pressable
        testID="entry-clear-notes"
        accessibilityRole="button"
        hitSlop={8}
        style={styles.noteClearButton}
        onPress={clearNoteHistory}>
        <Text style={styles.noteClearText}>{t('entry.clearNotes')}</Text>
      </Pressable>
    </ScrollView>
  ) : null;

  const noteProps = {
    testID: 'entry-note',
    value: note,
    onChangeText: setNote,
    onFocus: () => setNoteFocused(true),
    onBlur: () => setNoteFocused(false),
    accessibilityLabel: t('entry.note'),
    placeholderTextColor: palette.muted,
    maxLength: 280,
  };

  // iPhone: el segmentado ocupa la barra, junto al botón de cerrar.
  const headerSegment = IOS && !isFx && !editingId;
  const segment = (
    <View style={[styles.kindSegment, headerSegment && styles.kindSegmentHeader]}>
      {kindOptions.map((option, index) => {
        const selected = kind === option.id;
        return (
          <Pressable
            key={option.id}
            testID={`entry-kind-${option.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            hitSlop={IOS ? 7 : undefined}
            style={[
              styles.kindOption,
              index === 0 && styles.kindOptionFirst,
              index === kindOptions.length - 1 && styles.kindOptionLast,
              selected && styles.kindOptionSelected,
              selected && { backgroundColor: accent },
            ]}
            onPress={() => selectKind(option.id)}>
            <Text style={[styles.kindOptionText, selected && styles.kindOptionSelectedText]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  const submit = (
    <Pressable
      testID="entry-submit"
      accessibilityRole="button"
      accessibilityState={{ disabled: !canSubmit }}
      disabled={!canSubmit}
      style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]}
      onPress={() => selectedCategoryId && commit(selectedCategoryId)}>
      <Text style={styles.submitText}>
        {t(editingId ? 'entry.save' : kind === 'income' ? 'entry.saveIncome' : 'entry.saveExpense')}
      </Text>
    </Pressable>
  );

  const footer = isFx ? (
    <View style={styles.fxFooter}>{submit}</View>
  ) : (
    <View style={styles.footer}>
      {/* La PWA no avisa de su teclado: en iPhone se deduce del campo con foco. */}
      {systemKeyboard || (IOS && (noteFocused || rateFocused)) ? null : <Numpad onKey={pressKey} decimalLabel={decimalSeparator} tray={IOS} />}
      {submit}
    </View>
  );

  const currencySymbol = formatCapture(0, captureCurrency, 0).replace(/[\d\s.,]/g, '');
  const sign = kind === 'income' ? '+' : '−';

  const fxContent = (
    <View style={styles.fxBody} testID="fx-block">
      {!editingId ? (
        <Segmented testIDPrefix="entry-kind" options={kindOptions} value={kind} onChange={selectKind} />
      ) : null}
      <View style={styles.fxAmountBlock}>
        <View style={styles.fxAmountRow}>
          <Text style={[styles.fxAmountText, { color: accent }]}>{sign}</Text>
          {amountInput(false)}
          <Text style={[styles.fxAmountText, { color: accent }]}> {currencySymbol}</Text>
        </View>
        {equivalentCents != null ? (
          <Text testID="fx-equivalent" style={styles.fxEquivalent}>
            {t('fx.equivalent', { amount: `${sign}${formatCapture(equivalentCents, accountCurrency, accountScale)}` })}
          </Text>
        ) : null}
      </View>
      <View style={styles.fxField}>
        <Text style={styles.fxLabel}>{entryT(locale, 'currency')}</Text>
        <Pressable
          testID="fx-currency"
          disabled={Boolean(editingId)}
          accessibilityRole="button"
          accessibilityLabel={`${t('fx.currency')}: ${captureCurrency}`}
          style={styles.fxBox}
          onPress={() => setCurrencyPickerOpen(true)}>
          <Text style={styles.fxBoxText}>{`${captureCurrency} · ${currencyName(locale, captureCurrency)}`}</Text>
        </Pressable>
      </View>
      <View style={styles.fxField}>
        <Text style={styles.fxLabel}>{t('fx.rateLabel', { from: captureCurrency })}</Text>
        <TextInput
          testID="fx-rate"
          accessibilityLabel={t('fx.rateLabel', { from: captureCurrency })}
          onFocus={() => setRateFocused(true)}
          onBlur={() => setRateFocused(false)}
          style={[styles.fxBox, styles.fxBoxText]}
          value={fxRateText}
          onChangeText={text => { setFxRateText(text); setFxRateTouched(true); }}
          placeholder={t('fx.ratePlaceholder')}
          placeholderTextColor={palette.muted}
          keyboardType="decimal-pad"
          inputMode="decimal"
        />
      </View>
      {fxMetaLabel ? (
        <Text testID="fx-rate-meta" style={styles.fxMeta}>{fxMetaLabel}</Text>
      ) : null}
      <View style={styles.fxRows}>
        {fieldRow('category-select', 'restaurant', entryT(locale, 'category'),
          selectedCategory ? categoryLabel(selectedCategory, t) : entryT(locale, 'chooseCategory'), openCategories, false)}
        {fieldRow('entry-account', 'payments', t('entry.account'), accountName || currency,
          canPickAccount ? () => setAccountPickerOpen(true) : undefined)}
        {fieldRow('entry-date', 'calendar_today', t('entry.date'), dateLabel, openDatePicker)}
        {onOpenRecurring ? fieldRow('entry-repeat', 'repeat', t('entry.repeat'), repeatLabel, openRepeat) : null}
      </View>
      <View style={styles.fxField}>
        <Text style={styles.fxLabel}>{entryT(locale, 'noteLabel')}</Text>
        <TextInput {...noteProps} style={[styles.fxBox, styles.fxBoxText]} placeholder={entryT(locale, 'optional')} />
      </View>
      {noteSuggestions}
    </View>
  );

  const quickContent = (
    <>
      {!editingId && !headerSegment ? segment : null}

      <View style={styles.amountPanel}>
        <View style={styles.amountRow}>
          <Text style={[styles.amountText, { color: accent }, amountText.length > 7 && styles.amountTextLong]}>
            {sign}
          </Text>
          {amountInput(true)}
          <Pressable
            testID="fx-currency"
            disabled={Boolean(editingId)}
            accessibilityRole="button"
            accessibilityLabel={`${t('fx.currency')}: ${captureCurrency}`}
            hitSlop={8}
            style={[styles.chip, styles.currencyChip]}
            onPress={() => setCurrencyPickerOpen(true)}>
            <Text style={styles.chipText}>{captureCurrency}</Text>
            {editingId ? null : <MaterialIcon name="arrow_drop_down" color={palette.muted} size={18} />}
          </Pressable>
        </View>
        {contextLine ? <Text testID="entry-context" style={styles.context}>{contextLine}</Text> : null}
      </View>

      <View style={styles.categoryRow}>
        {quickCategories.map(category => (
          <View key={category.id} style={styles.categoryCell}>
            <CategoryTile
              testID={`category-quick-${category.id}`}
              icon={categoryIconName(category.id, category.icon)}
              label={categoryLabel(category, t)}
              kind={kind}
              selected={category.id === selectedCategoryId}
              onPress={() => setSelectedCategoryId(category.id)}
            />
          </View>
        ))}
        <View style={styles.categoryCell}>
          <CategoryTile
            testID="category-select"
            icon="apps"
            label={t('categories.more')}
            accessibilityLabel={t('entry.allCategories')}
            kind={kind}
            action
            onPress={openCategories}
          />
        </View>
      </View>

      {IOS ? null : (
        <View style={styles.noteWrap}>
          <TextInput {...noteProps} style={[styles.noteInput, noteFocused && styles.noteInputFocused]} />
          <Text style={styles.noteFloating} importantForAccessibility="no">{entryT(locale, 'noteLabel')}</Text>
        </View>
      )}
      {noteSuggestions}

      {IOS ? (
        <View style={styles.group}>
          <View style={styles.groupRows}>
            <View style={styles.groupRow}>
              <Text style={styles.groupLabel}>{entryT(locale, 'noteLabel')}</Text>
              <TextInput {...noteProps} style={styles.groupInput} placeholder={entryT(locale, 'optional')} />
            </View>
            <View style={styles.groupRow} testID="entry-date">
              <Text style={styles.groupLabel}>{t('entry.date')}</Text>
              <View style={styles.groupSpacer} />
              <DateTimePicker value={date} mode="date" onChange={onDateChange} />
            </View>
            {groupRow('entry-account', t('entry.account'), accountName || currency,
              canPickAccount ? () => setAccountPickerOpen(true) : undefined)}
            {onOpenRecurring ? groupRow('entry-repeat', t('entry.repeat'), repeatLabel, openRepeat) : null}
          </View>
        </View>
      ) : (
        <View style={styles.chipRow}>
          {chip('entry-date', 'calendar_today', dateLabel, t('entry.date'), openDatePicker)}
          {chip('entry-account', 'account_balance_wallet', accountName || currency, t('entry.account'),
            canPickAccount ? () => setAccountPickerOpen(true) : undefined)}
          {onOpenRecurring ? chip('entry-repeat', 'repeat', repeatLabel, t('entry.repeat'), openRepeat) : null}
        </View>
      )}
    </>
  );

  return (
    <>
      <SheetScaffold
        isOpen={open}
        onClose={handleClose}
        title={headerSegment ? '' : title}
        accent={accent}
        accentSoft={accentSoft}
        closeTestID="entry-close"
        presentation={presentation}
        pageHeaderMode="close"
        cover
        headerActions={editingId && !onReviewEdit
          ? [{ icon: 'delete', label: t('entry.delete'), testID: 'entry-delete', onPress: confirmDelete }]
          : undefined}
        fixedContent={headerSegment ? segment : undefined}
        footer={footer}
        showSheetTitle={false}>
        {isFx ? fxContent : quickContent}
      </SheetScaffold>
      {Platform.OS !== 'android' && iosDatePickerOpen ? (
        <DateTimePicker value={date} mode="date" onChange={onDateChange} />
      ) : null}
      <CategoryPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        db={db}
        categories={categories}
        selectedId={selectedCategoryId}
        kind={kind}
        onSelect={setSelectedCategoryId}
        onChanged={reloadCategories}
      />
      {repeatOpen ? (
        <RepeatSheet
          visible
          value={repeat}
          occurredOn={occurredOn}
          onChange={setRepeat}
          onCustom={openRecurring}
          onClose={() => setRepeatOpen(false)}
        />
      ) : null}
      {ACCOUNTS_UI && !editingId && accountPickerOpen ? <AccountPicker accounts={accounts} selectedId={accountTargetId ?? ''} visible={accountPickerOpen} onSelect={id => { const account = accounts.find(item => item.id === id); setAccountTargetId(id); setAccountName(account?.name ?? ''); setSelectedAccountId(id); setFxCurrency(null); setFxRateText(''); setFxRateTouched(false); }} onClose={() => setAccountPickerOpen(false)} /> : null}
      {!editingId && currencyPickerOpen ? <CurrencyPicker selected={captureCurrency} visible={currencyPickerOpen} onSelect={code => setFxCurrency(code)} onClose={() => setCurrencyPickerOpen(false)} /> : null}
    </>
  );
}
