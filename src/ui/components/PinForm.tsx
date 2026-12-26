import React, { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { setPin, verifyPin } from '../../security/pin';
import { useTranslation } from '../../i18n';
import { useSettingsText } from '../../i18n/screens/settings';
import { playSound } from '../../services/sound';
import { usePalette } from '../../theme';
import { Body, Button, Field, Footer } from './kit';

export type PinMode = 'set' | 'change' | 'remove';

interface PinFormProps {
  /** `null`: el formulario no está abierto. */
  mode: PinMode | null;
  onCancel: () => void;
  onSuccess: () => void;
}

/** Pantalla de PIN (crear / cambiar / quitar): devuelve el contenido y el pie
 * de la página. Pide el actual para cambiar o quitar. */
export default function usePinForm({ mode, onCancel, onSuccess }: PinFormProps) {
  const palette = usePalette();
  const { t } = useTranslation();
  const text = useSettingsText();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError('');
  }, [mode]);

  const fail = (message: string) => {
    playSound('error');
    setError(message);
  };

  const submit = () => {
    if ((mode === 'change' || mode === 'remove') && !verifyPin(current)) {
      fail(t('security.wrongPin'));
      return;
    }
    if (mode !== 'remove') {
      if (!/^\d{4}$/.test(next)) {
        fail(t('security.setPin'));
        return;
      }
      if (next !== confirm) {
        fail(t('security.confirmPin'));
        return;
      }
      setPin(next);
    }
    playSound('confirm');
    onSuccess();
  };

  const field = (testID: string, label: string, value: string, onChange: (v: string) => void, placeholder?: string) => (
    <Field
      testID={testID}
      label={label}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      keyboardType="number-pad"
      secureTextEntry
      maxLength={4}
    />
  );

  return {
    body: (
      <Body style={styles.body}>
        {mode !== 'set' ? field('pin-current', t('security.currentPin'), current, setCurrent) : null}
        {mode !== 'remove' ? (
          <>
            {field('pin-new', t('security.newPin'), next, setNext, text('pinDigits'))}
            {field('pin-confirm', t('security.confirmPin'), confirm, setConfirm, text('pinDigits'))}
          </>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{error}</Text> : null}
      </Body>
    ),
    footer: (
      <Footer>
        <Button testID="pin-save" label={t('common.save')} onPress={submit} />
        <Button testID="pin-cancel" kind="text" label={t('common.cancel')} onPress={onCancel} />
      </Footer>
    ),
  };
}

const styles = StyleSheet.create({ body: { gap: 10 } });
