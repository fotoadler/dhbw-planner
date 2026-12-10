import { berlinParts, berlinToUtc } from '../lib/berlinTime';
import { CAMPUS_NAMES, type Campus, type CampusSelection, type CalendarRegistration } from '../../functions/src/model';
import type { ScheduleEntry } from '../types';

export function initialCampus(site?: string): Campus {
  return site && Object.prototype.hasOwnProperty.call(CAMPUS_NAMES, site) ? site as Campus : 'RV';
}

export function campusLabel(campuses: CampusSelection) {
  return campuses === 'all' ? 'Alle Standorte' : campuses.map(campus => CAMPUS_NAMES[campus]).join(' · ');
}

export function normalizeProfileWebsite(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/\s|\\/u.test(trimmed)) return null;
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  try {
    const url = new URL(absolute ? trimmed : 'https://' + trimmed.replace(/^\/\//, ''));
    if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password) return null;
    if (!absolute && !url.hostname.includes('.')) return null;
    return url.href.length <= 300 ? url.href : null;
  } catch {
    return null;
  }
}

export const dateTime = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short',
});
export const shortDate = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: 'numeric', month: 'short',
});

export function eventInstant(date: string, time: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  if (![y, m, d, hh, mm].every(Number.isFinite)) return NaN;
  const value = berlinToUtc(y, m, d, hh, mm);
  const actual = berlinParts(value);
  return actual.y === y && actual.m === m && actual.d === d && actual.hh === hh && actual.mm === mm ? value.getTime() : NaN;
}

export function eventInput(value: number | undefined) {
  if (value === undefined) return { date: '', time: '' };
  const { y, m, d, hh, mm } = berlinParts(new Date(value));
  const pad = (part: number) => String(part).padStart(2, '0');
  return { date: y + '-' + pad(m) + '-' + pad(d), time: pad(hh) + ':' + pad(mm) };
}

export function appointmentEntry(appointment: CalendarRegistration): ScheduleEntry {
  return {
    title: appointment.title, type: 'campus', feedPostId: appointment.id,
    start: new Date(appointment.startsAt), end: new Date(appointment.endsAt ?? appointment.startsAt),
    lecturers: [], rooms: appointment.place ? [appointment.place] : [],
    extra: appointment.profile + ' · Angemeldet',
  };
}
