import React from 'react';
import { Pressable, Text, Vibration, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { playSound } from '../../services/sound';
import { usePalette, useThemedStyles } from '../../theme';
import type { NumpadKey } from '../../utils/amountBuffer';
import { MaterialIcon } from '../icons';
import { makeStyles } from './Numpad.styles';

interface NumpadProps {
  onKey: (key: NumpadKey) => void;
  /** Muestra la tecla "." (oculta para PIN). */
  showDecimal?: boolean;
  /** Cómo se dibuja la tecla decimal según el idioma; siempre emite '.'. */
  decimalLabel?: string;
}

const ROWS: NumpadKey[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
];

/**
 * Teclado propietario: sin TextInput ni IME del OS (0ms de apertura).
 * Estado local al padre vía onKey; feedback háptico con Vibration (core).
 */
export default function Numpad({ onKey, showDecimal = true, decimalLabel = '.' }: NumpadProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  const press = (key: NumpadKey) => () => {
    playSound('key');
    Vibration.vibrate(8);
    onKey(key);
  };
  return (
    <View style={styles.root}>
      {ROWS.map((row, i) => (
        <View key={i} style={styles.grid}>
          {row.map(key => (
            !showDecimal && key === '.' ? <View key={key} style={styles.spacer} /> : (
              <Pressable
                key={key}
                testID={`num-${key}`}
                accessibilityRole="button"
                accessibilityLabel={key === 'back' ? t('entry.delete') : key}
                style={[styles.key, key === 'back' && styles.keyBack]}
                onPress={press(key)}>
                {key === 'back' ? (
                  <MaterialIcon name="backspace" color={palette.ink} size={24} />
                ) : (
                  <Text style={styles.digit}>{key === '.' ? decimalLabel : key}</Text>
                )}
              </Pressable>
            )
          ))}
        </View>
      ))}
    </View>
  );
}
