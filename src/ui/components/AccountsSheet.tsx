import React, { useCallback, useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type RecurringRule from '../../db/models/RecurringRule';
import { createAccount, deleteAccount, setAccountArchived, updateAccount, type AccountType } from '../../db/accounts';
import { getAccountBalance } from '../../db/queries';
import { setRecurringRuleActive } from '../../db/recurring';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { AccountTypeIcon } from '../icons';
import { useToast } from '../Toast';
import { makeStyles } from './AccountsSheet.styles';
import CurrencyPicker from './CurrencyPicker';
import { formatCents } from '../../utils/currency';
import { currencyScale, parseMinorUnits } from '../../utils/fx';
import { BASE_CURRENCY } from '../../utils/currency';

const types: AccountType[] = ['bank', 'cash', 'savings', 'credit'];
const typeIcons: Record<AccountType, string> = { bank: 'Briefcase', cash: 'DollarSign', savings: 'Lock', credit: 'CreditCard' };

export default function AccountsSheet({ db }: { db: Database }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl } = useTranslation();
  const { showError, showToast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [name, setName] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [currency, setCurrency] = useState<string>(BASE_CURRENCY);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<AccountType>('bank');
  const [editing, setEditing] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const rows = await db.get<Account>('accounts').query().fetch();
    setAccounts(rows.sort((a, b) => Number(a.isArchived) - Number(b.isArchived) || a.sortOrder - b.sortOrder));
    setRules(await db.get<RecurringRule>('recurring_rules').query().fetch());
    const entries = await Promise.all(rows.map(async account => [account.id, await getAccountBalance(db, account)] as const));
    setBalances(Object.fromEntries(entries));
  }, [db]);

  useEffect(() => {
    refresh().catch(error => showError(error, 'errors.accountsLoad'));
    const sub = db.withChangesForTables(['accounts', 'recurring_rules', 'transactions']).subscribe(() => {
      refresh().catch(error => showError(error, 'errors.accountsLoad'));
    });
    return () => sub.unsubscribe();
  }, [db, refresh, showError]);

  const save = async () => {
    try {
      if (editing) {await updateAccount(db, editing, { name, type: selectedType });}
      else {
        // El saldo inicial se captura en la escala de la divisa elegida (D-02):
        // se rechazan decimales sobrantes en lugar de redondear.
        const negative = openingBalance.trim().startsWith('-');
        const value = negative ? openingBalance.trim().slice(1) : openingBalance;
        await createAccount(db, {
          name,
          type: selectedType,
          currency,
          initialBalanceCents: (negative ? -1 : 1) * parseMinorUnits(value, currencyScale(currency)),
        });
      }
      setName(''); setOpeningBalance('0'); setEditing(null); setSelectedType('bank'); setCurrency(BASE_CURRENCY);
      await refresh();
    } catch (error) { showError(error, 'errors.accountSave'); }
  };

  const toggleArchive = (account: Account) => {
    const key = account.isArchived ? 'accounts.restoreConfirm' : 'accounts.archiveConfirm';
    Alert.alert(t(key), t(account.isArchived ? 'accounts.restoreBody' : 'accounts.archiveBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t(account.isArchived ? 'accounts.restore' : 'accounts.archive'), onPress: () => {
        setAccountArchived(db, account.id, !account.isArchived).then(refresh).catch(error => showError(error, 'errors.accountSave'));
      } },
    ]);
  };

  const confirmDelete = (account: Account) => Alert.alert(t('accounts.deleteConfirm'), t('accounts.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('accounts.delete'), style: 'destructive', onPress: () => {
      deleteAccount(db, account.id).then(() => { showToast(t('accounts.deleted')); return refresh(); })
        .catch(error => showError(error, 'errors.accountDelete'));
    } },
  ]);

  const toggleRule = (rule: RecurringRule) => {
    if (rule.active) {
      Alert.alert(t('accounts.pauseRecurringConfirm'), t('accounts.pauseRecurringBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('accounts.pauseRecurring'), onPress: () => {
          setRecurringRuleActive(db, rule.id, false).then(refresh).catch(error => showError(error, 'errors.accountSave'));
        } },
      ]);
      return;
    }
    setRecurringRuleActive(db, rule.id, true).then(refresh).catch(error => showError(error, 'errors.accountSave'));
  };

  return <Box style={styles.body}>
    <Text style={styles.description}>{t('accounts.description')}</Text>
    {accounts.map(account => <View key={account.id} style={[styles.card, account.isArchived && styles.archived]}>
      <View style={styles.accountMain}>
        <AccountTypeIcon icon={account.icon} color={palette.primary} size={22} />
        <View style={styles.copy}>
          <Text style={styles.name}>{account.name}{account.isArchived ? ` · ${t('accounts.archived')}` : ''}</Text>
          <Text style={styles.balance}>{formatCents(balances[account.id] ?? account.initialBalance, account.currency, intl)}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable testID={`account-edit-${account.name}`} accessibilityRole="button" accessibilityLabel={t('accounts.editNamed', { name: account.name })} style={styles.action} onPress={() => {
          setEditing(account.id); setName(account.name); setOpeningBalance('0');
          setSelectedType(types.find(type => typeIcons[type] === account.icon) ?? 'bank');
        }}><Text style={styles.actionText}>{t('plan.edit')}</Text></Pressable>
        <Pressable testID={`account-archive-${account.name}`} accessibilityRole="button" accessibilityLabel={t(account.isArchived ? 'accounts.restore' : 'accounts.archive')} style={styles.action} onPress={() => toggleArchive(account)}>
          <Text style={styles.actionText}>{t(account.isArchived ? 'accounts.restore' : 'accounts.archive')}</Text>
        </Pressable>
        <Pressable testID={`account-delete-${account.name}`} accessibilityRole="button" accessibilityLabel={t('accounts.delete')} style={styles.action} onPress={() => confirmDelete(account)}>
          <Text style={[styles.actionText, { color: palette.expense }]}>{t('accounts.delete')}</Text>
        </Pressable>
      </View>
      {rules.filter(rule => rule.accountId === account.id).map(rule => <View key={rule.id} style={styles.ruleRow}>
        <Text style={styles.ruleText}>
          {`${rule.kind === 'expense' ? t('entry.expense') : t('entry.income')} · ${formatCents(rule.amountCents, account.currency, intl)} · ${t(`recurring.${rule.frequency}` as 'recurring.monthly')}`}
          {rule.note ? ` · ${rule.note}` : ''}
          {!rule.active ? ` · ${t('accounts.paused')}` : ''}
        </Text>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: account.isArchived }} accessibilityLabel={t(rule.active ? 'accounts.pauseRecurring' : 'accounts.resumeRecurring')} disabled={account.isArchived} style={styles.action} onPress={() => toggleRule(rule)}>
          <Text style={styles.actionText}>{t(rule.active ? 'accounts.pauseRecurring' : 'accounts.resumeRecurring')}</Text>
        </Pressable>
      </View>)}
    </View>)}
    <Text style={styles.label}>{t(editing ? 'accounts.editTitle' : 'accounts.add')}</Text>
    <TextInput testID="account-name" accessibilityLabel={t('accounts.name')} value={name} onChangeText={setName} maxLength={40} style={styles.input} placeholder={t('accounts.name')} placeholderTextColor={palette.muted} />
    {!editing ? <>
      <Text style={styles.label}>{t('accounts.openingBalance')}</Text>
      <TextInput testID="account-opening-balance" accessibilityLabel={t('accounts.openingBalance')} value={openingBalance} onChangeText={setOpeningBalance} keyboardType="decimal-pad" style={styles.input} placeholder="0.00" placeholderTextColor={palette.muted} />
      <Text style={styles.label}>{t('accounts.currency')}</Text>
      <Pressable testID="account-currency" accessibilityRole="button" accessibilityLabel={`${t('accounts.currency')}: ${currency}`} style={styles.input} onPress={() => setCurrencyPickerOpen(true)}>
        <Text style={styles.typeText}>{currency}</Text>
      </Pressable>
      <CurrencyPicker selected={currency} onSelect={setCurrency} visible={currencyPickerOpen} onClose={() => setCurrencyPickerOpen(false)} />
    </> : null}
    <Text style={styles.label}>{t('accounts.type')}</Text>
    <View style={styles.types}>{types.map(type => <Pressable key={type} testID={`account-type-${type}`} accessibilityRole="button" accessibilityState={{ selected: type === selectedType }} accessibilityLabel={t(`accounts.type.${type}` as 'accounts.type.bank')} style={[styles.type, type === selectedType && styles.typeSelected]} onPress={() => setSelectedType(type)}>
      <AccountTypeIcon icon={typeIcons[type]} color={type === selectedType ? palette.primary : palette.muted} />
      <Text style={styles.typeText}>{t(`accounts.type.${type}` as 'accounts.type.bank')}</Text>
    </Pressable>)}</View>
    <Pressable testID="account-save" accessibilityRole="button" style={styles.save} onPress={save}><Text style={styles.saveText}>{t(editing ? 'common.save' : 'accounts.add')}</Text></Pressable>
    {editing ? <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => { setEditing(null); setName(''); }}><Text style={styles.actionText}>{t('common.cancel')}</Text></Pressable> : null}
  </Box>;
}
