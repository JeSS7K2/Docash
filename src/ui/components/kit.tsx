/**
 * Piezas comunes de las pantallas de design/docash-ux.pen (Android) y
 * design/docash-ios.pen (iPhone). Las medidas salen de esos archivos.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { IOS, iosSegment, safeBottom, useThemedStyles, type Palette } from '../../theme';

export type ButtonKind = 'primary' | 'soft' | 'outline' | 'text' | 'danger';

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Botón de píldora. `danger` es un texto en color de gasto (borrar, quitar). */
export function Button({ label, onPress, kind = 'primary', disabled = false, testID, style }: ButtonProps) {
  const s = useThemedStyles(makeStyles);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[s.button, kind === 'primary' && s.primary, kind === 'soft' && s.soft, kind === 'outline' && s.outline, disabled && s.disabled, style]}>
      <Text style={[s.buttonText, kind === 'primary' && s.primaryText, kind === 'text' && s.linkText, kind === 'danger' && s.dangerText]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Zona de acciones al pie de una página: va en la prop `footer` de SheetScaffold. */
export function Footer({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(makeStyles);
  return <View style={s.footer}>{children}</View>;
}

/** Contenido de una página con el margen lateral del diseño. */
export function Body({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = useThemedStyles(makeStyles);
  return <View style={[s.body, style]}>{children}</View>;
}

/** Rótulo de sección: color primario en Android, gris en iPhone. */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(makeStyles);
  return <Text style={s.section} accessibilityRole="header">{children}</Text>;
}

export function Card({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const s = useThemedStyles(makeStyles);
  return <View testID={testID} style={[s.card, style]}>{children}</View>;
}

/** Etiqueta pequeña encima y caja con contorno. `label` es también el nombre accesible. */
export function Field({ label, style, multiline, ...input }: TextInputProps & { label?: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.fieldWrap}>
      {label ? <Text style={s.fieldLabel}>{label}</Text> : null}
      <TextInput
        accessibilityLabel={label ?? input.placeholder}
        placeholderTextColor={s.placeholder.color}
        multiline={multiline}
        {...input}
        style={[s.field, multiline && s.fieldMultiline, style]}
      />
    </View>
  );
}

interface Option<T extends string> { id: T; label: string }

/** Control segmentado: una sola opción, todas a la vista. */
export function Segmented<T extends string>({ options, value, onChange, testIDPrefix }: {
  options: Option<T>[];
  value: T;
  onChange: (id: T) => void;
  testIDPrefix: string;
}) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.segTrack}>
      {options.map(option => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            testID={`${testIDPrefix}-${option.id}`}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={[s.segOption, selected && s.segSelected]}>
            <Text style={[s.segText, selected && s.segTextSelected]} numberOfLines={1}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Chips con contorno que pasan de línea. */
export function Chips<T extends string>({ options, value, onChange, testIDPrefix }: {
  options: Option<T>[];
  value: T;
  onChange: (id: T) => void;
  testIDPrefix: string;
}) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.chips}>
      {options.map(option => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            testID={`${testIDPrefix}-${option.id}`}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            style={[s.chip, selected && s.chipSelected]}>
            <Text style={s.chipText}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Fila: icono opcional, título, detalle y algo al final. */
export function Row({ title, detail, leading, trailing, onPress, testID, divider = false }: {
  title: string;
  detail?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
  divider?: boolean;
}) {
  const s = useThemedStyles(makeStyles);
  const content = (
    <>
      {leading}
      <View style={s.rowCopy}>
        <Text style={s.rowTitle}>{title}</Text>
        {detail ? <Text style={s.rowDetail}>{detail}</Text> : null}
      </View>
      {trailing}
    </>
  );
  const style = [s.row, divider && s.rowDivider];
  return onPress
    ? <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} onPress={onPress} style={style}>{content}</Pressable>
    : <View testID={testID} style={style}>{content}</View>;
}

/** Par clave/valor de las tarjetas de resumen. */
export function KeyValue({ label, value, color }: { label: string; value: string; color?: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.kv}>
      <Text style={s.kvLabel}>{label}</Text>
      <Text style={[s.kvValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

/** Cifra centrada sobre su rótulo (totales en fila). */
export function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.stat}>
      <Text style={[s.statValue, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) => {
  const segment = iosSegment(c);
  const cardColor = IOS ? c.faint : c.surface;
  return StyleSheet.create({
    button: { minHeight: IOS ? 50 : 48, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
    primary: { backgroundColor: c.primary },
    soft: { backgroundColor: c.primarySoft },
    outline: { borderWidth: 1, borderColor: c.outline },
    disabled: { opacity: 0.45 },
    buttonText: { fontSize: IOS ? 17 : 14, fontWeight: IOS ? '600' : '500', color: c.ink, textAlign: 'center' },
    primaryText: { color: c.onAction },
    linkText: { color: c.primary },
    dangerText: { color: c.expense },
    footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: safeBottom(12), gap: 8 },
    body: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
    section: { fontSize: IOS ? 15 : 14, fontWeight: '600', color: IOS ? c.muted : c.primary },
    card: { backgroundColor: cardColor, borderRadius: IOS ? 20 : 16, padding: 16, gap: 10 },
    fieldWrap: { gap: 4 },
    fieldLabel: { fontSize: 13, fontWeight: '500', color: c.muted },
    field: {
      minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: c.outline,
      paddingHorizontal: 14, paddingVertical: 12, fontSize: IOS ? 16 : 15, color: c.ink,
    },
    fieldMultiline: { minHeight: 110, textAlignVertical: 'top' },
    placeholder: { color: c.muted },
    segTrack: IOS ? segment.track : { flexDirection: 'row', backgroundColor: c.surface, borderRadius: 24, padding: 2 },
    segOption: IOS ? segment.option : { flex: 1, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    segSelected: IOS ? segment.selected : { backgroundColor: c.primarySoft },
    segText: IOS ? segment.text : { fontSize: 13, fontWeight: '500', color: c.ink },
    segTextSelected: IOS ? segment.selectedText : {},
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: c.outline,
      justifyContent: 'center',
    },
    chipSelected: { backgroundColor: c.primarySoft, borderColor: c.primarySoft },
    chipText: { fontSize: 13, fontWeight: '500', color: c.ink },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, minHeight: 56 },
    rowDivider: { borderTopWidth: 1, borderTopColor: c.border },
    rowCopy: { flex: 1, gap: 2 },
    rowTitle: { fontSize: 16, fontWeight: '500', color: c.ink },
    rowDetail: { fontSize: 13, lineHeight: 17, color: c.muted },
    kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    kvLabel: { flexShrink: 1, fontSize: 13, color: c.muted },
    kvValue: { fontSize: 13, fontWeight: '600', color: c.ink },
    stat: { flex: 1, backgroundColor: cardColor, borderRadius: IOS ? 20 : 16, padding: 12, alignItems: 'center', gap: 2 },
    statValue: { fontSize: 18, fontWeight: '700', color: c.ink },
    statLabel: { fontSize: 11, color: c.muted, textAlign: 'center' },
  });
};
