import React, { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { useCloudText } from '../../i18n/cloud';
import { useSettingsText } from '../../i18n/screens/settings';
import { useSettings } from '../../state/useSettings';
import { usePalette } from '../../theme';
import SheetScaffold from './SheetScaffold';
import Toggle from './Toggle';
import PersonaAvatar from './PersonaAvatar';
import { Body, Button, Field, SectionLabel } from './kit';
import { ControlRow } from './SettingsSheet.parts';
import { MaterialIcon } from '../icons';
import { useCloud } from '../../cloud/useCloud';
import { avatarOf, readPersona } from '../../assistant/persona';
import { isPlusActive, onRemindersChanged, readAgentMessage, readReminders, saveAgentMessage, saveReminders } from '../../notifications/agentReminders';
import { exactAlarmsAllowed, openExactAlarmSettings, requestReminderPermission } from '../../notifications/reminderSync';

interface NotificationsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  presentation?: 'sheet' | 'page';
}

export default function NotificationsSheet({ isOpen, onClose, presentation = 'sheet' }: NotificationsSheetProps) {
  const palette = usePalette();
  const { t } = useTranslation();
  const text = useSettingsText();
  const cloudText = useCloudText();
  const s = useSettings();
  const profile = useCloud(state => state.email) ?? 'local';
  const [reminders, setReminders] = useState(() => readReminders(profile));
  const [agentMessage, setAgentMessage] = useState(() => readAgentMessage(profile)?.message ?? null);
  const [blocked, setBlocked] = useState(false);
  /** Qué número se está editando: la hora diaria o los días de inactividad. */
  const [editing, setEditing] = useState<'hour' | 'days' | null>(null);
  useEffect(() => {
    const read = () => { setReminders(readReminders(profile)); setAgentMessage(readAgentMessage(profile)?.message ?? null); };
    read();
    setEditing(null);
    return onRemindersChanged(read);
  }, [profile, isOpen]);
  const [exact, setExact] = useState(true);
  useEffect(() => {
    const check = () => { void exactAlarmsAllowed().then(setExact); };
    check();
    // Al volver de los ajustes del sistema.
    const app = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => app.remove();
  }, [isOpen]);
  const agent = isPlusActive(profile) ? readPersona(profile) : null;
  const toggleDaily = async (value: boolean) => {
    s.setReminderEnabled(value);
    // En la web el permiso solo se puede pedir a raíz de un toque.
    const granted = !value || await requestReminderPermission();
    setBlocked(!granted);
    // Vuelve a avisar del cambio: el permiso pudo llegar después.
    if (value && granted) s.setReminderEnabled(true);
  };

  const weekdays = t('reminders.weekdays').split(' ');
  const days = (list: number[]) => (list.length === 7 ? t('reminders.everyDay') : list.map(day => weekdays[day]).join(', '));
  const muted = [styles.note, { color: palette.muted }];
  const numberField = (testID: string, label: string, value: number, save: (next: number) => void) => (
    <Field testID={testID} label={label} keyboardType="number-pad" value={String(value)}
      onChangeText={next => {
        const parsed = parseInt(next, 10);
        if (Number.isFinite(parsed)) {
          save(parsed);
        }
      }} />
  );
  const reminderRow = (key: string, name: string, detail: string, emotion: 'neutral' | 'happy', onDelete: () => void) => (
    <ControlRow key={key} title={name} detail={detail}
      leading={agent ? <PersonaAvatar spec={avatarOf(agent)} emotion={emotion} size={36} /> : null}
      trailing={
        <Pressable accessibilityRole="button" accessibilityLabel={t('reminders.delete', { name })} onPress={onDelete} style={styles.delete}>
          <MaterialIcon name="delete" color={palette.muted} size={20} />
        </Pressable>
      } />
  );
  const toggle = (testID: string, title: string, value: boolean, onChange: (next: boolean) => void) => (
    <ControlRow title={title} trailing={<Toggle testID={testID} value={value} onValueChange={onChange} />} />
  );

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={t('notif.title')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      presentation={presentation}>
      <Body style={styles.body}>
        {Platform.OS === 'web' ? <Text style={muted}>{cloudText('cloud.webNotifications')}</Text> : null}
        {Platform.OS === 'web' ? <Text style={muted}>{t('notif.webPush')}</Text> : null}
        {blocked ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('notif.blocked')}</Text> : null}
        <ControlRow
          testID="notif-hour-row"
          title={t('notif.daily')}
          detail={s.reminderEnabled ? text('atTime', { time: `${String(s.reminderHour).padStart(2, '0')}:00` }) : undefined}
          onPress={s.reminderEnabled ? () => setEditing(editing === 'hour' ? null : 'hour') : undefined}
          trailing={<Toggle testID="notif-daily" value={s.reminderEnabled} onValueChange={value => { void toggleDaily(value); }} />}
        />
        {s.reminderEnabled && editing === 'hour' ? numberField('notif-hour', t('notif.hour'), s.reminderHour, s.setReminderHour) : null}

        {agent && (reminders.length || agentMessage) ? (
          <View>
            <SectionLabel>{t('notif.agentReminders', { name: agent.name })}</SectionLabel>
            {reminders.map((item, index) => reminderRow(
              `${item.id}-${index}`,
              item.label,
              [`${item.times.join(', ')} · ${days(item.days)}`, item.condition === 'no_expense' ? text('onlyNoExpense') : null].filter(Boolean).join(' · '),
              'neutral',
              () => saveReminders(profile, reminders.filter((_, i) => i !== index)),
            ))}
            {agentMessage ? reminderRow(
              'message',
              t('reminders.agentMessage'),
              `${agentMessage.times.join(', ')} · ${days(agentMessage.days)}`,
              'happy',
              () => saveAgentMessage(profile, null),
            ) : null}
            <Text style={[styles.hint, { color: palette.muted }]}>{t('notif.agentRemindersHint')}</Text>
          </View>
        ) : null}

        {!exact && (s.reminderEnabled || reminders.length > 0) ? (
          <View>
            <Text style={muted}>{t('notif.exact')}</Text>
            <Button kind="text" label={t('notif.exactAllow')} onPress={() => { void openExactAlarmSettings(); }} />
          </View>
        ) : null}

        <View style={styles.spacer} />
        {toggle('notif-recurring', t('notif.recurring'), s.notifyRecurring, s.setNotifyRecurring)}
        {toggle('notif-budget', t('notif.budget'), s.notifyBudget, s.setNotifyBudget)}
        {toggle('notif-goal', t('notif.goal'), s.notifyGoal, s.setNotifyGoal)}
        {toggle('notif-summary', t('notif.summary'), s.notifySummary, s.setNotifySummary)}
        <ControlRow
          testID="notif-inactive-row"
          title={t('notif.inactive')}
          detail={s.notifyInactive ? text('afterDays', { days: s.inactivityDays }) : undefined}
          onPress={s.notifyInactive ? () => setEditing(editing === 'days' ? null : 'days') : undefined}
          trailing={<Toggle testID="notif-inactive" value={s.notifyInactive} onValueChange={s.setNotifyInactive} />}
        />
        {s.notifyInactive && editing === 'days' ? numberField('notif-days', t('notif.inactiveAfter'), s.inactivityDays, s.setInactivityDays) : null}
      </Body>
    </SheetScaffold>
  );
}

const styles = StyleSheet.create({
  body: { gap: 2 },
  note: { fontSize: 12, lineHeight: 17 },
  hint: { fontSize: 13, lineHeight: 17 },
  spacer: { height: 8 },
  delete: { width: 44, height: 48, alignItems: 'flex-end', justifyContent: 'center' },
});
