/** Piezas de las pantallas de Plan que no están en `kit`. */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Modal, ModalContent } from '@gluestack-ui/themed';
import Svg, { Circle } from 'react-native-svg';
import { IOS, usePalette, useThemedStyles, type Palette } from '../../theme';
import { useFullPage } from '../../state/useFullPage';
import { Icon, MaterialIcon, type FeatherName, type MaterialIconName } from '../icons';

/**
 * Pantalla completa abierta desde dentro de una pestaña: tapa la navegación.
 * Usa el portal de Gluestack para que las hojas que abra queden encima.
 */
export function PlanPage({ isOpen, onClose, children }: { isOpen: boolean; onClose: () => void; children: React.ReactNode }) {
  const palette = usePalette();
  const openPage = useFullPage(s => s.open);
  useEffect(() => (isOpen ? openPage() : undefined), [isOpen, openPage]);
  if (!isOpen) {
    return null;
  }
  const full = {
    width: '100%', height: '100%', maxWidth: 560, maxHeight: '100%', margin: 0, padding: 0,
    borderRadius: 0, borderWidth: 0, backgroundColor: palette.paper,
    paddingTop: IOS ? 'env(safe-area-inset-top, 0px)' : 0,
  };
  // Sin trampa de foco: las hojas (categoría, cuenta) viven en otro portal.
  const contentProps = { focusScope: false, style: full } as object;
  return (
    <Modal isOpen onClose={onClose} size="full">
      <ModalContent {...contentProps}>{children}</ModalContent>
    </Modal>
  );
}

/** Círculo con icono al principio de una fila. */
export function IconBadge({ name, color, background, size = 40, children }: {
  name?: MaterialIconName;
  color?: string;
  background?: string;
  size?: number;
  children?: React.ReactNode;
}) {
  const palette = usePalette();
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundColor: background ?? palette.primarySoft,
    }}>
      {name ? <MaterialIcon name={name} color={color ?? palette.ink} size={Math.round(size * 0.53)} /> : children}
    </View>
  );
}

/** Tarjeta de estado vacío: icono, título, texto y una acción. */
export function EmptyCard({ icon, feather, title, body, action, onPress, testID }: {
  icon?: MaterialIconName;
  feather?: FeatherName;
  title: string;
  body: string;
  action: string;
  onPress: () => void;
  testID: string;
}) {
  const s = useThemedStyles(makeStyles);
  const palette = usePalette();
  return (
    <View style={s.empty}>
      <IconBadge name={icon}>
        {feather ? <Icon name={feather} color={palette.ink} size={20} /> : null}
      </IconBadge>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyBody}>{body}</Text>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={action} onPress={onPress} style={s.emptyButton}>
        <Text style={s.emptyButtonText}>{action}</Text>
      </Pressable>
    </View>
  );
}

/** Acción principal de una lista: botón flotante en Android, fila en iPhone. */
export function AddAction({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  const s = useThemedStyles(makeStyles);
  const palette = usePalette();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={IOS ? s.addRow : s.fab}>
      <MaterialIcon name="add" color={IOS ? palette.primary : palette.onAction} size={22} />
      <Text style={IOS ? s.addRowText : s.fabText}>{label}</Text>
    </Pressable>
  );
}

/** Título de una hoja: a la izquierda en Android; en iPhone, centrado con cerrar y confirmar. */
export function SheetTitle({ title, closeLabel, onClose, closeTestID, confirm }: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  closeTestID: string;
  confirm?: { label: string; testID: string; onPress: () => void };
}) {
  const s = useThemedStyles(makeStyles);
  const palette = usePalette();
  if (!IOS) {
    return <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>;
  }
  return (
    <View style={s.sheetBar}>
      <Pressable testID={closeTestID} accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={s.round}>
        <MaterialIcon name="close" color={palette.ink} size={22} />
      </Pressable>
      <Text style={s.sheetBarTitle} accessibilityRole="header" numberOfLines={1}>{title}</Text>
      {confirm ? (
        <Pressable testID={confirm.testID} accessibilityRole="button" accessibilityLabel={confirm.label}
          onPress={confirm.onPress} style={[s.round, s.roundPrimary]}>
          <MaterialIcon name="check" color={palette.onAction} size={22} />
        </Pressable>
      ) : <View style={s.roundSpace} />}
    </View>
  );
}

/** Importe grande editable, con signo y divisa a los lados. */
export function BigAmount({ value, symbol, prefix = '', color, size, inputRef, ...input }: TextInputProps & {
  value: string;
  symbol: string;
  prefix?: string;
  color?: string;
  size: number;
  inputRef?: React.Ref<TextInput>;
}) {
  const palette = usePalette();
  const text = { fontSize: size, fontWeight: (IOS ? '700' : '500') as '700' | '500', color: color ?? palette.ink };
  return (
    <View style={amountStyles.row}>
      {prefix ? <Text style={text}>{prefix}</Text> : null}
      <TextInput
        ref={inputRef}
        value={value}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={palette.muted}
        {...input}
        style={[text, amountStyles.input, { width: Math.max(value.length, 1) * size * 0.58 + 8 }]}
      />
      <Text style={text}>{` ${symbol}`}</Text>
    </View>
  );
}

/** Anillo de progreso de la meta destacada. */
export function ProgressRing({ fraction, label, size = IOS ? 136 : 152 }: { fraction: number; label: string; size?: number }) {
  const palette = usePalette();
  const stroke = IOS ? 14 : 8;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none"
          stroke={IOS ? palette.primarySoft : palette.raised} />
        <Circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" stroke={palette.primary}
          strokeDasharray={`${length * Math.min(Math.max(fraction, 0), 1)} ${length}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <Text style={{ fontSize: IOS ? 28 : 32, fontWeight: IOS ? '700' : '500', color: palette.ink }}>{label}</Text>
    </View>
  );
}

const amountStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  input: { padding: 0, minHeight: 56, textAlign: 'center' },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    empty: { backgroundColor: IOS ? c.faint : c.surface, borderRadius: IOS ? 20 : 16, padding: 20, gap: 10, alignItems: 'center' },
    emptyTitle: { color: c.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
    emptyBody: { color: c.muted, fontSize: 13, textAlign: 'center' },
    emptyButton: {
      alignSelf: 'stretch', minHeight: IOS ? 50 : 48, borderRadius: 25, alignItems: 'center', justifyContent: 'center',
      backgroundColor: c.primarySoft,
    },
    emptyButtonText: { color: c.ink, fontSize: IOS ? 17 : 14, fontWeight: IOS ? '600' : '500' },
    addRow: {
      flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, paddingHorizontal: 16,
      borderRadius: 24, backgroundColor: c.faint,
    },
    addRowText: { color: c.primary, fontSize: 17 },
    fab: {
      position: 'absolute', right: 16, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12,
      height: 56, paddingLeft: 16, paddingRight: 20, borderRadius: 16, backgroundColor: c.primary,
      elevation: 6, shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
    },
    fabText: { color: c.onAction, fontSize: 14, fontWeight: '500' },
    sheetTitle: { color: c.ink, fontSize: 24, paddingHorizontal: 16, minHeight: 40 },
    sheetBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 },
    sheetBarTitle: { flex: 1, textAlign: 'center', color: c.ink, fontSize: 17, fontWeight: '600' },
    round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised },
    roundPrimary: { backgroundColor: c.primary },
    roundSpace: { width: 44 },
  });
