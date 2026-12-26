import { StyleSheet } from 'react-native';
import { IOS, iosGroup, iosSegment, safeBottom, spacing, type, type Palette } from '../../theme';

export const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // Grupo de botones conectados (M3): separación de 2 dp, extremos en píldora.
    kindSegment: { flexDirection: 'row', gap: 2, marginHorizontal: spacing.xl, marginTop: spacing.sm, ...(IOS ? iosSegment(c).track : {}) },
    kindOption: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: c.raised, ...(IOS ? iosSegment(c).option : {}) },
    kindOptionFirst: IOS ? {} : { borderTopLeftRadius: 24, borderBottomLeftRadius: 24 },
    kindOptionLast: IOS ? {} : { borderTopRightRadius: 24, borderBottomRightRadius: 24 },
    kindOptionSelected: { borderRadius: 24 },
    kindOptionText: { color: c.ink, fontSize: 14, fontWeight: '500' },
    kindOptionSelectedText: { color: c.onAction },
    kindSegmentHeader: { marginTop: -48, marginLeft: 70, marginRight: spacing.xl },
    amountPanel: { flexGrow: 1, paddingVertical: spacing.xl, minHeight: 104, justifyContent: 'center', gap: 2 },
    amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl },
    amountText: { fontSize: IOS ? 58 : 57, fontWeight: IOS ? '600' : '500' },
    amountTextLong: { fontSize: 34 },
    amountInput: { padding: 0, minWidth: 32, minHeight: 64, flexShrink: 1 },
    context: { color: c.muted, fontSize: IOS ? 15 : 14, textAlign: 'center', paddingHorizontal: spacing.xl },
    // Registro en otra divisa.
    fxBody: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: 10 },
    fxAmountBlock: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg },
    fxAmountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    fxAmountText: { fontSize: 45, fontWeight: '600' },
    fxEquivalent: { color: c.muted, fontSize: 14, textAlign: 'center' },
    fxField: { gap: 4 },
    fxLabel: { color: c.muted, fontSize: 12, fontWeight: '600' },
    fxBox: {
      minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: c.outline,
      paddingHorizontal: 14, justifyContent: 'center',
    },
    fxBoxText: { color: c.ink, fontSize: IOS ? 16 : 15 },
    fxMeta: { color: c.muted, fontSize: type.metaSize },
    fxRows: IOS ? { ...iosGroup(c), borderRadius: 20, paddingHorizontal: 14 } : {},
    fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, minHeight: 60 },
    fieldRowDivider: { borderTopWidth: 1, borderTopColor: c.border },
    fieldRowIcon: {
      width: 40, height: 40, borderRadius: IOS ? 10 : 20, backgroundColor: c.primarySoft,
      alignItems: 'center', justifyContent: 'center',
    },
    fieldRowLabel: { flex: 1, color: c.ink, fontSize: 16, fontWeight: '500' },
    fieldRowValue: { color: c.muted, fontSize: 14, flexShrink: 1 },
    fxFooter: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: safeBottom(spacing.xl) },
    chip: {
      height: 32, borderRadius: 8, borderWidth: 1, borderColor: c.outline, maxWidth: 200,
      flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg,
    },
    chipText: { color: c.ink, fontSize: 14, fontWeight: '500', flexShrink: 1 },
    currencyChip: { marginLeft: spacing.lg, gap: 2 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xl, marginHorizontal: spacing.xl, marginTop: spacing.xl },
    // iPhone: nota, fecha, cuenta y repetición como filas de lista.
    group: { ...iosGroup(c), marginHorizontal: spacing.xl, marginTop: spacing.lg },
    groupRows: { marginTop: -1 },
    groupRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingHorizontal: spacing.xl, borderTopWidth: 1, borderTopColor: c.border },
    groupLabel: { color: c.ink, fontSize: 17 },
    groupValue: { flex: 1, color: c.muted, fontSize: 17, textAlign: 'right' },
    groupInput: { flex: 1, minWidth: 0, minHeight: 47, padding: 0, color: c.ink, fontSize: 17, textAlign: 'right' },
    groupSpacer: { flex: 1 },
    categoryRow: { flexDirection: 'row', marginHorizontal: spacing.md },
    categoryCell: { flex: 1, minWidth: 0 },
    noteWrap: { marginHorizontal: spacing.xl, marginTop: spacing.lg, paddingTop: 8 },
    noteFloating: {
      position: 'absolute', top: 0, left: 12, paddingHorizontal: 4,
      backgroundColor: c.paper, color: c.muted, fontSize: 12, lineHeight: 16,
    },
    noteInput: {
      minHeight: 56, borderWidth: 1, borderColor: c.outline,
      borderRadius: 4, paddingHorizontal: spacing.xl, color: c.ink, fontSize: 16,
    },
    noteInputFocused: { borderColor: c.primary },
    noteHistoryRow: { gap: spacing.md, paddingHorizontal: spacing.xl, paddingTop: spacing.lg, alignItems: 'center' },
    noteClearButton: { height: 32, paddingHorizontal: spacing.md, justifyContent: 'center' },
    noteClearText: { color: c.primary, fontSize: 14, fontWeight: '500' },
    // iPhone: guardar va sobre el teclado, que llega de borde a borde.
    footer: IOS
      ? { flexDirection: 'column-reverse', paddingTop: spacing.md, gap: 14 }
      : { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: safeBottom(spacing.xl), gap: spacing.lg },
    submitButton: { height: IOS ? 50 : 56, marginHorizontal: IOS ? spacing.xl : 0, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary },
    submitButtonDisabled: { opacity: 0.38 },
    submitText: { color: c.onAction, fontSize: IOS ? 17 : 16, fontWeight: IOS ? '600' : '500' },
  });
