import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View, type PanResponderGestureState, type ViewStyle } from 'react-native';
import type { AvatarSpec } from '../../assistant/persona';
import { useSettings } from '../../state/useSettings';
import { IOS, usePalette } from '../../theme';
import { Icon } from '../icons';
import { BUTTON_SIZE, dropButton, placeButton, type Bounds } from './assistantButtonPosition';
import PersonaAvatar from './PersonaAvatar';

interface Props {
  label: string;
  /** Cara del asistente elegido; sin asistente sale el icono de chat. */
  avatar?: AvatarSpec;
  onPress: () => void;
  style: ViewStyle;
}

// En la web el navegador no debe desplazar la página mientras se arrastra.
const DRAG_WEB = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle) : null;
// Alto que ocupa «Anotar» en Android; en iPhone el + va en la barra inferior.
const RIGHT_FLOOR = IOS ? 0 : 72;
// Cuánto recorre de más al lanzarlo, y animación nativa donde existe.
const THROW_MS = 150;
const NATIVE = Platform.OS !== 'web';

/** Botón flotante del asistente: se toca para abrir y se arrastra para apartarlo. */
export default function AssistantButton({ label, avatar, onPress, style }: Props) {
  const palette = usePalette();
  const side = useSettings(s => s.assistantButtonSide);
  const lift = useSettings(s => s.assistantButtonLift);
  const [width, setWidth] = useState(0);
  const [baseTop, setBaseTop] = useState(0);
  // Animación de React Native: con Reanimated se cancelaban toques en Android tras hacer scroll.
  const offset = useRef(new Animated.ValueXY()).current;
  const scale = useRef(new Animated.Value(1)).current;
  const dragged = useRef(false);
  const latest = useRef({ bounds: { width: 0, baseTop: 0 } as Bounds, at: { x: 0, y: 0 } });
  latest.current.bounds = { width, baseTop };
  // Posición real en cada cuadro: con animación nativa `stopAnimation` devuelve una atrasada.
  const live = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const id = offset.addListener(at => { live.current = at; });
    return () => offset.removeListener(id);
  }, [offset]);

  useEffect(() => {
    if (!width || !baseTop) return;
    const at = placeButton(side, lift, { width, baseTop }, RIGHT_FLOOR);
    // Al soltar ya va hacia ahí: colocarlo de golpe cortaría el rebote.
    if (at.x === latest.current.at.x && at.y === latest.current.at.y) return;
    latest.current.at = at;
    offset.setValue(at);
  }, [side, lift, width, baseTop, offset]);

  const grow = (toValue: number) => Animated.spring(scale, { toValue, useNativeDriver: NATIVE, speed: 40, bounciness: 8 }).start();

  const pan = useRef(PanResponder.create({
    // Por debajo de 8 puntos es un toque.
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 8,
    onPanResponderGrant: () => {
      dragged.current = true;
      // Se puede atrapar en pleno vuelo: sigue desde donde está, no desde donde iba a parar.
      offset.stopAnimation();
      latest.current.at = { ...live.current };
      grow(1.12);
    },
    onPanResponderMove: (_, g) => offset.setValue({ x: latest.current.at.x + g.dx, y: latest.current.at.y + g.dy }),
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, g) => settle(g),
    onPanResponderTerminate: (_, g) => settle(g),
  })).current;
  /** Al soltar sigue el impulso del dedo y rebota contra el borde, como las burbujas de chat. */
  function settle({ dx, dy, vx, vy }: PanResponderGestureState) {
    const next = dropButton(latest.current.at, dx + vx * THROW_MS, dy + vy * THROW_MS, latest.current.bounds, RIGHT_FLOOR);
    latest.current.at = next;
    grow(1);
    Animated.spring(offset, {
      toValue: { x: next.x, y: next.y }, velocity: { x: vx * 1000, y: vy * 1000 },
      stiffness: 260, damping: 22, mass: 1, useNativeDriver: NATIVE,
    }).start();
    useSettings.setState({ assistantButtonSide: next.side, assistantButtonLift: next.lift });
  }

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View {...pan.panHandlers} onLayout={event => setBaseTop(event.nativeEvent.layout.y)}
        style={[style, styles.shadow, DRAG_WEB, { transform: [...offset.getTranslateTransform(), { scale }] }]}>
        <Pressable testID="open-assistant" accessibilityRole="button" accessibilityLabel={label}
          // En la web llega un clic al soltar: arrastrar no abre el chat.
          onPressIn={() => { dragged.current = false; grow(0.9); }}
          onPressOut={() => { if (!dragged.current) grow(1); }}
          onPress={() => { if (!dragged.current) onPress(); }}
          style={[styles.face, { backgroundColor: palette.primarySoft }]}>
          {avatar ? <PersonaAvatar spec={avatar} size={BUTTON_SIZE} /> : <Icon name="MessageCircle" color={palette.ink} size={24} />}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  face: { width: BUTTON_SIZE, height: BUTTON_SIZE, borderRadius: BUTTON_SIZE / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
