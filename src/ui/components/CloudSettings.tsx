import React, { useState } from 'react';
import { Alert, Linking, StyleSheet, Text } from 'react-native';
import type { Database } from '@nozbe/watermelondb';
import { connect, disconnect, eraseCloud, joinOtherAccount, syncNow, useCloud } from '../../cloud/useCloud';
import { CloudError } from '../../cloud/api';
import { CLOUD_ORIGIN } from '../../config/cloud';
import { intlLocale } from '../../i18n';
import { cloudErrorKey, useCloudText } from '../../i18n/cloud';
import { useSettingsText } from '../../i18n/screens/settings';
import { useSettings } from '../../state/useSettings';
import { usePalette } from '../../theme';
import { useToast } from '../Toast';
import { Body, Button, Card, Field, Footer } from './kit';

/** Conectar, ver el estado y borrar la copia en la nube. Nada de esto es necesario para usar la app.
 * Devuelve el contenido y el pie de la página. */
export default function useCloudSettings(db: Database) {
  const palette = usePalette();
  const text = useCloudText();
  const own = useSettingsText();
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
    <Text testID="cloud-error" accessibilityRole="alert" style={[styles.note, { color: palette.expense }]}>
      {text(cloudErrorKey(error))}
    </Text>
  ) : null;
  const callout = (title: string, body: string, testID?: string) => (
    <Card>
      <Text style={[styles.calloutTitle, { color: palette.ink }]}>{title}</Text>
      <Text testID={testID} style={[styles.calloutBody, { color: palette.muted }]}>{body}</Text>
    </Card>
  );

  if (otherAccount) {
    return {
      body: (
        <Body style={styles.body}>
          {callout(text('cloud.otherTitle'), text('cloud.otherBody', { email: otherAccount.email }))}
          <Button testID="cloud-join" label={text('cloud.otherJoin')} disabled={busy} onPress={() => run(() => joinOtherAccount(db))} />
          <Button kind="outline" label={text('cloud.cancel')} disabled={busy} onPress={() => run(disconnect)} />
        </Body>
      ),
      footer: undefined,
    };
  }

  if (!email) {
    return {
      body: (
        <Body style={styles.body}>
          {callout(text('cloud.intro'), text('cloud.introBody'))}
          {problem}
          <Text style={[styles.note, { color: palette.muted }]}>{text('cloud.privacy')}</Text>
          <Text style={[styles.note, { color: palette.muted }]}>{text('cloud.merge')}</Text>
          <Field
            testID="cloud-invite"
            label={text('cloud.invite')}
            value={invite}
            onChangeText={setInvite}
            placeholder={own('firstTime')}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={40}
          />
        </Body>
      ),
      footer: (
        <Footer>
          <Button testID="cloud-connect" label={text('cloud.connect')} disabled={busy} onPress={() => run(() => connect(invite))} />
          <Button kind="text" label={text('cloud.policy')} onPress={() => { Linking.openURL(`${CLOUD_ORIGIN}/privacidad`).catch(() => {}); }} />
        </Footer>
      ),
    };
  }

  const when = lastSyncAt
    ? text('cloud.last', { when: new Date(lastSyncAt).toLocaleString(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' }) })
    : text('cloud.never');
  return {
    body: (
      <Body style={styles.body}>
        {callout(email, syncing ? text('cloud.syncing') : when, 'cloud-status')}
        {problem}
        {error === 'unauthorized' ? (
          <Button testID="cloud-reconnect" label={text('cloud.reconnect')} disabled={busy} onPress={() => run(() => connect(''))} />
        ) : (
          <Button testID="cloud-sync" label={syncing ? text('cloud.syncing') : text('cloud.sync')} disabled={busy || syncing} onPress={() => run(() => syncNow(db))} />
        )}
        <Button testID="cloud-disconnect" kind="outline" label={text('cloud.disconnect')} disabled={busy}
          onPress={() => confirm(text('cloud.disconnect'), text('cloud.disconnectBody'), disconnect)} />
      </Body>
    ),
    footer: (
      <Footer>
        <Button testID="cloud-erase" kind="danger" label={text('cloud.erase')} disabled={busy}
          onPress={() => confirm(text('cloud.erase'), text('cloud.eraseBody'), async () => {
            await eraseCloud(db);
            showToast(text('cloud.erased'), 'success');
          })} />
      </Footer>
    ),
  };
}

const styles = StyleSheet.create({
  body: { gap: 10 },
  note: { fontSize: 12, lineHeight: 17 },
  calloutTitle: { fontSize: 16, fontWeight: '700' },
  calloutBody: { fontSize: 14, lineHeight: 20 },
});
