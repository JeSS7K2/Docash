import React, { useEffect, useState } from 'react';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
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
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const tilt = useSharedValue(0);

  useEffect(() => {
    if (!moving) return;
    let closing: ReturnType<typeof setTimeout>;
    const every = setInterval(() => {
      setBlink(true);
      closing = setTimeout(() => setBlink(false), 160);
    }, TEMPO[spec.motion].ms * 2.5 + 1500);
    return () => { clearInterval(every); clearTimeout(closing); setBlink(false); };
  }, [moving, spec.motion]);

  useEffect(() => {
    if (!moving) return;
    const { ms, amp } = TEMPO[spec.motion];
    const to = (value: number, duration: number) => withTiming(value, { duration });
    // La reacción se hace una vez y después queda respirando.
    const breathe = withRepeat(withSequence(to(1 + 0.03 * amp, ms), to(1, ms)), -1, false);
    scale.value = emotion === 'surprised' ? withSequence(to(1 + 0.18 * amp, 160), to(1, 260), breathe) : breathe;
    if (emotion === 'thinking') {
      tilt.value = withRepeat(withSequence(to(-7 * amp, ms * 0.6), to(7 * amp, ms * 0.6)), -1, true);
    } else if (emotion === 'happy') {
      y.value = withRepeat(withSequence(to(-size * 0.09 * amp, 160), to(0, 180)), 3, false);
    } else if (emotion === 'worried') {
      x.value = withSequence(to(-size * 0.05 * amp, 80), withRepeat(to(size * 0.05 * amp, 110), 5, true), to(0, 80));
    }
    return () => {
      [scale, x, y, tilt].forEach(cancelAnimation);
      scale.value = 1; x.value = 0; y.value = 0; tilt.value = 0;
    };
  }, [emotion, moving, spec.motion, size, scale, x, y, tilt]);

  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${tilt.value}deg` }, { scale: scale.value }],
  }));

  return <Animated.View testID={testID} style={[{ width: size, height: size }, motion]}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <SvgXml xml={renderAvatarSvg(spec, emotion, blink)} width={size} height={size} />
  </Animated.View>;
}
