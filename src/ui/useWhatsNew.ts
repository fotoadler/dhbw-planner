import { useEffect, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

const notes: Readonly<Record<string, readonly string[]>> = {
  '1.6.3': [
    'Wähle in den Einstellungen zwischen Standard, Groß und Sehr groß.',
    'Dualis versucht eine gespeicherte Anmeldung nach vorübergehenden Verbindungsfehlern erneut.',
    'Module und Wahlkurse lassen sich beim jeweiligen Kurs bearbeiten.',
  ],
  '1.6.2': [
    'Dualis kann eine gespeicherte Anmeldung nach vorübergehenden Fehlern erneut versuchen.',
    'Kursprofile lassen sich in den Einstellungen verwalten.',
    'Termine haben ein gemeinsames Aktionsmenü. Leere Wochenendtage brauchen weniger Platz.',
  ],
};

export function useWhatsNew(configured: boolean | undefined, visible: boolean) {
  const [update, setUpdate] = useState<{ key: string; version: string; changes: readonly string[] }>();
  const [initialConfiguration, setInitialConfiguration] = useState<boolean>();
  useEffect(() => {
    if (configured !== undefined) setInitialConfiguration(initial => initial ?? configured);
  }, [configured]);

  useEffect(() => {
    if (initialConfiguration === undefined || !Capacitor.isNativePlatform()) return;
    let current = true;
    const load = async () => {
      const { version } = await NativeApp.getInfo();
      const changes = notes[version];
      if (!changes || !current) return;
      const key = `planner.whatsNew.${version}`;
      const { value } = await Preferences.get({ key });
      if (!current || value) return;
      if (initialConfiguration) setUpdate({ key, version, changes });
      else await Preferences.set({ key, value: 'seen' });
    };
    void load().catch(() => {});
    return () => { current = false; };
  }, [initialConfiguration]);

  useEffect(() => {
    if (visible && update) void Preferences.set({ key: update.key, value: 'seen' }).catch(() => {});
  }, [update, visible]);

  return { update: visible ? update : undefined, dismiss: () => setUpdate(undefined) };
}
