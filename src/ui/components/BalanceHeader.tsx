import React from 'react';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import { useMoney } from '../../state/useMoney';
import { useTranslation } from '../../i18n';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { AccountIcon } from '../icons';
import { ChevronDown, ChevronRight } from 'react-native-feather';
import { makeStyles } from './BalanceHeader.styles';

interface BalanceHeaderProps {
  balanceCents: number;
  accountName: string;
  accountId?: string;
  accountIcon?: string;
  onPressAccount?: () => void;
  variant?: 'default' | 'hero';
}

/** Gana la jerarquía: es lo único en 34/800 de la pantalla. */
export default function BalanceHeader({ balanceCents, accountName, accountId, accountIcon, onPressAccount, variant = 'default' }: BalanceHeaderProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const money = useMoney();
  const { t } = useTranslation();
  if (IOS && variant === 'hero') {
    return (
      <Box style={styles.iosRoot}>
        <Pressable
          disabled={!onPressAccount}
          testID={onPressAccount ? 'account-selector' : undefined}
          accessibilityRole={onPressAccount ? 'button' : undefined}
          accessibilityLabel={onPressAccount ? t('accounts.select.named', { name: accountName }) : undefined}
          style={styles.iosAccount}
          onPress={onPressAccount}>
          <Text style={[styles.iosAccountName, !onPressAccount && { color: palette.muted }]} testID="account-name" numberOfLines={1}>{accountName}</Text>
          {onPressAccount ? <ChevronDown width={18} height={18} color={palette.primary} strokeWidth={2} /> : null}
        </Pressable>
        <Text style={styles.iosBalance} testID="balance-total" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {money(balanceCents)}
        </Text>
      </Box>
    );
  }
  return (
      <Box style={[styles.root, variant === 'hero' && styles.heroRoot]}>
      <Box style={variant === 'hero' ? styles.heroContent : undefined}>
        <Text style={[styles.label, variant === 'hero' && styles.heroText]}>
          {variant === 'hero' ? t('home.currentBalance') : t('balance.total')}
        </Text>
        <Text
          style={[styles.balance, variant === 'hero' && styles.heroText]}
          testID="balance-total"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}>
          {money(balanceCents)}
        </Text>
      </Box>
      <Pressable disabled={!onPressAccount} testID={onPressAccount ? 'account-selector' : undefined} accessibilityRole={onPressAccount ? 'button' : undefined} accessibilityLabel={onPressAccount ? t('accounts.select.named', { name: accountName }) : undefined} style={[styles.account, variant === 'hero' && styles.heroAccount, onPressAccount && styles.accountTouchable]} onPress={onPressAccount}>
        <AccountIcon id={accountId} icon={accountIcon} color={variant === 'hero' ? palette.onAction : palette.muted} size={variant === 'hero' ? 28 : 16} />
        <Text style={[styles.accountName, variant === 'hero' && styles.heroMuted]} testID="account-name" numberOfLines={1}>
          {accountName}
        </Text>
        {variant === 'hero' ? <ChevronRight width={22} height={22} color={palette.onAction} strokeWidth={2} /> : null}
      </Pressable>
    </Box>
  );
}
