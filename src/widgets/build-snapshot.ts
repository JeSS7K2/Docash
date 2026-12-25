import { type Database } from '@nozbe/watermelondb';
import Account from '../db/models/Account';
import Category from '../db/models/Category';
import { getBudgets, getBudgetProgressCents } from '../db/budgets';
import { getGoalProgressCents, getGoals } from '../db/goals';
import { getStreakState } from '../db/streaks';
import {
  getAccountBalance,
  getDailyFlowTransactions,
} from '../db/queries';
import { buildDailyFlow, localDayAtOffset } from '../utils/flow';
import { sumSafeCents } from '../utils/currency';
import { translate, type TranslationKey } from '../i18n';
import { useSettings } from '../state/useSettings';
import { useFilters } from '../state/useFilters';
import { resolveAccountScope } from '../state/accountSelection';
import { isWidgetBalanceVisible } from '../state/widgetData';
import { ACCOUNTS_UI } from '../config/flags';
import type {
  WidgetBudgetDTO,
  WidgetCategoryDTO,
  WidgetFlowPointDTO,
  WidgetGoalDTO,
  WidgetSnapshot,
  WidgetStreakDTO,
} from '../state/widgetData';

function localizedCategory(cat: Category, locale: 'en' | 'es'): string {
  const key = `category.${cat.id}` as TranslationKey;
  const translated = translate(locale, key);
  return translated === key ? cat.name : translated;
}

/** Construye el snapshot que consumen los widgets (se guarda en MMKV). */
export async function buildWidgetSnapshot(db: Database, dark = false, accountSelectionId?: string | null): Promise<WidgetSnapshot> {
  const settings = useSettings.getState();
  const { exchangeRate: rate, locale, noteHistory } = settings;
  const now = Date.now();
  // W-01: visibilidad efectiva (preferencia + bloqueo). Con saldo oculto el
  // snapshot se redacta aquí, antes de llegar a MMKV o a las tarjetas.
  const showBalance = isWidgetBalanceVisible();

  const [accounts, categories, budgetRows, goalRows, streakState] = await Promise.all([
    db.get<Account>('accounts').query().fetch(),
    db.get<Category>('categories').query().fetch(),
    getBudgets(db),
    getGoals(db),
    getStreakState(db),
  ]);

  const selectedId = accountSelectionId === undefined ? (ACCOUNTS_UI ? useFilters.getState().accountId : null) : accountSelectionId;
  const scope = resolveAccountScope(accounts, selectedId);
  const scopeIds = scope.accounts.map(account => account.id);
  const currency = scope.accounts[0]?.currency ?? 'USD';
  const matchesScope = (row: { currencyCode?: string; accountId?: string }) =>
    (row.currencyCode ?? 'USD') === currency && (!row.accountId || scopeIds.includes(row.accountId));
  const [balances, flowTxs] = await Promise.all([
    Promise.all(scope.accounts.map(account => getAccountBalance(db, account))),
    scopeIds.length ? getDailyFlowTransactions(db, '1Y', now, scopeIds) : Promise.resolve([]),
  ]);
  const balanceCents = sumSafeCents(balances);

  const byId = new Map(categories.map(c => [c.id, c]));

  const budgets: WidgetBudgetDTO[] = [];
  for (const b of budgetRows) {
    if (!showBalance || !matchesScope(b)) continue;
    const cat = byId.get(b.categoryId);
    budgets.push({
      categoryId: b.categoryId,
      name: cat ? localizedCategory(cat, locale) : b.categoryId,
      spentCents: await getBudgetProgressCents(db, b, now),
      limitCents: b.amountCents,
      period: b.period ?? 'monthly',
    });
  }

  const goals: WidgetGoalDTO[] = [];
  for (const g of goalRows) {
    if (!showBalance || !matchesScope(g)) continue;
    goals.push({
      name: g.name,
      targetCents: g.targetCents,
      progressCents: await getGoalProgressCents(db, g),
    });
  }

  const streak: WidgetStreakDTO = {
    enabled: streakState.settings.enabled,
    currentStreak: streakState.summary.currentStreak,
    bestStreak: streakState.summary.bestStreak,
    todayConfirmed: streakState.summary.todayConfirmed,
    week: streakState.week.map(day => ({ label: day.localDate.slice(-2), status: day.status })),
  };

  const todayStart = new Date(now).setHours(0, 0, 0, 0);
  const flowPoints = buildDailyFlow('1Y', flowTxs, locale, now);
  const flow: WidgetFlowPointDTO[] = flowPoints.map((point, i) => ({
    dayMs: localDayAtOffset(todayStart, i - flowPoints.length + 1),
    incomeCents: point.incomeCents,
    expenseCents: point.expenseCents,
  }));

  const widgetCategories: WidgetCategoryDTO[] = categories
    .filter(c => c.id !== 'cat_other_inc' && !c.isHidden)
    .map(c => ({ id: c.id, name: localizedCategory(c, locale), kind: c.kind }));

  return {
    balanceCents: showBalance ? balanceCents : 0,
    currency,
    rate,
    locale,
    showBalance,
    dark,
    budgets: showBalance ? budgets : [],
    goals: showBalance ? goals : [],
    streak,
    flow: showBalance ? flow : [],
    categories: widgetCategories,
    notes: showBalance ? noteHistory : [],
  };
}
