/** Recordatorios: formato y reglas. Sin dependencias: lo usan la app y el Worker. */

export const MAX_REMINDERS = 6;
export const MAX_REMINDER_TIMES = 24;
export const MAX_REMINDER_MESSAGES = 5;
export const MAX_REMINDER_LABEL = 40;
export const MAX_REMINDER_TEXT = 140;
/** Minutos de demora aceptados tras el evento, como máximo medio día. */
export const MAX_REMINDER_DELAY = 12 * 60;

export interface Reminder {
  id: string;
  label: string;
  /** Horas locales "HH:MM". "Cada 3 horas" son varias horas. */
  times: string[];
  /** 0 = domingo, como `Date.getDay()`. Son los días de aviso, no los del evento. */
  days: number[];
  /** `no_expense`: solo si ese día no hay ningún gasto. */
  condition: 'always' | 'no_expense';
  /** Variantes que se van alternando. */
  messages: string[];
  /** El evento antes de desplazarlo, para corregir la demora sin sumarla dos veces. */
  event?: ReminderEvent;
}

export interface ReminderEvent {
  days: number[];
  times: string[];
  dayOffset: 0 | 1;
  delayMinutes: number;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Descarta lo inválido: se usa con lo que propone la IA y con lo guardado. */
export function validateReminders(value: unknown): Reminder[] {
  if (!Array.isArray(value)) return [];
  const result: Reminder[] = [];
  for (const item of value.slice(0, MAX_REMINDERS)) {
    if (!item || typeof item !== 'object') continue;
    const input = item as Record<string, unknown>;
    const times = Array.isArray(input.times)
      ? [...new Set(input.times.filter((time): time is string => typeof time === 'string' && TIME.test(time)))].sort().slice(0, MAX_REMINDER_TIMES)
      : [];
    const days = Array.isArray(input.days)
      ? [...new Set(input.days.filter((day): day is number => Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6))].sort()
      : [];
    const messages = Array.isArray(input.messages)
      ? input.messages.map(text => clean(text, MAX_REMINDER_TEXT)).filter(Boolean).slice(0, MAX_REMINDER_MESSAGES)
      : [];
    if (!times.length || !days.length || !messages.length) continue;
    const event = validEvent(input.event);
    result.push({
      id: `r${result.length}`,
      label: clean(input.label, MAX_REMINDER_LABEL) || times.join(', '),
      times,
      days,
      condition: input.condition === 'no_expense' ? 'no_expense' : 'always',
      messages,
      ...(event ? { event } : {}),
    });
  }
  return result;
}

function validEvent(value: unknown): ReminderEvent | null {
  if (!value || typeof value !== 'object') return null;
  const { days, times, dayOffset, delayMinutes } = value as Record<string, unknown>;
  return Array.isArray(days) && days.length > 0 && days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
    Array.isArray(times) && times.length > 0 && times.length <= MAX_REMINDER_TIMES && times.every(time => typeof time === 'string' && TIME.test(time)) &&
    (dayOffset === 0 || dayOffset === 1) && Number.isInteger(delayMinutes) && (delayMinutes as number) >= 0 && (delayMinutes as number) <= MAX_REMINDER_DELAY
    ? { days, times, dayOffset, delayMinutes: delayMinutes as number }
    : null;
}

/**
 * Días y horas de aviso a partir de los del evento: `dayOffset` días después en el
 * calendario local y `delayMinutes` minutos más tarde en hora local. El formato junta
 * todos los días con todas las horas, así que las que pasan de medianoche van en otro grupo.
 */
export function shiftedSchedule(days: number[], times: string[], dayOffset: number, delayMinutes: number): Array<{ days: number[]; times: string[] }> {
  const shifted: string[][] = [[], []];
  for (const time of times) {
    const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + delayMinutes;
    shifted[minutes >= 1440 ? 1 : 0].push(`${String(Math.floor((minutes % 1440) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
  }
  return shifted.flatMap((group, spill) => group.length
    ? [{ days: [...new Set(days.map(day => (day + dayOffset + spill) % 7))].sort(), times: group.sort() }]
    : []);
}

/** Variante del texto para un día concreto: cambia cada día. */
export const messageFor = (messages: string[], dayNumber: number): string => messages[dayNumber % messages.length];

/** Días desde la época para una fecha de calendario. */
export const dayNumberOf = (year: number, month: number, day: number): number => Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);

export interface PlannedNotification {
  id: string;
  at: number;
  reminderId: string;
  body: string;
}

/**
 * Próximos avisos en la hora local del dispositivo. `spentToday` solo quita los de
 * hoy: los días siguientes se vuelven a calcular al registrar un gasto.
 */
export function upcomingNotifications(reminders: Reminder[], now: number, spentToday: boolean, horizonDays = 14, limit = 400): PlannedNotification[] {
  const planned: PlannedNotification[] = [];
  const start = new Date(now);
  for (let offset = 0; offset < horizonDays; offset++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    const dayNumber = dayNumberOf(date.getFullYear(), date.getMonth() + 1, date.getDate());
    for (const reminder of reminders) {
      if (!reminder.days.includes(date.getDay())) continue;
      if (offset === 0 && spentToday && reminder.condition === 'no_expense') continue;
      for (const time of reminder.times) {
        const [hour, minute] = time.split(':').map(Number);
        const local = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
        // Política de horas ambiguas (igual en el servidor): la que ese día no existe por el cambio
        // de horario no avisa y la que ocurre dos veces avisa la primera. No se retrasa a otra hora.
        if (local.getHours() !== hour || local.getMinutes() !== minute || dayNumberOf(local.getFullYear(), local.getMonth() + 1, local.getDate()) !== dayNumber) continue;
        const at = local.getTime();
        if (at <= now) continue;
        planned.push({ id: `${reminder.id}-${dayNumber}-${time.replace(':', '')}`, at, reminderId: reminder.id, body: messageFor(reminder.messages, dayNumber) });
      }
    }
  }
  return planned.sort((a, b) => a.at - b.at).slice(0, limit);
}

export const MAX_AGENT_TOPIC = 200;
/** Una hora cada 5 minutos, la frecuencia del servidor: en la práctica, sin límite. */
const MAX_AGENT_TIMES = 288;

/** Mensaje que el agente escribe en el servidor a las horas acordadas. */
export interface AgentMessage {
  times: string[];
  days: number[];
  /** Lo que la persona pidió recibir. */
  topic: string;
}

export function validateAgentMessage(value: unknown): AgentMessage | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const topic = clean(input.topic, MAX_AGENT_TOPIC);
  const days = Array.isArray(input.days)
    ? [...new Set(input.days.filter((day): day is number => Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6))].sort()
    : [];
  // `time` suelto: lo que propone la IA para una sola vez al día.
  const times = [...new Set((Array.isArray(input.times) ? input.times : [input.time])
    .filter((time): time is string => typeof time === 'string' && TIME.test(time)))].sort().slice(0, MAX_AGENT_TIMES);
  return times.length && days.length && topic ? { times, days, topic } : null;
}
