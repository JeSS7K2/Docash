import { StyleSheet } from 'react-native';
import { IOS, iosSegment, radius, spacing, type, type Palette } from '../../theme';

const iosChips = (c: Palette) => {
  const segment = iosSegment(c);
  return { chips: segment.track, chip: segment.option, chipActive: segment.selected, chipText: segment.text, chipTextActive: segment.selectedText };
};

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { paddingHorizontal: spacing.xl, marginBottom: spacing.md },
    nav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.lg,
      marginBottom: spacing.md,
      minHeight: 32,
    },
    navButton: {
      padding: spacing.sm,
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navButtonHidden: { opacity: 0 },
    label: { fontSize: type.titleSize, fontWeight: type.titleWeight, color: c.ink },
    ...(IOS ? iosChips(c) : {
      chips: { flexDirection: 'row' as const, gap: spacing.sm, justifyContent: 'center' as const },
      chip: {
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.lg,
        borderRadius: radius.action,
        backgroundColor: c.faint,
        minHeight: 36,
        justifyContent: 'center' as const,
      },
      chipActive: { backgroundColor: c.primary },
      chipText: { fontSize: type.metaSize, color: c.ink },
      chipTextActive: { color: c.onAction },
    }),
  });
