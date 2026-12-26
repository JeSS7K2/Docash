import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, SafeAreaView, ScrollView, Text, Vibration, View } from 'react-native';
import AppLogo from './AppLogo';
import GlyphIcon from './components/SettingsSheet.icons';
import { MaterialIcon } from './icons';
import { playSound } from '../services/sound';
import type { NumpadKey } from '../utils/amountBuffer';
import { verifyPin } from '../security/pin';
import {
  lockoutRemainingMs,
  registerPinFailure,
  resetPinFailures,
} from '../security/pinPolicy';
import { authenticateBiometric } from '../security/biometrics';
import { useSettings } from '../state/useSettings';
import { useTranslation } from '../i18n';
import { useSettingsText } from '../i18n/screens/settings';
import { IOS, usePalette, useThemedStyles } from '../theme';
import { makeStyles } from './LockScreen.styles';

interface LockScreenProps {
  onUnlock: () => void;
}

const PIN_LENGTH = 4;
const KEY_ROWS: ('' | NumpadKey)[][] = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', 'back']];
/** Letras bajo cada número, como en el teclado de código de iOS. */
const LETTERS: Partial<Record<NumpadKey, string>> = {
  2: 'ABC', 3: 'DEF', 4: 'GHI', 5: 'JKL', 6: 'MNO', 7: 'PQRS', 8: 'TUV', 9: 'WXYZ',
};

export default function LockScreen({ onUnlock }: LockScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  const lockTitle = useSettingsText()('enterCode');
  const biometricEnabled = useSettings(s => s.biometricEnabled);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [lockedOut, setLockedOut] = useState(false);
  // El lockscreen puede montarse con la app aún en background (rebloqueo);
  // el botón biométrico solo se habilita en primer plano.
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const aliveRef = useRef(true);
  const generation = useRef(0);
  const promptingRef = useRef(false);
  // Ref para no reiniciar el prompt biométrico cuando App re-renderiza con
  // una nueva identidad de onUnlock (closure inline).
  const onUnlockRef = useRef(onUnlock);

  useEffect(() => {
    onUnlockRef.current = onUnlock;
  }, [onUnlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') {
        generation.current++;
        setPin('');
      }
      setAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  const tryBiometric = useCallback(async () => {
    // Un prompt a la vez; ignora respuestas tras desmontar (carrera de ciclo).
    if (promptingRef.current) {
      return;
    }
    const attempt = generation.current;
    promptingRef.current = true;
    try {
      const ok = await authenticateBiometric(t('security.unlock'));
      if (ok && aliveRef.current && attempt === generation.current && AppState.currentState === 'active') {
        resetPinFailures();
        onUnlockRef.current();
      }
    } finally {
      promptingRef.current = false;
    }
  }, [t]);

  useEffect(() => {
    aliveRef.current = true;
    if (!biometricEnabled) {
      return;
    }
    // Prompt al montar con app activa y al volver a 'active' (tras rebloqueo
    // en background la pantalla se monta con la app fuera de primer plano).
    if (AppState.currentState === 'active') {
      tryBiometric();
    }
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        tryBiometric();
      }
    });
    return () => {
      aliveRef.current = false;
      sub.remove();
    };
  }, [biometricEnabled, tryBiometric]);

  const onKey = (key: NumpadKey) => {
    if (key === 'back') {
      setPin(prev => prev.slice(0, -1));
      setError(false);
      return;
    }
    // Bloqueo activo: ignorar dígitos hasta que expire.
    if (lockoutRemainingMs() > 0) {
      setLockedOut(true);
      setError(false);
      return;
    }
    if (pin.length >= PIN_LENGTH) {
      return;
    }
    const next = `${pin}${key}`;
    setPin(next);
    setError(false);
    setLockedOut(false);
    if (next.length === PIN_LENGTH) {
      if (verifyPin(next)) {
        resetPinFailures();
        onUnlock();
      } else {
        registerPinFailure();
        setError(true);
        setTimeout(() => setPin(''), 300);
      }
    }
  };

  const biometricProps = {
    accessibilityRole: 'button' as const,
    accessibilityLabel: t('security.biometrics'),
    disabled: !appActive,
    onPress: tryBiometric,
  };
  const keyButton = (key: '' | NumpadKey) => {
    if (!key) {
      // iPhone: la biometría ocupa el hueco del teclado.
      return IOS && biometricEnabled ? (
        <Pressable key="bio" style={[styles.key, styles.keyBlank]} {...biometricProps}>
          <GlyphIcon name="faceId" color={palette.ink} size={36} />
        </Pressable>
      ) : <View key="blank" style={[styles.key, styles.keyBlank]} />;
    }
    return (
      <Pressable
        key={key}
        testID={`num-${key}`}
        accessibilityRole="button"
        accessibilityLabel={key === 'back' ? t('entry.delete') : key}
        style={[styles.key, IOS && key === 'back' && styles.keyBlank]}
        onPress={() => {
          playSound('key');
          Vibration.vibrate(8);
          onKey(key);
        }}>
        {key === 'back' ? (
          <MaterialIcon name="backspace" color={palette.ink} size={IOS ? 34 : 24} />
        ) : (
          <>
            <Text style={styles.digit}>{key}</Text>
            {IOS && LETTERS[key] ? <Text style={styles.letters}>{LETTERS[key]}</Text> : null}
          </>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} bounces={false}>
        <View style={styles.header}>
          <AppLogo size={72} />
          <Text style={styles.title}>{IOS ? lockTitle : t('security.enterPin')}</Text>
          <View style={styles.dots}>
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <View key={i} style={[styles.dot, i < pin.length && styles.dotFilled]} />
            ))}
          </View>
          {error || lockedOut ? <Text accessibilityRole="alert" style={styles.error}>{t('security.wrongPin')}</Text> : null}
        </View>
        <View style={styles.pad}>
          {KEY_ROWS.map((row, i) => (
            <View key={i} style={styles.padRow}>{row.map(keyButton)}</View>
          ))}
        </View>
        {!IOS && biometricEnabled ? (
          <Pressable style={styles.biometric} {...biometricProps}>
            <GlyphIcon name="fingerprint" color={palette.primary} size={22} />
            <Text style={styles.biometricText}>{t('security.biometrics')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
