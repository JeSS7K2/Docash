import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, SafeAreaView, Text, View } from 'react-native';
import AppLogo from './AppLogo';
import Numpad from './components/Numpad';
import { verifyPin } from '../security/pin';
import {
  lockoutRemainingMs,
  registerPinFailure,
  resetPinFailures,
} from '../security/pinPolicy';
import { authenticateBiometric } from '../security/biometrics';
import { useSettings } from '../state/useSettings';
import { useTranslation } from '../i18n';
import { useThemedStyles } from '../theme';
import { makeStyles } from './LockScreen.styles';

interface LockScreenProps {
  onUnlock: () => void;
}

const PIN_LENGTH = 4;

export default function LockScreen({ onUnlock }: LockScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const { t } = useTranslation();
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

  const onKey = (key: string) => {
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
    if (key === '.' || pin.length >= PIN_LENGTH) {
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

  return (
    <SafeAreaView style={styles.root}>
      <AppLogo size={72} />
      <Text style={styles.title}>{t('security.enterPin')}</Text>
      <View style={styles.dots}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={[styles.dot, i < pin.length && styles.dotFilled]} />
        ))}
      </View>
      {error || lockedOut ? <Text style={styles.error}>{t('security.wrongPin')}</Text> : null}
      <View style={styles.numpad}><Numpad onKey={onKey} showDecimal={false} /></View>
      {biometricEnabled ? (
        <Pressable style={styles.biometric} disabled={!appActive} onPress={tryBiometric}>
          <Text style={styles.biometricText}>{t('security.biometrics')}</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}
