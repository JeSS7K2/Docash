import { StyleSheet } from 'react-native';
import { radius, spacing, type, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
    section: {
      color: c.muted,
      fontSize: type.metaSize,
      fontWeight: '700',
      marginTop: spacing.lg,
      marginBottom: spacing.md,
      textTransform: 'uppercase',
    },
    meta: { color: c.ink, fontSize: type.bodySize, fontWeight: '600' },
    stats: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
    stat: {
      flex: 1,
      minHeight: 72,
      borderRadius: radius.action,
      backgroundColor: c.faint,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.sm,
    },
    statIncome: { backgroundColor: c.incomeSoft },
    statExpense: { backgroundColor: c.expenseSoft },
    statValue: { color: c.ink, fontSize: type.actionSize, fontWeight: '800' },
    statLabel: {
      color: c.muted,
      fontSize: type.metaSize,
      fontWeight: '700',
      textAlign: 'center',
      marginTop: spacing.xs,
    },
    exportButton: {
      minHeight: 44,
      marginTop: spacing.lg,
      borderRadius: radius.action,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    exportSecondary: { marginTop: spacing.sm },
    exportText: { color: c.onAction, fontSize: type.actionSize, fontWeight: '800' },
    empty: { color: c.muted, fontSize: type.bodySize, marginTop: spacing.lg },
    privacy: { color: c.muted, fontSize: type.metaSize, lineHeight: 18, marginTop: spacing.lg },
  });
