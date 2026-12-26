import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import AppLogo from '../AppLogo';
import { Icon, MaterialIcon, type FeatherName, type MaterialIconName } from '../icons';
import { makeStyles } from './TopBar.styles';

export interface TopBarAction {
  icon: MaterialIconName;
  /** Icono Feather cuando no hay un Material equivalente. */
  feather?: FeatherName;
  label: string;
  testID: string;
  disabled?: boolean;
  onPress: () => void;
}

interface TopBarProps {
  title: string;
  /** Marca de la app junto al título: solo en Inicio. */
  logo?: boolean;
  navigation?: TopBarAction;
  actions?: TopBarAction[];
}

// Trazo fino, como los símbolos de iOS.
const IOS_ICONS: Partial<Record<MaterialIconName, FeatherName>> = {
  arrow_back: 'ChevronLeft', close: 'X', settings: 'Settings', delete: 'Trash2', download: 'Share',
};

/** Barra superior pequeña de Material 3 (64 dp, título 22/400 a la izquierda). */
export default function TopBar({ title, logo = false, navigation, actions = [] }: TopBarProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const button = (action: TopBarAction) => (
    <Pressable
      key={action.testID}
      testID={action.testID}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      accessibilityState={{ disabled: Boolean(action.disabled) }}
      disabled={action.disabled}
      style={[styles.iconButton, action.disabled && styles.disabled]}
      onPress={action.onPress}>
      {action.feather || (IOS && IOS_ICONS[action.icon])
        ? <Icon name={action.feather ?? IOS_ICONS[action.icon]!} color={palette.ink} size={22} />
        : <MaterialIcon name={action.icon} color={palette.ink} size={24} />}
    </Pressable>
  );
  return (
    <View style={styles.root}>
      {navigation ? button(navigation) : null}
      {logo ? <View style={styles.logo}><AppLogo size={IOS ? 36 : 32} /></View> : null}
      <Text style={[styles.title, !navigation && !logo && styles.titleInset, navigation && styles.titleInPage]} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      {actions.map(button)}
      {IOS && navigation && !actions.length ? <View style={styles.balance} /> : null}
    </View>
  );
}
