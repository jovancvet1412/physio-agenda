# Physio-Agenda als Web-App

Die App läuft in Safari und liegt als Symbol auf dem Home-Bildschirm des iPhones. Es braucht keinen App Store und kein Apple-Konto, und es kostet nichts. Die Webseite liefert nur das Programm. Die Daten liegen auf ihrem iPhone, es gibt kein Konto. Claude braucht sie dafür nicht. Mit dem Abgleich ([ABGLEICH.md](ABGLEICH.md)) gehen sie zusätzlich verschlüsselt zu Google Firebase, damit auch der Mac sie sieht.

Adresse: **https://jovancvet1412.github.io/physio-agenda/**

## Einmal einrichten (auf github.com)

1. **Repository öffentlich machen:** github.com/jovancvet1412/physio-agenda › **Settings** › **General** › ganz unten **Danger Zone** › **Change repository visibility** › **Change to public**, dann bestätigen. GitHub Pages ist nur für öffentliche Repositories gratis. Öffentlich ist damit nur der Programmcode. Daten von Kundinnen sind nicht darin und kommen auch nie hinein.
2. **Pages einschalten:** **Settings** › **Pages** › bei **Build and deployment** › **Source** die Option **GitHub Actions** wählen.
3. Beim nächsten Hochladen auf `main` veröffentlicht der Workflow **Web-App** (`.github/workflows/webapp.yml`) die App. Von Hand geht es über **Actions › Web-App › Run workflow**. Nach ein bis zwei Minuten ist sie unter der Adresse oben erreichbar.

## Auf ihrem iPhone installieren

1. Die Adresse in **Safari** öffnen.
2. Auf **Teilen** tippen (bei neueren iPhones zuerst unten auf **⋯**), dann **Zum Home-Bildschirm** › **Hinzufügen**.
3. **Ab jetzt nur noch über das neue Symbol öffnen.** Safari und das Symbol haben getrennte Daten: Was in Safari eingetragen wurde, fehlt im Symbol und umgekehrt.
4. Beim ersten Öffnen braucht es Internet. Danach startet die App auch ohne Empfang, z.B. im Stall.

## Was die App kann

Unten sind fünf Reiter: **Agenda**, **Offen**, **Konto**, **Übersicht** und **Kundinnen**. Alle Namen in den Beispieldaten sind erfunden. Zum Ausprobieren: **Übersicht › Einstellungen › Beispieldaten laden**.

### Agenda
- Drei Ansichten, oben umschaltbar:
  - **Woche:** ein Stundenraster wie in Outlook.
  - **Monat:** ein Tipp auf einen Tag zeigt dessen Termine.
  - **Liste:** alle Termine der Woche untereinander.
- Behandlungen sind grün, Notizen und Schule orange. ✓ heisst bezahlt, ● heisst offen (rot, wenn überfällig).
- Neuer Termin: unten auf **+** tippen oder in der Woche auf eine freie Stelle. Die Uhrzeit ist dann schon eingetragen.
- Ein Termin ist eine **Behandlung** oder eine **Notiz** (Privates, Schule).
  - Zu einer Behandlung gehören ein oder mehrere Pferde, die Besitzerin, die Leistung, der Betrag, die Dauer und der Ort.
  - Bei einem bekannten Pferd füllt die App Besitzerin, letzten Preis und Stall selbst aus.
  - Neue Pferde und Kundinnen legt sie beim Speichern an.
- **Wiederholen:** jede Woche, alle 2, 3 oder 4 Wochen oder jeden Monat, mit der Anzahl Termine. Beim Ändern oder Löschen fragt die App: nur diesen Termin oder auch alle folgenden?
- **In 1 Woche wieder** kopiert einen einzelnen Termin.
- Im Termin lässt sich die Zahlung gleich abhaken: **Bar**, **Twint** oder **Überweisung**.

### Offen
- Zeigt, wer wie viel schuldet und seit wann.
- Abhaken als Bar, Twint oder Überweisung, für alles einer Kundin oder für eine einzelne Behandlung.
- **Erinnern:** öffnet WhatsApp oder SMS mit einem fertigen Text. Den Text stellst du in den Einstellungen ein.
- **Guthaben:** Zu viel Bezahltes wird mit späteren Behandlungen verrechnet.

### Konto
- **Auszug einlesen:**
  - Den Monatsauszug als PDF wählen, oder eine CSV- oder Excel-Datei aus dem E-Banking. Getestet mit dem PDF-Auszug der ZKB.
  - Die App prüft den Saldo und erkennt Buchungen, die sie schon hat.
- **Zahlungen zuordnen:** Es geht um die Gutschriften.
  - Steht der ganze Name einer Kundin in der Buchung, ordnet die App die Zahlung selbst zu. Ist bei ihr keine Behandlung offen, zählt die Zahlung trotzdem als ihre Einnahme.
  - Lohn, Rückerstattungen und Zinsen legt die App selbst als privat ab.
  - Nur wo sie unsicher ist, fragt sie: **„Ist das eine Zahlung für eine Behandlung?“** Tippe eine Antwort an:
    - *Ja, von …*: der Vorschlag der App.
    - *Ja, Kundin wählen* (oder *von einer anderen Kundin*): Es öffnet sich ein Fenster mit einem Namensfeld und der Liste deiner Kundinnen. Tippen sucht in der Liste. „＋ Neue Kundin“ speichert den Namen aus der Buchung (mit Telefon) oder den Namen, den du eingetippt hast.
    - *Nein, privat*: zählt nicht als Einnahme.
  - Mit **merken** gilt die Antwort beim nächsten Auszug automatisch. Weitere Zahlungen derselben Person ordnet die App sofort selbst zu.
  - Falsch getippt? Unter „Erledigt“ mit ↺ zurücknehmen.
- **Ausgaben** sind ausgeblendet und zählen nicht, weil über das Privatkonto vor allem Privates läuft. Für eine geschäftliche Ausgabe (z.B. Material): „Ausgaben anzeigen“, dann mit Kategorie markieren. Barausgaben trägst du von Hand ein.
- Erscheint eine von Hand abgehakte Twint-Zahlung oder Überweisung später im Auszug, ersetzt die Buchung die Markierung. So zählt nichts doppelt.

### Übersicht
- Einnahmen (Konto und bar), Ausgaben nach Kategorie und das Ergebnis, pro Monat und pro Jahr.
- Rücklage für Steuern und AHV, mit eigenem Prozentsatz.
- **Jahresliste als CSV** für die Steuererklärung.
- **Einstellungen** (oben rechts):
  - Name, Erinnerungstext, Kategorien und Prozentsatz der Rücklage
  - gemerkte Regeln
  - Abgleich, Sicherung, Beispieldaten und „Alle Daten löschen“
  - der Link zu dieser Anleitung

### Kundinnen
- Telefon, Stall, üblicher Preis, Pferde und gemerkte Zahler, z.B. der Partner, der für seine Frau zahlt.
- Mit Suchfeld.

### Abgleich zwischen iPhone und Mac
- iPhone und Mac zeigen dieselben Daten. Eine Änderung ist nach wenigen Sekunden auf dem anderen Gerät.
- Alles wird verschlüsselt, bevor es das Gerät verlässt. Es braucht kein Konto, nur einen **Abgleich-Code**.
- Einschalten:
  1. Auf dem Gerät mit den Daten: **Übersicht › Einstellungen › Abgleich mit anderen Geräten › Abgleich einschalten**.
  2. Auf dem anderen Gerät: **Code vom anderen Gerät eingeben**.
- Den Code aufbewahren wie ein Passwort.
- Kontoauszüge nur auf einem Gerät einlesen.
- Mehr dazu, auch zur Einrichtung von Firebase: [ABGLEICH.md](ABGLEICH.md).

### Ohne Internet
- Die App läuft auch ohne Empfang, z.B. im Stall.
- Der Abgleich holt nach, was er verpasst hat, sobald wieder Internet da ist.

## Daten und Sicherung

- Die Daten liegen in der App auf diesem iPhone. **Wird das Symbol gelöscht, sind sie weg**, ausser der Abgleich ist eingeschaltet. Dasselbe kann passieren, wenn in den Einstellungen die Website-Daten von Safari gelöscht werden.
- Darum regelmässig sichern: **Übersicht** › **Sicherung speichern** › **In Dateien sichern** › **iCloud Drive**. Ist die letzte Sicherung älter als 14 Tage, erinnert die App daran.
- Zurückholen geht über **Sicherung laden**, z.B. auf einem neuen iPhone.
- Kontoauszüge: Den PDF-Auszug (oder die CSV- oder Excel-Datei) aus dem E-Banking aufs iPhone holen (per AirDrop, Mail oder iCloud Drive) und in der App unter **Konto › Auszug einlesen** wählen.

## Neue Versionen

Werden Änderungen auf `main` hochgeladen, ist die neue Version nach ein bis zwei Minuten online. Die App auf dem iPhone holt sie beim nächsten Öffnen mit Internet und lädt sich dann selbst neu. Ist gerade ein Formular offen, wartet sie damit. Die Daten bleiben dabei erhalten.

## Auf dem Mac

Die gleiche Adresse geht auch in Safari auf dem Mac. Ab macOS Sonoma lässt sie sich über **Ablage › Zum Dock hinzufügen** wie eine App ablegen. Der Mac hat **eigene Daten**. Damit Mac und iPhone dasselbe zeigen, den **Abgleich** einschalten: **Übersicht › Einstellungen › Abgleich mit anderen Geräten** (siehe [ABGLEICH.md](ABGLEICH.md)). Ohne Abgleich geht Übertragen nur über eine Sicherung: auf dem einen Gerät speichern (iCloud Drive), auf dem anderen laden.

## Grenzen

- Der Abgleich zwischen Geräten braucht einmal ein Firebase-Projekt ([ABGLEICH.md](ABGLEICH.md)). Ohne geht es nur über eine Sicherung.
- PDF-Auszüge: Die App braucht eine Tabelle mit Datum und Beträgen, wie im ZKB-Monatsauszug. Gescannte PDFs (nur Bild, kein Text) und verschlüsselte PDFs gehen nicht. Auf dem iPhone braucht es iOS 16.4 oder neuer.
- Später doch als echte App über TestFlight: siehe [IPHONE.md](IPHONE.md). Die Daten kommen dann über eine Sicherung mit.
