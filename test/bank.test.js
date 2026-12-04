// Tests für bank.js: node test/bank.test.js
const B = require('../www/bank.js');
let ok = 0, bad = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if(g === w) ok++; else { bad++; console.log('✗', name, '\n  erwartet', w, '\n  erhalten', g); } };

// --- CSV im LUKB-Format mit Saldo ---
const csv = `Buchung;Valuta;Buchungstext;Belastung;Gutschrift;Saldo (CHF)
03.12.2026;03.12.2026;Gutschrift TWINT von Anna Brunner +41791112233;;220.00;1'520.00
02.12.2026;02.12.2026;Einkauf Physio-Shop AG;89.50;;1'300.00
01.12.2026;01.12.2026;Gutschrift Marco Rossi;;100.00;1'389.50`;
const im = B.detectImport(B.parseCSV(csv), 'auszug.csv');
const rows = B.importRowsOf(im, 'Privatkonto');
eq('LUKB erkannt', im.profile, 'lukb');
eq('3 Buchungen', rows.length, 3);
eq('Gutschrift, Telefonnummer behalten', rows[0], {d:'2026-12-03', a:220, t:'Gutschrift TWINT von Anna Brunner', acc:'Privatkonto', tel:'+41791112233'});
eq('Belastung negativ', rows[1].a, -89.5);
eq('Saldo-Kontrolle', B.saldoCheck(im).bad, 0);

// --- Raiffeisen: eine Spalte „Credit/Debit Amount“ ---
const rcsv = `IBAN;Booked At;Text;Credit/Debit Amount;Balance;Valuta Date
CH00;2026-12-03 00:00:00.0;Gutschrift Claudia Meier;120.00;500.00;2026-12-03 00:00:00.0
CH00;2026-12-02 00:00:00.0;Migros;-45.20;380.00;2026-12-02 00:00:00.0`;
const rim = B.detectImport(B.parseCSV(rcsv), 'raiffeisen.csv');
const rr = B.importRowsOf(rim);
eq('Raiffeisen Beträge', rr.map(x => x.a), [120, -45.2]);
eq('Raiffeisen Datum', rr[0].d, '2026-12-03');

// --- Doppelte ---
const dd = B.trenneDoppelte(rows, [rows[0]]);
eq('Doppelte erkannt', [dd.neu.length, dd.doppelt.length], [2, 1]);

// --- Zuordnung ---
const S = {
  kundinnen: [
    {id:'a', name:'Anna Brunner'}, {id:'c', name:'Claudia Meier'}, {id:'s', name:'Sandra Keller'},
    {id:'p', name:'Petra Huber'}, {id:'h', name:'Heidi Huber'}, {id:'r', name:'Ruth Graf', zahler:['ueli graf']}],
  termine: [
    {id:'t1', d:'2026-11-20', z:'09:00', posten:[{id:'p1', kid:'a', a:110}, {id:'p2', kid:'a', a:110}]},
    {id:'t2', d:'2026-11-27', z:'09:00', posten:[{id:'p3', kid:'a', a:110}]},
    {id:'t3', d:'2026-11-25', posten:[{id:'p4', kid:'c', a:120}]},
    {id:'t4', d:'2026-11-26', posten:[{id:'p5', kid:'s', a:100}]},
    {id:'t5', d:'2026-11-21', posten:[{id:'p6', kid:'p', a:120}, {id:'p7', kid:'p', a:120}]},
    {id:'t6', d:'2026-11-22', posten:[{id:'p8', kid:'h', a:90}]},
    {id:'t7', d:'2026-11-23', posten:[{id:'p9', kid:'r', a:130, zahl:[{b:'bar', a:20}]}]},
  ]};
const z = (t, a) => B.zuordnen({d:'2026-12-03', a, t}, S);
let m = z('Gutschrift TWINT von Anna Brunner', 220);
eq('Anna: sicher, zwei älteste Posten', [m.stufe, m.kid, m.alloc.map(x => x.o.p.id)], ['sicher', 'a', ['p1','p2']]);
m = z('Gutschrift TWINT von Anna Brunner', 110);
eq('Anna 110: ältester einzelner Posten', m.alloc.map(x => x.o.p.id), ['p1']);
m = z('Gutschrift Marco Rossi', 100);
eq('Fremder Name, Betrag eindeutig → Vorschlag', [m.stufe, m.kid], ['vorschlag', 's']);
m = z('Gutschrift Marco Rossi', 120);
eq('Betrag passt zu zwei Kundinnen → unklar', [m.stufe, m.optionen.sort()], ['unklar', ['c','p']]);
m = z('Gutschrift Petra Huber', 120);
eq('Petra: Name eindeutig, ältester Posten', [m.stufe, m.kid, m.alloc.map(x => x.o.p.id)], ['sicher', 'p', ['p6']]);
m = z('Gutschrift Petra Huber', 200);
eq('Petra Teilzahlung: ganzer Name, also sicher', [m.stufe, m.alloc.map(x => [x.o.p.id, x.a])], ['sicher', [['p6',120],['p7',80]]]);
m = z('Gutschrift P. Huber', 90);
eq('Nur Nachname, zwei Hubers → Betrag entscheidet', [m.stufe, m.kid], ['vorschlag', 'h']);
m = z('Gutschrift TWINT von Ueli Graf', 110);
eq('Gemerkter Zahler, Restbetrag nach Barzahlung', [m.stufe, m.kid, m.alloc.map(x => x.a)], ['sicher', 'r', [110]]);
m = z('Gutschrift Schulgemeinde Lohn Dezember', 3200);
eq('Lohn → unklar', m.stufe, 'unklar');

// --- Von Hand als Twint oder Überweisung abgehakt ---
const S2 = {
  kundinnen: [{id:'a', name:'Anna Brunner'}, {id:'l', name:'Lea Frei'}],
  termine: [
    {id:'u1', d:'2026-11-20', posten:[{id:'q1', kid:'a', a:110}]},
    {id:'u2', d:'2026-11-27', posten:[{id:'q2', kid:'a', a:110, zahl:[{b:'twint', a:110, d:'2026-11-27'}]}]},
    {id:'u3', d:'2026-11-28', posten:[{id:'q3', kid:'l', a:95, zahl:[{b:'ueberw', a:95, d:'2026-11-29'}]}]},
    {id:'u4', d:'2026-11-29', posten:[{id:'q4', kid:'l', a:95, zahl:[{b:'bar', a:95, d:'2026-11-29'}]}]},
  ]};
eq('Abgehakt gilt als bezahlt', B.offenePosten(S2).map(o => o.p.id), ['q1']);
eq('Für den Kontoauszug zählen Twint und Überweisung noch nicht, bar schon', B.offenePosten(S2, true).map(o => [o.p.id, o.offen, o.erw]), [['q1',110,false],['q2',110,true],['q3',95,true]]);
eq('bezahltVon ohne Erwartete', [B.bezahltVon(S2.termine[1].posten[0]), B.bezahltVon(S2.termine[1].posten[0], true)], [110, 0]);
m = B.zuordnen({d:'2026-12-01', a:110, t:'Gutschrift TWINT von Anna Brunner'}, S2);
eq('Twint-Gutschrift geht zum abgehakten Posten, nicht zum älteren offenen', [m.stufe, m.alloc.map(x => x.o.p.id), m.grund], ['sicher', ['q2'], 'Name und Betrag passen (war schon von Hand abgehakt)']);
m = B.zuordnen({d:'2026-12-01', a:220, t:'Gutschrift TWINT von Anna Brunner'}, S2);
eq('Beide zusammen', [m.stufe, m.alloc.map(x => x.o.p.id).sort(), m.grund], ['sicher', ['q1','q2'], 'Name und Betrag passen']);
m = B.zuordnen({d:'2026-12-01', a:95, t:'Gutschrift Marco Frei'}, S2);
eq('Überweisung von Hand abgehakt, Nachname passt', [m.stufe, m.kid, m.alloc.map(x => x.o.p.id)], ['sicher', 'l', ['q3']]);
m = B.zuordnen({d:'2026-12-01', a:95, t:'Gutschrift Marco Rossi'}, S2);
eq('Fremder Name: nur der Betrag passt zur Überweisung', [m.stufe, m.kid, m.alloc.map(x => x.o.p.id)], ['vorschlag', 'l', ['q3']]);
eq('Zahlarten', [B.vonHand({b:'bar'}), B.vonHand({b:'twint'}), B.vonHand({b:'x7k2m9qa'}), B.erwartet({b:'bar'}), B.erwartet({b:'ueberw'})], [true, true, false, false, true]);
eq('Umlaute', B.norm('Müller-Lüdi Zoë'), 'mueller luedi zoe');
eq('Zahler-Schlüssel', B.zahlerKey('Gutschrift TWINT von Ueli Graf'), 'ueli graf');
eq('Zahler-Schlüssel ohne TWINT-Vorsatz', B.zahlerKey('TWINT Gutschrift von Lea Frei +41790000000'), 'lea frei');

// --- ZKB-Buchungstexte (erfundene Namen) ---
const zkb = s => B.cleanBankText(s);
eq('ZKB: Karte weg, Laden bleibt', zkb('Einkauf ZKB Visa Debit Card Nr. xxxx 1234 Bäckerei Muster 0000 Musterdorf'), {t: 'Einkauf Bäckerei Muster 0000 Musterdorf', ref: null});
eq('ZKB: TWINT-Gutschrift', zkb('Gutschrift TWINT: BEISPIEL, LEA +41790000001, Auftrags-Nr. 2'), {t: 'TWINT Gutschrift BEISPIEL, LEA', ref: null});
eq('ZKB: TWINT-Belastung ohne Nachname', zkb('Belastung TWINT: , MAX TEST +41790000002, Auftrags-Nr. 1'), {t: 'TWINT Belastung MAX TEST', ref: null});
eq('ZKB: Überweisung mit Auftragsnummer', zkb('Gutschrift, Auftrags-Nr. Z261234567890 Muster-Test, Anna Dorfstrasse 1 8000 Zürich CH'), {t: 'Gutschrift Muster-Test, Anna Dorfstrasse 1 8000 Zürich CH', ref: 'Z261234567890'});
eq('ZKB: Lastschrift', zkb('Belastung (1) Lastschrift mit Widerspruch, Auftrags-Nr. Z269876543210 Beispiel Kartenfirma AG'), {t: 'Lastschrift Beispiel Kartenfirma AG', ref: 'Z269876543210'});
eq('ZKB: Dauerauftrag', zkb('Belastung (4) Dauerauftrag, Auftrags-Nr. Z261111111111'), {t: 'Belastung Dauerauftrag', ref: 'Z261111111111'});
eq('ZKB: Zahler-Schlüssel TWINT mit Vorname', B.zahlerKey('TWINT Gutschrift BEISPIEL, LEA'), 'beispiel lea');
eq('ZKB: Zahler-Schlüssel Überweisung ohne Adresse', B.zahlerKey('Gutschrift Muster-Test, Anna Dorfstrasse 1 8000 Zürich CH'), 'muster-test anna');
eq('ZKB: Name „NACHNAME, VORNAME“ passt zur Kundin', B.nameScore({name: 'Lea Beispiel'}, 'TWINT Gutschrift BEISPIEL, LEA', 'beispiel'), 3);
eq('ZKB: Ausgaben-Schlüssel ohne Karte', B.payeeKey('Einkauf Bäckerei Muster 0000 Musterdorf'), 'bäckerei muster musterdorf');

// --- Wer hat bezahlt? (erfundene Namen) ---
eq('Name aus „NACHNAME, VORNAME“', B.absender('TWINT Gutschrift BEISPIEL, LEA'), {name: 'Lea Beispiel', key: 'beispiel lea', rest: ''});
eq('Zwei Vornamen', B.absender('TWINT Gutschrift MUSTER, ANNA MARIA').name, 'Anna Maria Muster');
eq('Doppelname', B.absender('TWINT Gutschrift MEIER HUBER, ERIKA').name, 'Erika Meier Huber');
eq('Überweisung: Adresse abgetrennt', B.absender('Gutschrift Muster-Test, Anna Dorfstrasse 1 8000 Zürich CH'), {name: 'Anna Muster-Test', key: 'muster-test anna', rest: 'Dorfstrasse 1 8000 Zürich CH'});
eq('Überweisung ohne Komma', B.absender('Gutschrift Lea Sara Beispiel Bergstrasse 53 8810 Musterdorf CH').name, 'Lea Sara Beispiel');
eq('„VON“ gross gehört zum Namen', B.absender('TWINT Gutschrift VON TESTHAUSEN ALT-M').name, 'Von Testhausen Alt-M');
eq('„von“ klein ist der Vorsatz', B.absender('Gutschrift TWINT von Ueli Graf').name, 'Ueli Graf');
eq('Name im zweiten Textteil', B.absender('Gutschrift · Claudia Meier').name, 'Claudia Meier');
eq('Gleicher Nachname, verschiedene Schlüssel', B.zahlerKey('TWINT Gutschrift MUSTER, LEA') === B.zahlerKey('TWINT Gutschrift MUSTER, ANNA'), false);
eq('Gemerkt mit Vorname', B.nameScore({name: 'Lea Beispiel', zahler: ['beispiel lea']}, 'TWINT Gutschrift BEISPIEL, LEA', 'beispiel lea'), 4);
eq('Früher gemerkter Nachname gilt weiter', B.nameScore({name: 'Lea Muster', zahler: ['beispiel']}, 'TWINT Gutschrift BEISPIEL, LEA', 'beispiel lea'), 4);
eq('Lohn, Rückerstattung, Zins: keine Behandlung', ['Salär Kanton Beispiel Platz 1 8000 Zürich CH', 'Rückerstattung Online-Einkauf Shop GmbH', 'Gutschrift Lohn November Schule Muster', 'Zinsgutschrift'].map(B.keinePhysio), [true, true, true, true]);
eq('Zahlungen von Personen sind keine Ausnahme', ['TWINT Gutschrift LOHNER, ANNA', 'TWINT Gutschrift BEISPIEL, LEA', 'Gutschrift Marco Rossi'].map(B.keinePhysio), [false, false, false]);

// --- Ganzer Name: sicher, auch ohne offene Behandlung ---
const S3 = {kundinnen: [{id:'b', name:'Lea Beispiel'}, {id:'m', name:'Tina Muster'}, {id:'n', name:'Nora Muster'}], termine: [{id:'v1', d:'2026-11-20', posten:[{id:'r1', kid:'m', a:90}]}]};
m = B.zuordnen({d:'2026-12-01', a:90, t:'TWINT Gutschrift BEISPIEL, LEA'}, S3);
eq('Ganzer Name, nichts offen → sicher, ohne Posten', [m.stufe, m.kid, m.alloc.length], ['sicher', 'b', 0]);
m = B.zuordnen({d:'2026-12-01', a:90, t:'TWINT Gutschrift MUSTER, PETRA'}, S3);
eq('Nur Nachname, zwei Kundinnen → Betrag entscheidet, Vorschlag', [m.stufe, m.kid], ['vorschlag', 'm']);
m = B.zuordnen({d:'2026-12-01', a:90, t:'TWINT Gutschrift FREMD, OTTO'}, S3);
eq('Fremder Name, nur der Betrag passt', [m.stufe, m.kid, m.nurBetrag], ['vorschlag', 'm', true]);
m = B.zuordnen({d:'2026-12-01', a:35, t:'TWINT Gutschrift FREMD, OTTO'}, S3);
eq('Fremder Name, Betrag passt nicht → unklar', [m.stufe, m.kid], ['unklar', null]);

console.log(bad ? `${bad} Fehler, ${ok} ok` : `Alle ${ok} Tests ok`);
process.exit(bad ? 1 : 0);
