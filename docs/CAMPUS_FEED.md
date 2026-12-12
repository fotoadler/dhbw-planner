# Campus-Feed

Die App stellt Feed, Profile, Veröffentlichungen, Teilnahmelisten und die Freigabeansicht bereit. Campuszuordnungen bestimmen die Auffindbarkeit unter „Entdecken“. Ein Profilabo gilt auch dann, wenn sich seine Standorte ändern. Ein Termin gehört erst nach einer erfolgreichen Anmeldung zum Planner-Kalender.

Registrierungen sind pro Firebase-Identität und Termin eindeutig. Die Kalenderdaten enthalten Veranstaltungsdetails und keine E-Mail-Adressen oder Telefonnummern der Teilnehmenden. Die Teilnehmerzahl steht öffentlich im Terminbeitrag. Kontaktdaten und Namensangaben sehen die weiterhin schreibberechtigte Person, die den Termin erstellt hat, und die zuständige Profilverwaltung. Bestätigte Termine erscheinen in Tag, Woche und Monat. Änderungen am Veranstaltungsdatum kommen beim erneuten Laden an. Archivierte Veranstaltungen verschwinden bis zur Wiederherstellung aus dem Kalender.

Antragsbegründungen sind nur für das beantragende Konto und die Freigabe einsehbar. Ein aktives, verifiziertes DHBW-Super-Admin-Konto aus dem Community-Backend kann unter **Feed-Konto → Konto → Profilanträge prüfen** entscheiden. Wenn die Mitgliedschaft MFA verlangt, muss auch die App-Sitzung mit einem zweiten Faktor bestätigt sein. Die App unterstützt dafür einen Authenticator-Code. Veröffentlichungen und Profiländerungen prüfen die Freigabe auf dem Server. Ein neu freigegebenes Profil öffnet beim ersten Login die Profileinrichtung. Mit ihrem Abschluss wird das Profil auffindbar und darf Beiträge veröffentlichen.

## App-Konfiguration

Mit `npm ci`, `npm test` und `npm run build` lässt sich der öffentliche App-Client lokal prüfen. Der Campus-Feed wird für Store-Builds über die nicht versionierte Datei `.env.production.local` und die zugehörigen nativen Firebase-Konfigurationsdateien aktiviert.

Erwartet werden `VITE_CAMPUS_FEED_ENABLED=true`, `VITE_CAMPUS_FEED_FIREBASE_API_KEY`, `VITE_CAMPUS_FEED_FIREBASE_AUTH_DOMAIN`, `VITE_CAMPUS_FEED_FIREBASE_PROJECT_ID`, `VITE_CAMPUS_FEED_FIREBASE_STORAGE_BUCKET` und `VITE_CAMPUS_FEED_FIREBASE_APP_ID`. `npm run build:release` prüft, ob die App-Konfiguration vollständig ist.
