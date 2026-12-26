import React, { useState } from 'react';
import { Modal, SafeAreaView, StyleSheet, Text } from 'react-native';
import { useSettingsText } from '../../i18n/screens/settings';
import { NEEDS_INSTALL, usePalette } from '../../theme';
import { hideInstallHint, isInstallHintHidden } from '../../theme/ios';
import { Body, Button, Card, Footer } from './kit';
import SheetScaffold from './SheetScaffold';

/** Safari no deja quitar sus barras: solo desaparecen al abrir desde el icono de inicio.
 * `dismissible`: la pantalla «Instalar en iPhone», una vez. Sin ella, la tarjeta fija de Ajustes. */
export default function InstallHint({ dismissible = false }: { dismissible?: boolean }) {
  const palette = usePalette();
  const text = useSettingsText();
  const [hidden, setHidden] = useState(() => dismissible && isInstallHintHidden());
  if (!NEEDS_INSTALL || hidden) {
    return null;
  }
  const hide = () => { hideInstallHint(); setHidden(true); };
  const card = (
    <Card>
      <Text style={[styles.title, { color: palette.ink }]}>{text('installTitle')}</Text>
      <Text style={[styles.body, { color: palette.muted }]}>{text('installSteps')}</Text>
    </Card>
  );
  const note = <Text style={[styles.note, { color: palette.muted }]}>{text('installData')}</Text>;

  if (!dismissible) {
    return (
      <Body style={styles.inline}>
        {card}
        {note}
      </Body>
    );
  }
  return (
    <Modal visible animationType="slide" onRequestClose={hide}>
      <SafeAreaView testID="install-hint" style={[styles.screen, { backgroundColor: palette.paper }]}>
        <SheetScaffold
          isOpen
          onClose={hide}
          title={text('installBar')}
          accent={palette.primary}
          accentSoft={palette.primarySoft}
          presentation="page"
          pageHeaderMode="close"
          footer={<Footer><Button testID="install-hint-hide" label={text('installDone')} onPress={hide} /></Footer>}>
          <Body style={styles.page}>
            {card}
            {note}
          </Body>
        </SheetScaffold>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { gap: 10 },
  inline: { paddingHorizontal: 0 },
  title: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  note: { fontSize: 12, lineHeight: 17 },
});
