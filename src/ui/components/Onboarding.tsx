import React, { useState } from 'react';
import { Modal, Pressable, SafeAreaView, ScrollView, Text, View } from 'react-native';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette } from '../../theme';
import { Icon, type FeatherName } from '../icons';

export interface OnboardingPage {
  icon: FeatherName;
  title: TranslationKey;
  body: TranslationKey;
}

/** Presentación a pantalla completa, por pasos. */
export default function Onboarding({ pages, doneLabel, onDone, onSkip, testID }: {
  pages: OnboardingPage[];
  doneLabel: TranslationKey;
  onDone: () => void;
  onSkip: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const [index, setIndex] = useState(0);
  const page = pages[index];
  const last = index === pages.length - 1;
  const button = (label: TranslationKey, onPress: () => void, id: string, filled = false) => (
    <Pressable testID={id} accessibilityRole="button" onPress={onPress}
      style={{ minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, ...(filled ? { backgroundColor: palette.primary } : null) }}>
      <Text style={{ color: filled ? palette.onAction : palette.ink, fontWeight: '700' }}>{t(label)}</Text>
    </Pressable>
  );
  return <Modal visible animationType="fade" onRequestClose={() => (index ? setIndex(index - 1) : onSkip())}>
    <SafeAreaView testID={testID} style={{ flex: 1, backgroundColor: palette.paper }}>
      <View style={{ flex: 1, padding: 24, gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
        <View style={{ alignItems: 'flex-end' }}>{button('onboarding.skip', onSkip, `${testID}-skip`)}</View>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <View style={{ width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.primarySoft }}>
            <Icon name={page.icon} color={palette.primary} size={52} />
          </View>
          <Text accessibilityRole="header" style={{ color: palette.ink, fontSize: 26, fontWeight: '700', textAlign: 'center' }}>{t(page.title)}</Text>
          <Text style={{ color: palette.muted, fontSize: 16, lineHeight: 24, textAlign: 'center' }}>{t(page.body)}</Text>
        </ScrollView>
        <View accessibilityLabel={t('onboarding.step', { current: String(index + 1), total: String(pages.length) })} accessible
          style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
          {pages.map((item, position) => <View key={item.title} style={{ width: position === index ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: position === index ? palette.primary : palette.outline }} />)}
        </View>
        {button(last ? doneLabel : 'onboarding.next', () => (last ? onDone() : setIndex(index + 1)), `${testID}-next`, true)}
      </View>
    </SafeAreaView>
  </Modal>;
}
