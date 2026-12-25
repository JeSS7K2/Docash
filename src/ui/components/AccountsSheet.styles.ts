import { StyleSheet } from 'react-native';
import { radius, spacing, type, type Palette } from '../../theme';

export const makeStyles = (c: Palette) => StyleSheet.create({
  body: { padding: spacing.xl, paddingBottom: spacing.xl },
  description: { color: c.muted, fontSize: type.bodySize, marginBottom: spacing.lg },
  card: { minHeight: 96, padding: spacing.md, marginBottom: spacing.sm, borderRadius: radius.action, backgroundColor: c.faint },
  accountMain: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.xs },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: c.border, marginTop: spacing.xs, paddingTop: spacing.xs },
  ruleText: { flex: 1, color: c.muted, fontSize: type.metaSize },
  archived: { opacity: 0.72 },
  copy: { flex: 1 },
  name: { color: c.ink, fontSize: type.bodySize, fontWeight: '700' },
  balance: { color: c.muted, fontSize: type.metaSize, marginTop: spacing.xs },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  actionText: { color: c.primary, fontSize: type.metaSize, fontWeight: '700' },
  label: { color: c.ink, fontSize: type.bodySize, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.border, borderRadius: radius.action, paddingHorizontal: spacing.md, color: c.ink },
  types: { flexDirection: 'row', gap: spacing.sm },
  type: { minHeight: 64, flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderWidth: 1, borderColor: c.border, borderRadius: radius.action },
  typeSelected: { borderColor: c.primary, backgroundColor: c.primarySoft },
  typeText: { color: c.ink, fontSize: type.metaSize },
  save: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.action, backgroundColor: c.primary, marginTop: spacing.lg },
  saveText: { color: c.onAction, fontSize: type.bodySize, fontWeight: '700' },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
