import { StyleSheet } from 'react-native';
import { IOS, iosGlass, safeBottom, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    header: IOS
      ? { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 56, gap: 8 }
      : { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 56 },
    title: IOS
      ? { flex: 1, color: c.ink, fontSize: 17, lineHeight: 22, fontWeight: '600', textAlign: 'center' }
      : { flex: 1, color: c.ink, fontSize: 24, lineHeight: 32, fontWeight: '400' },
    side: { width: 84, alignItems: 'flex-start' },
    sideEnd: { alignItems: 'flex-end' },
    round: { ...(IOS ? iosGlass(c) : {}), width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    roundFilled: { backgroundColor: c.primary },
    pill: { ...(IOS ? iosGlass(c) : {}), height: 44, minWidth: 76, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    pillText: { color: c.ink, fontSize: 17 },
    headerButton: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    headerButtonText: { color: c.primary, fontSize: 14, fontWeight: '500' },
    search: IOS
      ? { ...iosGlass(c), flex: 1, height: 46, borderRadius: 23, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }
      : { height: 56, borderRadius: 28, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: c.raised },
    searchInput: { flex: 1, height: IOS ? 44 : 56, padding: 0, color: c.ink, fontSize: IOS ? 17 : 16 },
    bottomBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 8, paddingBottom: safeBottom(0) },
    hint: { color: c.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingBottom: 8 },
    body: { paddingHorizontal: 16, paddingBottom: 24 },
    section: { color: c.muted, fontSize: 14, fontWeight: '500', marginTop: 12, marginBottom: 4 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: { width: '25%', paddingHorizontal: 2, marginBottom: 4 },
    empty: { color: c.muted, textAlign: 'center', paddingVertical: 24, fontSize: 14 },
    removed: { borderTopWidth: 1, borderTopColor: c.outline, marginTop: 12, paddingTop: 12 },
    removedTitle: { color: c.ink, fontSize: 14, fontWeight: '500' },
    removedHint: { color: c.muted, fontSize: 14, marginBottom: 8 },
    iconGrid: { gap: 14 },
    iconRow: { flexDirection: 'row', justifyContent: 'space-between' },
    iconButton: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised },
    iconSpacer: { width: 52 },
    snackbar: {
      flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: 4,
      marginHorizontal: 16, marginTop: 8, paddingLeft: 16, paddingRight: 4, backgroundColor: c.ink,
    },
    snackbarText: { flex: 1, color: c.paper, fontSize: 14, lineHeight: 20, paddingVertical: 8 },
    snackbarAction: { color: c.onInk, fontSize: 14, fontWeight: '500' },
  });
