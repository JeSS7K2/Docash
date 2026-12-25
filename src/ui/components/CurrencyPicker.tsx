import React from 'react';
import { Pressable } from 'react-native';
import { Check } from 'react-native-feather';
import { Text } from '@gluestack-ui/themed';
import { CURRENCY_SCALES } from '../../utils/fx';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { makeStyles } from './AccountPicker.styles';
import SheetScaffold from './SheetScaffold';

// Divisas soportadas (D-02): las claves estáticas de CURRENCY_SCALES.
const CURRENCIES = Object.keys(CURRENCY_SCALES).sort();

/** Selector de divisa de captura (P2-03). Misma mecánica que AccountPicker. */
export default function CurrencyPicker({ selected, onSelect, visible, onClose }: {
  selected: string;
  onSelect: (code: string) => void;
  visible: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  return (
    <SheetScaffold
      presentation="sheet"
      title={t('fx.selectCurrency')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      isOpen={visible}
      onClose={onClose}>
      {CURRENCIES.map(code => {
        const isSelected = code === selected;
        return <Pressable
          key={code}
          testID={`fx-currency-option-${code}`}
          style={styles.option}
          accessibilityRole="radio"
          accessibilityState={{ selected: isSelected }}
          accessibilityLabel={code}
          onPress={() => { onSelect(code); onClose(); }}>
          <Text style={styles.name}>{code}</Text>
          {isSelected ? <Check width={20} height={20} color={palette.primary} /> : null}
        </Pressable>;
      })}
    </SheetScaffold>
  );
}
