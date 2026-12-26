import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { upcomingNotifications, type AgentMessage, type Reminder } from '../../assistant/reminderPlan';
import { useTranslation } from '../../i18n';
import { usePalette } from '../../theme';
import { Icon } from '../icons';

/** Horas y días de cada recordatorio; con `onDelete` se pueden quitar. */
export default function ReminderList({ reminders, onDelete, agentMessage, onDeleteMessage, preview }: {
  reminders: Reminder[];
  preview?: boolean;
  onDelete?: (index: number) => void;
  agentMessage?: AgentMessage | null;
  onDeleteMessage?: () => void;
}) {
  const { t, intl } = useTranslation();
  const palette = usePalette();
  const weekdays = t('reminders.weekdays').split(' ');
  const days = (list: number[]) => (list.length === 7 ? t('reminders.everyDay') : list.map(day => weekdays[day]).join(', '));
  const summary = (item: AgentMessage | Reminder) => {
    if (!preview) return null;
    const reminder: Reminder = 'topic' in item
      ? { ...item, id: 'agent', condition: 'always', label: '', messages: [item.topic] } : item;
    const formatter = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const dates = upcomingNotifications([reminder], Date.now(), false, 15, 2)
      .map(event => formatter.format(event.at)).join(' · ');
    return <Text style={{ color: palette.muted }}>{t('assistant.scheduleNext', { count: item.days.length * item.times.length, dates })}</Text>;
  };
  return <View style={{ gap: 8 }}>
    {reminders.map((item, index) => <View key={`${item.id}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.ink, fontWeight: '700' }}>{item.label}</Text>
        <Text style={{ color: palette.ink }}>{item.times.join(', ')} · {days(item.days)}</Text>
        {summary(item)}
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
        {summary(agentMessage)}
        <Text style={{ color: palette.muted, fontSize: 13 }}>{agentMessage.topic}</Text>
      </View>
      {onDeleteMessage ? <Pressable accessibilityRole="button" accessibilityLabel={t('reminders.delete', { name: t('reminders.agentMessage') })} onPress={onDeleteMessage}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="Trash2" color={palette.muted} size={18} />
      </Pressable> : null}
    </View> : null}
  </View>;
}
