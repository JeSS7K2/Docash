import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';
import { MaterialIcon, type MaterialIconName } from '../icons';

interface CategoryTileProps {
  testID: string;
  icon: MaterialIconName;
  label: string;
  /** Lo que anuncia el lector de pantalla si no basta con el nombre. */
  accessibilityLabel?: string;
  kind: 'expense' | 'income';
  selected?: boolean;
  /** Insignia de edición: quitar o recuperar. */
  badge?: 'remove' | 'add';
  /** Tono de acción (para "Ver más"). */
  action?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  /** Fondo del círculo en reposo, según la superficie donde se apoya. */
  onSurface?: boolean;
  onPress: () => void;
}

/** Círculo de 56 dp con icono y nombre: fila rápida y lista completa. */
export default function CategoryTile({
  testID, icon, label, accessibilityLabel, kind, selected = false, badge, action = false,
  dimmed = false, disabled = false, onSurface = false, onPress,
}: CategoryTileProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const accent = kind === 'income' ? palette.income : palette.expense;
  const background = selected ? accent : action ? palette.primarySoft : onSurface ? palette.raised : palette.faint;
  const color = selected ? palette.onAction : action ? palette.primary : palette.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      style={styles.tile}
      onPress={onPress}>
      <View>
        <View style={[styles.circle, { backgroundColor: background }, dimmed && styles.dimmed]}>
          <MaterialIcon name={icon} color={color} size={24} />
        </View>
        {badge ? (
          <View style={[styles.badge, {
            // iPhone: quitar en gris y recuperar en verde, arriba a la izquierda.
            backgroundColor: badge === 'remove'
              ? IOS ? palette.muted : palette.expense
              : IOS ? palette.income : palette.primary,
          }]}>
            <MaterialIcon name={badge} color={palette.onAction} size={16} />
          </View>
        ) : null}
      </View>
      <Text
        style={[styles.label, selected && styles.labelSelected, action && styles.labelAction, dimmed && styles.dimmed]}
        numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    tile: { alignItems: 'center', gap: 6, paddingVertical: 4, minWidth: 0 },
    circle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
    badge: {
      position: 'absolute', top: -4, ...(IOS ? { left: -4 } : { right: -4 }), width: 22, height: 22, borderRadius: 11,
      alignItems: 'center', justifyContent: 'center',
    },
    label: { color: c.ink, fontSize: 12, lineHeight: 16, fontWeight: '500', textAlign: 'center' },
    labelSelected: { fontWeight: '700' },
    labelAction: { color: c.primary },
    dimmed: { opacity: 0.6 },
  });
