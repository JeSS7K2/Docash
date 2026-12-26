/** Filas y grupos de las pantallas de Ajustes, avisos y rachas. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IOS, useThemedStyles, type Palette } from '../../theme';

/** iPhone: tarjeta con filas separadas por líneas. Android: filas sueltas. */
export function Group({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(makeStyles);
  const items = React.Children.toArray(children);
  return (
    <View style={s.group}>
      {items.map((child, index) => (
        <React.Fragment key={index}>
          {IOS && index > 0 ? <View style={s.separator} /> : null}
          {child}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Icono en círculo (Android) o cuadro redondeado (iPhone). */
export function IconTile({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(makeStyles);
  return <View style={s.tile}>{children}</View>;
}

/** Fila con texto pulsable y un control aparte al final (sin anidar botones). */
export function ControlRow({ title, detail, leading, trailing, onPress, testID }: {
  title: string;
  detail?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
}) {
  const s = useThemedStyles(makeStyles);
  const copy = (
    <>
      <Text style={s.title}>{title}</Text>
      {detail ? <Text style={s.detail}>{detail}</Text> : null}
    </>
  );
  return (
    <View style={s.row}>
      {leading}
      {onPress ? (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title}
          onPress={onPress} style={s.copy}>
          {copy}
        </Pressable>
      ) : <View testID={testID} style={s.copy}>{copy}</View>}
      {trailing}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    group: IOS ? { backgroundColor: c.faint, borderRadius: 20, paddingHorizontal: 14 } : {},
    separator: { height: 1, backgroundColor: c.border },
    tile: {
      width: 40, height: 40, borderRadius: IOS ? 10 : 20, backgroundColor: c.primarySoft,
      alignItems: 'center', justifyContent: 'center',
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56 },
    copy: { flex: 1, minHeight: 48, justifyContent: 'center', gap: 2, paddingVertical: 10 },
    title: { fontSize: 16, fontWeight: '500', color: c.ink },
    detail: { fontSize: 13, lineHeight: 17, color: c.muted },
  });
