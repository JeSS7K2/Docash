import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles, type Palette } from '../../theme';

interface PrimaryTabsProps<T extends string> {
  tabs: { id: T; label: string }[];
  active: T;
  testIDPrefix: string;
  onChange: (id: T) => void;
}

/** Pestañas primarias de Material 3 (48 dp, indicador de 3 dp). */
export default function PrimaryTabs<T extends string>({ tabs, active, testIDPrefix, onChange }: PrimaryTabsProps<T>) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.root} accessibilityRole="tablist">
      {tabs.map(tab => {
        const selected = tab.id === active;
        return (
          <Pressable
            key={tab.id}
            testID={`${testIDPrefix}-${tab.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={styles.tab}
            onPress={() => onChange(tab.id)}>
            <View style={styles.tabInner}>
              <Text style={[styles.label, selected && styles.labelActive]} numberOfLines={1}>{tab.label}</Text>
              {selected ? <View style={styles.indicator} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.border },
    tab: { flex: 1, height: 48, alignItems: 'center' },
    tabInner: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
    label: { fontSize: 14, fontWeight: '500', color: c.muted },
    labelActive: { color: c.primary },
    indicator: {
      position: 'absolute', left: 0, right: 0, bottom: 0, height: 3,
      borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: c.primary,
    },
  });
