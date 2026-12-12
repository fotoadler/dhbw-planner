import { describe, expect, it } from 'vitest';
import { appointmentEntry, eventInput, eventInstant } from '../src/feed/presentation';
import { berlinDayKey, effectiveEndMs, isAllDayEntry, isDeadlineEntry, isMidnightNotice } from '../src/lib/berlinTime';

describe('Campus-Termine im Planner', () => {
  it('konvertiert Berliner Wandzeit auch während der Sommerzeit', () => {
    const startsAt = eventInstant('2027-06-12', '17:00');
    expect(new Date(startsAt).toISOString()).toBe('2027-06-12T15:00:00.000Z');
    expect(eventInput(startsAt)).toEqual({ date: '2027-06-12', time: '17:00' });
  });
  it('lehnt eine nicht existierende Uhrzeit in der Sommerzeitumstellung ab', () => {
    expect(eventInstant('2027-03-28', '02:30')).toBeNaN();
  });
  it('erhält Datum, Beitragszuordnung und Punkttermin bei einer Anmeldung', () => {
    const startsAt = eventInstant('2027-01-12', '00:15');
    const entry = appointmentEntry({ id: 'event', title: 'StuV-Treffen', profile: 'StuV', startsAt, endsAt: null, place: '' });
    expect(berlinDayKey(entry.start)).toBe('2027-01-12');
    expect(isAllDayEntry(entry)).toBe(false);
    expect(isDeadlineEntry(entry)).toBe(false);
    expect(isMidnightNotice(entry)).toBe(false);
    expect(effectiveEndMs(entry) - startsAt).toBe(15 * 60_000);
    expect(entry).toMatchObject({ feedPostId: 'event', start: new Date(startsAt), end: new Date(startsAt), type: 'campus' });
  });
});
