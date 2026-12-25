import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles, type Palette } from '../../theme';
import { MaterialIcon, type MaterialIconName } from '../icons';

export type MainTab = 'home' | 'movements' | 'plan' | 'analysis';

const TABS: { id: MainTab; label: TranslationKey; icon: MaterialIconName }[] = [
  { id: 'home', label: 'nav.home', icon: 'home' },
  { id: 'movements', label: 'nav.movements', icon: 'receipt_long' },
  { id: 'plan', label: 'nav.plan', icon: 'savings' },
  { id: 'analysis', label: 'nav.analysis', icon: 'bar_chart' },
];

/** Barra de navegación de Material 3 (80 dp, píldora 64×32 en la activa). */
export function BottomNav({ active, onChange }: { active: MainTab; onChange: (tab: MainTab) => void }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {TABS.map(tab => {
        const selected = active === tab.id;
        return (
          <Pressable
            key={tab.id}
            testID={`tab-${tab.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={styles.tab}
            onPress={() => onChange(tab.id)}>
            <View style={[styles.pill, selected && styles.pillActive]}>
              <MaterialIcon name={tab.icon} color={selected ? palette.ink : palette.muted} size={24} />
            </View>
            <Text style={[styles.label, selected && styles.labelActive]} numberOfLines={1}>{t(tab.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Botón flotante extendido: la única acción de anotar, siempre a mano. */
export function AddFab({ onPress }: { onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  return (
    <Pressable
      testID="fab-expense"
      accessibilityRole="button"
      accessibilityLabel={t('movement.register')}
      style={styles.fab}
      onPress={onPress}>
      <MaterialIcon name="add" color={palette.onAction} size={24} />
      <Text style={styles.fabText}>{t('nav.add')}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: { flexDirection: 'row', minHeight: 80, backgroundColor: c.surface, paddingTop: 12, paddingBottom: 16 },
    tab: { flex: 1, minHeight: 48, alignItems: 'center', gap: 4 },
    pill: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    pillActive: { backgroundColor: c.primarySoft },
    label: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: c.muted },
    labelActive: { color: c.ink, fontWeight: '700' },
    fab: {
      position: 'absolute', right: 16, bottom: 16, height: 56, borderRadius: 16,
      paddingLeft: 16, paddingRight: 20, flexDirection: 'row', alignItems: 'center', gap: 12,
      backgroundColor: c.primary, elevation: 6,
      shadowColor: '#000000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
    },
    fabText: { color: c.onAction, fontSize: 14, fontWeight: '500' },
  });
