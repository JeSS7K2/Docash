import { StyleSheet } from 'react-native';
import { IOS, iosGroup, spacing, type Palette } from '../../theme';

/** También las usa CurrencyPicker (`option`, `name`). */
export const makeStyles = (c: Palette) => StyleSheet.create({
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderTopWidth: 1, borderTopColor: c.border, paddingHorizontal: spacing.xl },
  name: { flex: 1, color: c.ink, fontSize: 16 },
  list: IOS
    ? { ...iosGroup(c), borderRadius: 20, marginHorizontal: 16, marginTop: 8, paddingHorizontal: 14 }
    : { paddingHorizontal: 16, paddingTop: 8 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: c.border },
  leading: {
    width: 40, height: 40, borderRadius: IOS ? 10 : 20, backgroundColor: c.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
  copy: { flex: 1, gap: 2 },
  title: { color: c.ink, fontSize: 16, fontWeight: '500' },
  detail: { color: c.muted, fontSize: 13 },
});
