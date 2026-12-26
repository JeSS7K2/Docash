import { StyleSheet } from 'react-native';
import { IOS, iosGroup, type Palette } from '../../theme';

export const makeStyles = (c: Palette) => StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 10 },
  description: { color: c.muted, fontSize: 12 },
  group: { gap: 10 },
  card: { padding: 14, gap: 6 },
  accountMain: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  leading: {
    width: 40, height: 40, borderRadius: IOS ? 10 : 20, backgroundColor: c.primarySoft,
    alignItems: 'center', justifyContent: 'center',
  },
  actions: { flexDirection: 'row', gap: 18 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 10 },
  archived: { opacity: 0.72 },
  copy: { flex: 1, gap: 2 },
  name: { color: c.ink, fontSize: 16, fontWeight: '500' },
  balance: { color: c.muted, fontSize: 13 },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  actionText: { color: c.primary, fontSize: 14, fontWeight: '600' },
  danger: { color: c.expense },
  add: { marginTop: 8 },
  currencyCard: IOS ? { ...iosGroup(c), borderRadius: 20, paddingHorizontal: 14 } : {},
  currencyField: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  currencyRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: c.border },
  currencyText: { color: c.ink, fontSize: 16 },
});
