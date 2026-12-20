import type { ScheduleEntry } from '../types';

export type EventMark = 'exam' | 'online' | 'cancelled';
export type EventMarks = Record<string, EventMark>;

export function eventMarkKey(entry: ScheduleEntry, profileId: string) {
  return JSON.stringify([profileId, entry.course ?? '', entry.start.getTime(), entry.title]);
}

export function canMarkCalendarEvent(entry: ScheduleEntry) {
  return entry.type !== 'holiday' && entry.type !== 'campus';
}

export function calendarEventWithMark(entry: ScheduleEntry, marks: EventMarks | undefined, profileId: string): ScheduleEntry {
  if (!canMarkCalendarEvent(entry)) return entry;
  const mark = marks?.[eventMarkKey(entry, profileId)];
  const cancellation = /(?:^|[^\p{L}])(?:entfällt|entfaellt|entfallen|ausgefallen)(?!\p{L})/iu;
  const type = mark ?? (cancellation.test(`${entry.title} ${entry.extra ?? ''}`) ? 'cancelled' : entry.type);
  return type === entry.type ? entry : { ...entry, type };
}
