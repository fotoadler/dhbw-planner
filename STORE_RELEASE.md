# Store-Versionen und Builds

## Aktueller Stand

Die App heißt im [App Store](https://apps.apple.com/de/app/dhbw-planner/id6791134218) und bei [Google Play](https://play.google.com/store/apps/details?id=de.dhbw.raplaplan) **DHBW Planner**. Die Bundle-ID und Android-Application-ID lauten `de.dhbw.raplaplan`.

Die Änderungen stehen im [Changelog](CHANGELOG.md). Informationen zu Käufen und Wiederherstellung stehen unter [Unterstützung](docs/SUPPORT.md).

## Veröffentlichte Builds der 1.6-Reihe

| Plattform | Version | Build | Paket |
| --- | --- | --- | --- |
| iOS | 1.6.0 | 68 | iPhone-App mit Watch-App und Zifferblatt-Komplikation |
| Android | 1.6.1 | 70 | Android App Bundle |
| Android | 1.6.2 | 76 | Android App Bundle |

Hinweise zur Watch-Einbettung und zum Abgleich stehen unter [Apple Watch](docs/WATCH_APPS.md).

## Builds für 1.6.5

| Plattform | Version | Build |
| --- | --- | --- |
| iOS | 1.6.5 | 80 |
| Android | 1.6.5 | 80 |

Die Änderungen an Dualis, Mail und Campus-Feed stehen im [Changelog](CHANGELOG.md#165).

## Builds für 1.6.4

| Plattform | Version | Build |
| --- | --- | --- |
| iOS | 1.6.4 | 79 |
| Android | 1.6.4 | 79 |

Store-Versionshinweis: Darstellungsfehler beim Schließen des Update-Hinweises und beim Öffnen des Terminmenüs behoben.

Der Hinweis in der App bündelt die Terminmarkierungen, den Mail-Tab und die Dualis-Funktionen.

## Builds für 1.6.3

| Plattform | Version | Build |
| --- | --- | --- |
| iOS | 1.6.3 | 78 |
| Android | 1.6.3 | 78 |

- Drei App-Schriftgrößen. Standard behält die bisherige Darstellung.
- Zuverlässigere Anmeldung bei Dualis nach vorübergehenden Verbindungsfehlern.
- Module und Wahlkurse lassen sich direkt beim jeweiligen Kurs bearbeiten.

## Builds für 1.6.2

| Plattform | Version | Build | Paket |
| --- | --- | --- | --- |
| iOS | 1.6.2 | 77 | Apple-Distribution-IPA mit Watch-App und Widgets |
| Android | 1.6.2 | 77 | Android App Bundle mit Play-Uploadsignatur |

Die App meldet die Installationsstatistik wie in den veröffentlichten Versionen automatisch im Hintergrund.

### Was ist neu?

- Kurswechsel und ausgeblendete Module schneller erreichbar
- Übersichtlicher Kalender mit stabilerer Monatsansicht und ausgeblendeten leeren Wochenenden
- Termine per langem Druck als Prüfung oder ausgefallen markieren
- Online-Termine farblich hervorheben
- Ravensburger Mail-Tab mit Dark Mode und Direktzugriff auf Postfach, Kalender und Kontakte
- Dualis mit optionaler Gerätesperre und zuverlässiger gespeicherten Zugangsdaten
- Alle Kursprofile auch in den Einstellungen

Für iOS kommt die native Navigation für Mein Feed und Entdecken hinzu.

## Frühere Builds

| Version | iOS-Build | Android-versionCode |
| --- | --- | --- |
| 1.5.5 | 19 | 23 |
| 1.5.4 | 18 | 22 |
| 1.5.3 | 16 | 15 |
| 1.5.2 | 15 | 14 |
| 1.5.1 | 14 | 13 |
| 1.5.0 | 13 | 11 |

Quellstand von 1.5.5 ist `5e33d4b5`. Die [Store-Aufnahmen](app-store-screenshots/) aus `63652612` verwenden Beispieldaten.

## Release vorbereiten

1. Die Produktionskonfiguration für den Campus-Feed in `.env.production.local` und die nativen Firebase-Konfigurationen bereitstellen. Die benötigten Werte sind in [Campus-Feed](docs/CAMPUS_FEED.md) dokumentiert. Danach `npm test`, `npm run build:release` und `npx cap sync` ausführen.
2. Versionsnummer in `package.json`, `package-lock.json` und beiden Plattformprojekten abgleichen. Je Store eine unbenutzte Buildnummer verwenden.
3. Änderungen und Buildnummern in `CHANGELOG.md` und dieser Datei aktualisieren. Store-Aufnahmen bei sichtbaren UI-Änderungen erneuern; nur Beispieldaten verwenden.
4. Native Funktionen auf beiden Plattformen prüfen. Für Käufe Store-Testkonten verwenden; insbesondere Erstkauf, Wiederholung, Abbruch, ausstehende Zahlung und Wiederherstellung berücksichtigen. Prüfumfang: [Android-Käufe](docs/ANDROID_IAP_QA.md), [Widgets](src/widgets/README.md).
5. Signierte Pakete erstellen und Versionsnummern sowie enthaltene Web-Assets prüfen. Signierschlüssel und Zugangsdaten gehören nicht ins Repository.
6. Christian vor jedem Store-Upload fragen, was der Update-Hinweis in der App anzeigen soll. Den konkreten In-App-Text vorlegen und seine Freigabe abwarten. Das gilt auch, wenn kein Hinweis erscheinen soll.
7. Pakete in die bestehenden Store-Einträge hochladen. Verarbeitung, Review-Einreichung und Veröffentlichung jeweils separat prüfen. Die gewünschte automatische oder manuelle Veröffentlichung pro Release einstellen.

### Android

Die bestehende Upload-Signatur weiterverwenden. `android/app/build.gradle` liest die ignorierte Datei `android/release-signing.properties`; die Vorlage liegt daneben. Einen vorhandenen Schlüssel bei Updates nicht ersetzen.

Im Verzeichnis `android/`:

```sh
JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ./gradlew bundleRelease
```

Das signierte AAB in Google Play hochladen und Buildnummer, Versionshinweise sowie Gerätekompatibilität kontrollieren. Legacy-Bundle 9 kann für ältere Geräte enthalten bleiben. Ohne Minifizierung wird keine R8-/ProGuard-Mappingdatei erzeugt.

### iOS

`ios/App/App.xcworkspace` in Xcode öffnen, Entwicklerteam und Bundle-ID prüfen und über **Product → Archive** archivieren. Anschließend über **Distribute App → App Store Connect** hochladen. Nach der Verarbeitung das Build der Version zuordnen, Exportangaben prüfen und zur App-Prüfung einreichen.

### Store-Texte und Datenschutz

Beschreibungen müssen die verfügbaren Funktionen und die optionalen In-App-Käufe korrekt benennen. Kalender, Dualis und Mail bleiben kostenlos; Widgets und Gold-Symbol sind die Extras für Unterstützer. Preise werden vom jeweiligen Store lokalisiert.

Die öffentliche Datenschutzerklärung liegt unter [docs/PRIVACY.md](docs/PRIVACY.md). Änderungen an Datenverarbeitung, Berechtigungen oder eingebundenen Diensten müssen dort und in den Store-Angaben berücksichtigt werden.
