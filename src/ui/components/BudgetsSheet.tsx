import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { Q } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type Category from '../../db/models/Category';
import type Budget from '../../db/models/Budget';
import type Goal from '../../db/models/Goal';
import { budgetScopeOf, getBudgetProgressCents, getBudgets, type BudgetScope } from '../../db/budgets';
import { getGoals, getGoalProgressCents, removeGoal } from '../../db/goals';
import { sumSafeCents, formatCents } from '../../utils/currency';
import { currencyScale } from '../../utils/fx';
import {
  displayEquivalent, formatPlainCents, monthlyPaceCents, monthProgress, monthsUntil, rateAgeLabel,
} from '../../utils/budgetDisplay';
import { useSettings } from '../../state/useSettings';
import { useTranslation } from '../../i18n';
import { planT, type PlanKey } from '../../i18n/screens/plan';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { CategoryIcon, Icon, MaterialIcon } from '../icons';
import { categoryLabel } from '../categoryLabel';
import BudgetConfigSheet from './BudgetConfigSheet';
import GoalsConfigSheet from './GoalsConfigSheet';
import RecurringSheet from './RecurringSheet';
import SheetScaffold from './SheetScaffold';
import { Button, Row, Segmented } from './kit';
import { AddAction, EmptyCard, IconBadge, ProgressRing, SheetTitle } from './BudgetsSheet.parts';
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

/** Estable: RecurringSheet reinicia el formulario cuando cambia `initial`. */
const NEW_RECURRING = { kind: 'expense' } as const;

interface GoalRow { goal: Goal; progress: number }

/** Límites (D-11) y metas de Plan. Cada importe queda en su divisa contable. */
export default function BudgetsSheet({ isOpen, onClose, db, presentation = 'sheet', section }: BudgetsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl, locale } = useTranslation();
  const { showError } = useToast();
  const displayCurrency = useSettings(s => s.currency);
  const p = (key: PlanKey, params?: Record<string, string | number>) => planT(locale, key, params);

  const [cats, setCats] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [spent, setSpent] = useState<Record<string, number>>({});
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [ruleCount, setRuleCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [configCat, setConfigCat] = useState<Category | null>(null);
  const [configScope, setConfigScope] = useState<BudgetScope | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [goalForm, setGoalForm] = useState<{ goal: Goal | null } | null>(null);
  const [goalMenu, setGoalMenu] = useState<Goal | null>(null);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [ownView, setView] = useState<'budgets' | 'goals'>('budgets');
  const view = section ?? ownView;

  const fmt = (cents: number, currency: string) => formatCents(cents, currency, intl, currencyScale(currency));
  const plain = (cents: number, currency: string) => formatPlainCents(cents, intl, currencyScale(currency));
  const equivalentLabel = (cents: number, currency: string) => {
    const eq = displayEquivalent(cents, currency, displayCurrency);
    if (!eq) {
      return null;
    }
    const age = rateAgeLabel(eq.ageMs);
    return `≈ ${fmt(eq.cents, eq.currency)} · ${t('budgets.rateAge', { age: `${age.value} ${age.unit}` })}`;
  };

  const load = async () => {
    const [categories, accountList, budgetList, goalList, rules] = await Promise.all([
      db
        .get<Category>('categories')
        .query(Q.where('kind', 'expense'), Q.sortBy('sort_order', Q.asc))
        .fetch(),
      db.get<Account>('accounts').query().fetch(),
      getBudgets(db),
      getGoals(db),
      db.get('recurring_rules').query().fetchCount(),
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
    setRuleCount(rules);
    setLoaded(true);
  };
  const reload = () => { load().catch(error => showError(error, 'errors.budgetsLoad')); };

  useEffect(() => {
    if (isOpen) {
      reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, db]);

  const accountName = (id: string | null | undefined) => accounts.find(a => a.id === id)?.name ?? '';
  const scopeLabel = (scope: BudgetScope) =>
    scope.accountId
      ? `${accountName(scope.accountId)} · ${scope.currency}`
      : t('budgets.scopeConsolidated', { currency: scope.currency });
  // El diseño no rotula el alcance; solo hace falta cuando no es el obvio.
  const scopeCount = new Set(budgets.map(b => { const s = budgetScopeOf(b); return `${s.accountId}:${s.currency}`; })).size;
  const scopeMatters = (scope: BudgetScope) =>
    scope.accountId !== null || scope.currency !== displayCurrency || scopeCount > 1;

  const today = monthProgress(Date.now());
  const monthName = new Date().toLocaleDateString(intl, { month: 'long' });

  // Lo que queda este mes, por divisa contable: nunca se suman divisas entre sí (D-11).
  const monthly = budgets.filter(b => (b.period ?? 'monthly') === 'monthly' && b.amountCents > 0);
  const totals = Array.from(new Set(monthly.map(b => budgetScopeOf(b).currency))).map(currency => {
    const mine = monthly.filter(b => budgetScopeOf(b).currency === currency);
    const limit = sumSafeCents(mine.map(b => b.amountCents));
    return { currency, limit, left: limit - sumSafeCents(mine.map(b => spent[b.id] ?? 0)) };
  });

  const unlimited = cats.filter(cat => !cat.isHidden && !budgets.some(b => b.categoryId === cat.id));
  const openLimit = (cat: Category, scope: BudgetScope | null) => {
    setChooserOpen(false);
    setConfigScope(scope);
    setConfigCat(cat);
  };

  const rows = cats.flatMap(cat => budgets.filter(b => b.categoryId === cat.id).map(budget => ({ cat, budget })));

  const budgetList = (
    <>
      {totals.map(({ currency, limit, left }) => (
        <View key={currency} style={styles.left}>
          <Text style={styles.leftLabel}>{p(left < 0 ? 'overIn' : 'leftIn', { month: monthName })}</Text>
          <Text style={styles.leftAmount}>{fmt(Math.abs(left), currency)}</Text>
          <Text style={styles.leftLabel}>
            {left > 0
              ? p('ofTotalPerDay', { total: fmt(limit, currency), perDay: plain(Math.floor(left / today.left), currency) })
              : p('ofTotal', { total: fmt(limit, currency) })}
          </Text>
          {equivalentLabel(Math.abs(left), currency)
            ? <Text style={styles.meta}>{equivalentLabel(Math.abs(left), currency)}</Text> : null}
        </View>
      ))}
      {rows.length > 0 ? (
        <View style={styles.list}>
          {rows.map(({ cat, budget }, index) => {
            const label = categoryLabel(cat, t);
            const sp = spent[budget.id] ?? 0;
            const limit = budget.amountCents;
            const scope = budgetScopeOf(budget);
            const over = sp > limit;
            const period = budget.period ?? 'monthly';
            const fraction = limit > 0 ? Math.min(sp / limit, 1) : 0;
            const extra = [
              scopeMatters(scope) ? scopeLabel(scope) : null,
              period === 'monthly' ? null
                : period === 'custom'
                  ? `${budget.intervalDays ?? 1} ${t(`period.${budget.intervalUnit ?? 'day'}` as 'period.day')}`
                  : t(`budgets.period.${period}` as 'budgets.period.daily'),
            ].filter(Boolean);
            const equivalent = equivalentLabel(sp, scope.currency);
            const state = over
              ? p('overBy', { amount: plain(sp - limit, scope.currency) })
              : p('remaining', { amount: plain(limit - sp, scope.currency) });
            return (
              <Pressable
                key={budget.id}
                testID={`budget-row-${cat.id}-${scope.accountId ?? 'all'}`}
                style={styles.budgetRow}
                accessibilityRole="button"
                accessibilityLabel={`${label} · ${scopeLabel(scope)} · ${state}`}
                onPress={() => openLimit(cat, scope)}>
                <IconBadge size={IOS ? 38 : 40} background={over ? palette.warnSoft : palette.surface}>
                  <CategoryIcon id={cat.id} icon={cat.icon} color={over ? palette.warn : palette.ink} size={IOS ? 21 : 22} />
                </IconBadge>
                <View style={[styles.budgetBody, IOS && index > 0 && styles.budgetDivider]}>
                  <View style={styles.line}>
                    <Text style={styles.name} numberOfLines={1}>{label}</Text>
                    <View style={styles.state}>
                      {over ? <Icon name="AlertTriangle" color={palette.warn} size={16} /> : null}
                      <Text style={[styles.stateText, over && { color: palette.warn }]}>{state}</Text>
                    </View>
                  </View>
                  <View style={styles.progress}>
                    <View style={styles.bar}>
                      <View style={[styles.barFill, { flex: over ? 1 : fraction }, over && { backgroundColor: palette.warn }]} />
                      {!over && fraction < 1 ? <View style={[styles.barRest, { flex: 1 - fraction }]} /> : null}
                    </View>
                    {period === 'monthly' ? <View style={[styles.todayMark, { left: `${(today.day / today.days) * 100}%` }]} /> : null}
                  </View>
                  <Text style={styles.meta}>{p('spentOf', { spent: plain(sp, scope.currency), limit: plain(limit, scope.currency) })}</Text>
                  {extra.length > 0 ? <Text style={styles.meta}>{extra.join(' · ')}</Text> : null}
                  {equivalent ? <Text style={styles.meta}>{equivalent}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {monthly.length > 0 ? (
        <View style={styles.legend}>
          {IOS ? null : <View style={styles.legendMark} />}
          <Text style={styles.legendText}>{p(IOS ? 'todayMarkLong' : 'todayMark', { day: today.day, days: today.days })}</Text>
        </View>
      ) : null}
      {unlimited.length === 0 ? null : IOS ? (
        <Pressable testID="budget-set-limit" style={styles.setRow} accessibilityRole="button"
          accessibilityLabel={p('setLimit')} onPress={() => setChooserOpen(true)}>
          <MaterialIcon name="add" color={palette.primary} size={22} />
          <Text style={styles.setText}>{p('setLimit')}</Text>
          <Text style={styles.setValue}>{p('categoryCount', { count: unlimited.length })}</Text>
          <MaterialIcon name="chevron_right" color={palette.muted} size={18} />
        </Pressable>
      ) : (
        <View style={styles.without}>
          <Text style={styles.withoutTitle}>{t('budgets.unlimited')}</Text>
          <View style={styles.chips}>
            {unlimited.map(cat => (
              <Pressable
                key={cat.id}
                testID={`budget-row-${cat.id}`}
                style={styles.chip}
                accessibilityRole="button"
                accessibilityLabel={`${categoryLabel(cat, t)}: ${t('budgets.setBudget')}`}
                hitSlop={8}
                onPress={() => openLimit(cat, null)}>
                <MaterialIcon name="add" color={palette.primary} size={18} />
                <Text style={styles.chipText}>{categoryLabel(cat, t)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </>
  );

  // Meta destacada: la más cercana a cumplirse; el resto, en tarjetas.
  const fractionOf = ({ goal, progress }: GoalRow) =>
    goal.targetCents > 0 ? Math.min(Math.max(progress / goal.targetCents, 0), 1) : 0;
  const open = goals.filter(row => row.progress < row.goal.targetCents);
  const main = open.reduce<GoalRow | null>((best, row) => (!best || fractionOf(row) > fractionOf(best) ? row : best), null);
  const others = open.filter(row => row !== main);
  const reached = goals.filter(row => row.progress >= row.goal.targetCents);
  const currencyOf = (goal: Goal) => goal.currencyCode ?? 'USD';
  const goalScope = (goal: Goal) => {
    const scope = { accountId: goal.accountId ?? null, currency: currencyOf(goal) };
    return scope.accountId !== null || scope.currency !== displayCurrency ? scopeLabel(scope) : null;
  };
  const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(intl, { day: 'numeric', month: 'short', year: 'numeric' });
  const paceLabel = ({ goal, progress }: GoalRow) => {
    if (!goal.deadline) {
      return null;
    }
    if (goal.deadline < Date.now()) {
      return p('goalOverdue');
    }
    const pace = monthlyPaceCents(goal.targetCents - progress, monthsUntil(goal.deadline, Date.now()));
    return p('goalPace', { amount: fmt(pace, currencyOf(goal)) });
  };
  const goalExtras = (row: GoalRow) =>
    [goalScope(row.goal), equivalentLabel(row.progress, currencyOf(row.goal))].filter(Boolean)
      .map(text => <Text key={text} style={styles.meta}>{text}</Text>);
  const amounts = ({ goal, progress }: GoalRow) =>
    p('spentOf', { spent: plain(progress, currencyOf(goal)), limit: plain(goal.targetCents, currencyOf(goal)) });

  const goalList = (
    <>
      {goals.length === 0 && loaded ? (
        <EmptyCard icon="savings" title={p('emptyGoalsTitle')} body={p('emptyGoalsBody')} action={p('addGoal')}
          testID="goal-add" onPress={() => setGoalForm({ goal: null })} />
      ) : null}
      {main ? (
        <Pressable testID={`goal-row-${main.goal.id}`} style={styles.mainGoal} accessibilityRole="button"
          accessibilityLabel={`${main.goal.name} · ${Math.floor(fractionOf(main) * 100)} %`}
          onPress={() => setGoalMenu(main.goal)}>
          <ProgressRing fraction={fractionOf(main)} label={`${Math.floor(fractionOf(main) * 100)} %`} />
          <View style={styles.mainCopy}>
            <Text style={styles.mainName}>{main.goal.name}</Text>
            <Text style={styles.mainLeft}>{p('goalLeft', { amount: fmt(main.goal.targetCents - main.progress, currencyOf(main.goal)) })}</Text>
            <Text style={styles.meta}>{amounts(main)}</Text>
            {main.goal.includeBalance ? <Text style={styles.meta}>{p('countsBalance')}</Text> : null}
            {main.goal.deadline ? <Text style={styles.meta}>{dateLabel(main.goal.deadline)}</Text> : null}
            {paceLabel(main) ? <Text style={styles.goalText}>{paceLabel(main)}</Text> : null}
            {goalExtras(main)}
          </View>
        </Pressable>
      ) : null}
      {others.map(row => (
        <Pressable key={row.goal.id} testID={`goal-row-${row.goal.id}`} style={styles.goalCard} accessibilityRole="button"
          accessibilityLabel={`${row.goal.name} · ${Math.floor(fractionOf(row) * 100)} %`}
          onPress={() => setGoalMenu(row.goal)}>
          <View style={styles.line}>
            <Text style={styles.goalName}>{row.goal.name}</Text>
            <Text style={styles.percent}>{`${Math.floor(fractionOf(row) * 100)} %`}</Text>
          </View>
          <View style={styles.bar}>
            <View style={[styles.barFill, { flex: fractionOf(row) }]} />
            <View style={[styles.barRest, { flex: 1 - fractionOf(row) }]} />
          </View>
          <View style={styles.line}>
            <Text style={styles.meta}>{amounts(row)}</Text>
            {row.goal.deadline ? <Text style={styles.meta}>{dateLabel(row.goal.deadline)}</Text> : null}
          </View>
          {paceLabel(row) ? <Text style={styles.goalText}>{paceLabel(row)}</Text> : null}
          {goalExtras(row)}
        </Pressable>
      ))}
      {reached.map(row => (
        <Pressable key={row.goal.id} testID={`goal-row-${row.goal.id}`} style={styles.reached}
          onPress={() => setGoalMenu(row.goal)}>
          <IconBadge size={IOS ? 24 : 40} background={palette.income}>
            <MaterialIcon name="check" color={palette.onAction} size={IOS ? 16 : 24} />
          </IconBadge>
          <View style={styles.reachedCopy}>
            <Text style={styles.goalName}>{row.goal.name}</Text>
            <Text style={styles.meta}>
              {row.progress > row.goal.targetCents
                ? p('reached', { amount: plain(row.progress - row.goal.targetCents, currencyOf(row.goal)) })
                : p('reachedExact')}
            </Text>
          </View>
          <Pressable testID={`goal-raise-${row.goal.id}`} style={styles.raise} accessibilityRole="button"
            accessibilityLabel={`${p('raiseGoal')}: ${row.goal.name}`} onPress={() => setGoalForm({ goal: row.goal })}>
            <Text style={styles.raiseText}>{p('raiseGoal')}</Text>
          </Pressable>
        </Pressable>
      ))}
      {IOS && goals.length > 0 ? <AddAction label={p('newGoal')} testID="goal-add" onPress={() => setGoalForm({ goal: null })} /> : null}
      <View style={styles.fabSpace} />
    </>
  );

  // Plan sin nada todavía: las tres formas de empezar juntas.
  const planEmpty = section === 'budgets' && loaded && budgets.length === 0 && goals.length === 0 && ruleCount === 0;
  const startCards = (
    <>
      <EmptyCard feather="Target" title={p('emptyLimitsTitle')} body={p('emptyLimitsBody')} action={p('setLimit')}
        testID="budget-set-limit" onPress={() => setChooserOpen(true)} />
      {planEmpty ? (
        <>
          <EmptyCard icon="savings" title={p('emptyGoalsTitle')} body={p('emptyGoalsBody')} action={p('addGoal')}
            testID="plan-empty-goal" onPress={() => setGoalForm({ goal: null })} />
          <EmptyCard icon="repeat" title={p('emptyRecurringTitle')} body={p('emptyRecurringBody')} action={p('addRecurring')}
            testID="plan-empty-recurring" onPress={() => setRecurringOpen(true)} />
        </>
      ) : null}
    </>
  );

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
        fixedContent={section ? undefined : (
          <View style={styles.segmented}>
            <Segmented testIDPrefix="budgets-view" value={view} onChange={setView}
              options={[{ id: 'budgets', label: t('budgets.title') }, { id: 'goals', label: t('goals.title') }]} />
          </View>
        )}
        footer={view === 'goals' && goals.length > 0 && !IOS
          ? <AddAction label={p('newGoal')} testID="goal-add" onPress={() => setGoalForm({ goal: null })} />
          : undefined}>
        <View style={view === 'budgets' ? styles.body : styles.goalsBody}>
          {view === 'goals' ? goalList : loaded && budgets.length === 0 ? startCards : budgetList}
        </View>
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
          reload();
        }}
      />
      <SheetScaffold isOpen={chooserOpen} onClose={() => setChooserOpen(false)} title={p('setLimit')}
        accent={palette.budget} accentSoft={palette.budgetSoft} showSheetTitle={false}>
        <SheetTitle title={p('setLimit')} closeLabel={t('common.close')} closeTestID="budget-chooser-close"
          onClose={() => setChooserOpen(false)} />
        <View style={styles.sheetBody}>
          <View>
            {unlimited.map(cat => (
              <Row key={cat.id} testID={`budget-row-${cat.id}`} title={categoryLabel(cat, t)}
                leading={<IconBadge><CategoryIcon id={cat.id} icon={cat.icon} color={palette.ink} size={20} /></IconBadge>}
                onPress={() => openLimit(cat, null)} />
            ))}
          </View>
        </View>
      </SheetScaffold>
      <SheetScaffold isOpen={goalMenu !== null} onClose={() => setGoalMenu(null)} title={goalMenu?.name ?? ''}
        accent={palette.budget} accentSoft={palette.budgetSoft} showSheetTitle={false}>
        <SheetTitle title={goalMenu?.name ?? ''} closeLabel={t('common.close')} closeTestID="goal-menu-close"
          onClose={() => setGoalMenu(null)} />
        <View style={styles.sheetBody}>
          <Button label={p('changeTarget')} kind="soft" testID="goal-edit" onPress={() => {
            setGoalForm({ goal: goalMenu });
            setGoalMenu(null);
          }} />
          <Button label={p('deleteGoal')} kind="danger" testID={`goal-delete-${goalMenu?.id}`} onPress={() => {
            const id = goalMenu?.id;
            if (!id) {
              return;
            }
            Alert.alert(t('entry.delete'), t('goals.deleteConfirm'), [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('entry.delete'),
                style: 'destructive',
                onPress: () => {
                  setGoalMenu(null);
                  removeGoal(db, id).then(load).catch(error => showError(error, 'errors.goalDelete'));
                },
              },
            ]);
          }} />
        </View>
      </SheetScaffold>
      <GoalsConfigSheet
        key={goalForm?.goal?.id ?? 'new'}
        isOpen={goalForm !== null}
        goal={goalForm?.goal}
        db={db}
        presentation="page"
        onClose={() => {
          setGoalForm(null);
          reload();
        }}
      />
      {recurringOpen ? (
        <RecurringSheet isOpen db={db} initial={NEW_RECURRING} onClose={() => { setRecurringOpen(false); reload(); }} />
      ) : null}
    </>
  );
}
