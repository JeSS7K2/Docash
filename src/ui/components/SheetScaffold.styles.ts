import { StyleSheet } from 'react-native';
import { radius, spacing, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: c.overlay },
    pageScroll: { paddingBottom: 16 },
    embeddedScroll: { paddingTop: 16, paddingBottom: 16 },
    content: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingTop: spacing.lg,
      paddingBottom: spacing.xl,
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
      width: 32,
      height: 4,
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
