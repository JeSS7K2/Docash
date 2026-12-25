import { StyleSheet } from 'react-native';
import { spacing, type, type Palette } from '../../theme';

export const makeStyles = (c: Palette) => StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  label: { color: c.muted, fontSize: type.metaSize, marginBottom: spacing.xs },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingHorizontal: spacing.md, color: c.ink, backgroundColor: c.paper },
  accountRow: { flexDirection: 'row', gap: spacing.sm },
  account: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: c.border, borderRadius: 14, justifyContent: 'center', paddingHorizontal: spacing.md },
  selected: { borderColor: c.primary, backgroundColor: c.primarySoft },
  accountText: { color: c.ink, fontWeight: '600' },
  summary: { color: c.muted, fontSize: 13 },
  primary: { minHeight: 48, borderRadius: 14, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: c.onAction, fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: c.ink, fontWeight: '600' },
  section: { color: c.ink, fontSize: 16, fontWeight: '700', marginTop: spacing.md },
  row: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.border, gap: spacing.xs },
  rowTitle: { color: c.ink, fontWeight: '700' },
  rowMeta: { color: c.muted, fontSize: 12 },
  rowActions: { flexDirection: 'row', gap: spacing.sm },
  action: { minHeight: 48, minWidth: 72, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: c.primary, fontWeight: '600' },
  empty: { color: c.muted, paddingVertical: spacing.lg },
});
