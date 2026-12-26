import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import type Budget from '../../db/models/Budget';
import { budgetScopeOf, getBudgets, removeBudget, setBudget, type BudgetScope } from '../../db/budgets';
import { getBudgetSpentCents } from '../../db/queries';
import { currencyScale, isValidCurrencyCode, parseMinorUnits } from '../../utils/fx';
import {
  currencySymbol, displayEquivalent, formatPlainCents, rateAgeLabel,
} from '../../utils/budgetDisplay';
import { formatCents } from '../../utils/currency';
import { budgetWindow, type BudgetPeriod } from '../../utils/schedule';
import { useSettings } from '../../state/useSettings';
import { useTranslation } from '../../i18n';
import { planT, type PlanKey } from '../../i18n/screens/plan';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { MaterialIcon } from '../icons';
import { categoryLabel } from '../categoryLabel';
import SheetScaffold from './SheetScaffold';
import { Button, Segmented } from './kit';
import { BigAmount, SheetTitle } from './BudgetsSheet.parts';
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

const PERIODS = ['daily', 'weekly', 'monthly'] as const;
const PERIOD_LABEL = { daily: 'everyDay', weekly: 'everyWeek', monthly: 'everyMonth' } as const;
const SPENT_LABEL = { daily: 'spentDay', weekly: 'spentWeek', monthly: 'spentMonth', custom: 'spentMonth' } as const;

/** Decimal local para el input: "20", "20.5", "20.555" (escala KWD). */
function minorToInputString(cents: number, scale: number): string {
  const div = 10 ** scale;
  const int = Math.trunc(cents / div);
  const frac = String(cents - int * div).padStart(scale, '0');
  return scale > 0 ? `${int}.${frac}` : `${int}`;
}

/** Salto entre montos sugeridos, en unidad menor: proporcional al límite actual. */
function stepFor(cents: number, scale: number): number {
  return (cents >= 100 * 10 ** scale ? 50 : 10) * 10 ** scale;
}

/** Configuración del presupuesto de UNA categoría y alcance (D-11). */
export default function BudgetConfigSheet({ isOpen, onClose, db, category, presentation = 'sheet', initialScope }: BudgetConfigSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl, locale } = useTranslation();
  const { showError } = useToast();
  const displayCurrency = useSettings(s => s.currency);
  const p = (key: PlanKey, params?: Record<string, string | number>) => planT(locale, key, params);
  const inputRef = useRef<TextInput>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [scope, setScope] = useState<BudgetScope>(initialScope ?? { accountId: null, currency: 'USD' });
  const [budgetsForCategory, setBudgetsForCategory] = useState<Budget[]>([]);
  const [amountText, setAmountText] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [spent, setSpent] = useState(0);
  const [choosingScope, setChoosingScope] = useState(false);

  const budgetFor = (rows: Budget[], target: BudgetScope) =>
    rows.find(b => {
      const s = budgetScopeOf(b);
      return s.accountId === target.accountId && s.currency === target.currency;
    });
  const show = (rows: Budget[], target: BudgetScope) => {
    const current = budgetFor(rows, target);
    setScope(target);
    setAmountText(current ? minorToInputString(current.amountCents, currencyScale(target.currency)) : '');
    setPeriod(current?.period ?? 'monthly');
  };

  useEffect(() => {
    if (!isOpen || !category) {
      return;
    }
    let cancelled = false;
    setChoosingScope(false);
    (async () => {
      const [rows, activeAccounts] = await Promise.all([
        getBudgets(db),
        db.get<Account>('accounts').query().fetch(),
      ]);
      const mine = rows.filter(b => b.categoryId === category.id);
      if (cancelled) {
        return;
      }
      setAccounts(activeAccounts);
      setBudgetsForCategory(mine);
      show(mine, initialScope ?? (mine[0] ? budgetScopeOf(mine[0]) : { accountId: null, currency: 'USD' }));
    })().catch(error => showError(error, 'errors.budgetsLoad'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, category, db]);

  useEffect(() => {
    if (!isOpen || !category) {
      return;
    }
    let cancelled = false;
    const window = budgetWindow(period, 1, 'day', Date.now());
    getBudgetSpentCents(db, category.id, window, scope.currency, scope.accountId)
      .then(value => { if (!cancelled) { setSpent(value); } })
      .catch(error => showError(error, 'errors.budgetsLoad'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, category, db, period, scope.accountId, scope.currency]);

  if (!category) {
    return null;
  }

  const title = p('limitOf', { category: categoryLabel(category, t) });
  const current = budgetFor(budgetsForCategory, scope);

  // Alcances: consolidado por cada divisa presente en cuentas (más el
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
  const scopeValue = scope.accountId
    ? `${accounts.find(a => a.id === scope.accountId)?.name ?? ''} · ${scope.currency}`
    : p('allIn', { currency: scope.currency });

  const scale = currencyScale(scope.currency);
  const plain = (cents: number) => formatPlainCents(cents, intl, scale);
  let baseCents = 0;
  try {
    baseCents = amountText === '' ? 0 : parseMinorUnits(amountText, scale);
  } catch {
    baseCents = 0;
  }
  const pct = baseCents > 0 ? Math.min(spent / baseCents, 1) : 0;
  const over = baseCents > 0 && spent > baseCents;
  // Equivalente solo informativo (D-11): nunca recalcula el progreso.
  const equivalent = spent > 0 ? displayEquivalent(spent, scope.currency, displayCurrency) : null;
  const age = equivalent ? rateAgeLabel(equivalent.ageMs) : null;

  const anchor = current?.amountCents ?? 0;
  const step = stepFor(anchor || baseCents, scale);
  const suggestions = anchor > 0 ? [anchor - step, anchor, anchor + step].filter(value => value > 0) : [];
  const nudge = (delta: number) => setAmountText(minorToInputString(Math.max(baseCents + delta, 0), scale));
  const monthName = new Date().toLocaleDateString(intl, { month: 'long' });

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

  const amount = (
    <View style={styles.limitCopy}>
      <BigAmount
        inputRef={inputRef}
        testID="budget-config-amount"
        size={IOS ? 38 : 45}
        value={amountText}
        onChangeText={setAmountText}
        symbol={currencySymbol(scope.currency, intl)}
        accessibilityLabel={`${t('budgets.set')} · ${scope.currency}`}
      />
      <Text style={styles.context}>{p(SPENT_LABEL[period], { amount: plain(spent), month: monthName })}</Text>
      {equivalent && age ? (
        <Text style={styles.context}>
          {`≈ ${formatCents(equivalent.cents, equivalent.currency, intl, currencyScale(equivalent.currency))} · ${t('budgets.rateAge', { age: `${age.value} ${age.unit}` })}`}
        </Text>
      ) : null}
    </View>
  );
  const scopeRow = (
    <Pressable testID="budget-config-scope" style={styles.cellRow} accessibilityRole="button"
      accessibilityLabel={`${p('accounts')}: ${scopeValue}`} onPress={() => setChoosingScope(open => !open)}>
      {IOS ? null : <MaterialIcon name="account_balance_wallet" color={palette.muted} size={24} />}
      <View style={styles.cellCopy}>
        <Text style={styles.cellTitle}>{p('accounts')}</Text>
        {IOS ? null : <Text style={styles.cellValue}>{scopeValue}</Text>}
      </View>
      {IOS ? <Text style={styles.cellValue}>{scopeValue}</Text> : null}
      <MaterialIcon name="chevron_right" color={palette.muted} size={IOS ? 18 : 24} />
    </Pressable>
  );

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      accent={palette.budget}
      accentSoft={palette.budgetSoft}
      closeTestID="budget-config-close"
      showSheetTitle={false}
      presentation={presentation}>
      <SheetTitle title={title} closeLabel={t('common.close')} closeTestID="budget-config-close" onClose={onClose}
        confirm={{ label: p('saveLimit'), testID: 'budget-config-save', onPress: save }} />
      <View style={styles.sheetBody}>
        <View style={styles.limit}>
          {IOS ? (
            <Pressable testID="budget-config-less" style={styles.stepper} accessibilityRole="button"
              accessibilityLabel={p('less')} onPress={() => nudge(-10 * 10 ** scale)}>
              <View style={styles.minus} />
            </Pressable>
          ) : null}
          {amount}
          {IOS ? (
            <Pressable testID="budget-config-more" style={styles.stepper} accessibilityRole="button"
              accessibilityLabel={p('more')} onPress={() => nudge(10 * 10 ** scale)}>
              <MaterialIcon name="add" color={palette.ink} size={22} />
            </Pressable>
          ) : null}
        </View>

        {IOS ? (
          <View style={styles.bar}>
            <View style={[styles.barFill, { flex: pct }, over && { backgroundColor: palette.warn }]} />
            <View style={{ flex: 1 - pct }} />
          </View>
        ) : (
          <View style={styles.suggestions}>
            {suggestions.map(value => {
              const selected = value === baseCents;
              const label = formatPlainCents(value, intl, value % 10 ** scale === 0 ? 0 : scale);
              return (
                <Pressable key={value} testID={`budget-config-suggestion-${value}`}
                  style={[styles.suggestionChip, selected && styles.suggestionSelected]} hitSlop={8}
                  accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label}
                  onPress={() => setAmountText(minorToInputString(value, scale))}>
                  {selected ? <MaterialIcon name="check" color={palette.ink} size={18} /> : null}
                  <Text style={styles.chipText}>{label}</Text>
                </Pressable>
              );
            })}
            <Pressable testID="budget-config-other" style={styles.suggestionChip} hitSlop={8} accessibilityRole="button"
              accessibilityLabel={p('otherAmount')} onPress={() => { setAmountText(''); inputRef.current?.focus(); }}>
              <Text style={styles.chipText}>{p('otherAmount')}</Text>
            </Pressable>
          </View>
        )}
        {over ? <Text style={[styles.context, { color: palette.warn }]}>{t('budgets.over')}</Text> : null}

        <View>
          <Text style={styles.sectionLabel}>{p('renews')}</Text>
          {IOS ? (
            <Segmented testIDPrefix="budget-config-period" value={period} onChange={setPeriod}
              options={PERIODS.map(id => ({ id: id as BudgetPeriod, label: p(PERIOD_LABEL[id]) }))} />
          ) : (
            <View style={styles.group}>
              {PERIODS.map((id, index) => {
                const selected = period === id;
                return (
                  <Pressable key={id} testID={`budget-config-period-${id}`}
                    style={[styles.groupOption, index === 0 && styles.groupFirst, index === PERIODS.length - 1 && styles.groupLast, selected && styles.groupSelected]}
                    accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={p(PERIOD_LABEL[id])}
                    onPress={() => setPeriod(id)}>
                    <Text style={[styles.groupText, selected && styles.groupTextSelected]}>{p(PERIOD_LABEL[id])}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.cell}>
          {scopeRow}
          {choosingScope ? scopeOptions.map(option => {
            const active = scope.accountId === option.scope.accountId && scope.currency === option.scope.currency;
            return (
              <Pressable key={option.key} testID={`budget-scope-${option.key}`} style={styles.cellRow}
                accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ selected: active }}
                onPress={() => { show(budgetsForCategory, option.scope); setChoosingScope(false); }}>
                <Text style={[styles.cellTitle, styles.cellCopy]}>{option.label}</Text>
                {active ? <MaterialIcon name="check" color={palette.primary} size={20} /> : null}
              </Pressable>
            );
          }) : null}
        </View>

        {IOS ? null : <Button label={p('saveLimit')} testID="budget-config-save" onPress={save} />}
        {current ? (
          <View style={styles.cell}>
            <Pressable testID="budget-config-delete" style={[styles.cellRow, !IOS && { justifyContent: 'center', minHeight: 48 }]}
              accessibilityRole="button" accessibilityLabel={p('removeLimit')} onPress={remove}>
              <Text style={styles.remove}>{p('removeLimit')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </SheetScaffold>
  );
}
