import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation, type TranslationKey } from '../../i18n';
import { iosGlass, IOS, safeBottom, usePalette, useThemedStyles, type Palette } from '../../theme';
import { Icon, MaterialIcon, type FeatherName, type MaterialIconName } from '../icons';

export type MainTab = 'home' | 'movements' | 'plan' | 'analysis';

const TABS: { id: MainTab; label: TranslationKey; icon: MaterialIconName; line: FeatherName }[] = [
  { id: 'home', label: 'nav.home', icon: 'home', line: 'Home' },
  { id: 'movements', label: 'nav.movements', icon: 'receipt_long', line: 'List' },
  { id: 'plan', label: 'nav.plan', icon: 'savings', line: 'Target' },
  { id: 'analysis', label: 'nav.analysis', icon: 'bar_chart', line: 'BarChart2' },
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

/** iPhone: barra de vidrio flotante con el botón + al lado, en las cuatro secciones. */
export function FloatingNav({ active, onChange, onAdd }: {
  active: MainTab;
  onChange: (tab: MainTab) => void;
  onAdd: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  return (
    <View style={styles.floating} pointerEvents="box-none">
      <View style={styles.floatingBar} accessibilityRole="tablist">
        {TABS.map(tab => {
          const selected = active === tab.id;
          return (
            <Pressable
              key={tab.id}
              testID={`tab-${tab.id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[styles.floatingTab, selected && styles.floatingTabActive]}
              onPress={() => onChange(tab.id)}>
              <Icon name={tab.line} color={selected ? palette.primary : palette.ink} size={26} />
              <Text style={[styles.floatingLabel, selected && { color: palette.primary }]} numberOfLines={1}>{t(tab.label)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        testID="fab-expense"
        accessibilityRole="button"
        accessibilityLabel={t('movement.register')}
        style={styles.floatingAdd}
        onPress={onAdd}>
        <Icon name="Plus" color={palette.onAction} size={28} />
      </Pressable>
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
    bar: { flexDirection: 'row', gap: 8, minHeight: 80, backgroundColor: c.surface, paddingTop: 12, paddingBottom: 16, paddingHorizontal: 8 },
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
    floating: { position: 'absolute', left: 21, right: 21, bottom: IOS ? safeBottom(8) : 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
    floatingBar: { ...iosGlass(c), flex: 1, height: 62, borderRadius: 31, padding: 4, flexDirection: 'row' },
    floatingTab: { flex: 1, minWidth: 0, borderRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 2 },
    floatingTabActive: { backgroundColor: `${c.muted}26` },
    floatingLabel: { fontSize: 10, lineHeight: 12, fontWeight: '600', color: c.ink },
    floatingAdd: {
      width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary,
      shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 4 },
    },
    fabText: { color: c.onAction, fontSize: 16, fontWeight: '500' },
  });
