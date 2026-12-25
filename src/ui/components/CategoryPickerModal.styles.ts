import { StyleSheet } from 'react-native';
import { IOS, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 56 },
    title: { flex: 1, color: c.ink, fontSize: IOS ? 22 : 24, lineHeight: 32, fontWeight: IOS ? '700' : '400' },
    headerButton: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    headerButtonText: { color: c.primary, fontSize: IOS ? 17 : 14, fontWeight: '500' },
    search: {
      height: IOS ? 44 : 56, borderRadius: 28, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 16,
      flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: c.raised,
    },
    searchInput: { flex: 1, height: IOS ? 44 : 56, padding: 0, color: c.ink, fontSize: 16 },
    hint: { color: c.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingBottom: 8 },
    body: { paddingHorizontal: 16, paddingBottom: 24 },
    section: { color: c.muted, fontSize: 14, fontWeight: '500', marginTop: 12, marginBottom: 4 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    cell: { width: '25%', paddingHorizontal: 2, marginBottom: 4 },
    empty: { color: c.muted, textAlign: 'center', paddingVertical: 24, fontSize: 14 },
    removed: { borderTopWidth: 1, borderTopColor: c.outline, marginTop: 12, paddingTop: 12 },
    removedTitle: { color: c.ink, fontSize: 14, fontWeight: '500' },
    removedHint: { color: c.muted, fontSize: 14, marginBottom: 8 },
    input: {
      minHeight: 56, borderWidth: 1, borderColor: c.outline, borderRadius: IOS ? 16 : 4,
      paddingHorizontal: 16, fontSize: 16, color: c.ink,
    },
    iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
    iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised },
    primary: { minHeight: 56, borderRadius: 28, marginTop: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary },
    primaryText: { color: c.onAction, fontSize: 16, fontWeight: '500' },
    disabled: { opacity: 0.38 },
    snackbar: {
      flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: 4,
      marginHorizontal: 16, marginTop: 8, paddingLeft: 16, paddingRight: 4, backgroundColor: c.ink,
    },
    snackbarText: { flex: 1, color: c.paper, fontSize: 14, lineHeight: 20, paddingVertical: 8 },
    snackbarAction: { color: c.onInk, fontSize: 14, fontWeight: '500' },
  });
