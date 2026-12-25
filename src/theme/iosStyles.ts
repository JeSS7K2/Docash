import type { TextStyle, ViewStyle } from 'react-native';
import { GLASS, GLASS_ALPHA } from './ios';
import type { Palette } from './palette';

const isDark = (c: Palette) => c.paper === '#000000';

/** Control segmentado de iOS. */
export const iosSegment = (c: Palette) => ({
  track: { flexDirection: 'row', gap: 0, padding: 3, borderRadius: 18, backgroundColor: c.raised, borderWidth: 0 } as ViewStyle,
  option: { flex: 1, height: 30, minHeight: 30, paddingVertical: 0, paddingHorizontal: 4, borderRadius: 15, borderWidth: 0, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' } as ViewStyle,
  selected: { backgroundColor: isDark(c) ? '#636366' : '#FFFFFF' } as ViewStyle,
  text: { fontSize: 13, fontWeight: '500', color: c.ink } as TextStyle,
  selectedText: { color: c.ink, fontWeight: '600' } as TextStyle,
});

/** Superficie translúcida de barras y botones flotantes. */
export const iosGlass = (c: Palette): ViewStyle => ({
  ...GLASS,
  backgroundColor: `${isDark(c) ? '#2C2C2E' : '#FFFFFF'}${GLASS_ALPHA}`,
  borderWidth: 0.5,
  borderColor: isDark(c) ? '#FFFFFF33' : '#FFFFFF',
  shadowColor: '#000000', shadowOpacity: 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 4 },
});

export const iosGroup = (c: Palette): ViewStyle => ({ backgroundColor: c.faint, borderRadius: 24, overflow: 'hidden' });
