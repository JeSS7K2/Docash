import { StyleSheet } from 'react-native';
import { IOS, safeBottom, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.paper },
    column: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center' },
    content: { paddingHorizontal: 24, paddingTop: IOS ? 14 : 40, paddingBottom: 12, gap: 16 },
    title: { color: c.ink, fontSize: IOS ? 34 : 36, lineHeight: IOS ? 39 : 43, fontWeight: IOS ? '700' : '400' },
    body: { color: c.muted, fontSize: IOS ? 17 : 16, lineHeight: IOS ? 23 : 22 },
    amountBox: {
      flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 80,
      ...(IOS ? { marginTop: 24 } : { paddingHorizontal: 16, borderRadius: 4, borderWidth: 2, borderColor: c.primary }),
    },
    amount: {
      flex: 1, minWidth: 0, color: c.ink, padding: 0,
      fontSize: IOS ? 58 : 36, fontWeight: IOS ? '600' : '400',
    },
    currency: IOS ? { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: c.raised, justifyContent: 'center' } : {},
    currencyText: { color: c.ink, fontSize: IOS ? 15 : 16, fontWeight: IOS ? '600' : '500' },
    error: { color: c.expense, fontSize: 14 },
    laterHeader: { color: c.muted, fontSize: 14, fontWeight: '500', marginTop: 20 },
    later: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64 },
    laterCopy: { flex: 1, gap: 2 },
    laterTitle: { color: c.ink, fontSize: 16 },
    laterDetail: { color: c.muted, fontSize: 14 },
    actions: { paddingHorizontal: 24, paddingBottom: safeBottom(12), gap: IOS ? 2 : 4 },
    save: IOS ? {} : { minHeight: 56, borderRadius: 28 },
  });
