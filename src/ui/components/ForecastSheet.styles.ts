import { StyleSheet } from 'react-native';
import { radius, spacing, type, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    horizons: {
      flexDirection: 'row',
      paddingHorizontal: spacing.xl,
      gap: spacing.xs,
      marginBottom: spacing.md,
    },
    chip: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.action,
      borderWidth: 1,
      borderColor: c.border,
    },
    chipSelected: { backgroundColor: c.primarySoft, borderColor: c.primary },
    chipText: {
      fontSize: type.metaSize,
      color: c.ink,
    },
    chipTextSelected: { color: c.primary, fontWeight: type.titleWeight },
    card: {
      marginHorizontal: spacing.xl,
      marginBottom: spacing.md,
      padding: spacing.lg,
      borderRadius: radius.action,
      backgroundColor: c.faint,
    },
    label: {
      fontSize: type.metaSize,
      color: c.muted,
      marginBottom: spacing.xs,
    },
    big: {
      fontSize: type.balanceSize,
      fontWeight: type.balanceWeight,
      color: c.ink,
    },
    bigNegative: { color: c.expense },
    gridHeader: {
      flexDirection: 'row',
      marginBottom: spacing.xs,
    },
    gridCell: {
      flex: 1,
      fontSize: type.metaSize,
      color: c.muted,
      textAlign: 'right',
    },
    gridCellFirst: { textAlign: 'left', flex: 1.4 },
    gridRow: {
      flexDirection: 'row',
      paddingVertical: spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    gridRowLabel: {
      flex: 1.4,
      fontSize: type.bodySize,
      color: c.ink,
    },
    gridRowCell: {
      flex: 1,
      fontSize: type.bodySize,
      color: c.ink,
      textAlign: 'right',
    },
    assumption: {
      fontSize: type.bodySize,
      color: c.ink,
      marginBottom: spacing.sm,
    },
    disclaimer: {
      fontSize: type.metaSize,
      color: c.muted,
      marginTop: spacing.xs,
    },
    section: {
      fontSize: type.metaSize,
      color: c.muted,
      paddingHorizontal: spacing.xl,
      marginTop: spacing.sm,
      marginBottom: spacing.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      minHeight: 48,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    rowTitle: {
      flex: 1,
      fontSize: type.bodySize,
      color: c.ink,
    },
    rowValue: {
      fontSize: type.bodySize,
      fontWeight: type.titleWeight,
      color: c.ink,
      marginLeft: spacing.md,
      textAlign: 'right',
    },
    rowValueGood: { color: c.income },
    rowValueBad: { color: c.expense },
    mutedValue: {
      fontSize: type.bodySize,
      color: c.muted,
      marginLeft: spacing.md,
      textAlign: 'right',
    },
    empty: {
      fontSize: type.bodySize,
      color: c.muted,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.xl,
      textAlign: 'center',
    },
    error: {
      fontSize: type.bodySize,
      color: c.expense,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
    },
  });
