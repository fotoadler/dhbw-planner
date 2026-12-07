# Android-Sperrbildschirm-Widgets

Alle drei bestehenden Provider deklarieren `home_screen|keyguard` und ein
datensparsames `initialKeyguardLayout`. Meldet der Host über
`OPTION_APPWIDGET_HOST_CATEGORY` die Kategorie `WIDGET_CATEGORY_KEYGUARD`, zeigen
alle drei dieselbe rechteckige, an die verfügbare Größe angepasste Ansicht:

- aktuelle, andernfalls nächste heutige Vorlesung mit Beginn, Ende und Raum;
- keine vergangenen Vorlesungen unter der Überschrift „Jetzt“;
- eigene Zustände für freien Tag, Tagesende, fehlende Daten und Unterstützerzugang;
- keine zwischengespeicherten Vorlesungsdaten bei gesperrtem Unterstützerzugang,
  fehlendem Hauptprofil oder unbekanntem Tag;
- vollständige Textbeschreibung für TalkBack und Tageslink mit Berliner Datum
  und Profil; ohne Freischaltung führt der Link zur Unterstützung.

Die drei Home-Screen-Layouts bleiben separat erhalten. Ein Host, der keine
Sperrbildschirmkategorie übermittelt, erhält die bisherige skalierbare Ansicht.
Der initiale Sperrbildschirmzustand enthält keine Beispieldaten. Produktansichten
enthalten keine Demo-Beschriftung.

## Geräteunterstützung

Die App kann die systemseitige Widget-Oberfläche des Sperrbildschirms nicht
nachrüsten. Verfügbarkeit und Aufruf hängen vom Hersteller und der installierten
Systemsoftware ab. Es werden weder eine Overlay-Berechtigung noch eine dauerhafte
Benachrichtigung oder `showWhenLocked` verwendet. Das Öffnen der App vom
Sperrbildschirm unterliegt der normalen Systemauthentifizierung.

Offizielle Quellen:

- [Android: Widgets on lock screen FAQ](https://android-developers.googleblog.com/2025/03/widgets-on-lock-screen-faq.html?m=1)
  beschreibt die standardmäßige Kompatibilität existierender Widgets,
  geräteabhängige Auslöser und ungefähr 4 × 3 Zellen.
- [AppWidgetProviderInfo](https://developer.android.com/reference/android/appwidget/AppWidgetProviderInfo)
  dokumentiert `widgetCategory`, `initialKeyguardLayout` und `not_keyguard`.
- [AppWidgetManager](https://developer.android.com/reference/android/appwidget/AppWidgetManager#OPTION_APPWIDGET_HOST_CATEGORY)
  dokumentiert die Hostkategorie zur Auswahl des Layouts.

## Native Prüfung

`android/app/src/androidTest/java/de/dhbw/raplaplan/ScheduleKeyguardWidgetTest.java`
prüft die installierten Provider, Auswahl und Wechsel der aktuellen/nächsten
Vorlesung an exakten Zeitgrenzen, fehlende Daten, Datenschutz sowie RemoteViews
in Hell/Dunkel mit Schriftfaktoren 1, 1,3 und 2 bei 180 × 160, 240 × 180 und
360 × 220 dp. Die dabei exportierten PNGs sind native RemoteViews-Renderings,
keine Fotos einer Hersteller-Sperrbildschirmoberfläche.

```sh
export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w -e class de.dhbw.raplaplan.ScheduleKeyguardWidgetTest \
  de.dhbw.raplaplan.test/androidx.test.runner.AndroidJUnitRunner
```

Die PNGs liegen auf dem Testgerät unter
`Android/data/de.dhbw.raplaplan/files/widget-qa/android-keyguard-*.png`.

Stand 14.11.2026: Debug-App und Instrumentierungs-APK bauen erfolgreich. Die
bisherigen drei Home-Screen-Tests und drei neuen Prüfungen für Registrierung,
Zustandswechsel und Datenschutz bestanden. Der abschließende native Lauf der
beiden Layout-/Exportprüfungen bestand ebenfalls (`OK (2 tests)`): 18 Kombinationen
von Hell/Dunkel, Schriftfaktor und Größe ohne abgeschnittene Beispieltexte sowie
sechs Aufnahmen für aktuelle Vorlesung, nächste Vorlesung und freien Tag.

Die finale Prüfung lief in einem getrennten, temporären Android-16-Emulator
(API 36.1) mit frischem Datenbereich. Der bestehende Emulator blieb unverändert.
Damit ist die zuvor wegen seines blockierten PackageInstallers offene
Layoutprüfung abgeschlossen. Die Korrektur von Font-Padding und vertikaler
Zeilenaufteilung wurde mit den ursprünglichen strengen Layoutprüfungen bestätigt.

`exportsCurrentNextAndFreeWidgetScreenshots` verwendet einen zum Aufnahmezeitpunkt
passenden simulierten Stundenplan und schreibt `android-widget-capture.json` mit
Berliner Aufnahmezeit und den vollständigen Fixture-Daten. Die finalen sechs
Bilder wurden am 14.11.2026 um 07:47:18 Uhr Berliner Zeit aufgenommen; die laufende
Vorlesung reicht dort von 07:00 bis 08:30 Uhr. Produktansichten enthalten keine
Demo-Hinweise. Es handelt sich um native, separat gerenderte Produktionswidgets;
diese früheren Einzelaufnahmen zeigen keine systemseitige Sperrbildschirmoberfläche.


## Vollständige native Sperrbildschirmaufnahmen

Am 14.11.2026 wurde die produktive `ScheduleMediumWidget` zusätzlich über die
native Auswahl „Lock screen widgets“ zum tatsächlichen SystemUI-Widget-Host
hinzugefügt und mit „Done“ gespeichert. `dumpsys appwidget` bestätigt
`com.android.systemui`, Host-ID 116; SystemUI meldet `GLANCEABLE_HUB` und
`communalShowing: true`. Die Seite wird per Wischgeste vom normalen Sperrbildschirm
aufgerufen. Sie besitzt in dieser Systemversion keine eigene zentrale Uhr.

Die unbeschnittenen 1080 × 2400-PNGs zeigen laufende/nächste Vorlesung, freien Tag,
Tagesabschluss, fehlendes Profil, fehlende Tagesdaten und fehlende Unterstützer-
freischaltung. Die Fixtures wurden passend zur echten Emulatorzeit gesetzt; die
Aufnahmen entstanden zwischen 12:52:01 und 12:54:17 Uhr Berliner Zeit.
`full-screen-captures.json` enthält die jeweiligen Zeitpunkte und Fixture-Daten.
Das System hielt Änderungen während einer sichtbaren Hub-Seite zunächst zurück;
nach jedem Fixture-Wechsel wurde die Seite mit normalen Wischgesten verlassen
und erneut geöffnet und die angezeigten Inhalte visuell geprüft. Ein weiterer
Screenshot zeigt dieselbe Vorlesung nach Größenänderung über den echten nativen
vertikalen Ziehpunkt. Alle drei App-Provider erscheinen im nativen Picker;
praktisch hinzugefügt wurde der mittlere Provider.

Die Aufnahmen liegen im Arbeitsartefaktordner
`android-full-screen-lock-screen` des Chats. Es sind rohe Emulator-Screenshots
der echten SystemUI, keine Kompositionen oder eigenen Sperrbildschirm-Overlays.

**Grenze der Geräteprüfung:** Verwendet wurde das offizielle Google-APIs-Image
Android 16 / API 36.1 r04 (arm64, userdebug) in einem isolierten temporären
Telefon-Emulator. Die im Image standardmäßig deaktivierten nativen Ressourcen
für Glanceable Hub / Communal Service / Wischaufruf wurden ausschließlich für
diesen QA-Emulator aktiviert. Das ist ein praktischer Nachweis im nativen
Systemhost, aber keine Zusage für unveränderte Pixel-, Samsung- oder sonstige
Herstellergeräte. Deren Freischaltung und Oberfläche müssen separat geprüft
werden. Es wurde keine PIN gesetzt und keine Authentifizierung umgangen.


## Kompakte Android-Karte (15.11.2026)

Das Sperrbildschirmlayout verwendet jetzt drei eng gesetzte Zeilen: Status und
Uhrzeit, Vorlesung, Raum. Die sichtbare Karte besitzt 10 dp Innenabstand und
`wrap_content`; es gibt keine vertikalen Gewichte. Der vom Host vorgegebene äußere
Bereich bleibt transparent. Klick, Fokus und TalkBack-Beschreibung liegen auf
der tatsächlichen Karte.

Die vier fokussierten nativen Prüfungen der kompakten Fassung bestanden. Dabei
wurden die 18 Kombinationen aus Hell/Dunkel, Schriftfaktoren 1 / 1,3 / 2 und
180 × 160 / 240 × 180 / 360 × 220 dp geprüft, außerdem langer Titel und Raum,
Zustände, Datenschutz und die vollständige Accessibility-Beschreibung. In
normaler Schrift ist die Karte höchstens 110 dp hoch; der Zeilenabstand bleibt
höchstens 5 dp. Ein hoher Hostbereich zieht die innere Karte nicht auseinander.

Die aktuelle Produktionsansicht wurde erneut im echten SystemUI-Host 116 mit
`ScheduleMediumWidget` und Hostkategorie 2 sichtbar geprüft. Das rohe Vollbild
`android-current-tall-system-slot-full-screen.png` zeigt die kompakte Karte für
die laufende Vorlesung. Die echten Hostoptionen melden 379 × 548 dp; die innere
Karte misst 74,29 dp (195 Bildpixel bei Dichte 2,625). Die vorherige weiße Fläche
maß in der Standardgröße 699 Pixel und im vergrößerten Slot 1439 Pixel.

**Sichtbare Karte und Systemraster sind getrennte Größen:** Diese Prüfung
beweist die kompakte sichtbare Karte. Sie beweist keine Freigabe des restlichen
548-dp-Rasterplatzes. Eine neue tatsächliche Mindestgröße des SystemUI-Slots ist
noch offen: Die erneute Probe über den nativen Ziehpunkt ließ sich wegen nicht
zuverlässig wirksamer Computer-Use-Eingaben nicht abschließen. Fehlgeschlagene
Ziehversuche werden nicht als Systemlimit gewertet. Der Edit-Screenshot
`android-native-resize-probe-edit-full-screen.png` dokumentiert den unveränderten
hohen Slot und die darin kompakte Karte. Der QA-Emulator bleibt für diese
Fortsetzung erhalten.

Die kompakten Vollbilder für nächste Vorlesung und freien Tag sind ebenfalls
noch offen; dafür muss der native Hub nach jedem Fixture-Wechsel verlassen und
wieder geöffnet werden. Die älteren Vollbilder vom 14.11. gehören zur früheren,
hohen Fassung und ersetzen diese Prüfung nicht. Belege und Rohmetadaten liegen
im Chat-Artefaktordner `android-compact-lock-screen-2026-11-15`.
