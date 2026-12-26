/** Ver, corregir y borrar lo que el agente recuerda. */
import React, { useEffect, useState } from 'react';
import type { Database } from '@nozbe/watermelondb';
import { Text, TextInput, View } from 'react-native';
import { forgetAllMemories, forgetMemory, listMemories, MAX_MEMORY_CHARS, updateMemory, type Memory } from '../../assistant/agentMemory';
import { memoryEnabled, setMemoryEnabled } from '../../assistant/threadStorage';
import { useTranslation } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import { CardButton } from './AgentCards';
import Toggle from './Toggle';

export default function MemoryPanel({ db, profile, onClose }: { db: Database; profile: string; onClose: () => void }) {
  const { t, locale } = useTranslation();
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [on, setOn] = useState(() => memoryEnabled(profile));
  const [items, setItems] = useState<Memory[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmAll, setConfirmAll] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = () => listMemories(db, profile).then(setItems).catch(() => setFailed(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, [db, profile]);
  const change = (work: Promise<unknown>) => { setFailed(false); work.then(reload).catch(() => setFailed(true)); };

  return <View style={styles.body}>
    <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>{t('agent.memory')}</Text>
    <Text style={{ color: palette.muted }}>{t('agent.memoryIntro')}</Text>
    <View style={styles.row}>
      <Text style={[styles.grow, { color: palette.ink }]}>{t('agent.memoryOn')}</Text>
      <Toggle testID="memory-toggle" value={on} onValueChange={next => { setMemoryEnabled(profile, next); setOn(next); }} />
    </View>
    {!items.length ? <Text style={{ color: palette.muted }}>{t('agent.memoryEmpty')}</Text> : null}
    {items.map(item => {
      const draft = drafts[item.id] ?? item.text;
      return <View key={item.id} style={[styles.card, { backgroundColor: palette.faint }]}>
        <TextInput accessibilityLabel={item.text} multiline maxLength={MAX_MEMORY_CHARS} value={draft}
          onChangeText={value => setDrafts(current => ({ ...current, [item.id]: value }))} style={[styles.input, { color: palette.ink, borderColor: palette.outline }]} />
        <Text style={[styles.date, { color: palette.muted }]}>{new Date(item.updatedAt).toLocaleDateString(locale)}
          {item.expiresAt ? ` · ${t('agent.memoryUntil', { date: new Date(item.expiresAt).toLocaleDateString(locale) })}` : ''}</Text>
        <View style={styles.row}>
          {draft.trim() !== item.text ? <CardButton label={t('agent.memorySave')} filled onPress={() => change(updateMemory(db, item.id, draft).then(ok => { if (!ok) setFailed(true); }))} /> : null}
          <CardButton label={t('agent.memoryForget')} onPress={() => change(forgetMemory(db, item.id))} />
        </View>
      </View>;
    })}
    {items.length ? <CardButton label={t(confirmAll ? 'agent.memoryConfirmAll' : 'agent.memoryForgetAll')} onPress={() => {
      if (!confirmAll) { setConfirmAll(true); return; }
      setConfirmAll(false);
      change(forgetAllMemories(db, profile));
    }} /> : null}
    {failed ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('assistant.chatError')}</Text> : null}
    <CardButton label={t('common.close')} onPress={onClose} />
  </View>;
}

const makeStyles = () => ({
  body: { gap: 12 },
  title: { fontSize: 20, fontWeight: '700' as const },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: 8 },
  grow: { flex: 1 },
  card: { gap: 8, padding: 12, borderRadius: 16 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, padding: 10 },
  date: { fontSize: 13 },
});
