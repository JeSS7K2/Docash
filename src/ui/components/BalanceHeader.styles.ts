import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { gap: 4, paddingHorizontal: IOS ? 4 : 0 },
    account: IOS
      ? { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 28 }
      : {
        flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 32,
        paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: c.outline, marginBottom: 14,
      },
    accountName: { flexShrink: 1, fontSize: IOS ? 15 : 14, fontWeight: IOS ? '600' : '500', color: IOS ? c.primary : c.ink },
    label: { fontSize: 14, color: c.muted },
    balance: IOS
      ? { fontSize: 42, lineHeight: 50, fontWeight: '700', letterSpacing: -1.4, color: c.ink }
      : { fontSize: 45, lineHeight: 52, fontWeight: '500', letterSpacing: -0.5, color: c.ink },
    totals: { flexDirection: 'row', flexWrap: 'wrap', gap: IOS ? 16 : 20, paddingTop: IOS ? 0 : 4 },
    total: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    totalText: { fontSize: IOS ? 15 : 14, fontWeight: IOS ? '600' : '500' },
  });
