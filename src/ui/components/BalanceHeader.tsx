import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useMoney } from '../../state/useMoney';
import { useTranslation } from '../../i18n';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { Icon, MaterialIcon } from '../icons';
import { makeStyles } from './BalanceHeader.styles';

interface MonthTotal {
  /** Texto visible. */
  text: string;
  /** Nombre accesible completo. */
  label: string;
}

interface BalanceHeaderProps {
  balanceCents: number;
  accountName: string;
  onPressAccount?: () => void;
  income: MonthTotal;
  expense: MonthTotal;
}

/** Cuenta, saldo total y entradas/salidas del mes. */
export default function BalanceHeader({ balanceCents, accountName, onPressAccount, income, expense }: BalanceHeaderProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const money = useMoney();
  const { t } = useTranslation();
  const total = (item: MonthTotal, up: boolean) => {
    const color = up ? palette.income : palette.expense;
    return (
      <View style={styles.total} accessible accessibilityLabel={item.label}>
        {IOS
          ? <Icon name={up ? 'ArrowUp' : 'ArrowDown'} color={color} size={14} strokeWidth={3} />
          : <MaterialIcon name={up ? 'arrow_upward' : 'arrow_downward'} color={color} size={18} />}
        <Text style={[styles.totalText, { color }]} numberOfLines={1}>{item.text}</Text>
      </View>
    );
  };
  return (
    <View style={styles.root}>
      <Pressable
        disabled={!onPressAccount}
        hitSlop={8}
        testID={onPressAccount ? 'account-selector' : undefined}
        accessibilityRole={onPressAccount ? 'button' : undefined}
        accessibilityLabel={onPressAccount ? t('accounts.select.named', { name: accountName }) : undefined}
        style={styles.account}
        onPress={onPressAccount}>
        {IOS ? null : <MaterialIcon name="account_balance_wallet" color={palette.primary} size={18} />}
        <Text style={styles.accountName} testID="account-name" numberOfLines={1}>{accountName}</Text>
        {!onPressAccount ? null : IOS
          ? <Icon name="ChevronDown" color={palette.primary} size={13} strokeWidth={3} />
          : <MaterialIcon name="arrow_drop_down" color={palette.muted} size={18} />}
      </Pressable>
      {IOS ? null : <Text style={styles.label}>{t('home.currentBalance')}</Text>}
      <Text style={styles.balance} testID="balance-total" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {money(balanceCents)}
      </Text>
      <View style={styles.totals}>
        {total(income, true)}
        {total(expense, false)}
      </View>
    </View>
  );
}
