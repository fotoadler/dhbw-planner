import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../store/preferences';
import type { NativeModulesModel } from '../features/study-options/components/NativeModuleSelection';
import { SUPPORT_COPY } from '../support/products';
import { CALENDAR_VIEW_OPTIONS, courseProfileOptions, mensaOptions, mensaValue, settingsLinks, TEXT_SIZE_OPTIONS, THEME_OPTIONS, type CourseProfileOption } from './settingsControls';
import type { Section } from './backNavigation';

export type PlannerTab = Section;

type Header = {
  title: string;
  subtitle: string | null;
  back: boolean;
  today: boolean;
  share: boolean;
  showSettings: boolean;
  showFeedAccount?: boolean;
  hiddenModules?: { count: number; showing: boolean };
  profiles?: CourseProfileOption[];
};
export type NativePlannerAction = {
  action: string;
  value?: string | boolean | number;
};

export type IOSSegmentSlot = 'calendar' | 'feed' | 'dualis';
type IOSSegmentLayout = {
  label: string;
  items: string[];
  selected: number;
  frame: { x: number; y: number; width: number; height: number };
  viewportWidth: number;
  moving: boolean;
};

interface NativePlannerPlugin {
  render(options: { model: string }): Promise<void>;
  addListener(name: 'plannerAction', handler: (event: NativePlannerAction) => void): Promise<PluginListenerHandle>;
  layoutSegments(options: { slot: IOSSegmentSlot; layout?: IOSSegmentLayout }): Promise<void>;
}

const plugin = registerPlugin<NativePlannerPlugin>('NativePlannerUI');

export async function layoutIOSSegments(slot: IOSSegmentSlot, layout?: IOSSegmentLayout): Promise<void> {
  await plugin.layoutSegments({ slot, layout });
}

export function settingsPresentation(settings: AppSettings, updatedAt: Date | null, profiles = courseProfileOptions(settings)) {
  return {
    profiles,
    course: settings.scheduleSource === 'dhbw-api' && settings.apiSelection ? settings.apiSelection.course : 'Dein Rapla-Kalender',
    source: settings.scheduleSource === 'dhbw-api' && settings.apiSelection ? 'DHBW' : 'Rapla',
    updatedAt: updatedAt?.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }),
    raplaLink: settings.scheduleSource === 'rapla' ? settings.raplaLink : undefined,
    theme: settings.themeMode,
    themeOptions: THEME_OPTIONS,
    textSize: settings.textSize,
    textSizeOptions: TEXT_SIZE_OPTIONS,
    calendarView: settings.defaultCalendarView,
    calendarOptions: CALENDAR_VIEW_OPTIONS,
    highlightOnlineEvents: settings.highlightOnlineEvents === true,
    mensa: mensaValue(settings),
    mensaOptions: mensaOptions(settings),
    morningEnabled: settings.morningEnabled,
    morningTime: settings.morningTime,
    liveEnabled: settings.liveEnabled,
    reminderEnabled: settings.reminderEnabled,
    reminderMinutes: settings.reminderMinutes,
    supportCopy: SUPPORT_COPY,
    links: settingsLinks,
  };
}

type NativePlannerModel = {
  theme: AppSettings['themeMode'];
  textScale: number;
  header: Header | null;
  tabs: { selected: PlannerTab | null; visible: boolean; mailLabel?: string; feedEnabled?: boolean; blocked: boolean; mensaBackground: boolean; feedAccountOpen?: boolean };
  settings: (ReturnType<typeof settingsPresentation> & { raplaError: boolean; restoreBusy: boolean; restoreMessage: string; usageAvailable?: boolean; dualisProtection?: boolean; dualisProtectionMessage: string }) | null;
  modules: (NativeModulesModel & { courseLabel?: string }) | null;
  settingsPreviewVisible: boolean;
};

export function useNativePlannerUI(model: NativePlannerModel, onAction: (event: NativePlannerAction) => void) {
  const handleAction = useRef(onAction);
  handleAction.current = onAction;
  const [connected, setConnected] = useState(false);
  const [rendered, setRendered] = useState(false);
  const snapshot = JSON.stringify(model);
  const hasHeader = model.header !== null;

  useEffect(() => {
    const platform = Capacitor.getPlatform();
    if ((platform !== 'ios' && platform !== 'android') || !Capacitor.isPluginAvailable('NativePlannerUI')) return;
    let disposed = false;
    const registration = plugin.addListener('plannerAction', (event) => handleAction.current(event));
    void registration.then(() => { if (!disposed) setConnected(true); }).catch(() => {});
    return () => {
      disposed = true;
      void registration.then((listener) => listener.remove()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    void plugin.render({ model: snapshot }).then(() => {
      // On Android the WebView supplies its own safe-area padding until the
      // native header participates in layout.
      if (!disposed && (hasHeader || Capacitor.getPlatform() !== 'android')) setRendered(true);
    }).catch(() => {
      if (!disposed) setRendered(false);
    });
    return () => { disposed = true; };
  }, [connected, hasHeader, snapshot]);

  return rendered;
}
