import { StyleSheet } from 'react-native';
import { IOS, radius, safeBottom, spacing, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: c.overlay },
    pageScroll: { paddingBottom: safeBottom(16) },
    embeddedScroll: { paddingTop: 16, paddingBottom: IOS ? safeBottom(96) : 16 },
    embeddedFooter: { paddingBottom: safeBottom(84) },
    content: {
      alignSelf: 'center',
      width: '100%',
      maxWidth: 560,
      backgroundColor: c.surface,
      borderTopLeftRadius: IOS ? 38 : 28,
      borderTopRightRadius: IOS ? 38 : 28,
      paddingTop: spacing.lg,
      paddingBottom: safeBottom(spacing.xl),
      maxHeight: '92%',
      overflow: 'hidden',
      elevation: 18,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: -6 },
      shadowOpacity: 0.18,
      shadowRadius: 16,
    },
    dragHandle: { width: '100%', alignItems: 'center' },
    scrollBody: { paddingBottom: spacing.md },
    accentBar: {
      width: IOS ? 36 : 32,
      height: IOS ? 5 : 4,
      borderRadius: 2,
      backgroundColor: c.muted,
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      marginHorizontal: spacing.xl,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderRadius: radius.action,
    },
    title: { fontSize: 16, fontWeight: '800' },
  });
