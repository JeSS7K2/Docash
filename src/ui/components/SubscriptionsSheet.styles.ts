import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    content: { paddingHorizontal: 16, paddingTop: 8, gap: 8 },
    stats: { flexDirection: 'row', gap: 8 },
    card: { backgroundColor: IOS ? c.faint : c.surface, borderRadius: IOS ? 20 : 16, padding: 12, gap: 4 },
    group: IOS ? { backgroundColor: c.faint, borderRadius: 20, paddingHorizontal: 14 } : {},
    amount: { fontSize: IOS ? 17 : 15, fontWeight: '600', color: c.ink },
    actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
    action: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
    actionText: { color: c.primary, fontSize: 13, fontWeight: '600' },
    danger: { color: c.expense },
    link: { minHeight: 44, justifyContent: 'center' },
    linkText: { color: c.primary, fontSize: IOS ? 15 : 14, fontWeight: '600' },
    meta: { color: c.muted, fontSize: 13 },
    days: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    daysInput: {
      width: 32, minHeight: 32, padding: 0, textAlign: 'center', borderRadius: 8, borderWidth: 1,
      borderColor: c.outline, color: c.ink, fontSize: 13,
    },
    reminderCopy: { flex: 1, gap: 2 },
    reminder: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56 },
    reminderTitle: { color: c.ink, fontSize: 16, fontWeight: '500' },
    add: { marginTop: 4 },
    empty: { color: c.muted, fontSize: 14, textAlign: 'center', paddingVertical: 24 },
    error: { color: c.expense, fontSize: 14 },
    form: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  });
