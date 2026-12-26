import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { gap: 10 },
    warning: { color: c.expense, backgroundColor: c.expenseSoft, borderRadius: 16, padding: 12, lineHeight: 20 },
    date: { color: c.muted, fontSize: 14 },
    stats: { flexDirection: 'row', gap: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10 },
    tile: { width: 40, height: 40, borderRadius: IOS ? 10 : 20, alignItems: 'center', justifyContent: 'center' },
    copy: { flex: 1, gap: 2 },
    title: { color: c.ink, fontSize: 16, fontWeight: '500' },
    meta: { color: c.muted, fontSize: 13 },
    amount: { fontSize: 15, fontWeight: '600' },
    empty: { alignItems: 'center' },
    emptyText: { color: c.ink, fontSize: 14, textAlign: 'center', lineHeight: 20 },
    question: { color: c.ink, fontSize: 17, fontWeight: '700', textAlign: 'center' },
    confirmedCard: { minHeight: 48, borderRadius: 16, backgroundColor: c.incomeSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
    confirmedText: { color: c.income, fontSize: 14, fontWeight: '700' },
    newSinceReview: { color: c.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  });
