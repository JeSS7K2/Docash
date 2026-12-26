import React, { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, TextInput } from 'react-native';
import { Box, Text } from '@gluestack-ui/themed';
import { useTranslation } from '../../i18n';
import { useCloudText } from '../../i18n/cloud';
import { useSettings } from '../../state/useSettings';
import { usePalette, useThemedStyles } from '../../theme';
import SheetScaffold from './SheetScaffold';
import { makeSheetUi } from './sheetUi.styles';
import Toggle from './Toggle';
import ReminderList from './ReminderList';
import { useCloud } from '../../cloud/useCloud';
import { readPersona } from '../../assistant/persona';
import { isPlusActive, onRemindersChanged, readAgentMessage, readReminders, saveAgentMessage, saveReminders } from '../../notifications/agentReminders';
import { exactAlarmsAllowed, openExactAlarmSettings, requestReminderPermission } from '../../notifications/reminderSync';

interface NotificationsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  presentation?: 'sheet' | 'page';
}

export default function NotificationsSheet({ isOpen, onClose, presentation = 'sheet' }: NotificationsSheetProps) {
  const ui = useThemedStyles(makeSheetUi);
  const palette = usePalette();
  const { t } = useTranslation();
  const cloudText = useCloudText();
  const s = useSettings();
  const profile = useCloud(state => state.email) ?? 'local';
  const [reminders, setReminders] = useState(() => readReminders(profile));
  const [agentMessage, setAgentMessage] = useState(() => readAgentMessage(profile)?.message ?? null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const read = () => { setReminders(readReminders(profile)); setAgentMessage(readAgentMessage(profile)?.message ?? null); };
    read();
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

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={onClose}
      title={t('notif.title')}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      presentation={presentation}>
      <Box style={ui.body}>
        {Platform.OS === 'web' ? <Text style={ui.toggleLabel}>{cloudText('cloud.webNotifications')}</Text> : null}
        {Platform.OS === 'web' ? <Text style={ui.toggleLabel}>{t('notif.webPush')}</Text> : null}
        {blocked ? <Text accessibilityRole="alert" style={{ color: palette.expense }}>{t('notif.blocked')}</Text> : null}
        <Box style={ui.toggleRow}>
          <Text style={ui.toggleLabel}>{t('notif.daily')}</Text>
          <Toggle value={s.reminderEnabled} onValueChange={value => { void toggleDaily(value); }} />
        </Box>
        {s.reminderEnabled ? (
          <>
            <Text style={ui.section}>{t('notif.hour')}</Text>
            <TextInput
              style={ui.input}
              keyboardType="number-pad"
              value={String(s.reminderHour)}
              onChangeText={value => {
                const parsed = parseInt(value, 10);
                if (Number.isFinite(parsed)) {
                  s.setReminderHour(parsed);
                }
              }}
              placeholderTextColor={palette.muted}
            />
          </>
        ) : null}

        {agent && (reminders.length || agentMessage) ? <Box>
          <Text style={ui.section}>{t('notif.agentReminders', { name: agent.name })}</Text>
          <ReminderList reminders={reminders} onDelete={index => saveReminders(profile, reminders.filter((_, i) => i !== index))}
            agentMessage={agentMessage} onDeleteMessage={() => saveAgentMessage(profile, null)} />
          <Text style={{ color: palette.muted }}>{t('notif.agentRemindersHint')}</Text>
        </Box> : null}

        {!exact && (s.reminderEnabled || reminders.length > 0) ? <Box>
          <Text style={{ color: palette.muted }}>{t('notif.exact')}</Text>
          <Pressable accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }} onPress={() => { void openExactAlarmSettings(); }}>
            <Text style={{ color: palette.primary, fontWeight: '700' }}>{t('notif.exactAllow')}</Text>
          </Pressable>
        </Box> : null}

        <Box style={ui.toggleRow}>
          <Text style={ui.toggleLabel}>{t('notif.recurring')}</Text>
          <Toggle value={s.notifyRecurring} onValueChange={s.setNotifyRecurring} />
        </Box>

        <Box style={ui.toggleRow}>
          <Text style={ui.toggleLabel}>{t('notif.budget')}</Text>
          <Toggle value={s.notifyBudget} onValueChange={s.setNotifyBudget} />
        </Box>

        <Box style={ui.toggleRow}>
          <Text style={ui.toggleLabel}>{t('notif.goal')}</Text>
          <Toggle value={s.notifyGoal} onValueChange={s.setNotifyGoal} />
        </Box>

        <Box style={ui.toggleRow}>
          <Text style={ui.toggleLabel}>{t('notif.summary')}</Text>
          <Toggle value={s.notifySummary} onValueChange={s.setNotifySummary} />
        </Box>

        <Box style={ui.toggleRow}>
          <Text style={ui.toggleLabel}>{t('notif.inactive')}</Text>
          <Toggle value={s.notifyInactive} onValueChange={s.setNotifyInactive} />
        </Box>
        {s.notifyInactive ? (
          <>
            <Text style={ui.section}>{t('notif.inactiveAfter')}</Text>
            <TextInput
              style={ui.input}
              keyboardType="number-pad"
              value={String(s.inactivityDays)}
              onChangeText={value => {
                const parsed = parseInt(value, 10);
                if (Number.isFinite(parsed)) {
                  s.setInactivityDays(parsed);
                }
              }}
              placeholderTextColor={palette.muted}
            />
          </>
        ) : null}
      </Box>
    </SheetScaffold>
  );
}
