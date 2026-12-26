import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import { getAccountBalance } from '../../db/queries';
import { useTranslation } from '../../i18n';
import { homeT } from '../../i18n/screens/home';
import { allAccountsIdForCurrency } from '../../state/accountSelection';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';
import { formatCents } from '../../utils/currency';
import { shiftAnchor, type PeriodKind } from '../../utils/dateRange';
import { AccountIcon, Icon, MaterialIcon } from '../icons';
import { useToast } from '../Toast';
import { Body, Button, Footer, Row, SectionLabel, Segmented } from './kit';
import PeriodFilter from './PeriodFilter';
import SheetScaffold from './SheetScaffold';
import type { MovementKind } from './TransactionListSearch';

export interface MovementFilters {
  period: PeriodKind;
  anchorMs: number;
  kind: MovementKind;
  accountId: string | null;
}

const PERIODS: PeriodKind[] = ['day', 'week', 'month', 'year', 'all'];

/** «Filtros y periodo» (pantalla 44): los cambios valen al pulsar Aplicar. */
export default function TransactionListFilters({ db, initial, accounts, consolidatedCurrency, onApply, onClose }: {
  db: Database;
  initial: MovementFilters;
  /** Cuentas visibles; sin ellas no se ofrece elegir cuenta. */
  accounts?: Account[];
  consolidatedCurrency?: string;
  onApply: (filters: MovementFilters) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, locale, intl } = useTranslation();
  const { showError } = useToast();
  const [draft, setDraft] = useState(initial);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const set = (changes: Partial<MovementFilters>) => setDraft(current => ({ ...current, ...changes }));

  useEffect(() => {
    let alive = true;
    Promise.all((accounts ?? []).map(async account => [account.id, await getAccountBalance(db, account)] as const))
      .then(entries => { if (alive) setBalances(Object.fromEntries(entries)); })
      .catch(error => showError(error, 'errors.refresh'));
    return () => { alive = false; };
  }, [db, accounts, showError]);

  const totalId = consolidatedCurrency ? allAccountsIdForCurrency(consolidatedCurrency) : null;
  const options = [
    ...(totalId ? [{
      id: totalId, title: homeT(locale, 'allAccounts'),
      detail: t('accounts.consolidated', { currency: consolidatedCurrency! }),
      icon: <MaterialIcon name="account_balance" color={palette.ink} size={20} />,
    }] : []),
    ...(accounts ?? []).map(account => ({
      id: account.id,
      title: account.name,
      detail: balances[account.id] === undefined ? ''
        : formatCents(balances[account.id], account.currency, intl, account.currencyScale ?? 2),
      icon: <AccountIcon id={account.id} icon={account.icon} color={palette.ink} size={20} />,
    })),
  ];

  return (
    <SheetScaffold isOpen presentation="page" pageHeaderMode="close" onClose={onClose}
      title={homeT(locale, 'filtersTitle')} accent={palette.primary} accentSoft={palette.primarySoft}
      footer={<Footer><Button testID="filters-apply" label={homeT(locale, 'apply')} onPress={() => onApply(draft)} /></Footer>}>
      <Body style={styles.body}>
        <SectionLabel>{homeT(locale, 'period')}</SectionLabel>
        <Segmented<PeriodKind> testIDPrefix="period" value={draft.period} onChange={period => set({ period })}
          options={PERIODS.map(id => ({ id, label: t(`period.${id}`) }))} />
        {draft.period !== 'all' ? (
          <PeriodFilter variant="spread" period={draft.period} anchorMs={draft.anchorMs}
            onPeriodChange={period => set({ period })}
            onShift={direction => set({ anchorMs: shiftAnchor(draft.period, draft.anchorMs, direction) })} />
        ) : null}
        <SectionLabel>{homeT(locale, 'kind')}</SectionLabel>
        <Segmented<MovementKind> testIDPrefix="filter-kind" value={draft.kind} onChange={kind => set({ kind })} options={[
          { id: 'all', label: t('movement.all') },
          { id: 'expense', label: t('movement.expenses') },
          { id: 'income', label: t('movement.incomes') },
        ]} />
        {options.length ? (
          <>
            <SectionLabel>{homeT(locale, 'account')}</SectionLabel>
            <View style={styles.accounts}>
              {options.map((option, index) => (
                <Row key={option.id} testID={`filter-account-${option.id}`} title={option.title} detail={option.detail}
                  divider={IOS && index > 0}
                  onPress={() => set({ accountId: option.id })}
                  leading={<View style={styles.leading}>{option.icon}</View>}
                  trailing={draft.accountId === option.id ? <Icon name="Check" color={palette.primary} size={20} /> : undefined} />
              ))}
            </View>
          </>
        ) : null}
      </Body>
    </SheetScaffold>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { gap: 10, paddingBottom: 16 },
    accounts: IOS ? { backgroundColor: c.faint, borderRadius: 20, paddingHorizontal: 14 } : {},
    leading: {
      width: 40, height: 40, borderRadius: IOS ? 10 : 20, backgroundColor: c.primarySoft,
      alignItems: 'center', justifyContent: 'center',
    },
  });
