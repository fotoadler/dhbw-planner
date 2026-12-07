# Freiwillige Unterstützung

Dieser optionale Bereich ist unabhängig von Kalender, Dualis, Mail und Kursdaten. Für normale Beiträge an der App muss hier nichts geändert werden. Im Browser laufen keine echten oder simulierten Käufe.

- `index.ts`: öffentliche Anbindung für `App` und `SettingsView`.
- `products.ts`: Produkt-IDs und Texte. `support_gold_*` ist der dauerhaft wiederherstellbare Erstkauf; danach werden wiederholbare `support_*`-Trinkgelder angeboten. Alle Beträge schalten dieselben Widgets und das Gold-Symbol frei.
- `purchases.ts`: Store-Abfragen, bestätigte Käufe, Wiederherstellung und Abschluss/Verbrauch. Store-Zugriffe sind serialisiert.
- `state.ts` / `useSupport.ts`: lokaler Berechtigungs-Cache, Übernahme früherer Unterstützungen, Hinweisfristen und React-Anbindung. Die erste Anzeige setzt mindestens zehn Sitzungen und 14 Tage bei Neuinstallation beziehungsweise sieben Tage bei vorhandener Einrichtung voraus. Nach „Später erinnern“ folgen mindestens 14 Tage, danach jeweils 90 Tage Ruhezeit. Nach 30 Tagen Pause gilt eine Rückkehrfrist von 24 Stunden plus einer weiteren Sitzung; manuelles Öffnen startet die Ruhezeit neu. Nur Vordergrund und tatsächlich dargestellte Hinweise zählen.
- `ui/` / `support.css`: Kaufdialog, Spinner, Danke/Konfetti und kompakte Einstellungen. `SupportBenefits` öffnet die wischbare Widget-Galerie oder den Rot/Gold-Vergleich. Die Symbolauswahl liegt ausschließlich im Pop-up.
- `previewNavigation.ts`: Android-Zurück schließt zuerst die offene Vorschau.
- `assets/`: Gold-Symbol als editierbare SVG-Quelle und PNG.
- `icon.ts`: kleine native Brücke zum Wechsel des Launcher-Symbols.
- Tests: `tests/support/`. Ausführen mit `npm test -- tests/support`.

Native Teile müssen in den Plattformprojekten liegen: `ios/App/App/SupporterIconPlugin.swift`, Androids `SupporterIconPlugin.java`, Launcher-Aliase und die jeweiligen Icon-Kataloge. Sie ändern weder Fachlogik noch Zugriff auf Kurs-/Anmeldedaten.

Store-Einrichtung, Produktarten und Testschritte: [docs/SUPPORT.md](../../docs/SUPPORT.md).

Die Widgets sind separat unter `src/widgets/` gekapselt. Dieser Bereich liefert lediglich den Unterstützerstatus; Kalenderdarstellung und Datenabrufe bleiben unabhängig.

Die Widget-Bilder unter `assets/widget-*.png` sind native Beispielansichten ohne Nutzerdaten. Bei einer Designänderung neu rendern. Lokale UI-Prüfung: `tests/previews/support.html`.

Die iOS-Galerie zeigt zuerst die beiden Sperrbildschirm-Varianten und anschließend die drei Home-Größen im selben wischbaren Karussell. Bilder und Navigation passen bei normaler Schrift in die geprüften mobilen Ansichten ohne vertikales Scrollen. Der Kaufdialog weist bereits auf „Home- & Sperrbildschirm“ hin. `widget-lock-screen-ios.png` wird mit `tests/widgets/ios/LockScreenPurchasePreview.swift` aus den produktiven SwiftUI-Views gerendert. Die Beispielvorlesungen, Zeiten und Räume stammen aus dem öffentlichen Plan RV-WMKMM25A vom 18.11.2026; die Vorschau ist auf 10:00 Uhr Berliner Zeit gesetzt.

Beide Sperrbildschirm-Varianten nutzen dieselbe bestehende Kaufberechtigung wie die Home-Widgets. Neue Nutzer bleiben ohne bestätigten Kauf gesperrt; ausstehende, abgebrochene oder widerrufene Käufe schalten keine neuen Extras frei. Frühere bestätigte Unterstützungen werden weiterhin anerkannt. Auch die native Widget-Galerie zeigt ohne Freischaltung nur den gesperrten Zustand; iOS kann die registrierten Widget-Typen trotzdem auflisten. Das Öffnen der bebilderten In-App-Vorschau ändert keinen Berechtigungsstatus und löst keinen Kauf aus.

Der Kaufdialog verwendet die goldene Variante von `SupportBenefits`. Die Animation läuft einmal und berücksichtigt „Bewegung reduzieren“. Die Widget-Bilder zeigen Beispielvorlesungen.

Für die iOS-Kaufvorschau im lokalen UI-Harness: `tests/previews/support-prompts.html?platform=ios&mode=manual`. Die Preise dort sind reine Layout-Beispiele; Browser-Käufe bleiben deaktiviert.
