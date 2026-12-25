import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Database } from '@nozbe/watermelondb';
import { database, ensurePerformanceSetup } from '../db/database';
import {
  fetchRecentTransactions,
  getDailyFlowTransactions,
  getPeriodTotals,
  getAccountBalance,
  getEarliestTransactionDate,
} from '../db/queries';
import { seedDatabase } from '../db/seed';
import { seedMockData } from '../db/mock';
import { ACCOUNTS_UI, MOCK_DATA, SUBSCRIPTIONS_UI, TRANSFERS_UI } from '../config/flags';
import { deleteTransaction, type EntryKind } from '../db/operations';
import { runDueRecurring } from '../db/recurring';
import { activateStreaks, getStreakState, type StreakState } from '../db/streaks';
import { runNotificationChecks, syncScheduledNotifications } from '../notifications/engine';
import { playSound } from '../services/sound';
import { isWidgetBalanceVisible, saveWidgetSnapshot, type WidgetSnapshot } from '../state/widgetData';
import { buildWidgetSnapshot } from '../widgets/build-snapshot';
import { SlideshowWidget } from '../widgets/SlideshowWidget';
import { QuickAddWidget } from '../widgets/QuickAddWidget';
import { sumSafeCents } from '../utils/currency';
import { labelForPeriod, rangeForPeriod, shiftAnchor, type EpochRange, type PeriodKind } from '../utils/dateRange';
import { buildDailyFlow, FLOW_RANGES, type FlowRange } from '../utils/flow';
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
import { usePalette, useThemedStyles, useThemeName, spacing } from '../theme';
import BalanceHeader from './components/BalanceHeader';
import BudgetsSheet from './components/BudgetsSheet';
import EntryActions from './components/EntryActions';
import EntrySheet from './components/EntrySheet';
import QuickAddSheet from './components/QuickAddSheet';
import NotificationsSheet from './components/NotificationsSheet';
import PeriodFilter from './components/PeriodFilter';
import RecurringSheet from './components/RecurringSheet';
import AnalyticsSheet from './components/AnalyticsSheet';
import ForecastSheet from './components/ForecastSheet';
import SubscriptionsSheet from './components/SubscriptionsSheet';
import ReportSheet from './components/ReportSheet';
import { reportT } from '../i18n/report';
import { translateForecast } from '../i18n/forecast';
import { translateAnalytics } from '../i18n/analytics';
import StreakCard from './components/StreakCard';
import FlowChart from './components/FlowChart';
import HomeCarousel, { type CarouselSlide } from './components/HomeCarousel';
import StreakProgressSheet from './components/StreakProgressSheet';
import StreakReviewSheet from './components/StreakReviewSheet';
import StreakSettingsSheet from './components/StreakSettingsSheet';
import SettingsSheet from './components/SettingsSheet';
import TopBar from './components/TopBar';
import TxRow, { type TxRowData } from './TxRow';
import { Icon, type FeatherName } from './icons';
import { makeStyles } from './HomeScreen.styles';
import { useToast } from './Toast';
import type Account from '../db/models/Account';
import type Category from '../db/models/Category';
import type Budget from '../db/models/Budget';

const CATEGORY_FALLBACK: TranslationKey = 'category.cat_other_exp';
type MainTab = 'home' | 'movements' | 'plan' | 'recurring';
type MovementKind = 'all' | 'income' | 'expense';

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
  const { t, locale } = useTranslation();
  const { showError } = useToast();
  const userName = useSettings(s => s.userName);
  const widgetVisible = useSettings(s => s.widgetShowBalance && !s.securityEnabled);
  const installedAt = useSettings(s => s.installedAt);
  const setInstalledAt = useSettings(s => s.setInstalledAt);
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('home');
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
  const [accountIcon, setAccountIcon] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [transfersOpen, setTransfersOpen] = useState(false);
  const [accountId, setAccountId] = useState<string | undefined>();
  const [balance, setBalance] = useState(0);
  const [incomeTotal, setIncomeTotal] = useState(0);
  const [expenseTotal, setExpenseTotal] = useState(0);
  const [hasBudget, setHasBudget] = useState(false);
  const [earliestTransactionDate, setEarliestTransactionDate] = useState<number | null>(null);
  const [rows, setRows] = useState<TxRowData[]>([]);
  const [allTxs, setAllTxs] = useState<{ occurredOn: number; amountCents: number; kind: string }[]>([]);
  const [flowRange, setFlowRange] = useState<FlowRange>('1M');
  const { width: windowWidth } = useWindowDimensions();
  const tabProgress = useSharedValue(1);
  const hasRenderedTabs = useRef(false);
  const tabAnimatedStyle = useAnimatedStyle(() => ({
    opacity: tabProgress.value,
    transform: [{ translateY: (1 - tabProgress.value) * 10 }],
  }));

  const period = useFilters(s => s.period);
  const anchorMs = useFilters(s => s.anchorMs);
  const setPeriod = useFilters(s => s.setPeriod);
  const setAnchorMs = useFilters(s => s.setAnchorMs);
  const selectedAccountId = useFilters(s => s.accountId);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [forecastOpen, setForecastOpen] = useState(false);
  const [subscriptionsOpen, setSubscriptionsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const analyticsIds = useMemo(() => resolveAccountScope(accounts, ACCOUNTS_UI ? selectedAccountId : null)
    .accounts.map(item => item.id), [accounts, selectedAccountId]);
  const setSelectedAccountId = useFilters(s => s.setAccountId);
  const entryOpen = useEntry(s => s.open);
  const quickAddOpen = useQuickAdd(s => s.open);
  const openSheet = useEntry(s => s.openSheet);
  const openEdit = useEntry(s => s.openEdit);
  const currentRange = useMemo(() => rangeForPeriod(period, anchorMs), [period, anchorMs]);
  const flowPoints = useMemo(
    () => buildDailyFlow(flowRange, allTxs, locale, Date.now()),
    [flowRange, allTxs, locale],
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
    const subscription = db.withChangesForTables(['transactions', 'accounts']).subscribe(() => {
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
      const [balances, txs, categories, earliestDate, dailyFlow, totals] = await Promise.all([
        Promise.all(scopedAccounts.map(item => getAccountBalance(db, item))),
        fetchRecentTransactions(db, activeRange, scopedAccounts.map(item => item.id)),
        db.get<Category>('categories').query().fetch(),
        getEarliestTransactionDate(db, scopedAccounts.map(item => item.id)),
        getDailyFlowTransactions(db, '1Y', Date.now(), scopedAccounts.map(item => item.id)),
        getPeriodTotals(db, activeRange, scopedAccounts.map(item => item.id)),
      ]);
      if (!isCurrent()) {
        return;
      }
      setAccountId(account.id);
      setAccountName(scope.isConsolidated ? t('accounts.consolidated', { currency: account.currency }) : account.name);
      setAccountIcon(account.icon);
      setBalance(sumSafeCents(balances));
      setEarliestTransactionDate(earliestDate);
      setAllTxs(dailyFlow);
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
      setRows(
        txs.map(tx => {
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
        }),
      );
      setReady(true);
    }

    (async () => {
      await ensurePerformanceSetup(db);
      await seedDatabase(db);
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

  useEffect(() => {
    const subscription = db.get<Budget>('budgets').query().observe().subscribe(budgets => {
      setHasBudget(budgets.length > 0);
    });
    return () => subscription.unsubscribe();
  }, [db]);

  useEffect(() => {
    if (!hasRenderedTabs.current) {
      hasRenderedTabs.current = true;
      return;
    }
    tabProgress.value = 0;
    tabProgress.value = withTiming(1, { duration: 240 });
  }, [activeTab, tabProgress]);

  const minDate = Math.min(installedAt || Infinity, earliestTransactionDate || Infinity);
  const canGoPrev = currentRange ? currentRange.from > minDate : true;
  const periodLabel = period === 'all'
    ? t('period.allTime')
    : labelForPeriod(period, anchorMs, locale === 'es' ? 'es-ES' : 'en-US');
  // Las hojas de racha son Actionsheets: Inicio debe permanecer visible debajo del backdrop.
  const routeOpen = entryOpen || settingsOpen || notificationsOpen || quickAddOpen || transfersOpen;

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

  const editRow = (id: string) => {
    const row = rows.find(item => item.id === id);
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
    const transferRow = rows.find(item => item.id === id && item.kind === 'transfer');
    if (transferRow?.transferGroupId) {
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
    return <SafeAreaView style={styles.center}><ActivityIndicator size="large" color={palette.primary} /></SafeAreaView>;
  }

  const carouselWidth = Math.max(0, windowWidth - spacing.xl * 2);
  const chartWidth = carouselWidth - spacing.lg * 2;
  const carouselSlides: CarouselSlide[] = [
    {
      key: 'flow',
      node: (
        <View style={styles.flowCard}>
          <View style={styles.flowHeader}>
            <Text style={styles.flowTitle}>{t('home.flowTitle')}</Text>
            <View style={styles.flowLegend}>
              <View style={[styles.flowLegendDot, { backgroundColor: palette.income }]} />
              <Text style={styles.flowLegendText}>{t('home.monthIncome')}</Text>
              <View style={[styles.flowLegendDot, { backgroundColor: palette.expense, marginLeft: spacing.md }]} />
              <Text style={styles.flowLegendText}>{t('home.monthExpense')}</Text>
            </View>
          </View>
          <FlowChart points={flowPoints} width={chartWidth} height={64} />
          <View style={styles.flowChips}>
            {FLOW_RANGES.map(r => {
              const active = flowRange === r;
              return (
                <Pressable
                  key={r}
                  testID={`flow-range-${r}`}
                  style={[styles.flowChip, active && styles.flowChipActive]}
                  onPress={() => setFlowRange(r)}>
                  <Text style={[styles.flowChipText, active && styles.flowChipTextActive]}>{r}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ),
    },
    {
      key: 'plan',
      node: (
        <View style={styles.slideCard}>
          <Text style={styles.slideTitle}>{t('home.planPromptTitle')}</Text>
          <Text style={styles.slideBody}>{t('home.planPromptBody', { amount: money(balance) })}</Text>
          <Pressable style={styles.slideButton} onPress={() => setActiveTab('plan')}>
            <Text style={styles.slideButtonText}>{hasBudget ? t('nav.plan') : t('home.createBudget')}</Text>
          </Pressable>
        </View>
      ),
    },
    {
      key: 'recurring',
      node: (
        <View style={styles.slideCard}>
          <Text style={styles.slideTitle}>{t('recurring.emptyTitle')}</Text>
          <Text style={styles.slideBody}>{t('recurring.emptyBody')}</Text>
          <Pressable style={styles.slideButton} onPress={() => setActiveTab('recurring')}>
            <Text style={styles.slideButtonText}>{t('recurring.title')}</Text>
          </Pressable>
        </View>
      ),
    },
  ];
  if (streakState) {
    carouselSlides.push({
      key: 'streak',
      node: (
        <StreakCard
          state={streakState}
          onActivate={activateAndReview}
          onReview={() => setStreakReviewOpen(true)}
          onProgress={() => setStreakProgressOpen(true)}
        />
      ),
    });
  }

  return (
    <SafeAreaView style={styles.root}>
      {!routeOpen ? (
        <>
          {activeTab === 'home' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}>
            <ScrollView contentContainerStyle={styles.homeContent}>
              <TopBar userName={userName} title={t('nav.home')} flush onOpenSettings={() => setSettingsOpen(true)} />
              <View style={styles.balanceCard}>
                <BalanceHeader balanceCents={balance} accountName={accountName} accountId={accountId} accountIcon={accountIcon} onPressAccount={ACCOUNTS_UI && accounts.length > 1 ? () => setAccountPickerOpen(true) : undefined} variant="hero" />
              </View>
              <EntryActions onExpense={() => openSheet('expense')} />
              <Text style={styles.monthLabel}>{periodLabel}</Text>
              <View style={styles.summaryRow}>
                <View style={[styles.summaryCard, styles.incomeCard]}>
                  <View style={styles.summaryIconIncome}><Icon name="ArrowUp" color={palette.income} size={22} strokeWidth={2.5} /></View>
                  <View>
                    <Text style={styles.summaryLabel}>{t('home.monthIncome')}</Text>
                    <Text style={[styles.summaryAmount, styles.incomeAmount]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(incomeTotal)}</Text>
                  </View>
                </View>
                <View style={[styles.summaryCard, styles.expenseCard]}>
                  <View style={styles.summaryIconExpense}><Icon name="ArrowDown" color={palette.expense} size={22} strokeWidth={2.5} /></View>
                  <View>
                    <Text style={styles.summaryLabel}>{t('home.monthExpense')}</Text>
                    <Text style={[styles.summaryAmount, styles.expenseAmount]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(expenseTotal)}</Text>
                  </View>
                </View>
              </View>
              <Pressable accessibilityRole="button" testID="open-analytics" style={styles.budgetButton}
                disabled={!analyticsIds.length} onPress={() => setAnalyticsOpen(true)}>
                <Text style={styles.budgetButtonText}>{translateAnalytics(locale, 'analytics.title')}</Text>
                <Icon name="ChevronRight" color={palette.primary} size={20} />
              </Pressable>
              <Pressable accessibilityRole="button" testID="open-forecast" style={styles.budgetButton}
                disabled={!analyticsIds.length} onPress={() => setForecastOpen(true)}>
                <Text style={styles.budgetButtonText}>{translateForecast(locale, 'forecast.title')}</Text>
                <Icon name="ChevronRight" color={palette.primary} size={20} />
              </Pressable>
              <Pressable accessibilityRole="button" testID="open-report" style={styles.budgetButton}
                disabled={!analyticsIds.length} onPress={() => setReportOpen(true)}>
                <Text style={styles.budgetButtonText}>{reportT(locale, 'report.title')}</Text>
                <Icon name="ChevronRight" color={palette.primary} size={20} />
              </Pressable>
              {SUBSCRIPTIONS_UI ? (
                <Pressable accessibilityRole="button" testID="open-subscriptions" style={styles.budgetButton}
                  onPress={() => setSubscriptionsOpen(true)}>
                  <Text style={styles.budgetButtonText}>{t('subs.title')}</Text>
                  <Icon name="ChevronRight" color={palette.primary} size={20} />
                </Pressable>
              ) : null}
              <View style={styles.carouselWrap}>
                <HomeCarousel slides={carouselSlides} width={carouselWidth} height={172} />
              </View>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{t('home.recent')}</Text>
                <Pressable onPress={() => setActiveTab('movements')} style={styles.viewAllButton}>
                  <Text style={styles.viewAllText}>{t('home.viewAll')}</Text>
                  <Icon name="ChevronRight" color={palette.primary} size={20} strokeWidth={2.5} />
                </Pressable>
              </View>
              {rows.slice(0, 3).map(row => (
                <TxRow key={row.id} row={row} onPress={editRow} onDelete={confirmDelete} />
              ))}
            </ScrollView>
            </Animated.View>
          ) : null}

          {activeTab === 'movements' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}><MovementsPage
              rows={rows}
              period={period}
              anchorMs={anchorMs}
              canGoPrev={canGoPrev}
              onPeriodChange={setPeriod}
              onShift={direction => setAnchorMs(shiftAnchor(period, anchorMs, direction))}
              onOpenSettings={() => setSettingsOpen(true)}
              onEdit={editRow}
              onDelete={confirmDelete}
              onAdd={() => openSheet('expense')}
              onTransfers={() => setTransfersOpen(true)}
              transfersEnabled={TRANSFERS_UI}
            /></Animated.View>
          ) : null}

          {activeTab === 'plan' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}><BudgetsSheet
              isOpen
              onClose={() => setActiveTab('home')}
              onOpenSettings={() => setSettingsOpen(true)}
              db={db}
              presentation="page"
            /></Animated.View>
          ) : null}
          {activeTab === 'recurring' ? (
            <Animated.View style={[styles.screenTransition, tabAnimatedStyle]}><RecurringSheet
              isOpen
              onClose={() => setActiveTab('home')}
              onOpenSettings={() => setSettingsOpen(true)}
              db={db}
              presentation="page"
            /></Animated.View>
          ) : null}
          <BottomTabs active={activeTab} onChange={setActiveTab} />
        </>
      ) : null}

      <EntrySheet db={db} presentation="page" onOpenRecurring={setRecurringFromEntry} />
      {TRANSFERS_UI ? <TransfersSheet db={db} visible={transfersOpen} onClose={() => setTransfersOpen(false)} presentation="page" /> : null}
      {ACCOUNTS_UI ? <AccountPicker accounts={accounts} selectedId={selectedAccountId ?? accountId ?? ''} consolidatedCurrency={accounts.length > 1 ? accounts.find(item => item.id === (accountId ?? accounts[0]?.id))?.currency : undefined} visible={accountPickerOpen} onSelect={setSelectedAccountId} onClose={() => setAccountPickerOpen(false)} /> : null}
      {analyticsOpen && analyticsIds.length > 0 ? (
        <AnalyticsSheet db={db} visible accountIds={analyticsIds} onClose={() => setAnalyticsOpen(false)} />
      ) : null}
      {forecastOpen && analyticsIds.length > 0 ? (
        <ForecastSheet db={db} visible accountIds={analyticsIds} onClose={() => setForecastOpen(false)} />
      ) : null}
      {reportOpen && analyticsIds.length > 0 ? (
        <ReportSheet db={db} visible accountIds={analyticsIds} onClose={() => setReportOpen(false)} />
      ) : null}
      {SUBSCRIPTIONS_UI && subscriptionsOpen ? (
        <SubscriptionsSheet db={db} visible onClose={() => setSubscriptionsOpen(false)} />
      ) : null}
      <QuickAddSheet db={db} />
      <SettingsSheet
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        db={db}
        presentation="page"
        onOpenNotifications={() => { setSettingsOpen(false); setNotificationsOpen(true); }}
        onOpenStreakSettings={() => { setSettingsOpen(false); setStreakSettingsOpen(true); }}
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
        presentation="sheet"
      />
      <StreakProgressSheet
        db={db}
        isOpen={streakProgressOpen}
        onClose={() => setStreakProgressOpen(false)}
        onOpenSettings={() => { setStreakProgressOpen(false); setStreakSettingsOpen(true); }}
        presentation="sheet"
      />
      <StreakSettingsSheet
        db={db}
        isOpen={streakSettingsOpen}
        onClose={() => setStreakSettingsOpen(false)}
        onChanged={refreshStreak}
        presentation="sheet"
      />
    </SafeAreaView>
  );
}

function MovementsPage({
  rows,
  period,
  anchorMs,
  canGoPrev,
  onPeriodChange,
  onShift,
  onOpenSettings,
  onEdit,
  onDelete,
  onAdd,
  onTransfers,
  transfersEnabled,
}: {
  rows: TxRowData[];
  period: PeriodKind;
  anchorMs: number;
  canGoPrev: boolean;
  onPeriodChange: (period: PeriodKind) => void;
  onShift: (direction: 1 | -1) => void;
  onOpenSettings: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onTransfers: () => void;
  transfersEnabled: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  const [kind, setKind] = useState<MovementKind>('all');
  const [search, setSearch] = useState('');
  const filtered = rows.filter(row =>
    (kind === 'all' || row.kind === kind) &&
    `${row.title} ${row.note}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const filters: { value: MovementKind; label: string }[] = [
    { value: 'all', label: t('movement.all') },
    { value: 'income', label: t('movement.incomes') },
    { value: 'expense', label: t('movement.expenses') },
  ];

  return (
    <View style={styles.page}>
      <TopBar userName="" title={t('nav.movements')} onOpenSettings={onOpenSettings} />
      <PeriodFilter
        period={period}
        anchorMs={anchorMs}
        onPeriodChange={onPeriodChange}
        onShift={onShift}
        canGoPrev={canGoPrev}
      />
      <TextInput
        testID="movement-search"
        value={search}
        onChangeText={setSearch}
        placeholder={`${t('movement.search')} · ${t('movement.searchPlaceholder')}`}
        placeholderTextColor={palette.muted}
        style={styles.searchInput}
      />
      <View style={styles.filterRow}>
        {filters.map(filter => {
          const active = kind === filter.value;
          return (
            <Pressable
              key={filter.value}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setKind(filter.value)}>
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{filter.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView contentContainerStyle={styles.movementList}>
        {filtered.map(row => <TxRow key={row.id} row={row} onPress={onEdit} onDelete={onDelete} />)}
        {!filtered.length ? <Text style={styles.emptyText}>{t('list.empty')}</Text> : null}
        <Pressable style={styles.primaryButton} onPress={onAdd}>
          <Text style={styles.primaryButtonText}>{`＋ ${t('movement.register')}`}</Text>
        </Pressable>
        {transfersEnabled ? <Pressable testID="open-transfers" style={styles.secondaryButton} accessibilityRole="button" onPress={onTransfers}><Text style={styles.secondaryButtonText}>{t('transfer.title')}</Text></Pressable> : null}
        <Pressable style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>{t('movement.summary')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function BottomTabs({ active, onChange }: { active: MainTab; onChange: (tab: MainTab) => void }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  const tabs: { id: MainTab; label: string }[] = [
    { id: 'home', label: t('nav.home') },
    { id: 'movements', label: t('nav.movements') },
    { id: 'plan', label: t('nav.plan') },
    { id: 'recurring', label: t('nav.recurring') },
  ];
  const icons: Record<MainTab, FeatherName> = {
    home: 'Home',
    movements: 'FileText',
    plan: 'PieChart',
    recurring: 'RefreshCw',
  };
  return (
    <View style={styles.bottomTabs}>
      {tabs.map(tab => (
        <Pressable
          key={tab.id}
          testID={`tab-${tab.id}`}
          accessibilityRole="button"
          accessibilityState={{ selected: active === tab.id }}
          style={[styles.tabButton, active === tab.id && styles.tabButtonActive]}
          onPress={() => onChange(tab.id)}>
          <Icon name={icons[tab.id]} color={active === tab.id ? palette.primary : palette.muted} size={22} strokeWidth={2.2} />
          <Text style={[styles.tabLabel, active === tab.id && styles.tabLabelActive]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
