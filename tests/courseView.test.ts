import { describe, expect, it } from 'vitest';
import { courseDateLabel, timeLabel } from '../src/ui/CourseView';
import { ScheduleEntry } from '../src/types';
import { entryBadge, entryTimeParts } from '../src/ui/EntryCard';
import { mapScheduleItem } from '../src/dhbwApi/client';

function entry(start: string, end: string): ScheduleEntry {
  return { start: new Date(start), end: new Date(end), title: 'Modul', lecturers: [], rooms: [], type: 'lecture' };
}

describe('timeLabel', () => {
  it('zeigt die Zeitspanne', () => {
    expect(timeLabel(entry('2026-09-15T08:00:00Z', '2026-09-15T10:00:00Z'))).toBe('10:00–12:00');
  });

  it('zeigt bei ganztägigen Terminen keine Zeitspanne', () => {
    expect(timeLabel(entry('2026-09-15T00:00:00+02:00', '2026-09-16T00:00:00+02:00'))).toBe('Ganztägig');
  });

  it('zeigt bei Deadlines nur den Zeitpunkt', () => {
    expect(timeLabel(entry('2026-09-15T08:00:00Z', '2026-09-15T08:00:00Z'))).toBe('10:00');
  });

  it('bezeichnet eine kurze Abgabe mit Uhrzeit nicht als ganztägig', () => {
    const deadline = entry('2026-10-05T10:00:00+02:00', '2026-10-05T10:15:00+02:00');
    deadline.title = 'Abgabe Projekt';
    expect(timeLabel(deadline)).toBe('10:00');
  });

  it('zeigt ganztägiges Selbststudium aus dem Kursplan ohne Uhrzeit und Deadline-Badge', () => {
    const selfStudy = mapScheduleItem({ name: 'Selbststudium', type: 'PRESENCE', course: 'RV-QA26',
      startTime: '2026-12-13T23:00:00.000Z', endTime: '2026-12-14T22:59:00.000Z' })!;
    expect(entryTimeParts(selfStudy)).toEqual({ end: 'Ganztägig' });
    expect(timeLabel(selfStudy)).toBe('Ganztägig');
    expect(entryBadge(selfStudy)).toBeUndefined();
  });

  it('trennt Abgaben von Vorlesungen und Hinweisen mit denselben Zeiten', () => {
    const point = entry('2026-12-14T00:00:00+01:00', '2026-12-14T00:00:00+01:00');
    expect(entryBadge({ ...point, title: 'Hinweis zum Praxisblock' })).toBeUndefined();
    expect(entryBadge({ ...point, title: 'Deadline Online-Marketing', type: 'online' })).toBe('Deadline');
    const allDay = entry('2026-12-14T00:00:00+01:00', '2026-12-15T00:00:00+01:00');
    expect(entryBadge({ ...allDay, title: 'Upload Projektskizze in Moodle' })).toBe('Deadline');
    const short = entry('2026-12-14T10:00:00+01:00', '2026-12-14T10:25:00+01:00');
    expect(entryBadge({ ...short, title: 'Vorlesung Einreichung Exposé Bachelorarbeit' })).toBeUndefined();
  });

  it('übernimmt API-Abgaben ohne Dauer als Termin mit Uhrzeit', () => {
    const startTime = '2026-12-14T14:00:00Z';
    const deadline = mapScheduleItem({ name: 'Abgabe Seminararbeit', startTime, endTime: startTime })!;
    expect(entryBadge(deadline)).toBe('Deadline');
    expect(entryTimeParts(deadline)).toEqual({ start: '15:00' });
    expect(mapScheduleItem({ name: 'Vorlesung', startTime, endTime: startTime })).toBeNull();
  });

  it('behält für einen längeren Block mit Uhrzeiten eine Zeitspanne', () => {
    const timed = entry('2026-12-14T08:00:00+01:00', '2026-12-15T08:00:00+01:00');
    expect(entryTimeParts(timed)).toEqual({ start: '08:00', end: '08:00' });
    expect(entryBadge(timed)).toBeUndefined();
  });
});

describe('courseDateLabel', () => {
  it('ersetzt den Wochentag für heute, behält aber die Datumszeile', () => {
    // Die Datumszeile darf nicht wegfallen, sonst springen die Zeilenhöhen.
    const label = courseDateLabel(new Date('2026-09-15T08:00:00Z'), '2026-09-15', 2026);
    expect(label).toEqual({ weekday: 'Heute', day: '15.09.', isToday: true });
  });

  it('nennt Wochentag und Datum ohne Jahr im laufenden Jahr', () => {
    const label = courseDateLabel(new Date('2026-09-15T08:00:00Z'), '2026-08-14', 2026);
    expect(label).toEqual({ weekday: 'Di', day: '15.09.', isToday: false });
  });

  it('ergänzt das Jahr bei Terminen aus früheren Jahrgängen', () => {
    const label = courseDateLabel(new Date('2024-11-05T08:00:00Z'), '2026-08-14', 2026);
    expect(label).toEqual({ weekday: 'Di', day: '05.11.24', isToday: false });
  });

  it('rechnet den Tag in Berliner Zeit, nicht in UTC', () => {
    // 23:30 UTC ist in Berlin bereits der Folgetag.
    const label = courseDateLabel(new Date('2026-09-14T23:30:00Z'), '2026-09-15', 2026);
    expect(label.isToday).toBe(true);
  });
});
