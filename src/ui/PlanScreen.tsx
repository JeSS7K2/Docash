import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { SUBSCRIPTIONS_UI } from '../config/flags';
import type Account from '../db/models/Account';
import { useTranslation } from '../i18n';
import BudgetsSheet from './components/BudgetsSheet';
import PrimaryTabs from './components/PrimaryTabs';
import RecurringSheet from './components/RecurringSheet';
import TopBar from './components/TopBar';

export type PlanTab = 'budgets' | 'goals' | 'recurring';

interface PlanScreenProps {
  db: Database;
  tab: PlanTab;
  onTabChange: (tab: PlanTab) => void;
  onOpenCalendar: (account: Account) => void;
  onOpenSubscriptions: () => void;
}

const noop = () => undefined;

/** Plan: límites, metas y pagos que se repiten, en una sola pantalla. */
export default function PlanScreen({ db, tab, onTabChange, onOpenCalendar, onOpenSubscriptions }: PlanScreenProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.root}>
      <TopBar title={t('nav.plan')} />
      <PrimaryTabs
        testIDPrefix="plan-tab"
        active={tab}
        onChange={onTabChange}
        tabs={[
          { id: 'budgets', label: t('budgets.title') },
          { id: 'goals', label: t('goals.title') },
          { id: 'recurring', label: t('recurring.title') },
        ]}
      />
      {tab === 'recurring' ? (
        <RecurringSheet
          isOpen
          onClose={noop}
          db={db}
          presentation="embedded"
          onOpenCalendar={onOpenCalendar}
          onOpenSubscriptions={SUBSCRIPTIONS_UI ? onOpenSubscriptions : undefined}
        />
      ) : (
        <BudgetsSheet isOpen onClose={noop} db={db} presentation="embedded" section={tab} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
