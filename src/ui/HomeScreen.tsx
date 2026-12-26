import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  BackHandler,
  Animated,
  Easing,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { Q, type Database } from '@nozbe/watermelondb';
import { database, ensurePerformanceSetup } from '../db/database';
import {
  fetchRecentTransactions,
  getPeriodTotals,
  getAccountBalance,
  getEarliestTransactionDate,
} from '../db/queries';
import { fetchForecastRaw } from '../db/forecast';
import { budgetScopeOf, getBudgetProgressCents, getBudgets } from '../db/budgets';
import { activateStreaks, getStreakState, type StreakState } from '../db/streaks';
import { forecastAtHorizon, summarizeForecast } from '../utils/forecast';
import { ensureSystemCategories, seedDatabase } from '../db/seed';
import { seedMockData } from '../db/mock';
import { ACCOUNTS_UI, ASSISTANT_UI, MOCK_DATA, SUBSCRIPTIONS_UI, TRANSFERS_UI } from '../config/flags';
import { deleteTransaction, type EntryKind } from '../db/operations';
import { runDueRecurring } from '../db/recurring';
import { runNotificationChecks, syncScheduledNotifications } from '../notifications/engine';
import { isPlusActive, onRemindersChanged } from '../notifications/agentReminders';
import { syncReminders } from '../notifications/reminderSync';
import { syncAgentMessage } from '../notifications/agentMessage';
import OnboardingGate from './components/OnboardingGate';
import { playSound } from '../services/sound';
import { isWidgetBalanceVisible, saveWidgetSnapshot, type WidgetSnapshot } from '../state/widgetData';
import { buildWidgetSnapshot } from '../widgets/build-snapshot';
import { SlideshowWidget } from '../widgets/SlideshowWidget';
import { QuickAddWidget } from '../widgets/QuickAddWidget';
import { sumSafeCents } from '../utils/currency';
import { formatCents } from '../utils/currency';
import { rangeForPeriod, shiftAnchor, type EpochRange, type PeriodKind } from '../utils/dateRange';
import { budgetLeft, buildBalanceSeries, FLOW_RANGES, type BudgetLeft, type FlowRange } from '../utils/flow';
import { homeT } from '../i18n/screens/home';
import { useEntry } from '../state/useEntry';
import { useQuickAdd } from '../state/useQuickAdd';
import { useFilters } from '../state/useFilters';
import AccountPicker from './components/AccountPicker';
import TransfersSheet from './components/TransfersSheet';
import { deleteTransfer } from '../db/transfers';
import { isAllAccountsSelection, resolveAccountScope } from '../state/accountSelection';
import { useSettings } from '../state/useSettings';
import { useTranslation, type TranslationKey } from '../i18n';
import { useMoney } from '../state/useMoney';
import { IOS, usePalette, useThemedStyles, useThemeName } from '../theme';
import BalanceHeader from './components/BalanceHeader';
import EntrySheet from './components/EntrySheet';
import QuickAddSheet from './components/QuickAddSheet';
import NotificationsSheet from './components/NotificationsSheet';
import PeriodFilter from './components/PeriodFilter';
import RecurringSheet from './components/RecurringSheet';
import CalendarSheet from './components/CalendarSheet';
import { AddFab, FloatingNav, BottomNav, type MainTab } from './components/BottomNav';
import InstallHint from './components/InstallHint';
import ListGroup from './components/ListGroup';
import AppLogo from './AppLogo';
import AnalysisScreen from './AnalysisScreen';
import PlanScreen, { type PlanTab } from './PlanScreen';
import SubscriptionsSheet from './components/SubscriptionsSheet';
import ReportSheet from './components/ReportSheet';
import AssistantSheet from './components/AssistantSheet';
import AssistantButton from './components/AssistantButton';
import { avatarOf, readPersona } from '../assistant/persona';
import AssistantExpenseReview from './components/AssistantExpenseReview';
import SheetScaffold from './components/SheetScaffold';
import type { ExpenseMovementProposal } from '../assistant/movementProposal';
import type { EditableReceiptCandidate } from '../assistant/receiptExtraction';
import { commitMovement } from '../assistant/commitMovement';
import { commitMovementEdit, prepareMovementEditConfirmation, type MovementEditProposal } from '../assistant/commitMovementEdit';
import { findRecord } from '../db/records';
import randomId from '@nozbe/watermelondb/utils/common/randomId';
import FlowChart, { type ChartEvent, type ChartPoint } from './components/FlowChart';
import { DailyReviewRow, ForecastLink, LeftToSpend } from './components/HomeCards';
import TransactionList from './components/TransactionList';
import TransactionListFilters, { type MovementFilters } from './components/TransactionListFilters';
import TransactionListSearch, { filterRows, type MovementKind } from './components/TransactionListSearch';
import StreakProgressSheet from './components/StreakProgressSheet';
import StreakReviewSheet from './components/StreakReviewSheet';
import StreakSettingsSheet from './components/StreakSettingsSheet';
import SettingsSheet from './components/SettingsSheet';
import TopBar from './components/TopBar';
import TxRow, { formatAmount, type TxRowData } from './TxRow';
import { MaterialIcon } from './icons';
import { makeStyles } from './HomeScreen.styles';
import { startCloud, useCloud } from '../cloud/useCloud';
import { useFullPage } from '../state/useFullPage';
import { useToast } from './Toast';
import type Account from '../db/models/Account';
import type Category from '../db/models/Category';
import type RecurringRule from '../db/models/RecurringRule';
import type Transaction from '../db/models/Transaction';

const CATEGORY_FALLBACK: TranslationKey = 'category.cat_other_exp';
const RANGE_LABELS_ES: Record<FlowRange, string> = { '1W': '1S', '1M': '1M', '3M': '3M', '6M': '6M', '1Y': '1A' };

/** Lo que Inicio dibuja además del saldo. */
interface HomeAhead {
  signed: { occurredOn: number; signedCents: number }[];
  future: ChartPoint[];
  events: ChartEvent[];
  forecastEndCents: number | null;
  left: BudgetLeft | null;
}

const EMPTY_AHEAD: HomeAhead = { signed: [], future: [], events: [], forecastEndCents: null, left: null };

/** Previsión a 30 días, historial para la gráfica y presupuesto del mes. */
async function loadAhead(
  db: Database,
  accounts: Account[],
  isConsolidated: boolean,
  categoryName: (id: string) => string,
  amount: (cents: number) => string,
): Promise<HomeAhead> {
  const ids = accounts.map(item => item.id);
  const now = Date.now();
  const since = new Date(now);
  since.setFullYear(since.getFullYear() - 1, since.getMonth(), since.getDate() - 1);
  const [raw, forecast, rules, budgets] = await Promise.all([
    db.get<Transaction>('transactions')
      .query(Q.where('account_id', Q.oneOf(ids)), Q.where('occurred_on', Q.gte(since.getTime())))
      .unsafeFetchRaw() as Promise<{ occurred_on: number; amount_signed: number }[]>,
    fetchForecastRaw(db, ids, now),
    db.get<RecurringRule>('recurring_rules').query().fetch(),
    getBudgets(db),
  ]);
  const projected = forecastAtHorizon(forecast, 30);
  const summary = summarizeForecast(projected);
  const names = new Map(rules.map(rule => [rule.id, rule.note || categoryName(rule.categoryId)]));
  const events: ChartEvent[] = projected.days.flatMap((day, index) => {
    // Lo ya anotado hoy está en el saldo actual.
    const real = index ? day.real.incomeCents - day.real.expenseCents : 0;
    const netCents = real + day.scheduled.incomeCents - day.scheduled.expenseCents;
    return netCents ? [{ index, netCents }] : [];
  });
  // Solo el mayor ingreso y el mayor gasto programados llevan nombre.
  for (const kind of ['income', 'expense'] as const) {
    const biggest = forecast.scheduled
      .filter(flow => flow.kind === kind && flow.at <= projected.days[projected.days.length - 1].date + 86_399_999)
      .sort((a, b) => b.amountCents - a.amountCents)[0];
    if (!biggest) continue;
    const day = new Date(biggest.at).toDateString();
    const event = events.find(item => new Date(projected.days[item.index].date).toDateString() === day);
    const name = names.get(biggest.occurrenceKey?.split(':')[0] ?? '');
    if (event && name && !event.label) {
      event.label = `${name} ${kind === 'income' ? '+' : '−'}${amount(biggest.amountCents)}`;
    }
  }
  const currency = accounts[0].currency;
  const monthly = budgets.filter(budget => (budget.period ?? 'monthly') === 'monthly' && budgetScopeOf(budget).currency === currency);
  const own = isConsolidated ? [] : monthly.filter(budget => budget.accountId === ids[0]);
  const scoped = own.length ? own : monthly.filter(budget => !budget.accountId);
  const spent = await Promise.all(scoped.map(async budget => ({
    amountCents: budget.amountCents,
    spentCents: await getBudgetProgressCents(db, budget),
  })));
  return {
    signed: raw.map(row => ({ occurredOn: row.occurred_on, signedCents: row.amount_signed })),
    // Usar el saldo programado que Análisis muestra como titular.
    future: projected.days.map((day, index) => ({ date: day.date, cents: summary.scheduledSeries[index] })),
    events,
    forecastEndCents: summary.scheduledEndBalanceCents,
    left: budgetLeft(spent),
  };
}

/** Actualiza el widget si está instalado; no requiere que exista en el launcher. */
function requestWidgetUpdateAdapter(snapshot: WidgetSnapshot): void {
  requestWidgetUpdate({
    widgetName: 'SlideshowWidget',
    renderWidget: info => <SlideshowWidget snapshot={snapshot} widgetId={info.widgetId} width={info.width} />,
  }).catch(() => {});
  requestWidgetUpdate({
    widgetName: 'QuickAddWidget',
    renderWidget: () => <QuickAddWidget snapshot={snapshot} />,
  }).catch(() => {});
}

export default function HomeScreen({ db = database }: { db?: Database }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const themeName = useThemeName();
  const money = useMoney();
  const { t, locale, intl } = useTranslation();
  const { showError } = useToast();
  const widgetVisible = useSettings(s => s.widgetShowBalance && !s.securityEnabled);
  const installedAt = useSettings(s => s.installedAt);
  const setInstalledAt = useSettings(s => s.setInstalledAt);
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [planTab, setPlanTab] = useState<PlanTab>('budgets');
  const [analysisInitialTab, setAnalysisInitialTab] = useState<'summary' | 'forecast'>('summary');
  const fullPage = useFullPage(s => s.count > 0);
  const [agenda, setAgenda] = useState<Account | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [streakReviewOpen, setStreakReviewOpen] = useState(false);
  const [streakProgressOpen, setStreakProgressOpen] = useState(false);
  const [streakSettingsOpen, setStreakSettingsOpen] = useState(false);
  const [streakState, setStreakState] = useState<StreakState | null>(null);
  const [recurringFromEntry, setRecurringFromEntry] = useState<{
    kind: EntryKind;
    categoryId?: string;
    amountText?: string;
  } | null>(null);
  const [accountName, setAccountName] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [accountId, setAccountId] = useState<string | undefined>();
  const [balance, setBalance] = useState(0);
  const [incomeTotal, setIncomeTotal] = useState(0);
  const [expenseTotal, setExpenseTotal] = useState(0);
  const [earliestTransactionDate, setEarliestTransactionDate] = useState<number | null>(null);
  const [rows, setRows] = useState<TxRowData[]>([]);
  const [recentRows, setRecentRows] = useState<TxRowData[]>([]);
  const [ahead, setAhead] = useState<HomeAhead>(EMPTY_AHEAD);
  const [selectedChartDay, setSelectedChartDay] = useState<number | null>(null);
  const [movementsView, setMovementsView] = useState<'filters' | 'search' | null>(null);
  const [kind, setKind] = useState<MovementKind>('all');
  const [search, setSearch] = useState('');
  const [flowRange, setFlowRange] = useState<FlowRange>('1M');
  const { width: windowWidth } = useWindowDimensions();
  // Animación de React Native: una vista de Reanimated alrededor de la lista
  // cancelaba toques en Android después de hacer scroll.
  const tabProgress = useRef(new Animated.Value(1)).current;
  const hasRenderedTabs = useRef(false);
  // Material 3 «fade through». En iPhone las pestañas cambian al instante y queda en 1.
  const tabAnimatedStyle = {
    opacity: tabProgress,
    transform: [{ scale: tabProgress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
  };

  const period = useFilters(s => s.period);
  const anchorMs = useFilters(s => s.anchorMs);
  const setPeriod = useFilters(s => s.setPeriod);
  const setAnchorMs = useFilters(s => s.setAnchorMs);
  const selectedAccountId = useFilters(s => s.accountId);
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistedTransferOpen, setAssistedTransferOpen] = useState(false);
  const analyticsIds = useMemo(() => resolveAccountScope(accounts, ACCOUNTS_UI ? selectedAccountId : null)
    .accounts.map(item => item.id), [accounts, selectedAccountId]);
  const analyticsScopeKey = analyticsIds.join('|');
  const setSelectedAccountId = useFilters(s => s.setAccountId);
  const entryOpen = useEntry(s => s.open);
  const cloudEmail = useCloud(s => s.email);
  const [plusVersion, setPlusVersion] = useState(0);
  useEffect(() => onRemindersChanged(() => setPlusVersion(value => value + 1)), []);
  // El asistente se elige dentro del chat: al cerrarlo se vuelve a leer su cara.
  const agentAvatar = useMemo(() => {
    const profile = cloudEmail ?? 'local';
    const persona = isPlusActive(profile) ? readPersona(profile) : null;
    return persona ? avatarOf(persona) : undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudEmail, assistantOpen, plusVersion]);
  const expenseScope = JSON.stringify([cloudEmail, analyticsScopeKey]);
  const [assistedScope, setAssistedScope] = useState<string | null>(null);
  const assistedScopeRef = useRef(assistedScope);
  assistedScopeRef.current = assistedScope;
  const [receiptDraft, setReceiptDraft] = useState<EditableReceiptCandidate>();
  const [assistedEdit, setAssistedEdit] = useState<{
    transactionId: string; accountId: string; currency: string; expectedUpdatedAt: number; expectedAmountCents: number;
  } | null>(null);
  useEffect(() => {
    setAssistantOpen(false);
    setAssistedTransferOpen(false);
    setExpenseReview(null);
    return () => {
      if (assistedScopeRef.current !== null) {
        useEntry.getState().closeSheet({ preserveDraft: false });
      }
    };
  }, [expenseScope, db]);
  const [expenseReview, setExpenseReview] = useState<{
    draft: ExpenseMovementProposal;
    currency: string;
    categoryName: string;
    executionId: string;
    scope: string;
    edit?: MovementEditProposal;
  } | null>(null);
  useEffect(() => {
    if (!entryOpen) {
      setAssistedScope(null);
      setAssistedEdit(null);
      setReceiptDraft(undefined);
    }
  }, [entryOpen]);
  const quickAddOpen = useQuickAdd(s => s.open);
  const openSheet = useEntry(s => s.openSheet);
  const openEdit = useEntry(s => s.openEdit);
  const currentRange = useMemo(() => rangeForPeriod(period, anchorMs), [period, anchorMs]);
  const past = useMemo(
    () => buildBalanceSeries(flowRange, balance, ahead.signed),
    [flowRange, balance, ahead.signed],
  );

  useEffect(() => {
    if (!installedAt) {
      setInstalledAt(Date.now());
    }
  }, [installedAt, setInstalledAt]);

  useEffect(() => {
    let cancelled = false;
    let refreshVersion = 0;
    const range = rangeForPeriod(period, anchorMs);
    const subscription = db.withChangesForTables(['transactions', 'accounts', 'budgets', 'recurring_rules']).subscribe(() => {
      refresh(range).catch(error => showError(error, 'errors.refresh'));
    });

    async function refresh(activeRange: EpochRange | null) {
      const version = ++refreshVersion;
      const isCurrent = () => !cancelled && version === refreshVersion;
      const accounts = await db.get<Account>('accounts').query().fetch();
      if (!isCurrent()) return;
      const requestedId = ACCOUNTS_UI ? selectedAccountId : null;
      const scope = resolveAccountScope(accounts, requestedId);
      const scopedAccounts = scope.accounts;
      const account = scopedAccounts[0] ?? null;
      setAccounts(accounts.filter(item => !item.isArchived));
      if (ACCOUNTS_UI && account && (!scope.isConsolidated || !isAllAccountsSelection(requestedId)) && requestedId !== account.id) setSelectedAccountId(account.id);
      if (!isCurrent()) {
        return;
      }
      if (!account) {
        setReady(true);
        return;
      }
      const ids = scopedAccounts.map(item => item.id);
      const month = rangeForPeriod('month', Date.now());
      const [balances, txs, categories, earliestDate, totals, latest] = await Promise.all([
        Promise.all(scopedAccounts.map(item => getAccountBalance(db, item))),
        fetchRecentTransactions(db, activeRange, scopedAccounts.map(item => item.id)),
        db.get<Category>('categories').query().fetch(),
        getEarliestTransactionDate(db, scopedAccounts.map(item => item.id)),
        getPeriodTotals(db, month, ids),
        fetchRecentTransactions(db, null, ids),
      ]);
      if (!isCurrent()) {
        return;
      }
      setAccountId(account.id);
      setAccountName(scope.isConsolidated ? t('accounts.consolidated', { currency: account.currency }) : account.name);
      setBalance(sumSafeCents(balances));
      setEarliestTransactionDate(earliestDate);
      setIncomeTotal(totals.income);
      setExpenseTotal(totals.expense);
      buildWidgetSnapshot(db, themeName === 'dark', ACCOUNTS_UI ? selectedAccountId : null)
        .then(snapshot => {
          if (!isCurrent() || (ACCOUNTS_UI && useFilters.getState().accountId !== selectedAccountId)) return;
          if (snapshot.showBalance !== isWidgetBalanceVisible()) return;
          saveWidgetSnapshot(snapshot);
          requestWidgetUpdateAdapter(snapshot);
        })
        .catch(error => showError(error, 'errors.generic'));
      const byId = new Map(categories.map(category => [category.id, category]));
      const toRow = (tx: Transaction): TxRowData => {
          const cat = tx.categoryId ? byId.get(tx.categoryId) : undefined;
          const key = `category.${cat?.id ?? ''}` as TranslationKey;
          const translated = cat ? t(key) : t(CATEGORY_FALLBACK);
          return {
            id: tx.id,
            categoryId: cat?.id,
            icon: cat?.icon,
            title: tx.kind === 'transfer' ? t('transfer.title') : cat ? (translated === key ? cat.name : translated) : t(CATEGORY_FALLBACK),
            note: tx.note,
            occurredOn: tx.occurredOn,
            amountCents: tx.amountCents,
            amountSigned: tx.amountSigned,
            kind: tx.kind,
            transferGroupId: tx.transferGroupId,
            originalAmountCents: tx.originalAmountCents,
            originalCurrencyCode: tx.originalCurrencyCode,
            originalCurrencyScale: tx.originalCurrencyScale,
          };
      };
      setRows(txs.map(toRow));
      setRecentRows(latest.map(toRow));
      const categoryName = (id: string) => {
        const key = `category.${id}` as TranslationKey;
        const translated = t(key);
        return translated === key ? byId.get(id)?.name ?? t(CATEGORY_FALLBACK) : translated;
      };
      const amount = (cents: number) => formatAmount(cents, locale).replace(/[.,]00$/, '');
      const nextAhead = await loadAhead(db, scopedAccounts, scope.isConsolidated, categoryName, amount)
        .catch(error => { showError(error, 'errors.refresh'); return EMPTY_AHEAD; });
      if (!isCurrent()) return;
      setAhead(nextAhead);
      setReady(true);
    }

    (async () => {
      await ensurePerformanceSetup(db);
      await seedDatabase(db);
      await ensureSystemCategories(db);
      if (MOCK_DATA) {
        await seedMockData(db);
      }
      await runDueRecurring(db);
      await syncScheduledNotifications(db).catch(error => showError(error, 'errors.generic'));
      await runNotificationChecks(db).catch(error => showError(error, 'errors.generic'));
      if (!cancelled) {
        await refresh(range);
      }
    })().catch(error => {
      if (!cancelled) {
        showError(error, 'errors.generic');
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [db, period, anchorMs, selectedAccountId, setSelectedAccountId, t, locale, showError, themeName, widgetVisible]);

  useLayoutEffect(() => {
    if (!hasRenderedTabs.current) {
      hasRenderedTabs.current = true;
      return;
    }
    if (IOS) return;
    // Antes de pintar: con useEffect la pestaña salía entera un cuadro y luego parpadeaba.
    tabProgress.setValue(0);
    Animated.timing(tabProgress, { toValue: 1, duration: 210, easing: Easing.bezier(0, 0, 0.2, 1), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [activeTab, tabProgress]);

  // Después de sembrar: así lo que baja no choca con los datos de fábrica.
  useEffect(() => (ready ? startCloud(db) : undefined), [db, ready]);

  // Recordatorios: se recalculan al abrir o volver a la app y cuando cambian gastos o ajustes.
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      // Sin conexión o sin permiso no es un error que mostrar: se reintenta en el próximo cambio.
      // En la primera apertura, el permiso de notificaciones espera a que acabe la bienvenida.
      timer = setTimeout(() => { if (!useSettings.getState().introSeen) return;
        syncReminders(db, cloudEmail ?? 'local').catch(error => console.warn('[notifications] reminders', error));
        syncAgentMessage(cloudEmail ?? 'local').catch(error => console.warn('[notifications] agent message', error)); }, 800);
    };
    const changes = db.withChangesForTables(['transactions']).subscribe(schedule);
    const settings = useSettings.subscribe(schedule);
    const reminders = onRemindersChanged(schedule);
    const app = AppState.addEventListener('change', state => { if (state === 'active') schedule(); });
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
      changes.unsubscribe(); settings(); reminders(); app.remove();
    };
  }, [db, ready, cloudEmail]);

  const minDate = Math.min(installedAt || Infinity, earliestTransactionDate || Infinity);
  const canGoPrev = currentRange ? currentRange.from > minDate : true;
  const latestDate = recentRows[0]?.occurredOn ?? 0;
  const canGoNext = currentRange ? currentRange.to <= Math.max(Date.now(), latestDate) : true;
  const assistantPageOpen = ASSISTANT_UI && assistantOpen;
  const routeOpen = entryOpen || settingsOpen || notificationsOpen || quickAddOpen || transfersOpen || subscriptionsOpen || agenda !== null || assistantPageOpen || movementsView !== null
    || streakReviewOpen || streakProgressOpen || streakSettingsOpen;
  // En la web de iPhone las páginas van encima (web/public/app.css): lo de abajo sigue montado.
  const stackPages = IOS && Platform.OS === 'web';
  const homeBehind = stackPages && routeOpen;

  // Gesto atrás de Android: desde otra pestaña vuelve a Inicio antes de salir.
  // En iOS las pestañas no tienen «atrás»: el gesto ahí no hace nada.
  useEffect(() => {
    if (IOS || routeOpen || activeTab === 'home') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setActiveTab('home');
      return true;
    });
    return () => subscription.remove();
  }, [activeTab, routeOpen]);

  const openPlan = (tab: PlanTab) => {
    setPlanTab(tab);
    setActiveTab('plan');
  };

  const refreshStreak = useCallback(async () => {
    try {
      setStreakState(await getStreakState(db));
    } catch (error) {
      showError(error, 'errors.streakLoad');
    }
  }, [db, showError]);

  useEffect(() => {
    refreshStreak().catch(() => {});
  }, [refreshStreak]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        refreshStreak().catch(() => {});
        syncScheduledNotifications(db).catch(error => showError(error, 'errors.generic'));
      }
    });
    const timer = setInterval(() => refreshStreak().catch(() => {}), 60_000);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [db, refreshStreak, showError]);

  const activateAndReview = async () => {
    try {
      await activateStreaks(db);
      await refreshStreak();
      setStreakReviewOpen(true);
    } catch (error) {
      showError(error, 'errors.streakSave');
    }
  };

  // El diálogo y el editor sirven a Inicio (últimos) y a Movimientos (periodo).
  const findRow = (id: string) => rows.find(item => item.id === id) ?? recentRows.find(item => item.id === id);

  const changeTab = (tab: MainTab) => {
    setAnalysisInitialTab('summary');
    setActiveTab(tab);
  };

  const editRow = (id: string) => {
    const row = findRow(id);
    if (row && row.kind !== 'transfer') {
      openEdit({
        id: row.id,
        kind: row.kind,
        amountCents: row.amountCents,
        categoryId: row.categoryId,
        note: row.note,
        occurredOn: row.occurredOn,
      });
    }
  };

  const confirmDelete = (id: string) => {
    const transferRow = findRow(id);
    if (transferRow?.kind === 'transfer' && transferRow.transferGroupId) {
      Alert.alert(t('transfer.deleteTitle'), t('transfer.deleteBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('transfer.delete'), style: 'destructive', onPress: () => deleteTransfer(db, transferRow.transferGroupId!).catch(error => showError(error, 'errors.transferDelete')) },
      ]);
      return;
    }
    Alert.alert(t('entry.delete'), t('tx.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('entry.delete'),
        style: 'destructive',
        onPress: () => {
          playSound('delete');
          deleteTransaction(db, id).catch(error => showError(error, 'errors.delete'));
        },
      },
    ]);
  };

  if (!ready) {
    return <SafeAreaView style={styles.center}><AppLogo size={72} /><ActivityIndicator size="large" color={palette.primary} /></SafeAreaView>;
  }

  const monthName = new Date().toLocaleDateString(intl, { month: 'long' });
  const shortDate = (ms: number) => new Date(ms).toLocaleDateString(intl, { day: 'numeric', month: 'short' });
  const lastAhead = ahead.future[ahead.future.length - 1];
  const forecastText = lastAhead && ahead.forecastEndCents !== null
    ? homeT(locale, 'forecastLink', {
      date: new Date(lastAhead.date).toLocaleDateString(intl, { day: 'numeric', month: 'long' }),
      amount: money(ahead.forecastEndCents),
    })
    : null;

  return (
    <SafeAreaView style={styles.root}>
      {!routeOpen || homeBehind ? (
        <View style={styles.tabContent} aria-hidden={homeBehind} {...({ dataSet: { home: 'true' } } as object)}>
          <View style={styles.tabContent}>
          {activeTab === 'home' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}>
            <TopBar
              title="Docash"
              logo
              actions={[{ icon: 'settings', label: t('settings.open'), testID: 'open-settings', onPress: () => setSettingsOpen(true) }]}
            />
            <ScrollView contentContainerStyle={styles.homeContent}>
              <InstallHint dismissible />
              <BalanceHeader
                balanceCents={balance}
                accountName={accountName}
                onPressAccount={ACCOUNTS_UI && accounts.length > 1 ? () => setAccountPickerOpen(true) : undefined}
                income={{
                  text: homeT(locale, 'inMonth', { amount: formatAmount(incomeTotal, locale), month: monthName }),
                  label: `${t('home.monthIncome')}: ${money(incomeTotal)}`,
                }}
                expense={{ text: formatAmount(expenseTotal, locale), label: `${t('home.monthExpense')}: ${money(expenseTotal)}` }}
              />
              <View style={styles.ahead}>
                <FlowChart
                  past={past}
                  future={ahead.future}
                  events={ahead.events}
                  onSelectDay={point => { if (point !== null) setSelectedChartDay(point.date); }}
                  startLabel={past.length ? shortDate(past[0].date) : ''}
                  todayLabel={homeT(locale, 'today')}
                  endLabel={lastAhead ? shortDate(lastAhead.date) : ''}
                  accessibilityLabel={homeT(locale, 'chart')}
                  initialWidth={Math.max(0, windowWidth - (IOS ? 40 : 32))}
                />
                <View style={styles.ranges}>
                  {FLOW_RANGES.map(range => {
                    const active = flowRange === range;
                    return (
                      <Pressable
                        key={range}
                        testID={`flow-range-${range}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        hitSlop={{ top: 8, bottom: 8 }}
                        style={[styles.range, active && styles.rangeActive]}
                        onPress={() => setFlowRange(range)}>
                        <Text style={[styles.rangeText, active && styles.rangeTextActive]}>{locale === 'es' ? RANGE_LABELS_ES[range] : range}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {selectedChartDay !== null ? (
                  <ForecastLink
                    text={`${shortDate(selectedChartDay)} · ${money((ahead.future.find(point => point.date === selectedChartDay) ?? past.find(point => point.date === selectedChartDay))?.cents ?? balance)}`}
                    onPress={() => setSelectedChartDay(null)}
                  />
                ) : forecastText ? (
                  <ForecastLink text={forecastText} onPress={() => { setAnalysisInitialTab('forecast'); setActiveTab('analysis'); }} />
                ) : null}
              </View>
              {ahead.left ? <LeftToSpend left={ahead.left} onPress={() => openPlan('budgets')} /> : null}
              {streakState ? (
                <DailyReviewRow
                  state={streakState}
                  onActivate={activateAndReview}
                  onReview={() => setStreakReviewOpen(true)}
                  onProgress={() => setStreakProgressOpen(true)}
                />
              ) : null}
              <View style={styles.recent}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t('home.recent')}</Text>
                  <Pressable accessibilityRole="button" onPress={() => changeTab('movements')} style={styles.viewAllButton}>
                    <Text style={styles.viewAllText}>{t('home.viewAll')}</Text>
                  </Pressable>
                </View>
                {recentRows.length ? (
                  <ListGroup>
                    {recentRows.slice(0, 3).map(row => (
                      <TxRow key={row.id} row={row} meta="home" onPress={editRow} onDelete={confirmDelete} />
                    ))}
                  </ListGroup>
                ) : <Text style={styles.emptyText}>{t('list.empty')}</Text>}
              </View>
            </ScrollView>
            </Animated.View>
          ) : null}

          {activeTab === 'movements' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}><MovementsPage
              rows={rows}
              kind={kind}
              onKind={setKind}
              period={period}
              anchorMs={anchorMs}
              canGoPrev={canGoPrev}
              canGoNext={canGoNext}
              onSearch={() => { setSearch(''); setMovementsView('search'); }}
              onFilters={() => setMovementsView('filters')}
              onPeriodChange={setPeriod}
              onShift={direction => setAnchorMs(shiftAnchor(period, anchorMs, direction))}
              onEdit={editRow}
              onDelete={confirmDelete}
              onSummary={() => changeTab('analysis')}
              onTransfers={() => setTransfersOpen(true)}
              transfersEnabled={TRANSFERS_UI}
            /></Animated.View>
          ) : null}

          {activeTab === 'plan' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}><PlanScreen
              db={db}
              tab={planTab}
              onTabChange={setPlanTab}
              onOpenCalendar={setAgenda}
              onOpenSubscriptions={() => setSubscriptionsOpen(true)}
            /></Animated.View>
          ) : null}
          {activeTab === 'analysis' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}><AnalysisScreen
              db={db}
              accountIds={analyticsIds}
              onExport={() => setReportOpen(true)}
              initialTab={analysisInitialTab}
            /></Animated.View>
          ) : null}
          {!IOS && !fullPage && (activeTab === 'home' || activeTab === 'movements') ? <AddFab onPress={() => openSheet('expense')} /> : null}
          {ASSISTANT_UI && !fullPage ? <AssistantButton label={t('assistant.title')} avatar={agentAvatar}
            onPress={() => setAssistantOpen(true)} style={styles.assistantButton} /> : null}
          </View>
          {fullPage ? null : IOS
            ? <FloatingNav active={activeTab} onChange={changeTab} onAdd={() => openSheet('expense')} />
            : <BottomNav active={activeTab} onChange={changeTab} />}
        </View>
      ) : null}

      {movementsView === 'search' && !entryOpen ? (
        <TransactionListSearch rows={rows} search={search} onSearch={setSearch} kind={kind} onKind={setKind}
          onSelect={editRow} onDelete={confirmDelete} onClose={() => { setSearch(''); setMovementsView(null); }} />
      ) : null}
      {movementsView === 'filters' ? (
        <TransactionListFilters
          db={db}
          initial={{ period, anchorMs, kind, accountId: selectedAccountId ?? accountId ?? null }}
          accounts={ACCOUNTS_UI ? accounts : undefined}
          consolidatedCurrency={ACCOUNTS_UI && accounts.length > 1 ? accounts.find(item => item.id === (accountId ?? accounts[0]?.id))?.currency : undefined}
          onApply={(filters: MovementFilters) => {
            setPeriod(filters.period);
            setAnchorMs(filters.anchorMs);
            setKind(filters.kind);
            if (ACCOUNTS_UI) setSelectedAccountId(filters.accountId);
            setMovementsView(null);
          }}
          onClose={() => setMovementsView(null)}
        />
      ) : null}
      <EntrySheet
        db={db}
        presentation="page"
        receiptDraft={receiptDraft}
        onOpenRecurring={assistedScope === null ? setRecurringFromEntry : undefined}
        onOpenTransfer={assistedScope === null ? () => setTransfersOpen(true) : undefined}
        onReviewEdit={assistedEdit ? fields => {
          if (assistedScope !== expenseScope) return;
          const { transactionId, expectedUpdatedAt, expectedAmountCents, accountId, currency } = assistedEdit;
          const edit: MovementEditProposal = { version: 1, kind: 'expense', transactionId, expectedUpdatedAt, expectedAmountCents, ...fields };
          const draft: ExpenseMovementProposal = {
            version: 1, kind: 'expense', accountId, amountCents: fields.amountCents,
            categoryId: fields.categoryId, occurredOn: fields.occurredOn,
          };
          void findRecord<Category>(db, 'categories', draft.categoryId).then(category => {
            setExpenseReview({ draft, edit, currency, categoryName: category.name, executionId: randomId(), scope: expenseScope });
          }).catch(error => showError(error, 'errors.entrySave'));
        } : undefined}
        onReviewExpense={assistedScope === null ? undefined : (draft, currency) => {
          if (assistedScope !== expenseScope) return;
          const executionId = randomId();
          void findRecord<Category>(db, 'categories', draft.categoryId).then(category => {
            setExpenseReview({ draft, currency, categoryName: category.name, executionId, scope: expenseScope });
          }).catch(error => showError(error, 'errors.entrySave'));
        }}
      />
      {ASSISTANT_UI && expenseReview?.scope === expenseScope ? (
        <SheetScaffold isOpen onClose={() => setExpenseReview(null)} closeTestID="assistant-expense-review-close" title={t('entry.expense')}
          accent={palette.primary} accentSoft={palette.primarySoft}>
          <AssistantExpenseReview
            key={expenseReview.executionId}
            draft={expenseReview.draft}
            scope={expenseScope}
            executionId={expenseReview.executionId}
            renderEditor={() => (
              <Text style={{ color: palette.ink }}>
                {formatCents(expenseReview.draft.amountCents, expenseReview.currency, locale === 'es' ? 'es-ES' : 'en-US')}
                {'\n'}{accounts.find(account => account.id === expenseReview.draft.accountId)?.name}
                {'\n'}{expenseReview.categoryName}
                {'\n'}{new Date(expenseReview.draft.occurredOn).toLocaleDateString(locale)}
                {expenseReview.edit?.note ? '\n' + expenseReview.edit.note : ''}
              </Text>
            )}
            onConfirm={async (confirmation, executionId) => {
              if (expenseReview.scope !== expenseScope || useCloud.getState().email !== cloudEmail) return false;
              const account = await findRecord<Account>(db, 'accounts', expenseReview.draft.accountId);
              if (account.isArchived || account.currency !== expenseReview.currency || useCloud.getState().email !== cloudEmail) return false;
              const edit = expenseReview.edit;
              const editConfirmation = edit && prepareMovementEditConfirmation(edit, expenseScope);
              if (edit && !editConfirmation) return false;
              const result = edit && editConfirmation
                ? await commitMovementEdit(db, edit, expenseScope, editConfirmation, executionId)
                : await commitMovement(db, expenseReview.draft, expenseScope, confirmation, executionId);
              if (result.ok) setExpenseReview(null);
              return result.ok;
            }}
          />
        </SheetScaffold>
      ) : null}
      {TRANSFERS_UI ? <TransfersSheet db={db} visible={transfersOpen} onClose={() => setTransfersOpen(false)} presentation="page" /> : null}
      {ASSISTANT_UI ? <TransfersSheet db={db} visible={assistedTransferOpen} assisted scope={expenseScope} onClose={() => setAssistedTransferOpen(false)} presentation="page" /> : null}
      {ACCOUNTS_UI ? <AccountPicker accounts={accounts} selectedId={selectedAccountId ?? accountId ?? ''} consolidatedCurrency={accounts.length > 1 ? accounts.find(item => item.id === (accountId ?? accounts[0]?.id))?.currency : undefined} visible={accountPickerOpen} onSelect={setSelectedAccountId} onClose={() => setAccountPickerOpen(false)} /> : null}
      {reportOpen && analyticsIds.length > 0 ? (
        <ReportSheet db={db} visible accountIds={analyticsIds} onClose={() => setReportOpen(false)} />
      ) : null}
      <OnboardingGate ready={ready} email={cloudEmail} busy={assistantOpen || entryOpen} onOpenAssistant={() => setAssistantOpen(true)} />
      {ASSISTANT_UI && assistantOpen ? (
        <AssistantSheet
          visible
          db={db}
          historyProfile={cloudEmail ?? undefined}
          onClose={() => setAssistantOpen(false)}
          onNavigate={destination => { setAssistantOpen(false); setActiveTab(destination); }}
          onStartExpense={candidate => {
            setAssistedScope(expenseScope);
            setReceiptDraft(candidate);
            setAssistantOpen(false);
            openSheet('expense');
          }}
          onStartTransfer={() => { setAssistantOpen(false); setAssistedTransferOpen(true); }}
          onEditMovement={tx => {
            const account = accounts.find(item => item.id === tx.accountId && !item.isArchived);
            if (!account || tx.kind !== 'expense' || tx.transferGroupId || tx.originalCurrencyCode || tx.rateNum != null) return false;
            setAssistedScope(expenseScope);
            setAssistedEdit({
              transactionId: tx.id, accountId: tx.accountId, currency: account.currency,
              expectedUpdatedAt: tx.updatedAt, expectedAmountCents: tx.amountCents,
            });
            setAssistantOpen(false);
            openEdit({ id: tx.id, kind: 'expense', amountCents: tx.amountCents, categoryId: tx.categoryId, note: tx.note, occurredOn: tx.occurredOn });
            return true;
          }}
          onOpenReport={() => { if (analyticsIds.length === 0) return false; setAssistantOpen(false); setActiveTab('analysis'); setReportOpen(true); return true; }}
          onOpenSettings={() => { setAssistantOpen(false); setSettingsOpen(true); }}
          onOpenAccounts={ACCOUNTS_UI ? () => { setAssistantOpen(false); setAccountPickerOpen(true); } : undefined}
          onOpenPlan={tab => { setAssistantOpen(false); openPlan(tab); }}
          onOpenForecast={() => { setAnalysisInitialTab('forecast'); setAssistantOpen(false); setActiveTab('analysis'); }}
          onOpenCalendar={accounts.some(account => !account.isArchived && analyticsIds.includes(account.id)) ? () => {
            const account = accounts.find(item => !item.isArchived && item.id === accountId && analyticsIds.includes(item.id))
              ?? accounts.find(item => !item.isArchived && analyticsIds.includes(item.id));
            if (account) { setAssistantOpen(false); setAgenda(account); }
          } : undefined}
          onOpenSubscriptions={SUBSCRIPTIONS_UI ? () => { setAssistantOpen(false); setSubscriptionsOpen(true); } : undefined}
          readRecentMovements={limit => fetchRecentTransactions(db, currentRange, analyticsIds).then(items => items.slice(0, limit))}
          renderMovement={(item: Transaction) => `${new Date(item.occurredOn).toLocaleDateString(locale)} · ${item.kind === 'income' ? '+' : item.kind === 'expense' ? '−' : '↔'}${formatCents(item.amountCents, item.currencyCode ?? 'USD', locale === 'es' ? 'es-ES' : 'en-US')} · ${t(item.kind === 'income' ? 'entry.income' : item.kind === 'expense' ? 'entry.expense' : 'entry.transfer')}`}
        />
      ) : null}
      {SUBSCRIPTIONS_UI && subscriptionsOpen ? (
        <SubscriptionsSheet db={db} visible onClose={() => setSubscriptionsOpen(false)} />
      ) : null}
      {agenda ? (
        <CalendarSheet db={db} visible accountId={agenda.id} currency={agenda.currency}
          scale={agenda.currencyScale ?? 2} onClose={() => setAgenda(null)} />
      ) : null}
      <QuickAddSheet db={db} />
      <SettingsSheet
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        db={db}
        presentation="page"
        onOpenNotifications={() => { if (!stackPages) setSettingsOpen(false); setNotificationsOpen(true); }}
        onOpenStreakSettings={() => { if (!stackPages) setSettingsOpen(false); setStreakSettingsOpen(true); }}
      />
      <NotificationsSheet
        isOpen={notificationsOpen}
        onClose={() => { setNotificationsOpen(false); setSettingsOpen(true); }}
        presentation="page"
      />
      <RecurringSheet
        isOpen={recurringFromEntry !== null}
        onClose={() => setRecurringFromEntry(null)}
        db={db}
        presentation="sheet"
        initial={recurringFromEntry ?? undefined}
      />
      <StreakReviewSheet
        db={db}
        isOpen={streakReviewOpen}
        onClose={() => setStreakReviewOpen(false)}
        onAddMovement={() => { setStreakReviewOpen(false); openSheet('expense'); }}
        onEditMovement={id => { setStreakReviewOpen(false); editRow(id); }}
        onChanged={refreshStreak}
        presentation="page"
      />
      <StreakProgressSheet
        db={db}
        isOpen={streakProgressOpen}
        onClose={() => setStreakProgressOpen(false)}
        onOpenSettings={() => { if (!stackPages) setStreakProgressOpen(false); setStreakSettingsOpen(true); }}
        presentation="page"
      />
      <StreakSettingsSheet
        db={db}
        isOpen={streakSettingsOpen}
        onClose={() => setStreakSettingsOpen(false)}
        onChanged={refreshStreak}
        presentation="page"
      />
    </SafeAreaView>
  );
}

function MovementsPage({
  rows,
  kind,
  onKind,
  period,
  anchorMs,
  canGoPrev,
  canGoNext,
  onSearch,
  onFilters,
  onPeriodChange,
  onShift,
  onEdit,
  onDelete,
  onSummary,
  onTransfers,
  transfersEnabled,
}: {
  rows: TxRowData[];
  kind: MovementKind;
  onKind: (kind: MovementKind) => void;
  period: PeriodKind;
  anchorMs: number;
  canGoPrev: boolean;
  canGoNext: boolean;
  onSearch: () => void;
  onFilters: () => void;
  onPeriodChange: (period: PeriodKind) => void;
  onShift: (direction: 1 | -1) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onSummary: () => void;
  onTransfers: () => void;
  transfersEnabled: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale } = useTranslation();
  const filtered = filterRows(rows, kind, '');
  const filters: { value: MovementKind; label: string }[] = [
    { value: 'all', label: t('movement.all') },
    { value: 'expense', label: t('movement.expenses') },
    { value: 'income', label: t('movement.incomes') },
  ];

  return (
    <View style={styles.page}>
      <TopBar title={t('nav.movements')} actions={[
        { icon: 'search', feather: IOS ? 'Search' : undefined, label: homeT(locale, 'search'), testID: 'open-search', onPress: onSearch },
        { icon: 'settings', feather: IOS ? 'Filter' : 'Sliders', label: homeT(locale, 'filtersTitle'), testID: 'open-filters', onPress: onFilters },
      ]} />
      <ScrollView contentContainerStyle={styles.movementList}>
        <PeriodFilter
          variant={IOS ? 'title' : 'spread'}
          period={period}
          anchorMs={anchorMs}
          onPeriodChange={onPeriodChange}
          onShift={onShift}
          canGoPrev={canGoPrev}
          canGoNext={canGoNext}
          onPressLabel={onFilters}
        />
        <View style={styles.filterRow}>
          {filters.map(filter => {
            const active = kind === filter.value;
            return (
              <Pressable
                key={filter.value}
                testID={`movement-kind-${filter.value}`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                hitSlop={8}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => onKind(filter.value)}>
                {active && !IOS ? <MaterialIcon name="check" color={palette.ink} size={18} /> : null}
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{filter.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <TransactionList rows={filtered} onSelect={onEdit} onDelete={onDelete} />
        {!filtered.length ? <Text style={styles.emptyText}>{t('list.empty')}</Text> : null}
        {transfersEnabled ? <Pressable testID="open-transfers" style={styles.secondaryButton} accessibilityRole="button" onPress={onTransfers}><Text style={styles.secondaryButtonText}>{t('transfer.title')}</Text></Pressable> : null}
        <Pressable testID="open-category-summary" style={styles.secondaryButton} accessibilityRole="button" onPress={onSummary}>
          <Text style={styles.secondaryButtonText}>{t('movement.summary')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
