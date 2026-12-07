# Apple Watch

DHBW Planner liefert die Apple-Watch-App zusammen mit der iPhone-App aus.
Die Uhr zeigt die laufende oder nächste Vorlesung, die Termine des Tages und
Details zu Uhrzeit, Raum und Lehrperson. Über WidgetKit lässt sich der
Stundenplan auch auf dem Zifferblatt anzeigen.

`src/watch/model.ts` erzeugt aus dem gefilterten Stundenplan des Hauptkurses
einen Snapshot. Die iPhone-App überträgt ihn über Capacitor und
`WatchConnectivity`. Der letzte gültige Stand bleibt auf der Uhr gespeichert
und ist ohne Verbindung nutzbar. Die Uhr ermittelt laufende und folgende
Termine aus den Zeitstempeln und aktualisiert die WidgetKit-Timeline beim Empfang.
Rapla-Zugangsdaten, Tokens und Daten anderer App-Bereiche werden nicht übertragen.

## iOS-Release

- `npm run build` und `npx cap sync ios` ausführen.
- Das Scheme `App` archivieren. In `App.app/Watch/DHBWPlannerWatch.app` liegt
  die Watch-App mit `PlugIns/DHBWPlannerWatchWidget.appex`. Beide Watch-Targets
  haben `SKIP_INSTALL = YES`, damit Xcode ein iOS-App-Archiv erzeugt.
- Versions- und Buildnummer der Watch-Targets beim Release mit der iPhone-App
  abgleichen. Die App Group `group.de.dhbw.raplaplan` ist für die Watch-App und
  die Komplikation in den Signierungsprofilen erforderlich.
- Mit einem gekoppelten Gerätepaar die Installation, den Abgleich nach dem
  ersten App-Start, eine Stundenplanänderung und den letzten Stand nach einem
  Neustart der Uhr prüfen. Die Komplikation auf dem Zifferblatt mitprüfen.
