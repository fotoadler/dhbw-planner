import { FEEDBACK_EMAIL, PRIVACY_POLICY_URL, PROJECT_REPOSITORY_URL } from '../lib/projectLinks';
import { isThemeMode } from '../lib/theme';
import { parseRaplaLink } from '../rapla/client';
import { API_MENSA_OPTIONS, mensaLabel } from '../seezeit/types';
import { isPlannerTextSize, type AppSettings, type PlannerTextSize } from '../store/preferences';

export const TEXT_SIZE_OPTIONS = [
  { value: 'standard', label: 'Standard' },
  { value: 'large', label: 'Groß' },
  { value: 'extra-large', label: 'Sehr groß' },
] as const satisfies readonly { value: PlannerTextSize; label: string }[];

export const TEXT_SIZE_SCALE: Record<PlannerTextSize, number> = { standard: 1, large: 1.15, 'extra-large': 1.3 };

export const THEME_OPTIONS = [
  { value: 'auto', label: 'Automatisch' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
] as const;

export const CALENDAR_VIEW_OPTIONS = [
  { value: 'day', label: 'Tagesansicht' },
  { value: 'week', label: 'Wochenansicht' },
  { value: 'month', label: 'Monatsansicht' },
] as const;

export function courseProfileOptions(settings: AppSettings) {
  return (settings.courseProfiles ?? []).map(profile => ({
    id: profile.id,
    label: profile.apiSelection?.course ?? profile.rapla?.file ?? 'Rapla',
    primary: profile.id === settings.primaryProfileId,
    selected: profile.id === (settings.viewedProfileId ?? settings.primaryProfileId),
  }));
}

export type CourseProfileOption = ReturnType<typeof courseProfileOptions>[number];

export function mensaOptions(settings: AppSettings) {
  return [
    { value: 'off', label: 'Aus' },
    ...(settings.apiSelection ? [{ value: 'auto', label: `Automatisch · ${mensaLabel(settings.apiSelection.site)}` }] : []),
    ...(settings.mensa === 'ravensburg' ? [{ value: 'ravensburg', label: 'Ravensburg' }] : []),
    ...(settings.mensa === 'friedrichshafen' ? [{ value: 'friedrichshafen', label: 'Friedrichshafen' }] : []),
    ...API_MENSA_OPTIONS,
  ].filter((option, index, all) => all.findIndex((item) => item.value === option.value) === index);
}

export function mensaValue(settings: AppSettings): string {
  if (!settings.mensaEnabled) return 'off';
  return settings.mensaAuto && settings.apiSelection ? 'auto' : settings.mensa;
}

export function settingsPatch(settings: AppSettings, key: string, value: unknown): Partial<AppSettings> | null {
  switch (key) {
    case 'themeMode':
      return isThemeMode(value) ? { themeMode: value } : null;
    case 'textSize':
      return isPlannerTextSize(value) ? { textSize: value } : null;
    case 'defaultCalendarView':
      return value === 'day' || value === 'week' || value === 'month' ? { defaultCalendarView: value } : null;
    case 'mensa': {
      if (value === 'off') return { mensaEnabled: false };
      if (value === 'auto' && settings.apiSelection) {
        return { mensaEnabled: true, mensaAuto: true, mensa: settings.apiSelection.site };
      }
      const choice = mensaOptions(settings).find((option) => option.value === value);
      return choice ? { mensaEnabled: true, mensaAuto: false, mensa: choice.value } : null;
    }
    case 'highlightOnlineEvents':
    case 'morningEnabled':
    case 'liveEnabled':
    case 'reminderEnabled':
      return typeof value === 'boolean' ? { [key]: value } : null;
    case 'morningTime':
      return typeof value === 'string' ? { morningTime: value || '07:00' } : null;
    case 'reminderMinutes':
      return typeof value === 'string' || typeof value === 'number' ? { reminderMinutes: Math.max(1, Number(value) || 15) } : null;
    case 'raplaLink': {
      const config = typeof value === 'string' ? parseRaplaLink(value) : null;
      return config && typeof value === 'string' ? {
        raplaLink: value.trim(), rapla: config, scheduleSource: 'rapla', apiSelection: null,
        mensaAuto: false, hiddenModules: [],
      } : null;
    }
    default:
      return null;
  }
}

export const settingsLinks = {
  feedback: `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('DHBW Planner – App-Feedback')}&body=${encodeURIComponent('Hallo Christian,\n\nmein Feedback zur DHBW Planner App:\n\n')}`,
  github: PROJECT_REPOSITORY_URL,
  privacy: PRIVACY_POLICY_URL,
  partner: 'https://dhbw.app/',
};
