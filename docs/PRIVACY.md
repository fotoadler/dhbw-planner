# Datenschutz

Kalender, Mensa, Dualis und Mail greifen direkt auf ihre jeweiligen Datenquellen zu. Der Campus-Feed und das Webportal verwenden ein gemeinsames Firebase-Backend von Google. Bei Fragen zum Datenschutz wenden Sie sich an [dhbwapp@fotoadler.com](mailto:dhbwapp@fotoadler.com).

## Lokal gespeicherte Daten

Die App kann lokal speichern:

- Rapla-Link und daraus abgeleitete Rapla-Konfiguration
- ausgewählter DHBW-Standort, Studiengang und Kurskennung im geführten Modus
- zuletzt geladene Stundenplantermine
- vom angemeldeten Dualis-Konto abgerufene Dokumentenliste und PDFs im geschützten App-Speicher. Beim Abmelden oder Standortwechsel fordert die App die Löschung dieses lokalen Archivs an. Wer ein PDF über die Systemfunktionen teilt oder exportiert, verwaltet die Kopie selbst.
- ETag und Metadaten des Stundenplan-Caches, damit unveränderte API-Antworten nicht vollständig neu verarbeitet werden
- zuletzt geladener Mensa-Speiseplan und die gewählte Mensa
- vom Nutzer ausgeblendete Vorlesungsmodule
- ein lokales Dozenten-Verzeichnis mit zuletzt erfolgreich erkannten Zuordnungen, damit fehlende Dozentennamen bei späteren Abrufen best effort ergänzt werden können
- Benachrichtigungseinstellungen
- optional den Dualis-Benutzernamen, wenn „Benutzername merken“ aktiviert ist
- optional die Dualis-Zugangsdaten, wenn „Angemeldet bleiben“ ausdrücklich aktiviert ist; diese liegen ausschließlich im nativen Secure Storage des Geräts

Ohne „Angemeldet bleiben“ wird das Dualis-Passwort nicht dauerhaft gespeichert. Die Mail-Zugangsdaten werden nicht von der App kopiert oder separat gespeichert; der Mail-Tab nutzt die Session-Daten der nativen WebView.

Die Speicherung von Einstellungen und Cache-Daten (nicht der Secure-Storage-Zugangsdaten oder Mail-Sitzung) erfolgt über Capacitor Preferences. Sie ist für App-Einstellungen und Cache-Daten gedacht, ersetzt aber keine zusätzliche Ende-zu-Ende-Verschlüsselung innerhalb der App.

Im Android-Manifest sind automatische App-Backups deaktiviert; dies garantiert keinen Ausschluss sämtlicher herstellerspezifischer Übertragungswege. Für normale iOS-Preferences ist kein entsprechender Ausschluss konfiguriert. Dualis-Zugangsdaten werden auf iOS in der Keychain und auf Android mit einem vom Android Keystore geschützten Schlüssel verschlüsselt abgelegt. Dualis-Access-Token, Session-URLs, die Cookie-Map des Clients sowie geladene Noten und Prüfungsdaten bleiben im Arbeitsspeicher. Die automatische Capacitor-Cookie-Integration ist deaktiviert; native Dualis-Cookies werden beim Login/Logout auf beiden Plattformen und nach jeder Antwort nur auf Android best effort bereinigt. Eine vorübergehende Cookie-Speicherung durch native Netzwerk-Stacks ist dadurch nicht ausgeschlossen. Mail-WebView-Cookies werden dagegen über den jeweiligen nativen persistenten WebView-Speicher gehalten.

## Netzwerkzugriffe

### Freiwillige Unterstützung

In der installierten iOS- und Android-App sind freiwillige Einmalkäufe über Apple beziehungsweise Google vorgesehen. Produktinformationen und Preise werden aus dem jeweiligen Store geladen; die Zahlung wird durch den Store abgewickelt. Die App erhält Kaufbestätigungen, aber keine Kreditkarten- oder Bankdaten. Es gibt keinen zusätzlichen Zahlungsdienst und kein eigenes Zahlungs-Backend.

Für einen zurückhaltenden Unterstützungshinweis speichert die App lokal den ersten Start seit Einführung der Funktion, den frühesten Hinweiszeitpunkt, Anzahl und Zeitpunkt der Nutzungssitzungen und Hinweise sowie eine gegebenenfalls früher gespeicherte Entscheidung „Nicht mehr fragen“, einen ausstehenden Kauf und den erfolgreichen Unterstützungsstatus. Diese Nutzungsdaten werden nicht an den Entwickler übertragen. Nach Neuinstallation oder Gerätewechsel können diese lokalen Entscheidungen verloren gehen. Dauerhafte Erstkäufe werden mit demselben Store-Konto wiederhergestellt; verbrauchte frühere Unterstützungen sind je nach Store-Historie nicht vollständig wiederherstellbar.

### Home-Bildschirm-Widgets

Für freigeschaltete Widgets legt die App lokal einen reduzierten Ausschnitt des Hauptkurs-Stundenplans für bis zu 14 Tage ab: Kurs-/Profilbezeichnung, Datum, Titel, Beginn, Ende, Raum, Datenstand und Freischaltungsstatus. Modulfilter werden berücksichtigt. Es werden keine Anmeldedaten, Dozentennamen oder Zahlungsdaten abgelegt. iOS teilt diese Daten nur zwischen App und eigener Widget-Erweiterung über eine App Group; Android verwendet privaten App-Speicher. Widgets laden selbst keine Daten aus dem Netz und übertragen nichts an den Entwickler. Inhalte können auf dem Home-Bildschirm sichtbar sein. Mit der Deinstallation wird der lokale Widget-Speicher entfernt.

### Bestehende Datenquellen

Die installierte App ruft Daten ohne eigenes Zwischen-Backend ab:

- `rapla.dhbw.de`: Stundenpläne über den eingegebenen Rapla-Link
- `api.dhbw.app`: öffentlicher Standort-/Kurskatalog, geführte Stundenpläne und Mensa-Daten; die Bezeichnung „DHBW-API“ ist kein Nachweis einer offiziellen DHBW-Trägerschaft oder Freigabe
- Mensa-Quellen wie `seezeit.com` und `www.stw.uni-heidelberg.de` für ergänzende Abrufe
- `dualis.dhbw.de`: Anmeldung und Abruf von Modulnoten, Prüfungsleistungen und Dokumenten
- standortabhängige Webmail-Systeme einschließlich ihrer Login- und Weiterleitungsziele innerhalb der nativen Mail-WebView; im Browser öffnet Webmail in einem eigenen Tab

Die Zielserver erhalten technisch notwendige Verbindungs- und Anfragedaten, beispielsweise IP-Adresse und angefragte Kurskennung. Dualis-Zugangsdaten werden zur Anmeldung an Dualis übertragen. Es gibt kein eigenes Backend zur Weiterleitung dieser Studien- oder Zugangsdaten. Im lokalen Entwicklungsbetrieb laufen API-Abrufe teilweise über den Vite-Entwicklungsproxy (`vite.config.ts`), einschließlich des Dualis-Logins.

Die öffentliche DHBW-API kann bei einzelnen Terminen unvollständige Daten liefern, zum Beispiel ohne Dozentenname. Die App versucht solche Angaben aus der Terminbezeichnung oder aus dem lokalen Dozenten-Verzeichnis zu ergänzen. Das Verzeichnis wird nicht an einen eigenen Server übertragen.

### Campus-Feed und Webportal

Für ein privates Konto verarbeitet Firebase Authentication die E-Mail-Adresse, die Konto-ID und die zur Anmeldung notwendigen Daten. Das Passwort wird bei der Anmeldung an Firebase übertragen. Bei Verwendung eines Passkeys speichert das Webportal die öffentliche Berechtigung und technische Angaben zum Schlüssel. Der private Schlüssel verbleibt im persönlichen Passkey-Anbieter. Auch Feed-Zugriffe ohne Registrierung nutzen eine technische, anonyme Firebase-Kennung.

Beim Bestätigen per Einmalcode erhält Alfahosting als Versanddienst die Empfängeradresse und den Inhalt der Bestätigungs-E-Mail. Der Code gilt zehn Minuten. Der DHBW Planner speichert zur Prüfung nur einen kryptografischen Prüfwert und begrenzt Versand und Fehlversuche. Die Daten der Codeprüfung und Versandbegrenzung laufen automatisch ab.

Im Feed verarbeiten wir je nach Nutzung Kanaldaten, veröffentlichte Beiträge, hochgeladene Bilder und Links, Abonnements, Likes, Mitteilungseinstellungen und Kursbezüge. Name und Inhalte freigeschalteter Kanäle sind öffentlich. Kursbeiträge sind für Feed-Nutzer mit passender Kursauswahl bestimmt. Die Kursauswahl dient der Filterung und bestätigt keine tatsächliche Kursmitgliedschaft.

Anträge auf Kanäle, Mitwirkung und Kursrechte enthalten die zur Prüfung eingegebenen Daten. Optionale Nachweise für Kanäle und Kursrechte sind ausschließlich für die Plattformprüfung bestimmt. Nach Abschluss der Prüfung stößt das Backend die Löschung des Nachweises an. Für Veranstaltungen werden der eingegebene Name und gegebenenfalls E-Mail-Adresse oder Telefonnummer gespeichert. Diese personenbezogenen Angaben können berechtigte Veranstalter einsehen. Im Beitrag ist die Anzahl der Anmeldungen sichtbar.

Blockierungen werden am persönlichen Feed-Konto gespeichert, damit sie auf mehreren Geräten gelten. Meldungen enthalten den ausgewählten Grund, eine freiwillige Beschreibung und den betroffenen Beitrag, Kanal oder das veröffentlichende Konto. Die Plattformverwaltung nutzt diese Angaben zur Bearbeitung und protokolliert ihre Entscheidungen. Vor der ersten Veröffentlichung wird die Annahme der Community-Regeln gespeichert.

Sie können Ihr Feed-Konto in der App unter Feed → Konto → Konto löschen oder [direkt im Webportal](https://dhbw-planner.web.app/konto-loeschen) zur dauerhaften Löschung anmelden. Die Anmeldung wird zur Bestätigung des Eigentums am Konto benötigt. Die Löschung umfasst das private Profil, die Anträge, Abonnements, eigenen Beiträge, Passkeys und Push-Registrierungen. Kanäle ohne weitere Mitglieder werden entfernt. Gemeinsame Kanäle und die Beiträge anderer Personen bleiben für die Mitglieder erhalten. Entscheidungsprotokolle können zur Nachvollziehbarkeit von Freigaben und Moderation weiter gespeichert werden. Technisch getrennte pseudonyme Installationsberichte unterliegen ihrer eigenen Aufbewahrungsfrist.

Firebase Cloud Messaging verwendet für Feed-Mitteilungen eine Installationskennung und ein Push-Token. Die Zustellung hängt von der Geräteeinstellung, der Kontoeinstellung und den jeweiligen Abos ab. Der Campus-Feed und das Webportal speichern Daten in Firebase Authentication, Cloud Firestore und Cloud Storage und verarbeiten Anfragen über Cloud Functions.

### Nutzungsstatistik

Die App meldet den gewählten DHBW-Standort, den Studiengang, den Kurs und die abonnierten Kanäle mit getrennten zufälligen Installationskennungen. Das Dashboard zählt Installationen mit einem Bericht innerhalb von 200 Tagen und blendet kleine Gruppen unter fünf Installationen aus. Einzelberichte können über ihre technischen Kennungen bei späteren Berichten derselben Installation aktualisiert werden und sind daher während der Speicherung pseudonymisiert. Die Einzelberichte enthalten keine E-Mail-Adresse oder Klartext-Konto-ID. Sie werden über die Firebase-Aufbewahrungsregel 205 Tage nach dem letzten Bericht zur automatischen Löschung fällig. Das Dashboard steht nur dem Plattforminhaber zur Verfügung. Die App erhebt dafür keinen GPS-Standort.

## Werbung

Die App enthält keine Werbung. Die oben beschriebene Nutzungsstatistik dient der Auswertung des DHBW Planners. Für die geladenen Webmail-Seiten und externe Links gelten zusätzlich die Datenschutzhinweise der jeweiligen Anbieter.

## Gerätekalender und Benachrichtigungen

Lokale Stundenplan-Benachrichtigungen werden auf dem Gerät erzeugt. Feed-Mitteilungen werden über Firebase Cloud Messaging zugestellt.

Die optionale Gerätekalender-Synchronisierung benötigt unter Android Lese- und Schreibzugriff auf Kalender und unter iOS vollständigen Kalenderzugriff. Die App fragt erst beim Aktivieren danach. Sie liest und bearbeitet ausschließlich ihre markierten Termine im eigenen Kalender „DHBW Planner“. Übertragen werden Titel, Beginn, Ende, Raum, Dozenten und Kursangaben. Die Kalenderkennung und die Aktivierung werden lokal gespeichert. Je nach verwendetem Kalenderkonto und Systemeinstellungen kann das Betriebssystem die Termine mit dem Kontenanbieter synchronisieren. Die App betreibt dafür keinen eigenen Server. Beim Deaktivieren bleiben bereits übertragene Termine erhalten.

## Dualis: Speicheroption und Grenzen

„Angemeldet bleiben“ ist anfangs deaktiviert und nur in der nativen App verfügbar. Nach erfolgreicher Anmeldung wird bei gewählter Option ein Datensatz aus Benutzername, Passwort und Standortkennung gespeichert. Ohne die Option bleibt das Passwort für die laufende Anmeldung und erneute Anmeldung nach Session-Ablauf im Client-Arbeitsspeicher. „Benutzername merken“ ist eine separate Preferences-Einstellung und speichert kein Passwort.

Secure Storage schützt die Ablage auf dem Gerät, verhindert aber keinen Klartextzugriff durch den laufenden App-Prozess und verlangt keine zusätzliche biometrische Bestätigung. Abmelden fordert die Löschung des Datensatzes an und deaktiviert die Wiederanmeldung. Netzwerkfehler beim Wiederanmelden und ein Standortwechsel behalten den Datensatz. Fehler bei der Löschung werden abgefangen, daher wird keine garantierte Löschung zugesichert. Details einschließlich des derzeit ungenauen Optionsstatus stehen in [AUTHENTICATION_PERSISTENCE.md](AUTHENTICATION_PERSISTENCE.md#implementierungsgrenzen).

Dualis-Abmelden beendet keine Mail-Sitzung. Die Abmeldung im Webmail-Angebot muss separat erfolgen. Eine offizielle Prüfung oder Freigabe durch die DHBW-IT wird durch diese Dokumentation nicht behauptet.
