import React, { useEffect, useState } from 'react';
import { Alert, TextInput } from 'react-native';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import type Budget from '../../db/models/Budget';
import { budgetScopeOf, getBudgets, removeBudget, setBudget, type BudgetScope } from '../../db/budgets';
import { getBudgetSpentCents } from '../../db/queries';
import { currencyScale, isValidCurrencyCode, parseMinorUnits } from '../../utils/fx';
import { displayEquivalent, rateAgeLabel } from '../../utils/budgetDisplay';
import { formatCents } from '../../utils/currency';
import { budgetWindow, type BudgetPeriod } from '../../utils/schedule';
import { useSettings } from '../../state/useSettings';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import SheetScaffold from './SheetScaffold';
import { makeSheetUi } from './sheetUi.styles';
import { makeStyles } from './BudgetsSheet.styles';
import { useToast } from '../Toast';

interface BudgetConfigSheetProps {
  isOpen: boolean;
  onClose: () => void;
  db: Database;
  category: Category | null;
  presentation?: 'sheet' | 'page';
  /** Alcance preseleccionado (fila abierta desde la lista). */
  initialScope?: BudgetScope | null;
}

const PERIODS: BudgetPeriod[] = ['daily', 'weekly', 'monthly'];

/** Decimal local para el input: "20", "20.5", "20.555" (escala KWD). */
function minorToInputString(cents: number, scale: number): string {
  const div = 10 ** scale;
  const int = Math.trunc(cents / div);
  const frac = String(cents - int * div).padStart(scale, '0');
  return scale > 0 ? `${int}.${frac}` : `${int}`;
}

/** Configuración del presupuesto de UNA categoría y alcance (D-11). */
export default function BudgetConfigSheet({ isOpen, onClose, db, category, presentation = 'sheet', initialScope }: BudgetConfigSheetProps) {
  const ui = useThemedStyles(makeSheetUi);
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl } = useTranslation();
  const { showError } = useToast();
  const displayCurrency = useSettings(s => s.currency);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [scope, setScope] = useState<BudgetScope>(initialScope ?? { accountId: null, currency: 'USD' });
  const [budgetsForCategory, setBudgetsForCategory] = useState<Budget[]>([]);
  const [amountText, setAmountText] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [spent, setSpent] = useState(0);

  useEffect(() => {
    if (!isOpen || !category) {
      return;
    }
    let cancelled = false;
    (async () => {
      const [rows, activeAccounts] = await Promise.all([
        getBudgets(db),
        db.get<Account>('accounts').query().fetch(),
      ]);
      const mine = rows.filter(b => b.categoryId === category.id);
      const nextScope = initialScope ?? (mine[0] ? budgetScopeOf(mine[0]) : { accountId: null, currency: 'USD' });
      const current = mine.find(b => {
        const s = budgetScopeOf(b);
        return s.accountId === nextScope.accountId && s.currency === nextScope.currency;
      });
      const window = budgetWindow(current?.period ?? 'monthly', current?.intervalDays ?? 1, current?.intervalUnit ?? 'day', Date.now());
      const sp = current
        ? await getBudgetSpentCents(db, category.id, window, nextScope.currency, nextScope.accountId)
        : 0;
      if (cancelled) {
        return;
      }
      setAccounts(activeAccounts);
      setBudgetsForCategory(mine);
      setScope(nextScope);
      setAmountText(current ? minorToInputString(current.amountCents, currencyScale(nextScope.currency)) : '');
      setPeriod(current?.period ?? 'monthly');
      setSpent(sp);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, category, db]);

  if (!category) {
    return null;
  }

  const catKey = `category.${category.id}` as TranslationKey;
  const translated = t(catKey);
  const title = translated === catKey ? category.name : translated;

  // Chips de alcance: consolidado por cada divisa presente en cuentas (más el
  // consolidado USD del legado) y una cuenta concreta por cuenta activa.
  const consolidatedCurrencies = Array.from(
    new Set([
      'USD',
      ...accounts.map(a => a.currency),
      ...budgetsForCategory.map(b => budgetScopeOf(b).currency),
    ].filter(isValidCurrencyCode)),
  ).sort();
  const scopeOptions: Array<{ key: string; scope: BudgetScope; label: string }> = [
    ...consolidatedCurrencies.map(currency => ({
      key: `consolidated:${currency}`,
      scope: { accountId: null, currency } as BudgetScope,
      label: t('budgets.scopeConsolidated', { currency }),
    })),
    ...accounts.map(account => ({
      key: `account:${account.id}`,
      scope: { accountId: account.id, currency: account.currency } as BudgetScope,
      label: `${account.name} · ${account.currency}`,
    })),
  ];

  const scale = currencyScale(scope.currency);
  const fmt = (cents: number, currency: string) => formatCents(cents, currency, intl, currencyScale(currency));
  let baseCents = 0;
  try {
    baseCents = amountText === '' ? 0 : parseMinorUnits(amountText, scale);
  } catch {
    baseCents = 0;
  }
  const pct = baseCents > 0 ? Math.min(spent / baseCents, 1) : 0;
  const over = baseCents > 0 && spent > baseCents;
  // Equivalente solo informativo (D-11): nunca recalcula el progreso.
  const spentEquivalent = spent > 0 ? displayEquivalent(spent, scope.currency, displayCurrency) : null;
  const targetEquivalent = baseCents > 0 ? displayEquivalent(baseCents, scope.currency, displayCurrency) : null;

  const save = async () => {
    try {
      await setBudget(db, category.id, baseCents, period, 1, 'day', scope);
      onClose();
    } catch (error) {
      showError(error, 'errors.budgetSave');
    }
  };
  const remove = () => {
    Alert.alert(t('entry.delete'), t('plan.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('entry.delete'),
        style: 'destructive',
        onPress: () => {
          removeBudget(db, category.id, scope)
            .then(onClose)
            .catch(error => showError(error, 'errors.budgetDelete'));
        },
      },
    ]);
  };

  const equivalentLabel = (eq: NonNullable<typeof spentEquivalent>): string => {
    const age = rateAgeLabel(eq.ageMs);
    return `${t('budgets.rateAge', { age: `${age.value} ${age.unit}` })}`;
  };

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      accent={palette.budget}
      accentSoft={palette.budgetSoft}
      closeTestID="budget-config-close"
      presentation={presentation}>
      <Box style={styles.configBody}>
        <Text style={ui.section}>{t('budgets.set')}</Text>
        <TextInput
          testID="budget-config-amount"
          style={ui.input}
          keyboardType="decimal-pad"
          value={amountText}
          onChangeText={setAmountText}
          placeholder="0"
          placeholderTextColor={palette.muted}
          accessibilityLabel={`${t('budgets.set')} · ${scope.currency}`}
        />

        <Text style={ui.section}>{t('budgets.scope')}</Text>
        <Box style={styles.periodRow}>
          {scopeOptions.map(option => {
            const active = scope.accountId === option.scope.accountId && scope.currency === option.scope.currency;
            return (
              <Pressable
                key={option.key}
                testID={`budget-scope-${option.key}`}
                style={[ui.chip, styles.periodChip, active && ui.chipActive]}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: active }}
                onPress={() => setScope(option.scope)}>
                <Text style={[ui.chipText, active && ui.chipTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </Box>

        <Text style={ui.section}>{t('budgets.period')}</Text>
        <Box style={styles.periodRow}>
          {PERIODS.map(p => {
            const active = period === p;
            return (
              <Pressable
                key={p}
                testID={`budget-config-period-${p}`}
                style={[ui.chip, styles.periodChip, active && ui.chipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setPeriod(p)}>
                <Text style={[ui.chipText, active && ui.chipTextActive]}>
                  {t(`budgets.period.${p}` as 'budgets.period.monthly')}
                </Text>
              </Pressable>
            );
          })}
        </Box>

        {baseCents > 0 ? (
          <>
            <Box style={styles.barTrack}>
              <Box
                style={[styles.barFill, !over && styles.barFillOk, { width: `${pct * 100}%` }]}
              />
            </Box>
            <Box style={styles.metaRow}>
              <Text style={ui.rowMeta}>{`${fmt(spent, scope.currency)} / ${fmt(baseCents, scope.currency)}`}</Text>
              {over ? (
                <Text style={[ui.rowMeta, { color: palette.expense }]}>{t('budgets.over')}</Text>
              ) : null}
            </Box>
            {spentEquivalent && targetEquivalent ? (
              <Text style={ui.rowMeta} accessibilityLabel={equivalentLabel(spentEquivalent)}>
                {`≈ ${fmt(spentEquivalent.cents, spentEquivalent.currency)} / ${fmt(targetEquivalent.cents, targetEquivalent.currency)} · ${equivalentLabel(spentEquivalent)}`}
              </Text>
            ) : null}
          </>
        ) : null}

        <Pressable testID="budget-config-save" style={[ui.actionButton, styles.saveButton]} onPress={save}>
          <Text style={ui.actionButtonText}>{t('common.save')}</Text>
        </Pressable>
        <Pressable testID="budget-config-delete" style={[ui.actionButton, styles.deleteButton]} onPress={remove}>
          <Text style={[ui.actionButtonText, { color: palette.expense }]}>{t('entry.delete')}</Text>
        </Pressable>
      </Box>
    </SheetScaffold>
  );
}
