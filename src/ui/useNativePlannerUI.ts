import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../store/preferences';
import type { NativeModulesModel } from '../features/study-options/components/NativeModuleSelection';
import { SUPPORT_COPY } from '../support/products';
import { CALENDAR_VIEW_OPTIONS, mensaOptions, mensaValue, settingsLinks, THEME_OPTIONS } from './settingsControls';

export type PlannerTab = 'calendar' | 'dualis' | 'mail' | 'feed';

type Header = {
  title: string;
  subtitle: string | null;
  back: boolean;
  today: boolean;
  share: boolean;
  showSettings: boolean;
  showFeedAccount?: boolean;
  hiddenModules?: { count: number; showing: boolean };
  profiles?: { id: string; label: string; primary: boolean; selected: boolean }[];
};
export type NativePlannerAction = {
  action: string;
  value?: string | boolean | number;
};

interface NativePlannerPlugin {
  render(options: { model: string }): Promise<void>;
  addListener(name: 'plannerAction', handler: (event: NativePlannerAction) => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<NativePlannerPlugin>('NativePlannerUI');

export function settingsPresentation(settings: AppSettings, updatedAt: Date | null) {
  return {
    course: settings.scheduleSource === 'dhbw-api' && settings.apiSelection ? settings.apiSelection.course : 'Dein Rapla-Kalender',
    source: settings.scheduleSource === 'dhbw-api' && settings.apiSelection ? 'DHBW' : 'Rapla',
    updatedAt: updatedAt?.toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }),
    raplaLink: settings.scheduleSource === 'rapla' ? settings.raplaLink : undefined,
    theme: settings.themeMode,
    themeOptions: THEME_OPTIONS,
    calendarView: settings.defaultCalendarView,
    calendarOptions: CALENDAR_VIEW_OPTIONS,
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
  header: Header | null;
  tabs: { selected: PlannerTab | null; visible: boolean; mailLabel?: string; feedEnabled?: boolean; blocked: boolean; mensaBackground: boolean; feedAccountOpen?: boolean };
  settings: (ReturnType<typeof settingsPresentation> & { raplaError: boolean; restoreBusy: boolean; restoreMessage: string; usageAvailable?: boolean }) | null;
  modules: NativeModulesModel | null;
  settingsPreviewVisible: boolean;
};

export function useNativePlannerUI(model: NativePlannerModel, onAction: (event: NativePlannerAction) => void) {
  const handleAction = useRef(onAction);
  handleAction.current = onAction;
  const [connected, setConnected] = useState(false);
  const [rendered, setRendered] = useState(false);
  const snapshot = JSON.stringify(model);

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
      if (!disposed) setRendered(true);
    }).catch(() => {
      if (!disposed) setRendered(false);
    });
    return () => { disposed = true; };
  }, [connected, snapshot]);

  return rendered;
}
