import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { renderAvatarSvg, type AvatarSpec, type Emotion, type Motion } from '../../assistant/persona';

// Duración base y amplitud de cada estilo de movimiento.
const TEMPO: Record<Motion, { ms: number; amp: number }> = {
  calm: { ms: 1800, amp: 0.6 },
  lively: { ms: 1000, amp: 1.2 },
  sharp: { ms: 700, amp: 0.9 },
};

interface Props {
  spec: AvatarSpec;
  emotion?: Emotion;
  size: number;
  /** Quieto en listas; animado en el mensaje activo y en la cabecera del chat. */
  animate?: boolean;
  testID?: string;
}

export default function PersonaAvatar({ spec, emotion = 'neutral', size, animate = false, testID }: Props) {
  const reduced = useReducedMotion();
  const moving = animate && !reduced;
  const [blink, setBlink] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const tilt = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!moving) return;
    let closing: ReturnType<typeof setTimeout>;
    const every = setInterval(() => {
      setBlink(true);
      closing = setTimeout(() => setBlink(false), 160);
    }, TEMPO[spec.motion].ms * 2.5 + 1500);
    return () => { clearInterval(every); clearTimeout(closing); setBlink(false); };
  }, [moving, spec.motion]);

  // Animación de React Native: con Reanimated, un avatar animado dentro de la lista
  // cancelaba toques en Android después de hacer scroll.
  useEffect(() => {
    if (!moving) return;
    const { ms, amp } = TEMPO[spec.motion];
    const to = (value: Animated.Value, toValue: number, duration: number) => Animated.timing(value, {
      toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web',
    });
    // La reacción se hace una vez y después queda respirando.
    const breathe = Animated.loop(Animated.sequence([to(scale, 1 + 0.03 * amp, ms), to(scale, 1, ms)]));
    const running: Animated.CompositeAnimation[] = [emotion === 'surprised'
      ? Animated.sequence([to(scale, 1 + 0.18 * amp, 160), to(scale, 1, 260), breathe])
      : breathe];
    if (emotion === 'thinking') {
      const swing = Animated.loop(Animated.sequence([to(tilt, 7 * amp, ms * 0.6), to(tilt, -7 * amp, ms * 0.6)]));
      running.push(Animated.sequence([to(tilt, -7 * amp, ms * 0.6), swing]));
    } else if (emotion === 'happy') {
      running.push(Animated.loop(Animated.sequence([to(y, -size * 0.09 * amp, 160), to(y, 0, 180)]), { iterations: 3 }));
    } else if (emotion === 'worried') {
      const shake = Animated.sequence([to(x, size * 0.05 * amp, 110), to(x, -size * 0.05 * amp, 110)]);
      running.push(Animated.sequence([to(x, -size * 0.05 * amp, 80), Animated.loop(shake, { iterations: 3 }), to(x, 0, 80)]));
    }
    running.forEach(animation => animation.start());
    return () => {
      running.forEach(animation => animation.stop());
      scale.setValue(1); x.setValue(0); y.setValue(0); tilt.setValue(0);
    };
  }, [emotion, moving, spec.motion, size, scale, x, y, tilt]);

  const motion = {
    transform: [
      { translateX: x }, { translateY: y },
      { rotate: tilt.interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] }) },
      { scale },
    ],
  };

  return <Animated.View testID={testID} style={[{ width: size, height: size }, motion]}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <SvgXml xml={renderAvatarSvg(spec, emotion, blink)} width={size} height={size} />
  </Animated.View>;
}
