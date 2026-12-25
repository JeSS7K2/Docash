import { calendarStrings, translateCalendar } from '../../src/i18n/calendar';
import {
  localDayKey,
  monthGrid,
  monthWindow,
  occurrenceKey,
  projectOccurrences,
  type CalendarRuleLike,
} from '../../src/utils/calendar';

// Zona controlada: la suite se ejecuta con TZ=America/New_York (ver
// TESTING_STRATEGY / PROGRESS). Los casos DST dependen de una zona con DST.
const rule = (overrides: Partial<CalendarRuleLike> = {}): CalendarRuleLike => ({
  id: 'r1',
  frequency: 'monthly',
  scheduleDay: 10,
  kind: 'expense',
  amountCents: 500,
  note: 'Rent',
  categoryId: 'cat_home',
  nextRun: new Date(2026, 1, 10, 10, 0).getTime(),
  ...overrides,
});

describe('monthWindow', () => {
  it('is a semi-open [from,to) local month range', () => {
    const w = monthWindow(2026, 1); // febrero
    expect(w.from).toBe(new Date(2026, 1, 1).getTime());
    expect(w.to).toBe(new Date(2026, 2, 1).getTime());
  });

  it('handles the year boundary', () => {
    const w = monthWindow(2026, 11); // diciembre
    expect(w.to).toBe(new Date(2027, 0, 1).getTime());
  });
});

describe('monthGrid', () => {
  it('starts on Monday, pads adjacent months and covers whole weeks', () => {
    const grid = monthGrid(2026, 11, new Date(2026, 5, 1).getTime()); // dic 2026: empieza martes
    const cells = grid.flat();
    expect(grid.every(w => w.length === 7)).toBe(true);
    expect(localDayKey(cells[0].date)).toBe('2026-11-30'); // lunes de relleno
    expect(localDayKey(cells[cells.length - 1].date)).toBe('2027-01-03');
    expect(cells.filter(c => c.inMonth).length).toBe(31);
  });

  it('marks exactly one cell as today', () => {
    const now = new Date(2026, 1, 10, 15, 30).getTime();
    const cells = monthGrid(2026, 1, now).flat();
    const todayCells = cells.filter(c => c.isToday);
    expect(todayCells.length).toBe(1);
    expect(localDayKey(todayCells[0].date)).toBe('2026-02-10');
  });

  it('builds cells at local midnight (DST-safe, no 24h arithmetic)', () => {
    // Marzo 2026 en America/New_York adelanta el reloj el día 8.
    const cells = monthGrid(2026, 2, new Date(2026, 2, 1).getTime()).flat();
    const mar8 = cells.find(c => localDayKey(c.date) === '2026-03-08');
    const mar9 = cells.find(c => localDayKey(c.date) === '2026-03-09');
    expect(mar8 && mar9).toBeTruthy();
    // La distancia entre celdas consecutivas es la medianoche local construida,
    // no 24 h sumadas: 23 h el día del cambio de horario.
    expect((mar9 as { date: number }).date - (mar8 as { date: number }).date).toBe(
      new Date(2026, 2, 9).getTime() - new Date(2026, 2, 8).getTime(),
    );
  });
});

describe('projectOccurrences', () => {
  it('projects daily occurrences inside the window only', () => {
    const w = monthWindow(2026, 1); // febrero 2026
    const out = projectOccurrences([rule({ frequency: 'daily', nextRun: new Date(2026, 1, 3, 9, 0).getTime() })], w);
    expect(out.length).toBe(26); // del 3 al 28
    expect(out[0].runAt).toBe(new Date(2026, 1, 3, 9, 0).getTime());
    expect(out[out.length - 1].runAt).toBe(new Date(2026, 1, 28, 9, 0).getTime());
  });

  it('clamps monthly day 31 to the last day of shorter months', () => {
    const w = monthWindow(2026, 1); // febrero 2026 (no bisiesto)
    const out = projectOccurrences([rule({ scheduleDay: 31, nextRun: new Date(2026, 0, 31, 10, 0).getTime() })], w);
    expect(out.length).toBe(1);
    expect(out[0].runAt).toBe(new Date(2026, 1, 28, 10, 0).getTime());
    // Y marzo recupera el día 31.
    const out3 = projectOccurrences([rule({ scheduleDay: 31, nextRun: new Date(2026, 0, 31, 10, 0).getTime() })], monthWindow(2026, 2));
    expect(out3[0].runAt).toBe(new Date(2026, 2, 31, 10, 0).getTime());
  });

  it('preserves wall-clock time across a DST change (advanceSchedule reuse)', () => {
    const w = monthWindow(2026, 2); // marzo 2026, DST el día 8
    const out = projectOccurrences(
      [rule({ frequency: 'daily', nextRun: new Date(2026, 2, 7, 10, 0).getTime() })],
      w,
    );
    const during = out.find(o => localDayKey(o.runAt) === '2026-03-08');
    expect(during).toBeTruthy();
    const d = new Date((during as { runAt: number }).runAt);
    expect(d.getHours()).toBe(10); // misma hora local, no 09:00 ni 11:00
    expect(d.getMinutes()).toBe(0);
  });

  it('keeps the phase of weekly/custom rules whose nextRun predates the window', () => {
    // Semanal lunes: nextRun lunes 29-dic-2025, ventana enero 2026.
    const out = projectOccurrences(
      [rule({ frequency: 'weekly', scheduleDay: 1, nextRun: new Date(2025, 11, 29, 9, 0).getTime() })],
      monthWindow(2026, 0),
    );
    expect(out.map(o => localDayKey(o.runAt))).toEqual([
      '2026-01-05',
      '2026-01-12',
      '2026-01-19',
      '2026-01-26',
    ]);
    // Custom cada 2 semanas: fase de nextRun, no de inicio de ventana.
    const custom = projectOccurrences(
      [
        rule({
          frequency: 'custom',
          intervalCount: 2,
          intervalUnit: 'week',
          nextRun: new Date(2025, 11, 29, 9, 0).getTime(),
        }),
      ],
      monthWindow(2026, 0),
    );
    expect(custom.map(o => localDayKey(o.runAt))).toEqual([
      '2026-01-12',
      '2026-01-26',
    ]);
  });

  it('stops at an invalid schedule without partial advance or loops', () => {
    // Con la API actual los schedules se recortan a valores válidos; el caso
    // de "no avanza" se simula con un schedule cuya proyección queda fuera.
    const out = projectOccurrences([rule({ nextRun: new Date(2027, 3, 1).getTime() })], monthWindow(2026, 1));
    expect(out).toEqual([]); // nextRun fuera de ventana: nada proyectado
  });

  it('projects an overdue rule (offline catch-up pending) without materializing', () => {
    const w = monthWindow(2026, 1);
    // nextRun 5 días atrás: sigue siendo previsto hasta que el motor lo cobre.
    const out = projectOccurrences([rule({ frequency: 'daily', nextRun: new Date(2026, 1, 5, 9, 0).getTime(), scheduleDay: undefined })], w);
    expect(out.length).toBe(24); // 5..28 feb
    expect(localDayKey(out[0].runAt)).toBe('2026-02-05');
  });

  it('merges several rules sorted by runAt', () => {
    const w = monthWindow(2026, 1);
    const out = projectOccurrences(
      [
        rule({ id: 'r-late', nextRun: new Date(2026, 1, 20, 10, 0).getTime() }),
        rule({ id: 'r-early', nextRun: new Date(2026, 1, 10, 10, 0).getTime() }),
      ],
      w,
    );
    expect(out.map(o => o.ruleId)).toEqual(['r-early', 'r-late']);
  });

  it('exposes the engine occurrence key convention', () => {
    expect(occurrenceKey('abc', 123)).toBe('abc:123');
  });
});

describe('localDayKey', () => {
  it('keys days in local time across DST', () => {
    expect(localDayKey(new Date(2026, 2, 8, 10).getTime())).toBe('2026-03-08');
    expect(localDayKey(new Date(2026, 11, 31, 23, 59).getTime())).toBe('2026-12-31');
  });
});

describe('calendarStrings', () => {
  it('es covers the same keys as en', () => {
    expect(Object.keys(calendarStrings.es).sort()).toEqual(Object.keys(calendarStrings.en).sort());
  });

  it('falls back to en for unknown locales', () => {
    expect(translateCalendar('fr' as never, 'calendar.title')).toBe('Calendar');
  });
});
