import { StyleSheet } from 'react-native';
import { IOS, iosGroup, type Palette } from '../../theme';

export const makeStyles = (c: Palette) => StyleSheet.create({
  form: { gap: 6, paddingBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.outline, justifyContent: 'center' },
  chipSelected: { backgroundColor: c.primarySoft, borderColor: c.primarySoft },
  chipText: { color: c.ink, fontSize: 13, fontWeight: '500' },
  summary: { color: c.muted, fontSize: 12 },
  received: { color: c.income, fontSize: 14, fontWeight: '600' },
  dateCard: IOS ? { ...iosGroup(c), borderRadius: 20, paddingHorizontal: 14 } : {},
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  value: { color: c.muted, fontSize: 14 },
  list: IOS ? { ...iosGroup(c), borderRadius: 20, paddingHorizontal: 14 } : {},
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  divider: { borderTopWidth: 1, borderTopColor: c.border },
  rowMain: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  leading: {
    width: 40, height: 40, borderRadius: IOS ? 10 : 20, backgroundColor: c.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
  copy: { flex: 1, gap: 2 },
  rowTitle: { color: c.ink, fontSize: 16, fontWeight: '500' },
  rowMeta: { color: c.muted, fontSize: 13 },
  trash: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  hint: { color: c.muted, fontSize: 12 },
  empty: { color: c.muted, paddingVertical: 16 },
});
