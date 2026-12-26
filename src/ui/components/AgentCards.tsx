/** Componentes del agente dentro del chat. Solo pintan datos tipados: la IA no manda interfaz. */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ResultCard } from '../../assistant/agentData';
import type { ChatMessage } from '../../assistant/threadStorage';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';

export function CardButton({ label, onPress, filled, disabled }: { label: string; onPress: () => void; filled?: boolean; disabled?: boolean }) {
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={[styles.button, { borderColor: palette.outline }, filled && { backgroundColor: palette.primary, borderColor: palette.primary }, disabled && styles.disabled]}>
    <Text style={{ color: filled ? palette.onAction : palette.ink }}>{label}</Text>
  </Pressable>;
}

/** Propuesta de acciones. Solo la tarjeta pendiente tiene Confirmar. */
export function ActionCard({ actions, expired, busy, onConfirm, onCancel, onUndo }: {
  actions: NonNullable<ChatMessage['actions']>;
  expired: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onUndo?: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const pending = actions.state === 'pending' && !expired;
  return <View style={[styles.card, { backgroundColor: palette.faint }]}>
    <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>{t('agent.proposal')}</Text>
    {actions.lines.map((line, index) => <Text key={index} style={{ color: line.danger ? palette.expense : palette.ink }}>{line.text}</Text>)}
    {pending && actions.lines.some(line => line.danger) ? <Text style={{ color: palette.expense }}>{t('agent.danger')}</Text> : null}
    {pending && actions.lines.some(line => line.final) ? <Text style={{ color: palette.expense }}>{t('agent.final')}</Text> : null}
    {pending ? <View style={styles.row}>
      <CardButton label={t('agent.confirm')} onPress={onConfirm} disabled={busy} filled />
      <CardButton label={t('agent.cancel')} onPress={onCancel} disabled={busy} />
    </View> : <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>
      {busy && actions.state === 'running' ? '…' : t(`agent.state.${actions.state === 'pending' ? 'expired' : actions.state}` as TranslationKey)}
    </Text>}
    {actions.state === 'done' && onUndo ? <CardButton label={t('agent.undo')} onPress={onUndo} disabled={busy} /> : null}
  </View>;
}

export function ResultView({ result }: { result: Exclude<ResultCard, { type: 'report' }> }) {
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.card, { backgroundColor: palette.faint }]}>
    {result.type === 'movements'
      ? result.rows.map((row, index) => <Text key={index} style={{ color: palette.ink }}>{row}</Text>)
      : result.rows.map((row, index) => <View key={index} style={styles.bar}>
        <View style={styles.barLabel}>
          <Text numberOfLines={1} style={[styles.grow, { color: palette.ink }]}>{row.label}</Text>
          <Text style={{ color: palette.ink }}>{row.value}</Text>
        </View>
        <View style={[styles.track, { backgroundColor: palette.outline }]}>
          <View style={[styles.fill, { backgroundColor: palette.primary, width: `${Math.round(Math.min(1, Math.max(0.02, row.share)) * 100)}%` }]} />
        </View>
      </View>)}
  </View>;
}

const makeStyles = () => ({
  card: { gap: 8, padding: 12, borderRadius: 16, marginTop: 8, alignSelf: 'stretch' as const },
  title: { fontSize: 16, fontWeight: '700' as const },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  button: { minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: 20, alignItems: 'center' as const, justifyContent: 'center' as const },
  disabled: { opacity: 0.5 },
  bar: { gap: 4 },
  barLabel: { flexDirection: 'row' as const, gap: 8 },
  grow: { flex: 1 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' as const },
  fill: { height: 6 },
});
