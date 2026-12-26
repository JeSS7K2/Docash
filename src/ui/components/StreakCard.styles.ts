import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: IOS ? 4 : 0 },
    copy: { flex: 1, gap: 2, minHeight: 44, justifyContent: 'center' },
    title: { color: c.ink, fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '400' },
    body: { color: c.muted, fontSize: IOS ? 15 : 14 },
    button: {
      minHeight: 44, maxWidth: '46%', borderRadius: 22, backgroundColor: c.primarySoft,
      alignItems: 'center', justifyContent: 'center', paddingHorizontal: IOS ? 18 : 24, paddingVertical: 4,
    },
    buttonText: { color: IOS ? c.primary : c.ink, fontSize: IOS ? 17 : 14, fontWeight: IOS ? '600' : '500', textAlign: 'center' },
  });
