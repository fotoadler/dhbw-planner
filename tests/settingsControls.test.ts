import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/store/preferences';
import { addCourseProfile, settingsForProfile, withCourseProfiles } from '../src/store/courseProfiles';
import { courseProfileOptions, mensaOptions, mensaValue, settingsPatch } from '../src/ui/settingsControls';
import { settingsPresentation } from '../src/ui/useNativePlannerUI';

describe('Gemeinsame Einstellungen für iOS und die Webansicht', () => {
  it('bietet auf allen Plattformen dieselben drei Schriftgrößen an', () => {
    const model = settingsPresentation(DEFAULT_SETTINGS, null);
    expect(model.textSize).toBe('standard');
    expect(model.textSizeOptions.map(option => option.value)).toEqual(['standard', 'large', 'extra-large']);
    expect(settingsPatch(DEFAULT_SETTINGS, 'textSize', 'extra-large')).toEqual({ textSize: 'extra-large' });
    expect(settingsPatch(DEFAULT_SETTINGS, 'textSize', 2)).toBeNull();
  });

  it('zeigt dieselben gespeicherten Kursprofile bei Ansicht eines zweiten Kurses', () => {
    const primary = withCourseProfiles({
      ...DEFAULT_SETTINGS,
      scheduleSource: 'dhbw-api',
      apiSelection: { site: 'RV', course: 'RV-WMKM24B', degree: 'WMKM' },
    });
    const settings = addCourseProfile(primary, {
      ...primary,
      apiSelection: { site: 'RV', course: 'RV-WMKM24A', degree: 'WMKM' },
    });
    const second = settings.courseProfiles![1];
    const displayedSettings = settingsForProfile(settings, second);
    const options = courseProfileOptions(settings);
    expect(options).toEqual([
      { id: 'primary', label: 'RV-WMKM24B', primary: true, selected: false },
      { id: second.id, label: 'RV-WMKM24A', primary: false, selected: true },
    ]);
    expect(settingsPresentation(displayedSettings, null).profiles).toEqual(options);
  });

  it('behält die automatische, manuelle und ältere Mensa-Auswahl bei', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      mensa: 'ravensburg' as const,
      apiSelection: { site: 'FN', course: 'INF2026', degree: 'Informatik' },
    };
    expect(mensaOptions(settings)).toContainEqual({ value: 'ravensburg', label: 'Ravensburg' });
    expect(mensaValue(settings)).toBe('ravensburg');
    const automatic = settingsPatch(settings, 'mensa', 'auto');
    expect(automatic).toEqual({ mensaEnabled: true, mensaAuto: true, mensa: 'FN' });
    expect(mensaValue({ ...settings, ...automatic })).toBe('auto');
    expect(settingsPatch(settings, 'mensa', 'RV')).toEqual({ mensaEnabled: true, mensaAuto: false, mensa: 'RV' });
    expect(settingsPatch(settings, 'mensa', 'off')).toEqual({ mensaEnabled: false });
    expect(settingsPatch(DEFAULT_SETTINGS, 'mensa', 'auto')).toBeNull();
  });

  it('übernimmt ein gültiges Rapla-Abonnement mit denselben Feldern', () => {
    const link = 'https://rapla.dhbw.de/rapla/internal_calendar?user=kurs&file=plan';
    expect(settingsPatch(DEFAULT_SETTINGS, 'raplaLink', ` ${link} `)).toEqual({
      raplaLink: link,
      rapla: { baseUrl: 'https://rapla.dhbw.de/rapla/calendar', user: 'kurs', file: 'plan' },
      scheduleSource: 'rapla',
      apiSelection: null,
      mensaAuto: false,
      hiddenModules: [],
    });
    expect(settingsPatch(DEFAULT_SETTINGS, 'raplaLink', 'https://rapla.dhbw.de/rapla/calendar?user=kurs')).toBeNull();
  });

  it('überträgt Uhrzeit, Schalter und Kalenderstart ohne Änderung der gespeicherten Formate', () => {
    expect(settingsPatch(DEFAULT_SETTINGS, 'morningTime', '06:45')).toEqual({ morningTime: '06:45' });
    expect(settingsPatch(DEFAULT_SETTINGS, 'morningTime', '')).toEqual({ morningTime: '07:00' });
    expect(settingsPatch(DEFAULT_SETTINGS, 'reminderMinutes', '')).toEqual({ reminderMinutes: 15 });
    expect(settingsPatch(DEFAULT_SETTINGS, 'reminderMinutes', 25)).toEqual({ reminderMinutes: 25 });
    expect(settingsPatch(DEFAULT_SETTINGS, 'liveEnabled', false)).toEqual({ liveEnabled: false });
    expect(settingsPatch(DEFAULT_SETTINGS, 'defaultCalendarView', 'day')).toEqual({ defaultCalendarView: 'day' });
    const model = settingsPresentation({ ...DEFAULT_SETTINGS, themeMode: 'dark', morningTime: '06:45' }, null);
    expect(model).toMatchObject({ theme: 'dark', morningTime: '06:45', reminderMinutes: 15, source: 'Rapla' });
  });
});
