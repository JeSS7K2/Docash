/** «Primer uso» (14 Android, 18 iPhone): el saldo con el que empieza la cuenta. */
import React, { useEffect, useState } from 'react';
import { Modal, SafeAreaView, ScrollView, Text, TextInput, View } from 'react-native';
import { Q, type Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import { useSettingsText } from '../../i18n/screens/settings';
import { useSettings } from '../../state/useSettings';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { parseMinorUnits } from '../../utils/fx';
import AppLogo from '../AppLogo';
import { MaterialIcon, type MaterialIconName } from '../icons';
import { Button } from './kit';
import { makeStyles } from './OnboardingGate.styles';

/** Acepta coma o punto decimal y millares bien agrupados; nunca redondea. */
export function parseOpeningBalance(input: string, scale: number): number {
  const value = input.trim();
  const grouped = /^\d{1,3}(?:(\.)\d{3})+(?:,\d*)?$|^\d{1,3}(?:(,)\d{3})+(?:\.\d*)?$/.exec(value);
  if (grouped && scale < 3) {
    const thousands = grouped[1] ?? grouped[2];
    return parseMinorUnits(value.split(thousands).join('').replace(',', '.'), scale);
  }
  if (!/^\d+(?:[.,]\d*)?$/.test(value)) {
    throw new Error(`Invalid amount: "${input}"`);
  }
  return parseMinorUnits(value.replace(',', '.'), scale);
}

/** Cuenta a la que se le pide el saldo: solo si la app está sin estrenar. */
export async function findFreshAccount(db: Database): Promise<Account | null> {
  const movements = await db.get('transactions').query().fetchCount();
  if (movements > 0) {
    return null;
  }
  const accounts = await db.get<Account>('accounts').query(Q.where('is_archived', false), Q.sortBy('sort_order', Q.asc)).fetch();
  if (accounts.some(account => account.initialBalance !== 0)) {
    return null;
  }
  return accounts[0] ?? null;
}

export default function OpeningBalance({ db }: { db: Database }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const text = useSettingsText();
  const locale = useSettings(s => s.locale);
  const [account, setAccount] = useState<Account | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const done = () => useSettings.setState({ openingBalanceSeen: true });

  useEffect(() => {
    let cancelled = false;
    findFreshAccount(db)
      .then(found => {
        if (cancelled) { return; }
        if (found) {
          setAccount(found);
        } else {
          done();
        }
      })
      // Sin datos legibles no se pregunta; se volverá a mirar en el próximo arranque.
      .catch(cause => console.error('[onboarding] opening balance check failed', cause));
    return () => { cancelled = true; };
  }, [db]);

  if (!account) {
    return null;
  }

  const scale = account.currencyScale ?? 2;
  const placeholder = (0).toLocaleString(locale === 'es' ? 'es-ES' : 'en-US', { minimumFractionDigits: scale, maximumFractionDigits: scale });

  const save = async () => {
    if (busy) { return; }
    let cents: number;
    try {
      cents = parseOpeningBalance(amount, scale);
    } catch {
      setError(text('openingInvalid'));
      return;
    }
    setBusy(true);
    try {
      await db.write(() => account.update(record => {
        record.initialBalance = cents;
        record.updatedAt = Date.now();
      }));
      done();
    } catch (cause) {
      console.error('[onboarding] opening balance save failed', cause);
      setError(text('openingFailed'));
      setBusy(false);
    }
  };

  const later = (icon: MaterialIconName, title: string, detail: string) => (
    <View style={styles.later}>
      <MaterialIcon name={icon} color={palette.primary} size={24} />
      <View style={styles.laterCopy}>
        <Text style={styles.laterTitle}>{title}</Text>
        <Text style={styles.laterDetail}>{detail}</Text>
      </View>
    </View>
  );

  return (
    <Modal visible animationType="fade" onRequestClose={done}>
      <SafeAreaView testID="opening-balance" style={styles.screen}>
        <View style={styles.column}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <AppLogo size={64} />
            <Text accessibilityRole="header" style={styles.title}>{text('openingTitle')}</Text>
            <Text style={styles.body}>{text('openingBody')}</Text>
            <View style={styles.amountBox}>
              <TextInput
                testID="opening-balance-input"
                accessibilityLabel={text('openingAmount')}
                style={styles.amount}
                value={amount}
                onChangeText={value => { setAmount(value); setError(''); }}
                placeholder={placeholder}
                placeholderTextColor={palette.muted}
                keyboardType="decimal-pad"
                autoFocus={IOS}
                maxLength={15}
              />
              <View style={styles.currency}><Text style={styles.currencyText}>{account.currency}</Text></View>
            </View>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {IOS ? null : (
              <View>
                <Text style={styles.laterHeader}>{text('openingLater')}</Text>
                {later('repeat', text('openingRecurring'), text('openingRecurringDetail'))}
                {later('savings', text('openingLimit'), text('openingLimitDetail'))}
              </View>
            )}
          </ScrollView>
          <View style={styles.actions}>
            <Button testID="opening-balance-save" style={styles.save} disabled={busy} label={text('openingStart')} onPress={() => { void save(); }} />
            <Button testID="opening-balance-zero" kind="text" disabled={busy} label={text('openingZero')} onPress={done} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
