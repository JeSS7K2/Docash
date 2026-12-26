import { StyleSheet } from 'react-native';
import { IOS, safeBottom, type Palette } from '../theme';

// «64 Bloqueo con PIN» (Android) y «19 Bloqueo» (iPhone).
export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.paper },
    content: {
      flexGrow: 1, alignItems: 'center',
      ...(IOS
        ? { justifyContent: 'space-between', paddingTop: 56, paddingBottom: safeBottom(54), gap: 24 }
        : { justifyContent: 'center', paddingVertical: 8, gap: 20 }),
    },
    header: { alignItems: 'center', gap: IOS ? 22 : 20 },
    title: { fontSize: IOS ? 20 : 18, fontWeight: '600', color: c.ink, textAlign: 'center' },
    dots: { flexDirection: 'row', gap: IOS ? 22 : 16 },
    dot: {
      width: 14, height: 14, borderRadius: 7,
      ...(IOS ? { borderWidth: 1.5, borderColor: c.ink } : { backgroundColor: c.track }),
    },
    dotFilled: { backgroundColor: IOS ? c.ink : c.primary },
    error: { color: c.expense, fontSize: 14 },
    pad: { gap: IOS ? 16 : 10, marginTop: IOS ? 0 : 8 },
    padRow: { flexDirection: 'row', gap: IOS ? 24 : 12 },
    key: {
      width: IOS ? 80 : 92, height: IOS ? 80 : 60, borderRadius: IOS ? 40 : 30,
      backgroundColor: IOS ? c.raised : c.faint, alignItems: 'center', justifyContent: 'center',
    },
    keyBlank: { backgroundColor: 'transparent' },
    digit: { fontSize: IOS ? 35 : 24, lineHeight: IOS ? 40 : 30, color: c.ink },
    letters: { fontSize: 10, fontWeight: '700', letterSpacing: 2, color: c.ink },
    biometric: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16 },
    biometricText: { color: c.primary, fontSize: 15, fontWeight: '600' },
  });
