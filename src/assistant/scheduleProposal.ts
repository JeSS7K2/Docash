/**
 * Contrato v2 de `reply.schedule`: el plan exacto que se activará a partir de lo que propone la IA.
 * Sin dependencias. Todo lo inválido o incoherente devuelve `null`: se pide aclaración y nada cambia.
 */
import {
  MAX_REMINDERS,
  MAX_REMINDER_DELAY,
  MAX_REMINDER_LABEL,
  MAX_REMINDER_MESSAGES,
  MAX_REMINDER_TEXT,
  MAX_REMINDER_TIMES,
  shiftedSchedule,
  validateAgentMessage,
  type AgentMessage,
  type Reminder,
} from './reminderPlan';

export type ScheduleResolution =
  | {kind: 'question' | 'info' | 'cancel'}
  | {kind: 'propose' | 'modify'; reminders: Reminder[]; agentMessage: AgentMessage | null};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UPDATE_FIELDS = ['label', 'days', 'times', 'condition', 'messages', 'dayOffset', 'delayMinutes'];
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isDay = (day: unknown): day is number => Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6;
const isTime = (time: unknown): time is string => typeof time === 'string' && TIME.test(time);
const isCondition = (value: unknown): value is Reminder['condition'] => value === 'always' || value === 'no_expense';
const isOffset = (value: unknown): value is 0 | 1 => value === 0 || value === 1;
const isTalk = (kind: unknown): kind is 'question' | 'info' | 'cancel' =>
  kind === 'question' || kind === 'info' || kind === 'cancel';
const isPlan = (kind: unknown): kind is 'propose' | 'modify' => kind === 'propose' || kind === 'modify';

/** Cualquier cosa inválida llega aquí: es preferible pedir aclaración a activar otra cosa. */
const fail = (): never => {
  throw new Error('invalid_schedule');
};

function items(value: unknown): Record<string, unknown>[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || !value.every(isObject)) {
    return fail();
  }
  return value;
}

const minus = (time: string, minutes: number): string => {
  const total = (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) - minutes + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * Un elemento de `add`, o de `update` completado con el recordatorio que cambia (`base`).
 * `days` y `times` son los del evento; una modificación parte del evento guardado, o de los
 * días y horas de aviso si no tenía desplazamiento.
 */
function expand(item: Record<string, unknown>, base: Reminder | null): Array<Omit<Reminder, 'id'>> {
  if (
    Object.keys(item).some(key => !(base && key === 'id') && !UPDATE_FIELDS.includes(key)) ||
    Object.values(item).includes(null)
  ) {
    return fail();
  }
  const event = base?.event;
  const days: unknown = item.days ?? event?.days ?? base?.days;
  const times: unknown = item.times ?? event?.times ?? base?.times;
  const messages: unknown = item.messages ?? base?.messages;
  const condition: unknown = item.condition ?? base?.condition ?? 'always';
  const dayOffset: unknown = item.dayOffset ?? event?.dayOffset ?? 0;
  const delayMinutes: unknown = item.delayMinutes ?? event?.delayMinutes ?? 0;
  if (!Array.isArray(days) || !days.length || !days.every(isDay)) {
    return fail();
  }
  if (!Array.isArray(times) || !times.length || times.length > MAX_REMINDER_TIMES || !times.every(isTime)) {
    return fail();
  }
  if (!isCondition(condition)) {
    return fail();
  }
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > MAX_REMINDER_MESSAGES ||
    !messages.every(text => typeof text === 'string')
  ) {
    return fail();
  }
  if (
    !isOffset(dayOffset) ||
    typeof delayMinutes !== 'number' ||
    !Number.isInteger(delayMinutes) ||
    delayMinutes < 0 ||
    delayMinutes > MAX_REMINDER_DELAY
  ) {
    return fail();
  }
  if (item.label !== undefined && (typeof item.label !== 'string' || item.label.trim().length > MAX_REMINDER_LABEL)) {
    return fail();
  }
  const texts = (messages as string[]).map(text => text.trim().slice(0, MAX_REMINDER_TEXT)).filter(Boolean);
  if (texts.length !== messages.length || messages.some(text => text.trim().length > MAX_REMINDER_TEXT)) {
    return fail();
  }
  // Una hora explícita no suma minutos ni días por defecto: solo los que se pidieron.
  // El título automático (las horas) se vuelve a generar: si no, seguiría diciendo la anterior.
  const kept = base && base.label !== base.times.join(', ') ? base.label : '';
  const label = item.label === undefined ? kept : item.label.trim().slice(0, MAX_REMINDER_LABEL);
  const eventDays = [...new Set(days)].sort();
  return shiftedSchedule(eventDays, [...new Set(times as string[])].sort(), dayOffset, delayMinutes).map(group => ({
    label: label || group.times.join(', '), condition, messages: texts, ...group,
    ...(dayOffset || delayMinutes
      ? {event: {days: eventDays, times: group.times.map(time => minus(time, delayMinutes)).sort(), dayOffset: dayOffset as 0 | 1, delayMinutes}}
      : {}),
  }));
}

/** Sin perder nada: si el validador descartó alguna hora o día, no vale. */
function strictAgentMessage(value: unknown): AgentMessage {
  if (!isObject(value) || !Array.isArray(value.times) || !Array.isArray(value.days)) {
    return fail();
  }
  const message = validateAgentMessage(value);
  if (
    !message ||
    typeof value.topic !== 'string' ||
    message.topic !== value.topic.trim() ||
    message.times.length !== new Set(value.times).size ||
    message.days.length !== new Set(value.days).size
  ) {
    return fail();
  }
  return message;
}

/**
 * Resuelve `reply.schedule` contra el plan activo. `revision` es la revisión de ese plan que
 * recibió la IA: una respuesta de otra revisión se descarta. Omitir `agentMessage` lo conserva
 * y `null` lo retira. Devuelve `null` si hay que pedir aclaración; aquí no se guarda nada.
 */
export function resolveSchedule(
  value: unknown,
  revision: string,
  reminders: Reminder[],
  agentMessage: AgentMessage | null,
): ScheduleResolution | null {
  try {
    if (
      !revision ||
      !isObject(value) ||
      Object.keys(value).some(
        key => !['version', 'baseRevision', 'kind', 'add', 'update', 'remove', 'agentMessage'].includes(key),
      ) ||
      value.version !== 2 ||
      typeof value.baseRevision !== 'string' ||
      value.baseRevision !== revision
    ) {
      return fail();
    }
    const adds = items(value.add),
      updates = items(value.update);
    const removes: unknown = value.remove === undefined ? [] : value.remove;
    if (!Array.isArray(removes) || !removes.every(id => typeof id === 'string')) {
      return fail();
    }
    const {kind} = value;
    if (isTalk(kind)) {
      // Preguntar, informar o cancelar no cambia nada: traer cambios sería incoherente.
      if (adds.length || updates.length || removes.length || value.agentMessage !== undefined) {
        return fail();
      }
      return {kind};
    }
    if (!isPlan(kind)) {
      return fail();
    }
    if (
      kind === 'propose' &&
      (reminders.length || (!adds.length && !value.agentMessage) || updates.length || removes.length)
    ) {
      return fail();
    }
    if (kind === 'modify' && !adds.length && !updates.length && !removes.length && value.agentMessage === undefined) {
      return fail();
    }
    const message =
      value.agentMessage === undefined
        ? agentMessage
        : value.agentMessage === null
        ? null
        : strictAgentMessage(value.agentMessage);
    const used = new Set(kind === 'modify' ? reminders.map(reminder => reminder.id) : []);
    const nextId = (): string => {
      let n = 0;
      while (used.has(`r${n}`)) {
        n++;
      }
      used.add(`r${n}`);
      return `r${n}`;
    };
    const addAll = (list: Record<string, unknown>[]): Reminder[] =>
      list.flatMap(item => expand(item, null).map(group => ({...group, id: nextId()})));
    const result: Reminder[] = [];
    if (kind === 'propose') {
      result.push(...addAll(adds));
    } else {
      const byId = new Map(reminders.map(reminder => [reminder.id, reminder]));
      const removed = new Set(removes);
      const touched = new Set<string>();
      // Solo valen cambios sobre avisos de este plan: lo demás es de otra revisión o inventado.
      for (const id of removed) {
        if (!byId.has(id)) {
          return fail();
        }
      }
      for (const item of updates) {
        const {id} = item;
        if (
          typeof id !== 'string' ||
          !byId.has(id) ||
          removed.has(id) ||
          touched.has(id) ||
          !UPDATE_FIELDS.some(field => item[field] !== undefined)
        ) {
          return fail();
        }
        touched.add(id);
      }
      const extra: Reminder[] = [];
      for (const reminder of reminders) {
        if (removed.has(reminder.id)) {
          continue;
        }
        const update = updates.find(item => item.id === reminder.id);
        if (!update) {
          result.push(reminder);
          continue;
        }
        // Si el cambio separa el aviso en varios grupos, el primero conserva su identificador.
        const [first, ...rest] = expand(update, reminder);
        result.push({...first, id: reminder.id});
        extra.push(...rest.map(group => ({...group, id: nextId()})));
      }
      result.push(...extra, ...addAll(adds));
    }
    // Ni avisos duplicados ni más de lo que cabe: se bloquea y se propone otra cosa. Los solapes
    // que el plan ya tenía no impiden cambiar lo demás.
    const slotCounts = (list: Reminder[]) => {
      const counts = new Map<string, number>();
      for (const reminder of list) {
        for (const day of reminder.days) {
          for (const time of reminder.times) {
            counts.set(`${day} ${time}`, (counts.get(`${day} ${time}`) ?? 0) + 1);
          }
        }
      }
      return counts;
    };
    const before = slotCounts(kind === 'modify' ? reminders : []);
    for (const [slot, count] of slotCounts(result)) {
      if (count > Math.max(1, before.get(slot) ?? 0)) {
        return fail();
      }
    }
    if (result.length > MAX_REMINDERS) {
      return fail();
    }
    return {kind, reminders: result, agentMessage: message};
  } catch {
    return null;
  }
}
