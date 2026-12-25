import React, { useEffect, useState } from 'react';
import { Alert, Pressable } from 'react-native';
import { Box, Text } from '@gluestack-ui/themed';
import { Trash2 } from 'react-native-feather';
import type { Database } from '@nozbe/watermelondb';
import { Q } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import type Budget from '../../db/models/Budget';
import type Goal from '../../db/models/Goal';
import { budgetScopeOf, getBudgetProgressCents, getBudgets, type BudgetScope } from '../../db/budgets';
import { getGoals, getGoalProgressCents, removeGoal } from '../../db/goals';
import { formatCents, sumSafeCents } from '../../utils/currency';
import { currencyScale } from '../../utils/fx';
import { displayEquivalent, rateAgeLabel } from '../../utils/budgetDisplay';
import { useSettings } from '../../state/useSettings';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { CategoryIcon, MaterialIcon } from '../icons';
import BudgetConfigSheet from './BudgetConfigSheet';
import GoalsConfigSheet from './GoalsConfigSheet';
import SheetScaffold from './SheetScaffold';
import { makeSheetUi } from './sheetUi.styles';
import { makeStyles } from './BudgetsSheet.styles';
import { useToast } from '../Toast';

interface BudgetsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  db: Database;
  /** `embedded`: dentro de Plan, que ya pone barra y pestañas y elige `section`. */
  presentation?: 'sheet' | 'embedded';
  section?: 'budgets' | 'goals';
}

/** Lista de presupuestos con alcance D-11; se configura en un modal dedicado. */
export default function BudgetsSheet({ isOpen, onClose, db, presentation = 'sheet', section }: BudgetsSheetProps) {
  const ui = useThemedStyles(makeSheetUi);
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl } = useTranslation();
  const { showError } = useToast();
  const displayCurrency = useSettings(s => s.currency);

  const [cats, setCats] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [spent, setSpent] = useState<Record<string, number>>({});
  const [configCat, setConfigCat] = useState<Category | null>(null);
  const [configScope, setConfigScope] = useState<BudgetScope | null>(null);
  const [goals, setGoals] = useState<{ goal: Goal; progress: number }[]>([]);
  const [goalConfigOpen, setGoalConfigOpen] = useState(false);
  const [ownView, setView] = useState<'budgets' | 'goals'>('budgets');
  const view = section ?? ownView;

  const fmt = (cents: number, currency: string) => formatCents(cents, currency, intl, currencyScale(currency));
  const fmtEquivalent = (cents: number, eq: NonNullable<ReturnType<typeof displayEquivalent>>) => {
    const age = rateAgeLabel(eq.ageMs);
    return `≈ ${fmt(cents, eq.currency)} · ${t('budgets.rateAge', { age: `${age.value} ${age.unit}` })}`;
  };

  // Total mensual por divisa contable: nunca se suman divisas entre sí (D-11).
  const monthlyTotals: Array<{ currency: string; cents: number }> = Object.entries(
    budgets
      .filter(b => b.period === 'monthly' || !b.period)
      .reduce<Record<string, number[]>>((acc, b) => {
        const currency = budgetScopeOf(b).currency;
        (acc[currency] ??= []).push(b.amountCents);
        return acc;
      }, {}),
  ).map(([currency, values]) => ({ currency, cents: sumSafeCents(values) }));

  const categoryLabel = (cat: Category) => {
    const key = `category.${cat.id}` as TranslationKey;
    const translated = t(key);
    return translated === key ? cat.name : translated;
  };
  const unlimited = cats.filter(cat => !cat.isHidden && !budgets.some(b => b.categoryId === cat.id));

  const planTabs = (
    <Box style={styles.segmentRow}>
      {(['budgets', 'goals'] as const).map(tab => {
        const active = view === tab;
        return (
          <Pressable
            key={tab}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active && styles.segmentActive]}
            onPress={() => setView(tab)}>
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
              {t(tab === 'budgets' ? 'budgets.title' : 'goals.title')}
            </Text>
          </Pressable>
        );
      })}
    </Box>
  );

  const load = async () => {
    const [categories, accountList, budgetList, goalList] = await Promise.all([
      db
        .get<Category>('categories')
        .query(Q.where('kind', 'expense'), Q.sortBy('sort_order', Q.asc))
        .fetch(),
      db.get<Account>('accounts').query().fetch(),
      getBudgets(db),
      getGoals(db),
    ]);
    const spentMap: Record<string, number> = {};
    for (const b of budgetList) {
      spentMap[b.id] = await getBudgetProgressCents(db, b);
    }
    const goalProgress = await Promise.all(
      goalList.map(async goal => ({ goal, progress: await getGoalProgressCents(db, goal) })),
    );
    setCats(categories);
    setAccounts(accountList);
    setBudgets(budgetList);
    setSpent(spentMap);
    setGoals(goalProgress);
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    load().catch(error => showError(error, 'errors.budgetsLoad'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, db]);

  const accountName = (id: string | null | undefined) => accounts.find(a => a.id === id)?.name ?? '';
  const scopeLabel = (scope: BudgetScope) =>
    scope.accountId
      ? `${accountName(scope.accountId)} · ${scope.currency}`
      : t('budgets.scopeConsolidated', { currency: scope.currency });

  return (
    <>
      <SheetScaffold
        isOpen={isOpen}
        onClose={onClose}
        title={t('plan.title')}
        accent={palette.budget}
        accentSoft={palette.budgetSoft}
        closeTestID="budgets-close"
        presentation={presentation}
        fixedContent={section ? undefined : planTabs}>
        <Box style={ui.body}>
          {view === 'budgets' ? (
            <>
              <Box style={styles.totalCard}>
                <Text style={styles.totalLabel}>{t('plan.monthlyBudget')}</Text>
                {monthlyTotals.map(({ currency, cents }) => {
                  const eq = displayEquivalent(cents, currency, displayCurrency);
                  return (
                    <Box key={currency}>
                      <Text style={styles.totalAmount}>{fmt(cents, currency)}</Text>
                      {eq ? <Text style={styles.totalNote}>{fmtEquivalent(eq.cents, eq)}</Text> : null}
                    </Box>
                  );
                })}
                <Text style={styles.totalNote}>{t('plan.budgetNote')}</Text>
              </Box>
              {cats.map(cat => {
                const label = categoryLabel(cat);
                const mine = budgets.filter(b => b.categoryId === cat.id);
                return mine.map(budget => {
                  const sp = spent[budget.id] ?? 0;
                  const b = budget.amountCents;
                  const scope = budgetScopeOf(budget);
                  const over = b > 0 && sp > b;
                  const period = budget.period ?? 'monthly';
                  const interval = budget.intervalDays ?? 1;
                  const unit = budget.intervalUnit ?? 'day';
                  const periodLabel =
                    period === 'custom'
                      ? `${interval} ${t(`period.${unit}` as 'period.day')}`
                      : t(`budgets.period.${period}` as 'budgets.period.monthly');
                  const eq = displayEquivalent(sp, scope.currency, displayCurrency);
                  return (
                    <Pressable
                      key={budget.id}
                      testID={`budget-row-${cat.id}-${scope.accountId ?? 'all'}`}
                      style={styles.budgetCard}
                      accessibilityLabel={`${label} · ${scopeLabel(scope)}`}
                      onPress={() => {
                        setConfigScope(scope);
                        setConfigCat(cat);
                      }}>
                      <CategoryIcon id={cat.id} icon={cat.icon} color={palette.ink} size={20} />
                      <Box style={ui.spacer}>
                        <Text style={ui.rowTitle}>{label}</Text>
                        <Text style={ui.rowMeta}>{scopeLabel(scope)}</Text>
                        {b > 0 ? (
                          <>
                            <Box style={styles.barTrack}>
                              <Box
                                style={[
                                  styles.barFill,
                                  !over && styles.barFillOk,
                                  over && { backgroundColor: palette.expense },
                                  { width: `${Math.min(sp / b, 1) * 100}%` },
                                ]}
                              />
                            </Box>
                            <Box style={styles.metaRow}>
                              <Text style={ui.rowMeta}>{`${fmt(sp, scope.currency)} / ${fmt(b, scope.currency)}`}</Text>
                              <Text style={[ui.rowMeta, over && { color: palette.expense }]}>
                                {periodLabel}
                              </Text>
                            </Box>
                            {eq ? <Text style={ui.rowMeta}>{fmtEquivalent(eq.cents, eq)}</Text> : null}
                          </>
                        ) : (
                          <Text style={ui.rowMeta}>{t('budgets.setBudget')}</Text>
                        )}
                      </Box>
                      <Text style={styles.editText}>{`${t('plan.edit')} ›`}</Text>
                    </Pressable>
                  );
                });
              })}
              {unlimited.length > 0 ? (
                <>
                  <Text style={styles.unlimitedTitle}>{t('budgets.unlimited')}</Text>
                  <Box style={styles.unlimitedChips}>
                    {unlimited.map(cat => (
                      <Pressable
                        key={cat.id}
                        testID={`budget-row-${cat.id}`}
                        style={styles.unlimitedChip}
                        accessibilityRole="button"
                        accessibilityLabel={`${categoryLabel(cat)}: ${t('budgets.setBudget')}`}
                        hitSlop={6}
                        onPress={() => {
                          setConfigScope(null);
                          setConfigCat(cat);
                        }}>
                        <MaterialIcon name="add" color={palette.primary} size={18} />
                        <Text style={styles.unlimitedText}>{categoryLabel(cat)}</Text>
                      </Pressable>
                    ))}
                  </Box>
                </>
              ) : null}
            </>
          ) : (
            <>
              {goals.length === 0 ? (
                <Box style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>{t('plan.goalsIntro')}</Text>
                  <Text style={styles.emptyBody}>{t('plan.goalsBody')}</Text>
                </Box>
              ) : null}
          {goals.map(({ goal, progress }) => {
            const pct = goal.targetCents > 0 ? Math.min(progress / goal.targetCents, 1) : 0;
            const reached = progress >= goal.targetCents;
            const goalCurrency = goal.currencyCode ?? 'USD';
            const goalScale = currencyScale(goalCurrency);
            const goalFmt = (cents: number) => formatCents(cents, goalCurrency, intl, goalScale);
            const eq = displayEquivalent(progress, goalCurrency, displayCurrency);
            const goalScope: BudgetScope = { accountId: goal.accountId ?? null, currency: goalCurrency };
            const deadlineLabel = goal.deadline
              ? new Date(goal.deadline).toLocaleDateString(
                  intl,
                  { day: '2-digit', month: 'short', year: 'numeric' },
                )
              : '';
            return (
              <Box key={goal.id} style={[ui.row, styles.goalCard]}>
                <Box style={ui.spacer}>
                  <Box style={styles.titleRow}>
                    <Text style={ui.rowTitle}>{goal.name}</Text>
                    <Pressable
                      testID={`goal-delete-${goal.id}`}
                      accessibilityLabel={`${t('entry.delete')}: ${goal.name}`}
                      onPress={() =>
                        Alert.alert(t('entry.delete'), t('goals.deleteConfirm'), [
                          { text: t('common.cancel'), style: 'cancel' },
                          {
                            text: t('entry.delete'),
                            style: 'destructive',
                            onPress: () => {
                              removeGoal(db, goal.id)
                                .then(load)
                                .catch(error => showError(error, 'errors.goalDelete'));
                            },
                          },
                        ])
                      }>
                      <Trash2 width={18} height={18} color={palette.expense} strokeWidth={2} />
                    </Pressable>
                  </Box>
                  <Text style={ui.rowMeta}>{scopeLabel(goalScope)}</Text>
                  <Box style={styles.barTrack}>
                    <Box
                      style={[
                        styles.barFill,
                        reached && styles.barFillOk,
                        { width: `${pct * 100}%` },
                      ]}
                    />
                  </Box>
                  <Box style={styles.metaRow}>
                    <Text style={ui.rowMeta}>{`${goalFmt(progress)} / ${goalFmt(goal.targetCents)}`}</Text>
                    {deadlineLabel ? <Text style={ui.rowMeta}>{deadlineLabel}</Text> : null}
                  </Box>
                  {eq ? <Text style={ui.rowMeta}>{fmtEquivalent(eq.cents, eq)}</Text> : null}
                </Box>
              </Box>
            );
          })}
              <Pressable
                testID="goal-add"
                style={styles.goalAddButton}
                accessibilityLabel={t('goals.add')}
                onPress={() => setGoalConfigOpen(true)}>
                <Text style={styles.goalAddText}>{t('goals.add')}</Text>
              </Pressable>
            </>
          )}
        </Box>
      </SheetScaffold>
      <BudgetConfigSheet
        isOpen={configCat !== null}
        category={configCat}
        initialScope={configScope}
        db={db}
        presentation="sheet"
        onClose={() => {
          setConfigCat(null);
          setConfigScope(null);
          load().catch(error => showError(error, 'errors.budgetsLoad'));
        }}
      />
      <GoalsConfigSheet
        isOpen={goalConfigOpen}
        db={db}
        presentation="sheet"
        onClose={() => {
          setGoalConfigOpen(false);
          load().catch(error => showError(error, 'errors.budgetsLoad'));
        }}
      />
    </>
  );
}
