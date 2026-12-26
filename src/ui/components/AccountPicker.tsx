import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type Account from '../../db/models/Account';
import { getAccountBalance } from '../../db/queries';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { MaterialIcon, type MaterialIconName } from '../icons';
import { allAccountsIdForCurrency } from '../../state/accountSelection';
import { formatCents } from '../../utils/currency';
import { currencyScale } from '../../utils/fx';
import { makeStyles } from './AccountPicker.styles';
import FullScreen from './EntrySheet.FullScreen';
import SheetScaffold from './SheetScaffold';

/** Icono Material de una cuenta a partir del tipo guardado (nombre Feather). */
export function accountGlyph(account: { id: string; icon?: string | null }): MaterialIconName {
  if (account.id === 'acc_cash' || account.icon === 'DollarSign') return 'payments';
  if (account.id === 'acc_bank' || account.icon === 'Briefcase') return 'account_balance';
  if (account.icon === 'Lock') return 'savings';
  if (account.icon === 'CreditCard') return 'credit_card';
  return 'account_balance_wallet';
}

interface AccountPickerProps {
  accounts: Account[];
  selectedId: string;
  visible: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  consolidatedCurrency?: string;
}

export default function AccountPicker({ accounts, selectedId, onSelect, visible, onClose, consolidatedCurrency }: AccountPickerProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl } = useTranslation();
  const [balances, setBalances] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!visible) {
      return;
    }
    let cancelled = false;
    Promise.all(accounts.map(async account => [account.id, await getAccountBalance(account.database, account)] as const))
      .then(entries => { if (!cancelled) setBalances(Object.fromEntries(entries)); })
      // Sin saldo la fila sigue sirviendo para elegir.
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [accounts, visible]);

  if (!visible) {
    return null;
  }

  const money = (cents: number | undefined, currency: string, scale?: number | null) =>
    cents === undefined ? undefined : formatCents(cents, currency, intl, scale ?? currencyScale(currency));
  const sameCurrency = accounts.filter(account => !account.isArchived && account.currency === consolidatedCurrency);
  const total = sameCurrency.every(account => balances[account.id] !== undefined)
    ? sameCurrency.reduce((sum, account) => sum + balances[account.id], 0)
    : undefined;

  const row = (id: string, testID: string, label: string, icon: MaterialIconName, detail: string | undefined, index: number) => {
    const selected = id === selectedId;
    return (
      <Pressable
        key={id}
        testID={testID}
        style={[styles.row, index > 0 && styles.divider]}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        onPress={() => { onSelect(id); onClose(); }}>
        <View style={styles.leading}><MaterialIcon name={icon} color={palette.ink} size={20} /></View>
        <View style={styles.copy}>
          <Text style={styles.title}>{label}</Text>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
        {selected ? <MaterialIcon name="check" color={palette.primary} size={20} /> : null}
      </Pressable>
    );
  };

  const offset = consolidatedCurrency ? 1 : 0;
  return (
    <FullScreen onClose={onClose}>
      <SheetScaffold
        presentation="page"
        pageHeaderMode="close"
        closeTestID="account-picker-close"
        title={t('accounts.select')}
        accent={palette.primary}
        accentSoft={palette.primarySoft}
        isOpen
        onClose={onClose}>
        <View style={styles.list}>
          {consolidatedCurrency ? row(
            allAccountsIdForCurrency(consolidatedCurrency),
            `account-option-total-${consolidatedCurrency}`,
            t('accounts.consolidated', { currency: consolidatedCurrency }),
            'account_balance',
            money(total, consolidatedCurrency),
            0,
          ) : null}
          {accounts.map((account, index) => row(
            account.id,
            `account-option-${account.name}`,
            account.name,
            accountGlyph(account),
            money(balances[account.id], account.currency, account.currencyScale),
            index + offset,
          ))}
        </View>
      </SheetScaffold>
    </FullScreen>
  );
}
