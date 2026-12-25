import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IOS, iosSegment, useThemedStyles, type Palette } from '../../theme';

interface PrimaryTabsProps<T extends string> {
  tabs: { id: T; label: string }[];
  active: T;
  testIDPrefix: string;
  onChange: (id: T) => void;
}

/** Pestañas primarias de Material 3 (48 dp, indicador de 3 dp); control segmentado en iPhone. */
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
            style={[styles.tab, IOS && selected && styles.tabActive]}
            onPress={() => onChange(tab.id)}>
            <View style={styles.tabInner}>
              <Text style={[styles.label, selected && styles.labelActive]} numberOfLines={1}>{tab.label}</Text>
              {selected && !IOS ? <View style={styles.indicator} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Palette) => {
  const segment = iosSegment(c);
  return IOS ? StyleSheet.create({
    root: { ...segment.track, marginHorizontal: 16, marginTop: 4, marginBottom: 4 },
    tab: segment.option,
    tabActive: segment.selected,
    tabInner: {},
    label: segment.text,
    labelActive: segment.selectedText,
    indicator: {},
  }) : StyleSheet.create({
    root: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.border },
    tab: { flex: 1, height: 48, alignItems: 'center' },
    tabActive: {},
    tabInner: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
    label: { fontSize: 14, fontWeight: '500', color: c.muted },
    labelActive: { color: c.primary },
    indicator: {
      position: 'absolute', left: 0, right: 0, bottom: 0, height: 3,
      borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: c.primary,
    },
  });
};
