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

## Daten und Sicherung

- Die Daten liegen in der App auf diesem iPhone. **Wird das Symbol gelöscht, sind sie weg**, ausser der Abgleich ist eingeschaltet. Dasselbe kann passieren, wenn in den Einstellungen die Website-Daten von Safari gelöscht werden.
- Darum regelmässig sichern: **Übersicht** › **Sicherung speichern** › **In Dateien sichern** › **iCloud Drive**. Ist die letzte Sicherung älter als 14 Tage, erinnert die App daran.
- Zurückholen geht über **Sicherung laden**, z.B. auf einem neuen iPhone.
- Kontoauszüge: Die CSV- oder Excel-Datei aus dem E-Banking aufs iPhone holen (per AirDrop, Mail oder iCloud Drive) und in der App unter **Konto › Auszug einlesen** wählen.

## Neue Versionen

Werden Änderungen auf `main` hochgeladen, ist die neue Version nach ein bis zwei Minuten online. Die App auf dem iPhone holt sie beim nächsten Öffnen mit Internet und lädt sich dann selbst neu. Ist gerade ein Formular offen, wartet sie damit. Die Daten bleiben dabei erhalten.

## Auf dem Mac

Die gleiche Adresse geht auch in Safari auf dem Mac. Ab macOS Sonoma lässt sie sich über **Ablage › Zum Dock hinzufügen** wie eine App ablegen. Der Mac hat **eigene Daten**. Damit Mac und iPhone dasselbe zeigen, den **Abgleich** einschalten: **Übersicht › Einstellungen › Abgleich mit anderen Geräten** (siehe [ABGLEICH.md](ABGLEICH.md)). Ohne Abgleich geht Übertragen nur über eine Sicherung: auf dem einen Gerät speichern (iCloud Drive), auf dem anderen laden.

## Grenzen

- Der Abgleich zwischen Geräten braucht einmal ein Firebase-Projekt ([ABGLEICH.md](ABGLEICH.md)). Ohne geht es nur über eine Sicherung.
- PDF-Auszüge liest die App noch nicht.
- Später doch als echte App über TestFlight: siehe [IPHONE.md](IPHONE.md). Die Daten kommen dann über eine Sicherung mit.
