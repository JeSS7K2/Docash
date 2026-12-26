import { MMKV } from 'react-native-mmkv';
import { Q, type Database } from '@nozbe/watermelondb';
import { validateAgentMessage, validateReminders, type AgentMessage, type Reminder } from '../assistant/reminderPlan';
import { readPersona } from '../assistant/persona';
import { translate } from '../i18n';
import { useSettings } from '../state/useSettings';
import type Transaction from '../db/models/Transaction';

const storage = new MMKV({ id: 'docash-assistant' });
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

/** Avisa cuando cambia algo que obliga a reprogramar. */
export function onRemindersChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Los recordatorios acordados con el agente, por cuenta. */
const planKey = (profile: string) => 'reminderPlan:v2:' + profile;

// Una escritura publica las dos mitades; las claves v1 se mantienen para poder volver atrás.
function savedPlan(profile: string) {
  const raw = storage.getString(planKey(profile));
  return raw === undefined ? undefined : JSON.parse(raw) as { reminders: unknown; agentMessage: unknown };
}

export function saveReminderPlan(profile: string, reminders: Reminder[], agentMessage: StoredAgentMessage | null): void {
  storage.set(planKey(profile), JSON.stringify({ reminders, agentMessage }));
  storage.set(`reminders:v1:${profile}`, JSON.stringify(reminders));
  storage.set(`agentMessage:v1:${profile}`, JSON.stringify(agentMessage));
  emit();
}

export function readReminders(profile: string): Reminder[] {
  try {
    const plan = savedPlan(profile);
    if (plan) return validateReminders(plan.reminders);
    return validateReminders(JSON.parse(storage.getString(`reminders:v1:${profile}`) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveReminders(profile: string, reminders: Reminder[]): void {
  saveReminderPlan(profile, reminders, readAgentMessage(profile));
}

export interface StoredAgentMessage {
  message: AgentMessage;
  /** La política que la persona aceptó al activarlo. */
  dataPolicyVersion: string;
}

export function readAgentMessage(profile: string): StoredAgentMessage | null {
  try {
    const plan = savedPlan(profile);
    const saved = (plan ? plan.agentMessage : JSON.parse(storage.getString(`agentMessage:v1:${profile}`) ?? 'null')) as { message?: unknown; dataPolicyVersion?: unknown } | null;
    const message = validateAgentMessage(saved?.message);
    return message && typeof saved?.dataPolicyVersion === 'string' ? { message, dataPolicyVersion: saved.dataPolicyVersion } : null;
  } catch {
    return null;
  }
}

export function saveAgentMessage(profile: string, value: StoredAgentMessage | null): void {
  saveReminderPlan(profile, readReminders(profile), value);
}

/** Si el servidor tiene un mensaje que habrá que borrar. */
export const wasAgentMessageUploaded = (profile: string): boolean => storage.getString(`agentUploaded:v1:${profile}`) === 'yes';
export const markAgentMessageUploaded = (profile: string, yes: boolean): void => { storage.set(`agentUploaded:v1:${profile}`, yes ? 'yes' : ''); };

/** Lo último que respondió el servidor: sin Plus el agente deja de avisar. */
export function setPlusActive(profile: string, active: boolean): void {
  if (isPlusActive(profile) === active) return;
  storage.set(`plus:v1:${profile}`, active ? '1' : '0');
  emit();
}

export const isPlusActive = (profile: string): boolean => storage.getString(`plus:v1:${profile}`) === '1';

export const readAgentAvatar = (profile: string): string | undefined => storage.getString(`avatarPng:v1:${profile}`);

export function saveAgentAvatar(profile: string, dataUrl: string): void {
  if (readAgentAvatar(profile) === dataUrl) return;
  storage.set(`avatarPng:v1:${profile}`, dataUrl);
  emit();
}

export type ScheduledReminder = Reminder & {
  title: string;
  /** Sale a nombre del agente, con su avatar. */
  agent: boolean;
};

/** Todo lo que debe avisar ahora: lo acordado con el agente y el recordatorio básico. */
export function scheduledReminders(profile: string): ScheduledReminder[] {
  const persona = isPlusActive(profile) ? readPersona(profile) : null;
  const own = persona ? readReminders(profile).map(item => ({ ...item, title: persona.name, agent: true })) : [];
  const { reminderEnabled, reminderHour, locale } = useSettings.getState();
  // Si el agente ya avisa cuando no hay gastos, el básico sobraría.
  if (!reminderEnabled || own.some(item => item.condition === 'no_expense')) return own;
  return [...own, {
    id: 'basic',
    label: translate(locale, 'notif.daily'),
    title: persona?.name ?? 'Docash',
    agent: Boolean(persona),
    times: [`${String(reminderHour).padStart(2, '0')}:00`],
    days: [0, 1, 2, 3, 4, 5, 6],
    condition: 'no_expense',
    messages: [translate(locale, persona ? 'notif.agentNoExpense' : 'notif.noExpense')],
  }];
}

/** Fecha del gasto más reciente que no sea futuro. */
export async function lastExpenseAt(db: Database): Promise<number | null> {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const [latest] = await db.get<Transaction>('transactions')
    .query(Q.where('kind', 'expense'), Q.where('occurred_on', Q.lte(endOfToday.getTime())), Q.sortBy('occurred_on', Q.desc), Q.take(1))
    .fetch();
  return latest?.occurredOn ?? null;
}

/** "AAAA-MM-DD" en la hora del dispositivo. */
export function localDay(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
