import { describe, expect, it } from 'vitest';
import { calendarEventWithMark, eventMarkKey } from '../src/schedule/eventMarks';
import type { ScheduleEntry } from '../src/types';

const entry: ScheduleEntry = {
  title: 'Programmentwurf',
  start: new Date('2026-12-09T12:00:00Z'),
  end: new Date('2026-12-09T13:30:00Z'),
  course: 'FN-TEST',
  lecturers: [],
  rooms: [],
  type: 'lecture',
};

describe('persönliche Terminmarkierungen', () => {
  it('unterscheidet Vorkommen und Kursprofile', () => {
    const marks = { [eventMarkKey(entry, 'first')]: 'exam' as const };
    const next = { ...entry, start: new Date('2026-12-16T12:00:00Z') };

    expect(calendarEventWithMark(entry, marks, 'first').type).toBe('exam');
    expect(calendarEventWithMark(next, marks, 'first')).toBe(next);
    expect(calendarEventWithMark(entry, marks, 'second')).toBe(entry);
    expect(calendarEventWithMark(entry, {}, 'first')).toBe(entry);
  });

  it.each(['entfallen', 'ENTFÄLLT', 'Entfaellt', 'ausgefallen'])('zeigt den Hinweis %s als Ausfall', status => {
    const cancelled = { ...entry, extra: status };
    expect(calendarEventWithMark(cancelled, undefined, 'first').type).toBe('cancelled');
  });

  it('wendet eine manuelle Online-Markierung an und stellt beim Zurücksetzen den Originaltyp wieder her', () => {
    const marks = { [eventMarkKey(entry, 'first')]: 'online' as const };

    expect(calendarEventWithMark(entry, marks, 'first').type).toBe('online');
    expect(calendarEventWithMark(entry, {}, 'first')).toBe(entry);
  });

  it('merkt einen Online-Termin als ausgefallen und lässt Feiertage unverändert', () => {
    const online = { ...entry, type: 'online' as const };
    const marks = { [eventMarkKey(online, 'first')]: 'cancelled' as const };
    const holiday = { ...online, type: 'holiday' as const };

    expect(calendarEventWithMark(online, marks, 'first').type).toBe('cancelled');
    expect(calendarEventWithMark(holiday, marks, 'first')).toBe(holiday);
  });
});
