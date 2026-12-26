// Calendario puro (sin dependencias de DB ni UI). Zona horaria local.
// Rangos semiabiertos [from,to) y medianoche local, igual que el resto del dominio.
import { advanceSchedule, type Schedule } from './schedule';

export interface CalendarWindow {
  from: number;
  to: number;
}

/** Ventana [from,to) del mes en zona local (DST-safe: fechas construidas, no suma de 24 h). */
export function monthWindow(year: number, month: number): CalendarWindow {
  return {
    from: new Date(year, month, 1).getTime(),
    to: new Date(year, month + 1, 1).getTime(),
  };
}

export interface CalendarCell {
  /** Medianoche local del día (ms). */
  date: number;
  inMonth: boolean;
  isToday: boolean;
}

/** Cuadrícula mensual: semanas lunes-inicio (ISO), con relleno del mes adyacente. */
export function monthGrid(year: number, month: number, nowMs: number): CalendarCell[][] {
  const todayKey = localDayKey(nowMs);
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7; // 0 = lunes
  const total = first.getDate() - 1 + lead + daysInMonth(year, month);
  const rows = Math.ceil(total / 7);
  const grid: CalendarCell[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const week: CalendarCell[] = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(year, month, 1 - lead + r * 7 + i); // DST-safe
      const key = localDayKey(d.getTime());
      week.push({ date: d.getTime(), inMonth: d.getMonth() === month, isToday: key === todayKey });
    }
    grid.push(week);
  }
  return grid;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** Clave local del día "YYYY-MM-DD" (agrupación e "hoy"). */
export function localDayKey(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Datos mínimos de una regla activa para proyectar su agenda. */
export interface CalendarRuleLike {
  id: string;
  frequency: Schedule['frequency'];
  scheduleDay?: number;
  intervalCount?: number;
  intervalUnit?: Schedule['unit'];
  kind: 'expense' | 'income';
  amountCents: number;
  note: string;
  categoryId: string;
  nextRun: number;
}

/** Ocurrencia prevista (NO materializada): derivada, nunca persistida. */
export interface CalendarOccurrence {
  ruleId: string;
  /** Instante programado (ms local), idéntico al que materializaría el motor. */
  runAt: number;
  kind: 'expense' | 'income';
  amountCents: number;
  note: string;
  categoryId: string;
}

/** Misma convención que el motor: `${ruleId}:${runAt}`. */
export function occurrenceKey(ruleId: string, runAt: number): string {
  return `${ruleId}:${runAt}`;
}

function scheduleOf(rule: CalendarRuleLike): Schedule {
  return {
    frequency: rule.frequency,
    day: rule.scheduleDay,
    count: rule.intervalCount ?? 1,
    unit: rule.intervalUnit ?? 'day',
  };
}

/**
 * Proyecta las ocurrencias de reglas activas dentro de [window.from, window.to),
 * reutilizando `advanceSchedule` (mismo cálculo que materializará el motor).
 * Empieza en `nextRun` (aunque sea anterior a la ventana) para no alterar la
 * fase de reglas custom/weekly; las ocurrencias previas a la ventana se saltan.
 * No materializa nada: las ocurrencias ya cobradas se deduplican por
 * occurrence_key en la capa de datos. Un schedule que deje de avanzar se
 * descarta (regla inválida aislada, como en el motor).
 */
export function projectOccurrences(
  rules: CalendarRuleLike[],
  window: CalendarWindow,
): CalendarOccurrence[] {
  const out: CalendarOccurrence[] = [];
  for (const rule of rules) {
    const schedule = scheduleOf(rule);
    let runAt = rule.nextRun;
    while (runAt < window.to) {
      if (runAt >= window.from) {
        out.push({
          ruleId: rule.id,
          runAt,
          kind: rule.kind,
          amountCents: rule.amountCents,
          note: rule.note,
          categoryId: rule.categoryId,
        });
      }
      const next = advanceSchedule(schedule, runAt);
      if (!Number.isSafeInteger(next) || next <= runAt) {
        break; // regla inválida: no bucle, no avance parcial
      }
      runAt = next;
    }
  }
  return out.sort((a, b) => a.runAt - b.runAt);
}

/** Semanas completas (lunes-inicio) a partir de la semana de `nowMs`. */
export function weeksFrom(nowMs: number, weeks: number): CalendarCell[][] {
  const now = new Date(nowMs);
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  const todayKey = localDayKey(nowMs);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (__, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), monday + w * 7 + i); // DST-safe
      return {
        date: d.getTime(),
        inMonth: d.getMonth() === now.getMonth(),
        isToday: localDayKey(d.getTime()) === todayKey,
      };
    }),
  );
}

/** "Domingo 27"; con el mes si no es el actual: "Sábado 2 ene". */
export function dayLabel(ms: number, locale: string, nowMs: number): string {
  const date = new Date(ms);
  const now = new Date(nowMs);
  const weekday = date.toLocaleDateString(locale, { weekday: 'long' });
  const sameMonth = date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  const month = sameMonth ? '' : ` ${date.toLocaleDateString(locale, { month: 'short' })}`;
  return `${weekday.charAt(0).toLocaleUpperCase()}${weekday.slice(1)} ${date.getDate()}${month}`;
}
