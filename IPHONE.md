# Physio-Agenda aufs iPhone bringen

> **Zurzeit nicht im Einsatz.** Die App läuft als kostenlose Web-App, siehe [WEBAPP.md](WEBAPP.md). Diese Anleitung ist für später, falls sie doch eine echte App mit TestFlight werden soll (rund 100 Franken pro Jahr für das Apple Developer Program).

Die App ist ein Capacitor-Projekt: Die Oberfläche in `www/` läuft auf dem iPhone in einer echten App mit eigenem Symbol. Es gibt keinen Server und keinen App-Store-Eintrag. Installiert wird über **TestFlight**, Apples App zum Verteilen von Apps an bestimmte Personen.

## Was es dafür braucht

| | Wozu | Kosten |
|---|---|---|
| **Apple Developer Program** | Ohne Mitgliedschaft läuft eine selbst gebaute App nur 7 Tage. Mit Mitgliedschaft geht TestFlight (ein Build läuft 90 Tage, neue Builds kommen automatisch). | rund 100 Franken pro Jahr |
| **Ein Mac mit Xcode** (Weg A) *oder* **ein privates GitHub-Repository** (Weg B) | Zum Bauen der App | Xcode und GitHub sind gratis |

Das Developer-Konto kann deines oder ihres sein. Ist es deines, trägst du sie in App Store Connect als Benutzerin ein (Rolle „Developer“ genügt), dann ist sie interne Testerin und bekommt jeden Build ohne Prüfung durch Apple.

## Vorher festlegen: die Bundle-ID

Die Bundle-ID ist der eindeutige Name der App bei Apple, zurzeit `ch.physioagenda.app`. Falls sie schon vergeben ist oder du eine eigene willst:

```
npm run bundle-id -- ch.deinname.physio
```

Danach nicht mehr ändern: Eine andere Bundle-ID ist für das iPhone eine neue App, die Daten kämen nur über eine Sicherung mit.

## Weg A: auf ihrem Mac mit Xcode

Einmal einrichten:

1. **Xcode** aus dem Mac App Store installieren und einmal öffnen (lädt die iOS-Teile nach).
2. **Node.js** (Version 22 oder neuer) von nodejs.org installieren.
3. Diesen Ordner auf den Mac kopieren (ohne `node_modules`, falls vorhanden).
4. Im Terminal, im Ordner:
   ```
   npm install
   npx cap sync ios
   npx cap open ios
   ```
5. In Xcode links **App** anklicken › Reiter **Signing & Capabilities** › bei **Team** die Apple-ID wählen (Xcode › Settings › Accounts, falls noch keine da ist).

Zum Ausprobieren mit Kabel (geht auch ohne Developer Program, läuft dann 7 Tage):

6. iPhone per Kabel anschliessen, auf dem iPhone **Einstellungen › Datenschutz & Sicherheit › Entwicklermodus** einschalten.
7. Oben in Xcode das iPhone als Ziel wählen und ▶ drücken.

Über TestFlight (mit Developer Program):

6. In [App Store Connect](https://appstoreconnect.apple.com) › **Apps** › **+** › **Neue App**: Plattform iOS, Name z.B. „Physio-Agenda“ (muss im App Store frei sein, der Name ist später änderbar), Sprache Deutsch, Bundle-ID wie oben (steht in der Auswahl, sobald Xcode sie in Schritt 5 registriert hat), SKU beliebig (z.B. `physio-agenda`).
7. In Xcode oben als Ziel **Any iOS Device** wählen, dann **Product › Archive**.
8. Im Fenster, das danach aufgeht: **Distribute App › TestFlight Internal Only** (oder **App Store Connect**) › **Distribute**.
9. Nach 10 bis 30 Minuten steht der Build in App Store Connect unter **TestFlight**. Dort unter **Interne Tests** eine Gruppe anlegen und sie hinzufügen.
10. Auf ihrem iPhone die App **TestFlight** aus dem App Store laden, Einladung annehmen, **Installieren**. In TestFlight die automatischen Updates einschalten.

Ein neuer Stand: Dateien in `www/` ändern, `npx cap sync ios`, in Xcode die Build-Nummer um eins erhöhen (App › General › Build) und wieder **Product › Archive**.

## Weg B: von Windows aus mit GitHub Actions

GitHub baut die App auf einem Mac in der Cloud und lädt sie zu TestFlight hoch. Der Workflow steht in `.github/workflows/iphone.yml`. Der Code enthält keine Daten von Kundinnen, das Repository sollte trotzdem **privat** sein.

**Kosten bei GitHub:** Private Repositories haben ein monatliches Gratis-Kontingent an Minuten. Minuten auf einem Mac zählen darin ein Mehrfaches (bisher zehnfach), ein Mac-Build braucht etwa 10 bis 15 Minuten. Darum laufen bei einem Push nur die Tests auf Linux, und der Mac baut nur auf Knopfdruck und alle zwei Monate. Ohne hinterlegte Zahlungsart verrechnet GitHub nichts: Ist das Kontingent aufgebraucht, läuft der nächste Build erst im neuen Monat.

**Zuerst ohne Apple ausprobieren:** **Actions › iPhone-App › Run workflow**, den Haken bei **Zu TestFlight hochladen** wegnehmen, **Run workflow**. Der Mac baut dann ohne Signatur. Wird es grün, kompiliert die App. Das geht schon vor dem Developer Program.

Einmal einrichten (mit Developer Program):

1. **Bundle-ID registrieren:** [developer.apple.com/account](https://developer.apple.com/account) › **Certificates, Identifiers & Profiles** › **Identifiers** › **+** › **App IDs** › **App** › Beschreibung „Physio-Agenda“, **Explicit** mit der Bundle-ID von oben, keine Capabilities ankreuzen › **Register**. (Bei Weg A erledigt das Xcode, hier gibt es kein Xcode.)
2. **App-Eintrag** in App Store Connect anlegen wie bei Weg A, Schritt 6. Die Bundle-ID aus Schritt 1 steht dann in der Auswahl.
3. **API-Schlüssel** erstellen: App Store Connect › **Benutzer und Zugriff** › **Integrationen** › **App Store Connect API** › **Teamschlüssel** › **+**, Zugriff **Admin**. Die `.p8`-Datei herunterladen (geht nur einmal), dazu **Schlüssel-ID** und **Issuer-ID** notieren. Die `.p8`-Datei ist ein Passwort: nicht in den Projektordner legen und niemandem schicken.
4. **Team-ID** nachsehen: [developer.apple.com/account](https://developer.apple.com/account) › Mitgliedschaft.
5. Im GitHub-Repository › **Settings › Secrets and variables › Actions** › **New repository secret** vier Secrets anlegen:

   | Name | Inhalt |
   |---|---|
   | `APPLE_TEAM_ID` | Team-ID, z.B. `AB12CD34EF` |
   | `ASC_KEY_ID` | Schlüssel-ID |
   | `ASC_ISSUER_ID` | Issuer-ID |
   | `ASC_KEY_P8` | der ganze Inhalt der `.p8`-Datei, mit `-----BEGIN PRIVATE KEY-----` |

Danach:

- **Actions › iPhone-App › Run workflow** (Haken bei **Zu TestFlight hochladen** gesetzt): baut, signiert und lädt hoch. Nach etwa 15 Minuten Bauzeit und 10 bis 30 Minuten Verarbeitung ist der Build in TestFlight. Weiter wie bei Weg A, Schritte 9 und 10.
- Ein neuer Stand: Änderungen auf `main` pushen (dabei laufen nur die Tests), dann wieder **Run workflow**. Die Build-Nummer zählt der Workflow selbst hoch.
- Damit der TestFlight-Build nicht nach 90 Tagen abläuft, soll der Workflow alle zwei Monate von selbst einen frischen Build hochladen. Dafür in `.github/workflows/iphone.yml` die zwei `schedule`-Zeilen wieder einfügen. Wie das geht, steht oben in der Datei.

Beim Signieren legt Xcode in deinem Apple-Konto bei Bedarf Zertifikate „Created via API“ an. Das ist normal.

## Daten auf dem iPhone

- Die Daten liegen im Speicher der App und zusätzlich als Datei in **Dateien › Auf meinem iPhone › Physio-Agenda**. Jeden Tag bleibt dort eine Kopie im Ordner **Sicherungen** (die letzten 30 Tage).
- Dieser Ordner ist im iCloud-Backup des iPhones enthalten. Neue Builds und Updates lassen die Daten in Ruhe.
- **Wird die App gelöscht, sind auch die Daten und die Kopien weg.** Darum ab und zu unter Übersicht › Einstellungen › **Sicherung speichern** › **In Dateien sichern** › iCloud Drive wählen. Laden geht über **Sicherung laden**.
- Kontoauszüge: Die CSV- oder Excel-Datei aus dem E-Banking per AirDrop, Mail oder iCloud Drive aufs iPhone holen und in der App unter **Konto › Auszug einlesen** wählen. PDF-Auszüge liest die App noch nicht.

## Was noch nicht getestet ist

Das iOS-Projekt ist unter Windows erzeugt. Gebaut und auf einem iPhone ausprobiert ist es noch nicht. Beim ersten Bauen auf dem Mac oder in GitHub Actions zeigt sich, ob noch etwas klemmt.
