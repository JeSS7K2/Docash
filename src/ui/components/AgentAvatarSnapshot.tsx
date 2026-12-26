import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Svg, { SvgXml } from 'react-native-svg';
import { renderAvatarSvg, type AvatarSpec } from '../../assistant/persona';
import { saveAgentAvatar } from '../../notifications/agentReminders';

const SIZE = 96;

/** Dibuja fuera de la vista el avatar para guardarlo como PNG: las notificaciones no leen SVG. */
export default function AgentAvatarSnapshot({ profile, spec }: { profile: string; spec: AvatarSpec }) {
  const ref = useRef<any>(null);
  const xml = renderAvatarSvg(spec, 'happy');
  useEffect(() => {
    // Espera a que el SVG esté dibujado.
    const timer = setTimeout(() => ref.current?.toDataURL?.((base64: string) => {
      if (base64) saveAgentAvatar(profile, `data:image/png;base64,${base64.replace(/\s/g, '')}`);
    }), 500);
    return () => clearTimeout(timer);
  }, [profile, xml]);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ position: 'absolute', opacity: 0, width: SIZE, height: SIZE }}>
    <Svg ref={ref} width={SIZE} height={SIZE}><SvgXml xml={xml} width={SIZE} height={SIZE} /></Svg>
  </View>;
}
