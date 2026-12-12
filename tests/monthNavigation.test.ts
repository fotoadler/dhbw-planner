import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { DEFAULT_SETTINGS } from '../src/store/preferences';
import { mapApiDiningResponse } from '../src/mensa/loadDining';
import { diningProfileForSite } from '../src/mensa/sites';
import { calendarPreviewWeeks } from '../src/ui/calendarPaging';
import type { NativePlannerAction } from '../src/ui/useNativePlannerUI';
import type { ScheduleModule } from '../src/schedule/modules';
import type { ScheduleEntry } from '../src/types';

const { ensureWeek, applySettings } = vi.hoisted(() => ({ ensureWeek: vi.fn(), applySettings: vi.fn() }));
const feed = vi.hoisted(() => ({
  enabled: false,
  initialized: false,
  registrations: [],
  report: vi.fn(),
}));
const scheduleState = vi.hoisted(() => ({
  entries: [] as ScheduleEntry[], allEntries: undefined as ScheduleEntry[] | undefined,
  modules: [] as ScheduleModule[],
}));
const dining = vi.hoisted(() => ({ enabled: false }));
const backHandler = vi.hoisted(() => ({ current: undefined as (() => boolean) | undefined }));
const nativePlanner = vi.hoisted(() => ({
  render: vi.fn(async (_options: { model: string }) => {}),
  addListener: vi.fn(async (_event: string, _listener: (event: NativePlannerAction) => void) => ({ remove: async () => {} })),
}));
vi.mock('@capacitor/core', async (importOriginal) => {
  const core = await importOriginal<typeof import('@capacitor/core')>();
  return {
    ...core,
    registerPlugin: (name: string, implementations?: Parameters<typeof core.registerPlugin>[1]) =>
      name === 'NativePlannerUI' ? nativePlanner : core.registerPlugin(name, implementations),
  };
});
vi.mock('../src/ui/useSchedule', () => ({ useSchedule: () => ({
  settings: { ...DEFAULT_SETTINGS, rapla: { baseUrl: 'https://example.test', user: 'test', file: 'test' }, mensaEnabled: dining.enabled },
  entries: scheduleState.entries, allEntries: scheduleState.allEntries ?? scheduleState.entries, availableModules: scheduleState.modules, updatedAt: null, refreshing: false, offline: false, isReviewDemo: false,
  loadedWeeks: [], ensureWeek, applySettings, refresh: vi.fn(),
}) }));
vi.mock('../src/ui/useMensa', () => ({ useMensa: () => {
  const profile = diningProfileForSite('FN');
  return { profile, snapshot: mapApiDiningResponse(profile, []), status: 'ready', error: null };
} }));
vi.mock('../src/feed/config', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/feed/config')>(),
  get feedEnabled() { return feed.enabled; },
}));
vi.mock('../src/feed/useCampusFeed', () => ({
  useCampusFeed: () => ({
    initialized: feed.initialized, registrations: feed.registrations, identity: { uid: 'example-viewer' },
    viewer: { follows: ['example-channel'] },
  }),
}));
vi.mock('../src/feed/useUsageReporting', () => ({ usageAvailable: true, useUsageReporting: feed.report }));
vi.mock('../src/ui/useDualis', () => ({ useDualis: () => ({
  loginState: 'logged-out', isReviewDemo: false,
  prefs: { username: '', rememberUsername: false, rememberCredentials: false },
}) }));
vi.mock('../src/ui/useBackButton', () => ({ useBackButton: (handler: () => boolean) => { backHandler.current = handler; } }));
import { App } from '../src/ui/App';

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-03-31T12:00:00Z'));
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  ensureWeek.mockReset(); applySettings.mockReset();
  feed.enabled = false;
  dining.enabled = false;
  feed.initialized = false;
  feed.report.mockClear();
  scheduleState.entries = [];
  scheduleState.allEntries = undefined;
  scheduleState.modules = [];
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); container.id = 'root'; document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(App)));
});
afterEach(() => {
  act(() => root.unmount()); container.remove();
  vi.unstubAllGlobals(); vi.useRealTimers();
});
const activeCalendar = '.swipe-viewport--calendar .swipe-pane[aria-hidden="false"]';
const activeStrip = '.weekstrip__row[data-position="0"]';
function click(selector: string) { act(() => container.querySelector<HTMLButtonElement>(selector)!.click()); }

it('behält die gewählte Mensa beim Wechsel des Kalendertags und der Ansicht', () => {
  dining.enabled = true;
  act(() => root.render(createElement(App)));
  click('[aria-label="Kalenderansicht"] button:nth-of-type(1)');
  click(`${activeCalendar} .mensa__tabs button:nth-of-type(2)`);
  const selectedFacility = () => container.querySelector(`${activeCalendar} .mensa__tabs button[aria-pressed="true"]`)?.textContent;
  expect(selectedFacility()).toBe('Zeppelin Universität');
  click(`${activeStrip} [data-strip-day="2026-04-01"]`);
  expect(selectedFacility()).toBe('Zeppelin Universität');
  click('[aria-label="Kalenderansicht"] button:nth-of-type(2)');
  click('[aria-label="Kalenderansicht"] button:nth-of-type(1)');
  expect(selectedFacility()).toBe('Zeppelin Universität');
});

it('aktiviert die Meldungen ans Nutzungsdashboard, sobald der Campus-Feed bereit ist', async () => {
  expect(feed.report).toHaveBeenLastCalledWith(false, null, 'example-viewer', ['example-channel']);
  feed.enabled = true;
  await act(async () => root.render(createElement(App)));
  expect(feed.report).toHaveBeenLastCalledWith(false, null, 'example-viewer', ['example-channel']);
  feed.initialized = true;
  await act(async () => root.render(createElement(App)));
  expect(feed.report).toHaveBeenLastCalledWith(true, null, 'example-viewer', ['example-channel']);
});

describe('Monatsnavigation in der App', () => {
  it('hält das Wochenraster bei fünf Tagen und zeigt den aktuellen Tag in der Tagesleiste', () => {
    vi.setSystemTime(new Date('2026-04-03T22:00:00Z'));
    act(() => window.dispatchEvent(new Event('focus')));
    expect(container.querySelectorAll(`${activeCalendar} .weekview__col`)).toHaveLength(5);
    expect(container.querySelector(`${activeCalendar} .weekview__dayhead.is-today`)).toBeNull();
    click('[aria-label="Kalenderansicht"] button:nth-of-type(1)');
    expect(container.querySelectorAll(`${activeStrip} .weekstrip__day`)).toHaveLength(6);
    expect(container.querySelector(`${activeStrip} .weekstrip__day.is-today`)?.textContent).toBe('Sa4');
    vi.setSystemTime(new Date('2026-04-05T22:00:00Z'));
    act(() => window.dispatchEvent(new Event('focus')));
    expect(container.querySelectorAll(`${activeStrip} .weekstrip__day`)).toHaveLength(5);
    click('[aria-label="Kalenderansicht"] button:nth-of-type(2)');
    expect(container.querySelectorAll(`${activeCalendar} .weekview__col`)).toHaveLength(5);
  });

  it('behält Wochenendtage mit ausgeblendeten Terminen in Raster und Tagesleiste', () => {
    scheduleState.allEntries = [{ title: 'Ausgeblendetes Modul', start: new Date('2026-04-04T09:00:00+02:00'), end: new Date('2026-04-04T10:00:00+02:00'), rooms: [], lecturers: [], type: 'lecture' }];
    act(() => root.render(createElement(App)));
    expect(container.querySelectorAll(`${activeCalendar} .weekview__col`)).toHaveLength(6);
    expect(container.querySelector(`${activeCalendar} .weekview__event`)).toBeNull();
    click('[aria-label="Kalenderansicht"] button:nth-of-type(1)');
    expect(container.querySelectorAll(`${activeStrip} .weekstrip__day`)).toHaveLength(6);
    expect(container.textContent).toContain('Sa4');
  });
  it('lädt die Wochen des aktuellen und der benachbarten Monate und springt über Heute zurück', async () => {
    expect(container.querySelectorAll('[aria-label="Kalenderansicht"] button')).toHaveLength(3);
    ensureWeek.mockClear();
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Kalenderansicht"] button:nth-of-type(3)')!.click());
    expect(container.querySelector('.app__day')?.textContent).toBe('März 2026');
    expect(ensureWeek.mock.calls.map(([day]) => day)).toEqual(calendarPreviewWeeks('2026-03-31', 'month'));
    ensureWeek.mockClear();
    await act(async () => container.querySelector<HTMLButtonElement>(`${activeCalendar} [aria-label="Nächster Monat"]`)!.click());
    expect(container.querySelector('.app__day')?.textContent).toBe('April 2026');
    expect(container.querySelector(`${activeCalendar} [data-day="2026-04-30"]`)?.classList.contains('is-selected')).toBe(true);
    expect(ensureWeek.mock.calls.map(([day]) => day)).toEqual(['2026-04-27', ...calendarPreviewWeeks('2026-04-30', 'month')]);
    click('.app__todaybtn');
    expect(container.querySelector('.app__day')?.textContent).toBe('März 2026');
    expect(container.querySelector('.app__todaybtn')).toBeNull();
  });

  it('öffnet für einen leeren Nachbarmonatstag zuerst das Detailfenster und dann die Tagesansicht', () => {
    click('[aria-label="Kalenderansicht"] button:nth-of-type(3)');
    click(`${activeCalendar} [data-day="2026-04-05"]`);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain('Termine des Tages');
    expect(dialog.textContent).toContain('An diesem Tag sind keine Termine.');
    expect(dialog.textContent).toContain('Sonntag, 5. April');
    expect(container.querySelector('[aria-label="Kalenderansicht"] button[aria-pressed="true"]')?.textContent).toBe('Monat');
    expect(container.querySelector('.app__day')?.textContent).toBe('März 2026');
    act(() => dialog.querySelector<HTMLButtonElement>('.weekdetails__footer button')!.click());
    expect(container.querySelector('.monthview')).toBeNull();
    expect(container.querySelector('[aria-label="Kalenderansicht"] button[aria-pressed="true"]')?.textContent).toBe('Tag');
    expect(container.querySelector('.app__day')?.textContent).toBe('Sonntag');
    expect(container.querySelector('.app__subtitle')?.textContent).toBe('5. April');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('zeigt alle Tagesereignisse chronologisch und aktualisiert nachgeladene Termine im offenen Fenster', () => {
    const entry = (time: string, title: string): ScheduleEntry => ({
      start: new Date(`2026-03-31T${time}:00+02:00`), end: new Date(`2026-03-31T${time}:00+02:00`),
      title, rooms: ['A1'], lecturers: ['Dozent Beispiel'], type: 'lecture',
    });
    scheduleState.entries = [entry('15:00', 'Nachmittag'), entry('00:00', 'Ganztägig'), entry('09:00', 'Vormittag')];
    act(() => root.render(createElement(App)));
    click('[aria-label="Kalenderansicht"] button:nth-of-type(3)');
    click(`${activeCalendar} [data-day="2026-03-31"]`);
    const titles = () => [...document.querySelectorAll('.weekdetails__entry h3')].map((element) => element.textContent);
    expect(titles()).toEqual(['Ganztägig', 'Vormittag', 'Nachmittag']);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Raum: A1');
    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain('überschneidende Termine');
    scheduleState.entries = [...scheduleState.entries, entry('07:00', 'Früher Termin')];
    act(() => root.render(createElement(App)));
    expect(titles()).toEqual(['Ganztägig', 'Früher Termin', 'Vormittag', 'Nachmittag']);
    act(() => document.querySelector<HTMLButtonElement>('.weekdetails__close')!.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[aria-label="Kalenderansicht"] button[aria-pressed="true"]')?.textContent).toBe('Monat');
  });

  it('schließt bei Zurück zuerst die Monatsdetails und behält die Monatsansicht', () => {
    click('[aria-label="Kalenderansicht"] button:nth-of-type(3)');
    click(`${activeCalendar} [data-day="2026-03-31"]`);
    act(() => { expect(backHandler.current!()).toBe(true); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector('[aria-label="Kalenderansicht"] button[aria-pressed="true"]')?.textContent).toBe('Monat');
    act(() => { expect(backHandler.current!()).toBe(true); });
    expect(container.querySelector('[aria-label="Kalenderansicht"] button[aria-pressed="true"]')?.textContent).toBe('Tag');
  });

  it('bietet die Monatsansicht als gespeicherte Standardansicht an', () => {
    click('[aria-label="Einstellungen"]');
    const select = container.querySelector<HTMLSelectElement>('[aria-label="Standardansicht auswählen"]')!;
    expect([...select.options].map((option) => option.value)).toEqual(['day', 'week', 'month']);
    act(() => { select.value = 'month'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(applySettings).toHaveBeenCalledWith(expect.objectContaining({ defaultCalendarView: 'month' }));
  });

  it('kehrt aus den Web-Einstellungen zum geöffneten Dualis-Tab zurück', () => {
    click('.tabbar button:last-child');
    expect(container.querySelector('.app__day')?.textContent).toBe('Dualis');
    click('[aria-label="Einstellungen"]');
    expect(container.querySelector('.app__day')?.textContent).toBe('Einstellungen');
    click('.app__backbtn[aria-label="Zurück"]');
    expect(container.querySelector('.app__day')?.textContent).toBe('Dualis');
    expect(container.querySelector('.tabbar .is-active')?.textContent).toBe('Dualis');
  });

  it.each(['ios', 'android'])('wechselt auf %s über die Tab-Leiste und speichert über den gemeinsamen App-Ablauf', async (platformName) => {
    const platform = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platformName);
    const available = Capacitor.isPluginAvailable;
    const plugins = vi.spyOn(Capacitor, 'isPluginAvailable').mockImplementation((name) =>
      name === 'NativePlannerUI' || available(name));
    const scrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    try {
      await act(async () => root.render(createElement(App, { key: platformName })));
      const send = nativePlanner.addListener.mock.lastCall![1];
      const snapshot = () => JSON.parse(nativePlanner.render.mock.lastCall![0].model);
      expect(container.querySelector('.tabbar')).toBeNull();
      expect(snapshot().tabs).toMatchObject({ selected: 'calendar', visible: true });
      await act(async () => send({ action: 'tab', value: 'dualis' }));
      expect(snapshot().header.title).toBe('Dualis');
      await act(async () => send({ action: 'openSettings' }));
      expect(snapshot().settings).toMatchObject({ calendarView: 'week', morningEnabled: true });
      expect(snapshot().tabs).toMatchObject({ selected: 'dualis', visible: false });
      await act(async () => send({ action: 'tab', value: 'calendar' }));
      expect(snapshot().settings).toBeTruthy();
      await act(async () => send({ action: 'morningEnabled', value: false }));
      expect(applySettings).toHaveBeenCalledWith(expect.objectContaining({ morningEnabled: false }));
      await act(async () => send({ action: 'defaultCalendarView', value: 'month' }));
      expect(applySettings).toHaveBeenCalledWith(expect.objectContaining({ defaultCalendarView: 'month' }));
      if (platformName === 'ios') {
        const fieldActions = [
          { action: 'themeMode', value: 'dark' },
          { action: 'morningTime', value: '08:25' },
          { action: 'liveEnabled', value: false },
          { action: 'reminderEnabled', value: false },
          { action: 'reminderMinutes', value: 25 },
          { action: 'mensa', value: 'RV' },
        ];
        for (const event of fieldActions) {
          await act(async () => send(event));
          expect(applySettings).toHaveBeenLastCalledWith(expect.objectContaining({ [event.action]: event.value }));
        }
        expect(applySettings).toHaveBeenLastCalledWith(expect.objectContaining({ mensaEnabled: true }));
        const raplaLink = 'https://rapla.dhbw.de/rapla/calendar?user=neuer-kurs&file=plan';
        await act(async () => send({ action: 'raplaLink', value: raplaLink }));
        expect(applySettings).toHaveBeenLastCalledWith(expect.objectContaining({ raplaLink }));
        const elective = 'WPM-A: IT-Sicherheit';
        const common = 'Mathematik';
        scheduleState.modules = [elective, common].map(label => ({ key: label, label }));
        const savedBeforeModules = applySettings.mock.calls.length;
        await act(async () => send({ action: 'modules' }));
        expect(snapshot().header.title).toBe('Module und Wahlkurse');
        expect(snapshot().settings).toBeTruthy();
        expect(container.querySelector('.settings-page')).toBeNull();
        expect(snapshot().modules.categories[0]).toMatchObject({
          title: 'Wahlmodule', selected: 1,
          rows: [{ id: elective, title: 'IT-Sicherheit', checked: true }],
        });
        await act(async () => send({ action: 'moduleSearch', value: 'kein Treffer' }));
        expect(snapshot().modules.noMatches).toBe(true);
        await act(async () => send({ action: 'moduleSearch', value: '' }));
        await act(async () => send({ action: 'moduleDeselect', value: elective }));
        expect(snapshot().modules.selectedCount).toBe(0);
        await act(async () => send({ action: 'moduleDiscard' }));
        expect(snapshot().modules.selectedCount).toBe(1);
        expect(snapshot().modules.showActions).toBe(false);
        await act(async () => send({ action: 'moduleDeselect', value: elective }));
        await act(async () => send({ action: 'moduleExclude', value: common }));
        expect(applySettings).toHaveBeenCalledTimes(savedBeforeModules);
        await act(async () => send({ action: 'moduleSave' }));
        expect(applySettings).toHaveBeenLastCalledWith(expect.objectContaining({
          hiddenModules: expect.arrayContaining([elective, common]),
        }));
        await act(async () => send({ action: 'headerBack' }));
        expect(snapshot().modules).toBeNull();
        expect(snapshot().settings).toBeTruthy();
        const settingsBeforePreview = snapshot().settings;
        for (const [action, title, closeTarget] of [
          ['supportWidgets', 'Stundenplan-Widgets', '[aria-label="Vorschau schließen"]'],
          ['supportIcon', 'Dein App-Symbol in Gold', '.dialog-btn--secondary'],
        ]) {
          await act(async () => send({ action }));
          expect(snapshot().settings).toEqual(settingsBeforePreview);
          expect(snapshot().settingsPreviewVisible).toBe(true);
          expect(snapshot().header.title).toBe('Einstellungen');
          expect(document.querySelector('.support-preview h3')?.textContent).toBe(title);
          await act(async () => document.querySelector<HTMLButtonElement>(`.support-preview ${closeTarget}`)!.click());
          expect(document.querySelector('.support-preview')).toBeNull();
          expect(container.querySelector('.support-settings')).toBeNull();
          expect(snapshot().settingsPreviewVisible).toBe(false);
          expect(snapshot().settings).toEqual(settingsBeforePreview);
        }
        await act(async () => send({ action: 'support' }));
        expect(document.querySelector('.support-dialog')).toBeTruthy();
        expect(snapshot().settings).toBeNull();
        await act(async () => { backHandler.current!(); });
        expect(document.querySelector('.support-dialog')).toBeNull();
        expect(snapshot().settings).toBeTruthy();
      } else {
        await act(async () => send({ action: 'supportDetails' }));
        const benefits = container.querySelectorAll<HTMLButtonElement>('.support-gold-benefit');
        for (const benefit of benefits) {
          await act(async () => benefit.click());
          expect(document.querySelector('.support-preview')).toBeTruthy();
          expect(snapshot().tabs.blocked).toBe(true);
          await act(async () => expect(backHandler.current!()).toBe(true));
          expect(document.querySelector('.support-preview')).toBeNull();
          expect(snapshot().tabs.blocked).toBe(false);
          expect(container.querySelector('.support-settings')).toBeTruthy();
        }
        await act(async () => send({ action: 'headerBack' }));
        expect(snapshot().settings).toBeTruthy();
      }
      await act(async () => send({ action: 'closeSettings' }));
      expect(snapshot().settings).toBeNull();
      expect(snapshot().tabs).toMatchObject({ selected: 'dualis', visible: true });
      expect(snapshot().header.title).toBe('Dualis');
      await act(async () => send({ action: 'openSettings' }));
      await act(async () => expect(backHandler.current!()).toBe(true));
      expect(snapshot().settings).toBeNull();
      expect(snapshot().tabs.selected).toBe('dualis');
      await act(async () => send({ action: 'tab', value: 'calendar' }));
      expect(snapshot().tabs.selected).toBe('calendar');
      expect(container.querySelector('[aria-label="Kalenderansicht"] button[aria-pressed="true"]')?.textContent).toBe('Monat');
    } finally {
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      plugins.mockRestore();
      platform.mockRestore();
    }
  });

  it('öffnet vom nativen Teilen-Button die Erklärung im Kalender und bietet keinen ICS-Export an', () => {
    expect(container.querySelector('[aria-label="Als Kalenderdatei teilen"]')).toBeNull();
    expect(container.querySelector('[aria-label="Stundenplan teilen"]')).toBeNull();
    const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    try {
      act(() => root.render(createElement(App)));
      const actions = [...container.querySelectorAll('.app__actions > button[aria-label]')].map(button => button.getAttribute('aria-label'));
      expect(actions.slice(-3)).toEqual(['Kursprofile', 'Stundenplan teilen', 'Einstellungen']);
      expect(container.querySelector('.course-switcher')).toBeNull();
      click('[aria-label="Stundenplan teilen"]');
      expect(container.querySelector('[role="dialog"]')?.textContent).toContain('Kalender verbinden');
      expect(container.querySelector('.settings-page')).toBeNull();
      expect(applySettings).not.toHaveBeenCalled();
      act(() => { expect(backHandler.current!()).toBe(true); });
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      expect(container.querySelector('[aria-label="Als Kalenderdatei teilen"]')).toBeNull();
    } finally { native.mockRestore(); }
  });
});
