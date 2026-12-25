import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useCloudText } from '../../i18n/cloud';
import { NEEDS_INSTALL, useThemedStyles, type Palette } from '../../theme';
import { hideInstallHint, isInstallHintHidden } from '../../theme/ios';

/** Safari no deja quitar sus barras: solo desaparecen al abrir desde el icono de inicio. */
export default function InstallHint({ dismissible = false }: { dismissible?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const cloudText = useCloudText();
  const [hidden, setHidden] = useState(() => dismissible && isInstallHintHidden());
  if (!NEEDS_INSTALL || hidden) {
    return null;
  }
  return (
    <View style={styles.card} testID="install-hint">
      <Text style={styles.title}>{cloudText('install.title')}</Text>
      <Text style={styles.body}>{cloudText('install.steps')}</Text>
      <Text style={styles.note}>{cloudText('install.data')}</Text>
      {dismissible ? (
        <Pressable testID="install-hint-hide" accessibilityRole="button" style={styles.button}
          onPress={() => { hideInstallHint(); setHidden(true); }}>
          <Text style={styles.buttonText}>{cloudText('install.hide')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: c.primarySoft, borderRadius: 24, padding: 16, marginBottom: 12, gap: 6 },
    title: { color: c.ink, fontSize: 17, fontWeight: '600' },
    body: { color: c.ink, fontSize: 15, lineHeight: 21 },
    note: { color: c.muted, fontSize: 13, lineHeight: 18 },
    button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    buttonText: { color: c.primary, fontSize: 15, fontWeight: '600' },
  });
