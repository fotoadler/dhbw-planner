import { useEffect, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

type UpdateNote = { title?: string; changes: readonly string[] };

const notes: Readonly<Record<string, UpdateNote>> = {
  '1.6.5': {
    title: 'Neues im Planner',
    changes: [
      'Dualis zeigt gespeicherte Noten sofort an und aktualisiert sie im Hintergrund. Tippe auf ein Modul, um verfügbare Teilnoten zu sehen.',
      'Externe Links aus E-Mails öffnen sich im Standardbrowser.',
      'Im Feed kannst du jetzt auch Kanäle anderer Standorte entdecken und abonnieren.',
    ],
  },
  '1.6.4': {
    title: 'Neues im Planner',
    changes: [
      'Termine lange drücken, um sie als Prüfung, Onlinetermin oder ausgefallen zu markieren.',
      'Uni-Mail in Ravensburg und Friedrichshafen mit Dark Mode und Direktzugriff auf Postfach, Kalender und Kontakte.',
      'Dualis mit der Gerätesperre schützen, etwa per Face ID oder Fingerabdruck.',
      'Neuer Dokumente-Tab in Dualis.',
    ],
  },
  '1.6.3': {
    changes: [
      'Wähle in den Einstellungen zwischen Standard, Groß und Sehr groß.',
      'Dualis versucht eine gespeicherte Anmeldung nach vorübergehenden Verbindungsfehlern erneut.',
      'Module und Wahlkurse lassen sich beim jeweiligen Kurs bearbeiten.',
    ],
  },
  '1.6.2': {
    changes: [
      'Dualis kann eine gespeicherte Anmeldung nach vorübergehenden Fehlern erneut versuchen.',
      'Kursprofile lassen sich in den Einstellungen verwalten.',
      'Termine haben ein gemeinsames Aktionsmenü. Leere Wochenendtage brauchen weniger Platz.',
    ],
  },
};

export function useWhatsNew(configured: boolean | undefined, visible: boolean) {
  const [update, setUpdate] = useState<{ key: string; title: string; changes: readonly string[] }>();
  const [initialConfiguration, setInitialConfiguration] = useState<boolean>();
  useEffect(() => {
    if (configured !== undefined) setInitialConfiguration(initial => initial ?? configured);
  }, [configured]);

  useEffect(() => {
    if (initialConfiguration === undefined || !Capacitor.isNativePlatform()) return;
    let current = true;
    const load = async () => {
      const { version } = await NativeApp.getInfo();
      const note = notes[version];
      if (!note || !current) return;
      const key = `planner.whatsNew.${version}`;
      const { value } = await Preferences.get({ key });
      if (!current || value) return;
      if (initialConfiguration) setUpdate({ key, title: note.title ?? `Neu in ${version}`, changes: note.changes });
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
