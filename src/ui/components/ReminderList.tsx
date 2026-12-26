import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { AgentMessage, Reminder } from '../../assistant/reminderPlan';
import { useTranslation } from '../../i18n';
import { usePalette } from '../../theme';
import { Icon } from '../icons';

/** Horas y días de cada recordatorio; con `onDelete` se pueden quitar. */
export default function ReminderList({ reminders, onDelete, agentMessage, onDeleteMessage }: {
  reminders: Reminder[];
  onDelete?: (index: number) => void;
  agentMessage?: AgentMessage | null;
  onDeleteMessage?: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const weekdays = t('reminders.weekdays').split(' ');
  const days = (list: number[]) => (list.length === 7 ? t('reminders.everyDay') : list.map(day => weekdays[day]).join(', '));
  return <View style={{ gap: 8 }}>
    {reminders.map((item, index) => <View key={`${item.id}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.ink, fontWeight: '700' }}>{item.label}</Text>
        <Text style={{ color: palette.ink }}>{item.times.join(', ')} · {days(item.days)}</Text>
        <Text style={{ color: palette.muted, fontSize: 13 }}>{item.condition === 'no_expense' ? `${t('reminders.onlyNoExpense')} · ` : ''}“{item.messages[0]}”</Text>
      </View>
      {onDelete ? <Pressable accessibilityRole="button" accessibilityLabel={t('reminders.delete', { name: item.label })} onPress={() => onDelete(index)}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="Trash2" color={palette.muted} size={18} />
      </Pressable> : null}
    </View>)}
    {agentMessage ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.ink, fontWeight: '700' }}>{t('reminders.agentMessage')}</Text>
        <Text style={{ color: palette.ink }}>{agentMessage.times.join(', ')} · {days(agentMessage.days)}</Text>
        <Text style={{ color: palette.muted, fontSize: 13 }}>{agentMessage.topic}</Text>
      </View>
      {onDeleteMessage ? <Pressable accessibilityRole="button" accessibilityLabel={t('reminders.delete', { name: t('reminders.agentMessage') })} onPress={onDeleteMessage}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="Trash2" color={palette.muted} size={18} />
      </Pressable> : null}
    </View> : null}
  </View>;
}
