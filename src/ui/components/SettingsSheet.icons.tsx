/** Iconos de trazo del diseño que no existen en Feather ni en materialIcons. */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

const PATHS = {
  palette: 'M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.5-1.1-2.6 0-.9.8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8ZM7.5 12.5h.01M9.5 8h.01M14.5 8h.01',
  fingerprint: 'M5 7.5A8.5 8.5 0 0 1 19 7.5M3.8 13.5c-.2-5 3.4-8 8.2-8s8.4 3.4 8.2 8.5M7.2 19.5c-1.3-3.2-1.8-9.5 4.8-9.5 4.2 0 5.3 3.5 4.8 6M10.3 21c-1.4-2.6-2.1-7.5 1.7-7.5 2.6 0 1.4 4.6 4.6 5.5M13.4 20.8c-.6-.5-1-1.1-1.3-1.8',
  faceId: 'M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16M8 9v1.5M16 9v1.5M12 9v4h-1M8.5 16c2 1.6 5 1.6 7 0',
  calendarCheck: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18M8 3v4M16 3v4M8.5 15.5l2.5 2.5 4.5-4.5',
  history: 'M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5M3.5 4v4.5H8M12 7.5V12l3 2',
} as const;

export default function GlyphIcon({ name, color, size = 24 }: { name: keyof typeof PATHS; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={PATHS[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
