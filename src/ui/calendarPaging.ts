import { addDaysYmd, mondayOfYmd, parseYmdKey, ymdKey } from '../lib/berlinTime';
import type { CalendarView } from './backNavigation';
import { monthWeekKeys, shiftMonth } from './monthLayout';
import { isCurrentWeekendWeek, isWeekendDay } from './weekLayout';

export function adjacentPlanDay(day: string, step: 1 | -1, today: string, scheduledDays: Set<string>) {
  let next = parseYmdKey(day);
  do {
    next = addDaysYmd(next, step);
    day = ymdKey(next);
  } while (isWeekendDay(day) && !isCurrentWeekendWeek(day, today) && !scheduledDays.has(day));
  return day;
}

export function calendarPreviewWeeks(day: string, view: CalendarView) {
  if (view === 'month') return [...new Set(([0, -1, 1] as const).flatMap(step =>
    monthWeekKeys(step ? shiftMonth(day, step) : day),
  ))];
  const monday = mondayOfYmd(parseYmdKey(day));
  return [0, -7, 7].map(offset => ymdKey(addDaysYmd(monday, offset)));
}
