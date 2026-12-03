# Physio-Agenda

Agenda und Finanzen für eine selbstständige Pferdephysiotherapeutin: Termine mit Pferd, Besitzerin und Preis eintragen, Kontoauszüge einlesen und Zahlungen automatisch abhaken lassen, geschäftliche Ausgaben vom Privatkonto trennen.

Alle Daten bleiben auf dem Gerät (`localStorage`, auf dem iPhone zusätzlich als Datei mit täglichen Kopien). Es gibt keinen Server, kein Konto und kein Claude im Betrieb.

## Ausprobieren

`www/index.html` im Browser öffnen und unter Agenda auf **Beispieldaten ansehen** tippen. Danach im Tab **Konto** den **Beispiel-Auszug** einlesen. Alle Namen und Beträge im Beispiel sind erfunden.

Aufs iPhone: siehe **[IPHONE.md](IPHONE.md)**.

## Was die App kann (Version 0.2)

- **Agenda** pro Woche. Ein Eintrag ist eine Behandlung (ein oder mehrere Pferde, Besitzerin, Leistung, Betrag) oder eine Notiz für Privates und die Schule. Bekannte Pferde füllen Besitzerin, letzten Preis und Stall selbst aus. Neue Pferde und Kundinnen entstehen beim Speichern. „In 1 Woche wieder“ kopiert einen Termin.
- **Offen**: Wer schuldet wie viel und seit wann. Barzahlungen abhaken, Erinnerung per WhatsApp oder SMS mit fertigem Text, Guthaben verrechnen.
- **Konto**: CSV- oder Excel-Auszug einlesen, mit Saldo-Kontrolle und Duplikat-Erkennung. Gutschriften werden den offenen Behandlungen zugeordnet:
  - *sicher* (Name und Betrag passen): wird automatisch abgehakt.
  - *Vorschlag* (z.B. nur der Betrag passt oder Teilzahlung): ein Tipp auf „Bestätigen“.
  - *unklar*: Kundin wählen oder als privat markieren. Mit „merken“ gilt das beim nächsten Auszug automatisch (z.B. der Partner zahlt für seine Frau, der Lohn ist privat).
  - Ausgaben: geschäftlich mit Kategorie oder privat, ebenfalls mit „merken“. Dazu Barausgaben von Hand.
- **Übersicht**: Einnahmen (Konto und bar), Ausgaben nach Kategorie, Ergebnis pro Monat und Jahr, Rücklage für Steuern und AHV mit eigenem Prozentsatz, Jahresliste als CSV für die Steuererklärung.
- **Kundinnen** mit Telefon, Stall, üblichem Preis, Pferden und gemerkten Zahlern.
- **Sicherung** als Datei speichern und wieder laden.

## Aufbau

```
www/index.html        Oberfläche und Design (hell und dunkel)
www/app.js            Ansichten, Bearbeiten, Import-Ablauf, Beispieldaten
www/bank.js           Kontoauszug lesen und Zahlungen zuordnen (ohne Bibliotheken)
www/native.js         Nur auf dem iPhone: Daten als Datei, tägliche Kopien, Teilen-Menü
www/capacitor.js      Capacitor-Laufzeit (wird bei npm install aktualisiert)
test/                 Tests für bank.js und native.js:  npm test
ios/                  Xcode-Projekt (Capacitor 8, Swift Package Manager)
capacitor.config.json App-Name, Bundle-ID
tools/bilder.js       App-Symbol und Startbild zeichnen:  npm run bilder
tools/bundle-id.js    Bundle-ID ändern:  npm run bundle-id -- ch.beispiel.physio
.github/workflows/    iPhone-App in GitHub Actions bauen und zu TestFlight hochladen
```

Aus **MaxMon** übernommen (in `bank.js`): `parseCSV`, `parseDate`, `parseNum`, `detectImport`, `cleanBankText`, `saldoCheck`, `readXlsx`, `payeeKey`. Erweitert um Raiffeisen-, PostFinance-, UBS- und ZKB-Spalten und um die Zuordnung (`zuordnen`, `findeKombi`, `nameScore`).

## Noch offen

- **Bank der Kundin**: Sobald sie bekannt ist und ein Beispiel-Auszug (mit geschwärzten Namen) vorliegt, das Format prüfen und bei Bedarf ein eigenes Profil ergänzen.
- **iPhone-App zum ersten Mal bauen**: Das Projekt ist vorbereitet (IPHONE.md), aber noch nie auf einem Mac gebaut worden. Braucht das Apple Developer Program für TestFlight.
- **PDF-Auszüge**: Text über PDFKit (kleines Capacitor-Plugin in Swift), Auswertung nach den Regeln aus MaxMons `kontoauszug-pdf.ps1`. Lohnt sich, sobald die Bank bekannt ist.
- **Erinnerungen als Mitteilungen** (Capacitor-Plugin Local Notifications).
