# Physio-Agenda

Agenda und Finanzen für eine selbstständige Pferdephysiotherapeutin: Termine mit Pferd, Besitzerin und Preis eintragen, Kontoauszüge einlesen und Zahlungen automatisch abhaken lassen, geschäftliche Ausgaben vom Privatkonto trennen.

Alle Daten liegen auf dem Gerät (`localStorage`). Es gibt kein Konto und kein Claude im Betrieb. Wer Handy und Computer abgleichen will, schaltet den verschlüsselten Abgleich ein (siehe unten).

## Ausprobieren

`www/index.html` im Browser öffnen und unter Agenda auf **Beispieldaten ansehen** tippen. Danach im Tab **Konto** den **Beispiel-Auszug** einlesen. Alle Namen und Beträge im Beispiel sind erfunden.

Aufs iPhone: als kostenlose **Web-App** über Safari, siehe **[WEBAPP.md](WEBAPP.md)**. Dort steht auch die **Anleitung mit allen Funktionen** ([Was die App kann](WEBAPP.md#was-die-app-kann)). Eine echte iPhone-App über TestFlight ist vorbereitet, aber nicht im Einsatz: **[IPHONE.md](IPHONE.md)**.

## Was die App kann (Version 0.5)

- **Agenda** als Kalender ähnlich wie Outlook, mit drei Ansichten:
  - **Woche:** Stundenraster. Behandlungen sind grün, Notizen und Schule orange. Der Zahlungsstand steht als ✓ (bezahlt) oder ● (offen, rot wenn überfällig). Ein Tipp in eine freie Stelle trägt dort einen Termin ein.
  - **Monat:** Darunter stehen die Termine des gewählten Tags.
  - **Liste:** Die frühere Wochenliste.

  Ein Eintrag ist eine Behandlung (ein oder mehrere Pferde, Besitzerin, Leistung, Betrag) oder eine Notiz für Privates und die Schule. Bekannte Pferde füllen Besitzerin, letzten Preis und Stall selbst aus. Neue Pferde und Kundinnen entstehen beim Speichern.
- **Wiederholen:** Jeder Termin hat eine Dauer und lässt sich wiederholen: jede Woche, alle 2, 3 oder 4 Wochen oder jeden Monat, mit der Anzahl Termine. Eine Serie lässt sich ab einem beliebigen Termin für alle folgenden ändern oder löschen. „In 1 Woche wieder“ kopiert einen einzelnen Termin.
- **Offen**: Wer schuldet wie viel und seit wann. Von Hand abhaken als bar, Twint oder Überweisung (pro Behandlung oder alles einer Kundin), Erinnerung per WhatsApp oder SMS mit fertigem Text, Guthaben verrechnen. Kommt eine von Hand abgehakte Twint-Zahlung oder Überweisung später im Kontoauszug, ersetzt die Buchung die Markierung: Nichts zählt doppelt.
- **Konto**: CSV- oder Excel-Auszug einlesen, mit Saldo-Kontrolle und Duplikat-Erkennung. Gutschriften werden den offenen Behandlungen zugeordnet:
  - *sicher* (Name und Betrag passen): wird automatisch abgehakt.
  - *Vorschlag* (z.B. nur der Betrag passt oder Teilzahlung): ein Tipp auf „Bestätigen“.
  - *unklar*: Kundin wählen oder als privat markieren. Mit „merken“ gilt das beim nächsten Auszug automatisch (z.B. der Partner zahlt für seine Frau, der Lohn ist privat).
  - Ausgaben: geschäftlich mit Kategorie oder privat, ebenfalls mit „merken“. Dazu Barausgaben von Hand.
- **Übersicht**: Einnahmen (Konto und bar), Ausgaben nach Kategorie, Ergebnis pro Monat und Jahr, Rücklage für Steuern und AHV mit eigenem Prozentsatz, Jahresliste als CSV für die Steuererklärung.
- **Kundinnen** mit Telefon, Stall, üblichem Preis, Pferden und gemerkten Zahlern.
- **Sicherung** als Datei speichern und wieder laden. Auf iPhone und iPad über das Teilen-Menü („In Dateien sichern“).
- **Web-App**: läuft vom Home-Bildschirm aus auch ohne Internet und holt neue Versionen von selbst.
- **Abgleich** zwischen iPhone und Mac über einen Abgleich-Code, ohne Konto. Alles wird auf dem Gerät verschlüsselt, bevor es zu Google Firebase geht. Bei einem Konflikt gilt die spätere Änderung. Einrichten und Benutzen: **[ABGLEICH.md](ABGLEICH.md)**.

## Aufbau

```
www/index.html        Oberfläche und Design (hell und dunkel)
www/app.js            Ansichten, Bearbeiten, Import-Ablauf, Beispieldaten
www/bank.js           Kontoauszug lesen und Zahlungen zuordnen (ohne Bibliotheken)
www/web.js            Web-App: Offline-Speicher starten, Teilen-Menü, Home-Bildschirm erkennen
www/sw.js             Service Worker: alle Dateien für den Betrieb ohne Internet
www/abgleich.js       Abgleich zwischen Geräten: verschlüsseln, über Firestore senden und holen
www/abgleich-konfig.js  Firebase-Projekt für den Abgleich (nicht geheim; leer = kein Abgleich)
www/manifest.webmanifest  Name, Symbol und Farben für den Home-Bildschirm
www/native.js         Nur in der iPhone-App (Capacitor): Daten als Datei, tägliche Kopien, Teilen-Menü
www/capacitor.js      Capacitor-Laufzeit (wird bei npm install aktualisiert)
test/                 Tests für bank.js, native.js, web.js und sw.js:  npm test
.github/workflows/webapp.yml  Web-App auf GitHub Pages veröffentlichen
ios/                  Xcode-Projekt (Capacitor 8, Swift Package Manager)
capacitor.config.json App-Name, Bundle-ID
tools/bilder.js       App-Symbol und Startbild zeichnen:  npm run bilder
tools/bundle-id.js    Bundle-ID ändern:  npm run bundle-id -- ch.beispiel.physio
.github/workflows/iphone.yml  iPhone-App bauen und zu TestFlight hochladen (nur von Hand)
```

Aus **MaxMon** übernommen (in `bank.js`): `parseCSV`, `parseDate`, `parseNum`, `detectImport`, `cleanBankText`, `saldoCheck`, `readXlsx`, `payeeKey`. Erweitert um Raiffeisen-, PostFinance-, UBS- und ZKB-Spalten und um die Zuordnung (`zuordnen`, `findeKombi`, `nameScore`).

## Noch offen

- **Bank der Kundin**: Sobald sie bekannt ist und ein Beispiel-Auszug (mit geschwärzten Namen) vorliegt, das Format prüfen und bei Bedarf ein eigenes Profil ergänzen.
- **Web-App auf einem echten iPhone ausprobieren**: Offline-Betrieb und Updates sind in Edge getestet, auf einem iPhone noch nicht.
- **iPhone-App (TestFlight)**: vorbereitet (IPHONE.md), aber noch nie auf einem Mac gebaut. Nur nötig, falls die Web-App nicht reicht, z.B. für den Abgleich mit dem Mac über iCloud.
- **PDF-Auszüge**: Text über PDFKit (kleines Capacitor-Plugin in Swift), Auswertung nach den Regeln aus MaxMons `kontoauszug-pdf.ps1`. Lohnt sich, sobald die Bank bekannt ist.
- **Erinnerungen als Mitteilungen** (Capacitor-Plugin Local Notifications).
