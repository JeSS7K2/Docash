import { StyleSheet } from 'react-native';
import { IOS, safeBottom, type Palette } from '../../theme';

export const makeStyles = (c: Palette) => {
  // Colores del teclado decimal de iOS (design/docash-ios.pen: keypad y key).
  const dark = c.paper === '#000000';
  return StyleSheet.create({
    root: { alignSelf: 'stretch', gap: 6 },
    grid: { flexDirection: 'row', gap: 6 },
    key: { flex: 1, height: 52, borderRadius: IOS ? 12 : 26, backgroundColor: IOS && c.surface === c.faint ? c.raised : c.surface, alignItems: 'center', justifyContent: 'center' },
    keyBack: { backgroundColor: IOS ? 'transparent' : c.raised },
    spacer: { flex: 1 },
    digit: { fontSize: 24, lineHeight: 28, fontWeight: '400', color: c.ink },
    tray: {
      gap: 7, paddingTop: 10, paddingHorizontal: 8, paddingBottom: safeBottom(10),
      borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: dark ? '#1A1A1C' : '#D9DBE1',
    },
    trayRow: { gap: 7 },
    trayKey: { height: 48, borderRadius: 10, backgroundColor: dark ? '#4A4A4D' : '#FFFFFF' },
    trayKeyPlain: { backgroundColor: 'transparent' },
    letters: { fontSize: 9.5, lineHeight: 11, fontWeight: '700', letterSpacing: 2, color: c.ink },
  });
};
