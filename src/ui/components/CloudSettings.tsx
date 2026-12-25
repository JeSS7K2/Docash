import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, TextInput } from 'react-native';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import type { Database } from '@nozbe/watermelondb';
import { connect, disconnect, eraseCloud, joinOtherAccount, syncNow, useCloud } from '../../cloud/useCloud';
import { CloudError } from '../../cloud/api';
import { CLOUD_ORIGIN } from '../../config/cloud';
import { intlLocale } from '../../i18n';
import { cloudErrorKey, useCloudText } from '../../i18n/cloud';
import { useSettings } from '../../state/useSettings';
import { usePalette, useThemedStyles } from '../../theme';
import { useToast } from '../Toast';
import { makeStyles } from './SettingsSheet.styles';

/** Conectar, ver el estado y borrar la copia en la nube. Nada de esto es necesario para usar la app. */
export default function CloudSettings({ db }: { db: Database }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const text = useCloudText();
  const { showToast } = useToast();
  const locale = useSettings(s => s.locale);
  const { email, lastSyncAt, syncing, error, otherAccount } = useCloud();
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    action()
      .catch(cause => showToast(text(cloudErrorKey(cause instanceof CloudError ? cause.code : 'internal'))))
      .finally(() => setBusy(false));
  };
  const confirm = (title: string, body: string, action: () => Promise<void>) =>
    Alert.alert(title, body, [
      { text: text('cloud.cancel'), style: 'cancel' },
      { text: title, style: 'destructive', onPress: () => run(action) },
    ]);
  const problem = error ? (
    <Text testID="cloud-error" accessibilityRole="alert" style={[styles.pageDescription, { color: palette.expense }]}>
      {text(cloudErrorKey(error))}
    </Text>
  ) : null;

  if (otherAccount) {
    return (
      <Box style={styles.body}>
        <Text style={styles.linkTitle}>{text('cloud.otherTitle')}</Text>
        <Text style={styles.pageDescription}>{text('cloud.otherBody', { email: otherAccount.email })}</Text>
        <Pressable testID="cloud-join" accessibilityRole="button" style={styles.primaryButton} disabled={busy} onPress={() => run(() => joinOtherAccount(db))}>
          <Text style={styles.primaryButtonText}>{text('cloud.otherJoin')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.secondaryButton} disabled={busy} onPress={() => run(disconnect)}>
          <Text style={styles.secondaryButtonText}>{text('cloud.cancel')}</Text>
        </Pressable>
      </Box>
    );
  }

  if (!email) {
    return (
      <Box style={styles.body}>
        <Box style={styles.callout}>
          <Text style={styles.calloutTitle}>{text('cloud.intro')}</Text>
          <Text style={styles.calloutBody}>{text('cloud.introBody')}</Text>
        </Box>
        {problem}
        <Text style={styles.pageDescription}>{text('cloud.privacy')}</Text>
        <Text style={styles.pageDescription}>{text('cloud.merge')}</Text>
        <Text style={styles.linkTitle}>{text('cloud.invite')}</Text>
        <Text style={styles.linkBody}>{text('cloud.inviteHint')}</Text>
        <TextInput
          testID="cloud-invite"
          accessibilityLabel={text('cloud.invite')}
          style={[styles.input, styles.importConfirm]}
          value={invite}
          onChangeText={setInvite}
          placeholder="ABCD-EFGH-JKLM-NPQR"
          placeholderTextColor={palette.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
        />
        <Pressable testID="cloud-connect" accessibilityRole="button" style={styles.primaryButton} disabled={busy} onPress={() => run(() => connect(invite))}>
          <Text style={styles.primaryButtonText}>{text('cloud.connect')}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" style={styles.secondaryButton} onPress={() => Linking.openURL(`${CLOUD_ORIGIN}/privacidad`).catch(() => {})}>
          <Text style={styles.secondaryButtonText}>{text('cloud.policy')}</Text>
        </Pressable>
      </Box>
    );
  }

  const when = lastSyncAt
    ? text('cloud.last', { when: new Date(lastSyncAt).toLocaleString(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' }) })
    : text('cloud.never');
  return (
    <Box style={styles.body}>
      <Box style={styles.callout}>
        <Text style={styles.calloutTitle}>{email}</Text>
        <Text testID="cloud-status" style={styles.calloutBody}>{syncing ? text('cloud.syncing') : when}</Text>
      </Box>
      {problem}
      {error === 'unauthorized' ? (
        <Pressable testID="cloud-reconnect" accessibilityRole="button" style={styles.primaryButton} disabled={busy} onPress={() => run(() => connect(''))}>
          <Text style={styles.primaryButtonText}>{text('cloud.reconnect')}</Text>
        </Pressable>
      ) : (
        <Pressable testID="cloud-sync" accessibilityRole="button" style={styles.primaryButton} disabled={busy || syncing} onPress={() => run(() => syncNow(db))}>
          {syncing ? <ActivityIndicator color={palette.onAction} /> : <Text style={styles.primaryButtonText}>{text('cloud.sync')}</Text>}
        </Pressable>
      )}
      <Pressable testID="cloud-disconnect" accessibilityRole="button" style={styles.secondaryButton} disabled={busy}
        onPress={() => confirm(text('cloud.disconnect'), text('cloud.disconnectBody'), disconnect)}>
        <Text style={styles.secondaryButtonText}>{text('cloud.disconnect')}</Text>
      </Pressable>
      <Pressable testID="cloud-erase" accessibilityRole="button" style={styles.secondaryButton} disabled={busy}
        onPress={() => confirm(text('cloud.erase'), text('cloud.eraseBody'), async () => {
          await eraseCloud(db);
          showToast(text('cloud.erased'), 'success');
        })}>
        <Text style={[styles.secondaryButtonText, { color: palette.expense }]}>{text('cloud.erase')}</Text>
      </Pressable>
    </Box>
  );
}
