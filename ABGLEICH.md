# Abgleich zwischen Handy und Computer

Mit dem Abgleich sieht Alin auf dem iPhone und auf dem Mac dieselben Termine, Kundinnen und Buchungen. Eine Änderung ist nach wenigen Sekunden auf dem anderen Gerät, sobald es offen ist und Internet hat. Ohne Internet arbeitet die App normal weiter und holt den Abgleich später nach.

- **Kein Konto, kein Passwort:** Die Geräte verbinden sich über einen **Abgleich-Code** wie `KFRT-9WQM-3B7D-H2XN-8PEC`. Man gibt ihn auf jedem weiteren Gerät einmal ein.
- **Verschlüsselt:** Alles wird auf dem Gerät mit dem Code verschlüsselt (AES-256), bevor es weggeht. Google, der Entwickler und alle anderen sehen nur unlesbare Daten. Sie sehen auch keine Namen, nur wie viele Einträge es gibt und wann sie sich ändern.
- **Kostenlos:** Die Daten liegen in Google Firebase (Firestore, Rechenzentrum Zürich), im Gratis-Tarif. Er reicht weit: 50 000 Lese- und 20 000 Schreibvorgänge pro Tag.

Solange in `www/abgleich-konfig.js` kein Firebase-Projekt eingetragen ist, zeigt die App den Abgleich nicht an.

**Eingerichtet am 4.12.2026:** Firebase-Projekt `physio-agenda` (Gratis-Tarif Spark), Firestore `(default)` in europe-west6 (Zürich), Regeln wie unten, Web-App „Physio-Agenda“. Der Schlüssel ist beschränkt auf die Website `https://jovancvet1412.github.io/*` und die Cloud Firestore API. Lokal testet `node test/abgleich.test.js` mit dem nachgebauten Firestore.

## Einmal einrichten (Firebase, etwa 10 Minuten)

Das macht einmal die Person, die die App betreut, nicht Alin. Es braucht ein Google-Konto, aber keine Kreditkarte.

1. **https://console.firebase.google.com** öffnen und mit dem Google-Konto anmelden.
2. **Projekt erstellen** (oder „Firebase-Projekt erstellen“). Name z.B. `physio-agenda`. **Google Analytics ausschalten**. Dann **Projekt erstellen** und warten, bis es fertig ist.
3. Links im Menü **Erstellen › Firestore Database** (je nach Ansicht unter „Build“ oder „Datenbanken und Speicher“), dann **Datenbank erstellen**:
   - Edition: **Standard**. Datenbank-ID: **(default)** so lassen.
   - Standort: **europe-west6 (Zürich)**. Der Standort lässt sich später nicht ändern.
   - **Im Produktionsmodus starten**, dann **Erstellen**.
4. In der Datenbank den Reiter **Regeln** öffnen. Den ganzen Text dort durch diesen ersetzen und auf **Veröffentlichen** klicken:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       // Abgleich der Physio-Agenda: nur verschlüsselte Einträge in schwer erratbaren Räumen
       match /abgleich/{raum}/e/{eintrag} {
         allow get, list: if raum.size() == 43;
         allow create, update: if raum.size() == 43 && eintrag.size() == 32
           && request.resource.data.keys().hasOnly(['d', 'iv', 't'])
           && request.resource.data.d is string && request.resource.data.d.size() < 400000
           && request.resource.data.iv is string && request.resource.data.iv.size() < 40
           && request.resource.data.t == request.time;
       }
     }
   }
   ```

   Diese Regeln erlauben nur Lesen und Schreiben in einem Raum, dessen Namen man kennt. Der Name kommt aus dem Abgleich-Code. Alles andere ist gesperrt, auch das Auflisten der Räume und das Löschen.
5. Oben links auf das **Zahnrad › Projekteinstellungen**. Unter **Meine Apps** auf das Web-Symbol **`</>`** klicken. Als Name `Physio-Agenda` eingeben, Firebase Hosting **nicht** ankreuzen, dann **App registrieren**.
6. Es erscheint ein Code-Block mit `firebaseConfig`. Daraus braucht es nur zwei Werte: **`apiKey`** und **`projectId`**. Sie kommen in `www/abgleich-konfig.js`:

   ```js
   window.ABGLEICH_KONFIG = {projectId: 'physio-agenda-1a2b3', apiKey: 'AIza…'};
   ```

   Dann hochladen (Commit auf `main`). Nach ein bis zwei Minuten ist der Abgleich in der App sichtbar.

**Sind diese Werte geheim?** Nein. Sie sagen nur, wohin die App die Daten schickt. Firebase ist dafür gemacht, dass sie im Programmcode einer Webseite stehen. Schutz geben die Regeln und die Verschlüsselung. GitHub meldet den `apiKey` eventuell als „Secret“. Diese Meldung kann man mit „Used in tests / false positive“ schliessen.

**Freiwillig:** Den Schlüssel auf die eigene Webseite beschränken. In der **Google Cloud Console** (console.cloud.google.com, dasselbe Projekt wählen) › **APIs & Dienste › Anmeldedaten** › den Schlüssel „Browser key (auto created by Firebase)“ öffnen:

- **Anwendungseinschränkungen:** Websites, `https://jovancvet1412.github.io/*` eintragen.
- **API-Einschränkungen:** nur **Cloud Firestore API**.

Das schadet nicht, schützt den Abgleich aber nicht: Firestore prüft den Schlüssel bei diesen Anfragen gar nicht (getestet am 4.12.2026, auch ein erfundener Schlüssel geht durch). Es hilft nur, falls später andere Firebase-Dienste dazukommen. Den Abgleich schützen die Regeln, der schwer erratbare Raum-Name und die Verschlüsselung.

## So benutzt Alin den Abgleich

Alles ist unter **Übersicht › Einstellungen › Abgleich mit anderen Geräten** (weiter unten in den Einstellungen).

1. **Auf dem Gerät mit ihren Daten** (z.B. dem iPhone) auf **Abgleich einschalten** tippen. Die App zeigt den Code und lädt die Daten verschlüsselt hoch. Vorher bewahrt sie den bisherigen Stand auf diesem Gerät auf.
2. **Auf dem anderen Gerät** (z.B. dem Mac) die Webseite öffnen, dann **Code vom anderen Gerät eingeben**. Mit **Code kopieren** auf dem iPhone lässt sich der Code auf dem Mac einfügen, wenn beide mit derselben Apple-ID angemeldet sind. Gross- und Kleinschreibung und Bindestriche spielen keine Rolle. Ein Tippfehler fällt fast immer auf.
   - Sind dort nur Beispieldaten, werden sie ersetzt.
   - Sind dort eigene Daten, fragt die App: **zusammenführen** (beides behalten) oder **ersetzen**.
3. Fertig. Ab jetzt gleicht die App von selbst ab: beim Öffnen, wenige Sekunden nach jeder Änderung und alle 30 Sekunden, solange sie offen ist.

Gut zu wissen:

- **Den Code aufbewahren wie ein Passwort** (z.B. in Notizen oder im Schlüsselbund). Wer ihn kennt, kann die Daten lesen. Auf einem eingeschalteten Gerät zeigt **Code anzeigen** ihn jederzeit wieder.
- **Dasselbe auf beiden Geräten geändert:** Es gilt die spätere Änderung. Gelöschtes bleibt gelöscht und kommt nicht zurück.
- **Kontoauszüge nur auf einem Gerät einlesen.** Liest sie denselben Auszug auf beiden Geräten ein, bevor sie sich abgeglichen haben, kommen die Buchungen doppelt. Danach erkennt die App ihn auf beiden Geräten als „schon vorhanden“. Dasselbe gilt für eine neue Kundin: nur auf einem Gerät erfassen.
- **Der Abgleich ist keine Sicherung.** Was auf einem Gerät gelöscht wird, verschwindet auch auf den anderen. Darum weiterhin ab und zu **Sicherung speichern**. Den Stand vor dem ersten Abgleich holt **Stand vor dem Abgleich speichern** als Datei.
- **Ausschalten** hört auf diesem Gerät auf abzugleichen. Die Daten bleiben auf dem Gerät. Beispieldaten lassen sich nur laden, wenn der Abgleich aus ist.
- iPhone: Safari und das Symbol auf dem Home-Bildschirm haben getrennte Daten. Den Code im **Symbol** eingeben.

## Wenn etwas nicht geht

Die Meldung steht unter dem Abgleich in den Einstellungen. Klappt der Abgleich zwei Tage lang nicht, zeigt sie die Übersicht.

| Meldung | Bedeutung |
|---|---|
| Kein Internet. Der Abgleich holt das nach. | Nichts zu tun. |
| Zugriff verweigert. Sind die Firestore-Regeln eingetragen? | Schritt 4 nochmals machen, „Veröffentlichen“ nicht vergessen. |
| Die Firestore-Datenbank wurde nicht gefunden. | Schritt 3 fehlt, oder die `projectId` in `abgleich-konfig.js` stimmt nicht. |
| Das Tageslimit von Firebase ist erreicht. | Kommt bei normalem Gebrauch nicht vor. Am nächsten Tag geht es weiter. |
| Unter diesem Code ist nichts gespeichert. | Der Code stimmt nicht, oder auf dem ersten Gerät ist der Abgleich nicht eingeschaltet. |

**Code verloren und kein Gerät mehr eingeschaltet?** Dann lassen sich die Daten online nicht mehr lesen, auch nicht vom Entwickler. Auf dem Gerät mit den Daten den Abgleich aus- und wieder einschalten. Das gibt einen neuen Code.

**Alles online löschen:** In der Firebase-Konsole › Firestore Database › Sammlung `abgleich` › **Sammlung löschen**. Die Daten auf den Geräten bleiben.

## Technik

- `www/abgleich.js` spricht die Firestore-REST-Schnittstelle direkt an, ohne Firebase-Bibliothek und ohne Anmeldung. Es läuft im Browser, auch offline: Was nicht gesendet werden konnte, geht beim nächsten Mal mit.
- Aus dem Code (20 Zeichen, eines davon Prüfziffer, ~95 Bit) entstehen mit PBKDF2 (150 000 Runden, SHA-256) drei Dinge: der AES-GCM-Schlüssel, ein HMAC-Schlüssel für die Dokument-Namen und der Raum-Name (43 Zeichen).
- Jede Kundin, jedes Pferd, jeder Termin, jede Buchung und die Einstellungen sind je ein Dokument `abgleich/{raum}/e/{id}` mit den Feldern `d` (verschlüsselt), `iv` und `t` (Serverzeit). Im verschlüsselten Teil steht auch, wann der Eintrag geändert wurde. Damit gilt bei einem Konflikt die spätere Änderung.
- Gelöschte Einträge werden zu leeren Einträgen, damit sie überall verschwinden.
- Tests: `node test/abgleich.test.js` mit einem nachgebauten Firestore (`test/fake-firestore.js`).
