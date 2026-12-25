import React from 'react';
import { Pressable } from 'react-native';
import { Check } from 'react-native-feather';
import { Text } from '@gluestack-ui/themed';
import type Account from '../../db/models/Account';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { AccountIcon } from '../icons';
import { allAccountsIdForCurrency } from '../../state/accountSelection';
import { makeStyles } from './AccountPicker.styles';
import SheetScaffold from './SheetScaffold';

export default function AccountPicker({ accounts, selectedId, onSelect, visible, onClose, consolidatedCurrency }: {
  accounts: Account[]; selectedId: string; visible: boolean; onSelect: (id: string) => void; onClose: () => void; consolidatedCurrency?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  return (
    <SheetScaffold
      presentation="sheet"
      title={t('accounts.select')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      isOpen={visible}
      onClose={onClose}>
      {consolidatedCurrency ? <Pressable testID={`account-option-total-${consolidatedCurrency}`} style={styles.option} accessibilityRole="radio" accessibilityState={{ selected: selectedId === allAccountsIdForCurrency(consolidatedCurrency) }} accessibilityLabel={t('accounts.consolidated', { currency: consolidatedCurrency })} onPress={() => { onSelect(allAccountsIdForCurrency(consolidatedCurrency)); onClose(); }}>
        <AccountIcon icon="Layers" color={palette.primary} size={22} />
        <Text style={styles.name}>{t('accounts.consolidated', { currency: consolidatedCurrency })}</Text>
        {selectedId === allAccountsIdForCurrency(consolidatedCurrency) ? <Check width={20} height={20} color={palette.primary} /> : null}
      </Pressable> : null}
      {accounts.map(account => {
        const selected = account.id === selectedId;
        return <Pressable key={account.id} testID={`account-option-${account.name}`} style={styles.option} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={account.name} onPress={() => { onSelect(account.id); onClose(); }}>
          <AccountIcon id={account.id} icon={account.icon} color={palette.primary} size={22} />
          <Text style={styles.name}>{account.name}</Text>
          {selected ? <Check width={20} height={20} color={palette.primary} /> : null}
        </Pressable>;
      })}
    </SheetScaffold>
  );
}
