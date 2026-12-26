import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import type RecurringRule from '../../db/models/RecurringRule';
import { createAccount, deleteAccount, setAccountArchived, updateAccount, type AccountType } from '../../db/accounts';
import { getAccountBalance } from '../../db/queries';
import { setRecurringRuleActive } from '../../db/recurring';
import { useTranslation } from '../../i18n';
import { currencyName, entryT } from '../../i18n/screens/entry';
import { usePalette, useThemedStyles } from '../../theme';
import { MaterialIcon } from '../icons';
import { useToast } from '../Toast';
import { errorKey } from '../userError';
import { accountGlyph } from './AccountPicker';
import { makeStyles } from './AccountsSheet.styles';
import FullScreen from './EntrySheet.FullScreen';
import { Body, Button, Card, Chips, Field, Footer, SectionLabel } from './kit';
import SheetScaffold from './SheetScaffold';
import { formatCents, BASE_CURRENCY } from '../../utils/currency';
import { CURRENCY_SCALES, currencyScale, parseMinorUnits } from '../../utils/fx';

const types: AccountType[] = ['bank', 'cash', 'savings', 'credit'];
const typeIcons: Record<AccountType, string> = { bank: 'Briefcase', cash: 'DollarSign', savings: 'Lock', credit: 'CreditCard' };
const CURRENCIES = Object.keys(CURRENCY_SCALES).sort();

export default function AccountsSheet({ db }: { db: Database }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t, intl, locale } = useTranslation();
  const { showError, showToast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [currency, setCurrency] = useState<string>(BASE_CURRENCY);
  // Va dentro de la misma página: una hoja encima quedaría detrás del Modal.
  const [choosingCurrency, setChoosingCurrency] = useState(false);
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

  const closeForm = () => {
    setFormOpen(false);
    setChoosingCurrency(false);
    setName(''); setOpeningBalance(''); setEditing(null); setSelectedType('bank'); setCurrency(BASE_CURRENCY);
  };

  const save = async () => {
    try {
      if (editing) {await updateAccount(db, editing, { name, type: selectedType });}
      else {
        // El saldo inicial se captura en la escala de la divisa elegida (D-02):
        // se rechazan decimales sobrantes en lugar de redondear.
        const typed = openingBalance.trim().replace(',', '.') || '0';
        const negative = typed.startsWith('-');
        const value = negative ? typed.slice(1) : typed;
        await createAccount(db, {
          name,
          type: selectedType,
          currency,
          initialBalanceCents: (negative ? -1 : 1) * parseMinorUnits(value, currencyScale(currency)),
        });
      }
      closeForm();
      await refresh();
    } catch (error) { Alert.alert(t(errorKey(error, 'errors.accountSave'))); }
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

  const action = (testID: string | undefined, label: string, a11y: string, onPress: () => void, danger = false) => (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={a11y} style={styles.action} onPress={onPress}>
      <Text style={[styles.actionText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );

  const formTitle = editing ? t('accounts.editTitle') : entryT(locale, 'newAccount');

  return (
    <View style={styles.body}>
      <Text style={styles.description}>{t('accounts.description')}</Text>
      {accounts.map(account => (
        <View key={account.id} style={styles.group}>
          <Card style={[styles.card, account.isArchived && styles.archived]}>
            <View style={styles.accountMain}>
              <View style={styles.leading}><MaterialIcon name={accountGlyph(account)} color={palette.ink} size={20} /></View>
              <View style={styles.copy}>
                <Text style={styles.name}>{account.name}{account.isArchived ? ` · ${t('accounts.archived')}` : ''}</Text>
                <Text style={styles.balance}>{formatCents(balances[account.id] ?? account.initialBalance, account.currency, intl, account.currencyScale ?? currencyScale(account.currency))}</Text>
              </View>
            </View>
            <View style={styles.actions}>
              {action(`account-edit-${account.name}`, t('plan.edit'), t('accounts.editNamed', { name: account.name }), () => {
                setEditing(account.id); setName(account.name); setOpeningBalance('');
                setCurrency(account.currency);
                setSelectedType(types.find(type => typeIcons[type] === account.icon) ?? 'bank');
                setFormOpen(true);
              })}
              {action(`account-archive-${account.name}`, t(account.isArchived ? 'accounts.restore' : 'accounts.archive'), t(account.isArchived ? 'accounts.restore' : 'accounts.archive'), () => toggleArchive(account))}
              {action(`account-delete-${account.name}`, t('accounts.delete'), t('accounts.delete'), () => confirmDelete(account), true)}
            </View>
          </Card>
          {rules.filter(rule => rule.accountId === account.id).map(rule => (
            <View key={rule.id} style={styles.ruleRow}>
              <View style={styles.copy}>
                <Text style={styles.name}>
                  {`${rule.kind === 'expense' ? t('entry.expense') : t('entry.income')} · ${formatCents(rule.amountCents, account.currency, intl, account.currencyScale ?? currencyScale(account.currency))} · ${t(`recurring.${rule.frequency}` as 'recurring.monthly')}`}
                </Text>
                {rule.note || !rule.active ? (
                  <Text style={styles.balance}>{[rule.note, rule.active ? '' : t('accounts.paused')].filter(Boolean).join(' · ')}</Text>
                ) : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: account.isArchived }} accessibilityLabel={t(rule.active ? 'accounts.pauseRecurring' : 'accounts.resumeRecurring')} disabled={account.isArchived} style={styles.action} onPress={() => toggleRule(rule)}>
                <Text style={styles.actionText}>{t(rule.active ? 'accounts.pauseRecurring' : 'accounts.resumeRecurring')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ))}
      <Button testID="account-add" label={t('accounts.add')} onPress={() => setFormOpen(true)} style={styles.add} />

      {formOpen ? (
        <FullScreen onClose={closeForm}>
          <SheetScaffold
            presentation="page"
            pageHeaderMode="close"
            closeTestID="account-form-close"
            isOpen
            onClose={choosingCurrency ? () => setChoosingCurrency(false) : closeForm}
            title={choosingCurrency ? t('fx.selectCurrency') : formTitle}
            accent={palette.primary}
            accentSoft={palette.primarySoft}
            footer={choosingCurrency ? undefined : (
              <Footer>
                <Button testID="account-save" label={t(editing ? 'common.save' : 'accounts.add')} onPress={save} />
                <Button testID="account-cancel" kind="text" label={t('common.cancel')} onPress={closeForm} />
              </Footer>
            )}>
            {choosingCurrency ? (
              <Body>
                {CURRENCIES.map(code => (
                  <Pressable
                    key={code}
                    testID={`fx-currency-option-${code}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: code === currency }}
                    accessibilityLabel={`${code} ${currencyName(locale, code)}`}
                    style={styles.currencyRow}
                    onPress={() => { setCurrency(code); setChoosingCurrency(false); }}>
                    <Text style={styles.currencyText}>{`${code} · ${currencyName(locale, code)}`}</Text>
                    {code === currency ? <MaterialIcon name="check" color={palette.primary} size={20} /> : null}
                  </Pressable>
                ))}
              </Body>
            ) : (
              <Body>
                <Field testID="account-name" label={t('accounts.name')} value={name} onChangeText={setName} maxLength={40} />
                {!editing ? (
                  <>
                    <Field testID="account-opening-balance" label={t('accounts.openingBalance')} value={openingBalance} onChangeText={setOpeningBalance} keyboardType="decimal-pad" placeholder={locale === 'es' ? '0,00' : '0.00'} />
                    <SectionLabel>{entryT(locale, 'currency')}</SectionLabel>
                    <View style={styles.currencyCard}>
                      <Pressable testID="account-currency" accessibilityRole="button" accessibilityLabel={`${t('accounts.currency')}: ${currency}`} style={styles.currencyField} onPress={() => setChoosingCurrency(true)}>
                        <View style={styles.leading}><MaterialIcon name="attach_money" color={palette.ink} size={20} /></View>
                        <Text style={[styles.name, styles.copy]}>{currencyName(locale, currency)}</Text>
                        <Text style={styles.balance}>{currency}</Text>
                        <MaterialIcon name="chevron_right" color={palette.muted} size={18} />
                      </Pressable>
                    </View>
                  </>
                ) : null}
                <SectionLabel>{t('accounts.type')}</SectionLabel>
                <Chips
                  testIDPrefix="account-type"
                  value={selectedType}
                  onChange={setSelectedType}
                  options={types.map(type => ({ id: type, label: t(`accounts.type.${type}` as 'accounts.type.bank') }))}
                />
              </Body>
            )}
          </SheetScaffold>
        </FullScreen>
      ) : null}
    </View>
  );
}
