// Tests für abgleich.js mit nachgebautem Firestore: node test/abgleich.test.js
const {erzeugeAbgleich} = require('../www/abgleich.js');
const {fakeFirestore} = require('./fake-firestore.js');
let ok = 0, bad = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if(g === w) ok++; else { bad++; console.log('✗', name, '\n  erwartet', w, '\n  erhalten', g); } };

let zeit = Date.UTC(2026, 11, 4, 9, 0, 0); const uhr = () => zeit;
const FS = fakeFirestore({uhr});
const leer = () => ({v: 1, kundinnen: [], pferde: [], termine: [], tx: [], regeln: {ausgaben: {}, privatEin: {}}, kat: ['Diverses'], einst: {inhaberin: '', mahnTage: 30}, sicherung: '', letzterImport: null, demo: false});
const speicher = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v))}; };
function geraet(S, fetch = FS.fetch){
  const g = {S, n: 0};
  g.A = erzeugeAbgleich({fetch, speicher: speicher(), krypto: globalThis.crypto, uhr, planen: () => 0, konfig: {projectId: 'test', apiKey: 'k', url: 'http://fake/v1'}});
  g.A.start({daten: () => g.S, angewendet: n => g.n += n});
  return g;
}
// Vergleichbare Form der Daten (Reihenfolge in Listen egal)
const form = S => JSON.stringify(Object.assign({}, S, ...['kundinnen', 'pferde', 'termine', 'tx'].map(l => ({[l]: S[l].slice().sort((a, b) => a.id.localeCompare(b.id))}))));
const termin = (id, d, z, kid, a) => ({id, d, z, dauer: 60, typ: 'beh', text: '', ort: 'Hof Test', posten: [{id: 'p' + id, pid: 'h1', kid, art: 'Behandlung', a, zahl: []}]});

(async () => {
  // --- Code ---
  const A0 = geraet(leer());
  const code = A0.A.neuerCode();
  eq('Code: 5 Gruppen à 4 Zeichen', /^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/.test(code), true);
  eq('Code gültig', A0.A.pruefeCode(code), true);
  eq('Klein geschrieben, ohne Striche: gültig', A0.A.pruefeCode(code.toLowerCase().replace(/-/g, ' ')), true);
  const falsch = code.slice(0, 2) + (code[2] === '7' ? '8' : '7') + code.slice(3);
  eq('Ein Tippfehler wird erkannt', A0.A.pruefeCode(falsch), false);
  eq('O statt 0 geht', A0.A.pruefeCode(code.replace(/0/g, 'O')), true);
  eq('Zu kurz: ungültig', A0.A.pruefeCode(code.slice(0, 20)), false);

  // --- Erstes Gerät mit Daten ---
  const SA = leer(); SA.einst.inhaberin = 'Erika Muster';
  SA.kundinnen.push({id: 'k1', name: 'Anna Beispiel', tel: '079 000 00 00', ort: 'Hof Test', preis: 110, notiz: '', zahler: []});
  SA.pferde.push({id: 'h1', name: 'Fuego', kid: 'k1'});
  SA.termine.push(termin('t1', '2026-12-01', '09:00', 'k1', 110), termin('t2', '2026-12-02', '10:00', 'k1', 110));
  SA.termine[0].posten[0].zahl.push({b: 'twint', a: 110, d: '2026-12-01'});
  SA.tx.push({id: 'x1', d: '2026-12-01', a: -45.5, t: 'Migros', acc: 'Privatkonto', st: 'ges', kat: 'Diverses'});
  const A = geraet(SA);
  let r = await A.A.einschalten(code);
  eq('Gerät 1: alles gesendet (5 Einträge + Einstellungen, Regeln, Kategorien, Angaben)', [r.geholt, r.gesendet], [0, 9]);
  eq('Im Online-Speicher 9 Dokumente', FS.docs.size, 9);
  const roh = JSON.stringify([...FS.docs]);
  eq('Online nichts lesbar (keine Namen, Pferde, Beträge)', ['Anna', 'Erika', 'Fuego', 'Migros', '079', 'termine', '110'].filter(w => roh.includes(w)), []);

  // --- Zweites Gerät, leer ---
  zeit += 1000;
  const B = geraet(leer());
  r = await B.A.einschalten(code);
  eq('Gerät 2 hat danach dieselben Daten', form(B.S), form(A.S));
  eq('Gerät 2 musste nichts senden', r.gesendet, 0);
  eq('Nochmals abgleichen: nichts zu tun', [await A.A.jetzt(), await B.A.jetzt()].map(x => [x.geholt, x.gesendet]), [[0, 0], [0, 0]]);

  // --- Beide ändern Verschiedenes ---
  zeit += 1000; A.S.termine.find(t => t.id === 't1').z = '11:00'; A.A.gespeichert();
  zeit += 1000; B.S.termine.push(termin('t3', '2026-12-08', '08:00', 'k1', 110)); B.A.gespeichert();
  zeit += 1000; await A.A.jetzt(); zeit += 1000; await B.A.jetzt(); zeit += 1000; await A.A.jetzt();
  eq('Beide Änderungen auf beiden Geräten', [A.S.termine.find(t => t.id === 't1').z, B.S.termine.find(t => t.id === 't1').z, A.S.termine.some(t => t.id === 't3')], ['11:00', '11:00', true]);
  eq('Gleiche Daten', form(A.S), form(B.S));

  // --- Löschen ---
  zeit += 1000; A.S.termine = A.S.termine.filter(t => t.id !== 't2'); A.A.gespeichert();
  zeit += 1000; await A.A.jetzt(); zeit += 1000; await B.A.jetzt(); zeit += 1000; await B.A.jetzt(); await A.A.jetzt();
  eq('Gelöscht auf beiden, kommt nicht zurück', [A.S.termine.some(t => t.id === 't2'), B.S.termine.some(t => t.id === 't2')], [false, false]);

  // --- Gleicher Eintrag auf beiden geändert: die spätere Änderung gilt ---
  zeit += 1000; A.S.termine.find(t => t.id === 't1').text = 'von A'; A.A.gespeichert();
  zeit += 1000; B.S.termine.find(t => t.id === 't1').text = 'von B (später)'; B.A.gespeichert();
  zeit += 1000; await A.A.jetzt();          // A sendet zuerst, seine Änderung ist aber älter
  zeit += 1000; await B.A.jetzt(); zeit += 1000; await A.A.jetzt();
  eq('Spätere Änderung gewinnt, auch wenn sie später gesendet wird', [A.S.termine.find(t => t.id === 't1').text, B.S.termine.find(t => t.id === 't1').text], ['von B (später)', 'von B (später)']);
  zeit += 1000; B.S.kundinnen[0].tel = '079 111 11 11'; B.A.gespeichert();
  zeit += 1000; A.S.kundinnen[0].tel = '079 222 22 22'; A.A.gespeichert();
  zeit += 1000; await B.A.jetzt(); zeit += 1000; await A.A.jetzt(); zeit += 1000; await B.A.jetzt();
  eq('Umgekehrt ebenso', [A.S.kundinnen[0].tel, B.S.kundinnen[0].tel], ['079 222 22 22', '079 222 22 22']);

  // --- Viele Einträge (mehrere Pakete mit derselben Serverzeit, mehrere Seiten) ---
  zeit += 1000;
  for(let i = 0; i < 650; i++) A.S.termine.push(termin('v' + i, '2027-01-' + String(1 + i % 28).padStart(2, '0'), '08:00', 'k1', 100));
  A.A.gespeichert(); r = await A.A.jetzt();
  eq('650 neue Termine gesendet', r.gesendet, 650);
  zeit += 1000; await B.A.jetzt();
  eq('Gerät 2 hat alle', B.S.termine.length, A.S.termine.length);
  zeit += 1000; const C = geraet(leer()); await C.A.einschalten(code);
  eq('Drittes Gerät holt alles auf einmal (Seiten à 300)', form(C.S), form(A.S));

  // --- Falscher Code: sieht nichts ---
  const D = geraet(leer()); r = await D.A.einschalten(A0.A.neuerCode());
  eq('Anderer Code: leer, kein Fehler', [r.geholt, D.S.termine.length, r.fehler || ''], [0, 0, '']);

  // --- Kein Internet ---
  const E = geraet(leer(), async () => { throw new TypeError('Failed to fetch'); });
  r = await E.A.einschalten(code);
  eq('Ohne Internet: Hinweis, kein Absturz', r.fehler, 'Kein Internet. Der Abgleich holt das nach.');
  eq('Status zeigt den Hinweis', E.A.status().fehler, 'Kein Internet. Der Abgleich holt das nach.');

  // --- Verändertes Dokument wird übersprungen ---
  const [n0, d0] = [...FS.docs][0]; const kopie = JSON.parse(JSON.stringify(d0));
  d0.fields.d.stringValue = (d0.fields.d.stringValue[0] === 'A' ? 'B' : 'A') + d0.fields.d.stringValue.slice(1);
  const F = geraet(leer()); r = await F.A.einschalten(code);
  const anz = S => S.kundinnen.length + S.pferde.length + S.termine.length + S.tx.length;
  eq('Ein kaputtes Dokument: übersprungen, der Rest kommt an', [r.kaputt, anz(A.S) - anz(F.S) <= 1, !r.fehler], [1, true, true]);
  FS.docs.set(n0, kopie);

  // --- Ausschalten ---
  A.A.ausschalten();
  eq('Ausgeschaltet', [A.A.aktiv(), A.A.status().code], [false, '']);
  const vorher = FS.anzahl(); A.S.termine.push(termin('z1', '2027-02-01', '08:00', 'k1', 100)); A.A.gespeichert(); await A.A.jetzt();
  eq('Ausgeschaltet: keine Anfragen mehr', FS.anzahl(), vorher);

  // --- Code prüfen, bevor ein Gerät dazukommt ---
  eq('Code mit Daten: da', await B.A.gibtEs(code), {da: true});
  eq('Neuer Code: nichts da', await B.A.gibtEs(A0.A.neuerCode()), {da: false});
  eq('Code prüfen ohne Internet: Hinweis', await E.A.gibtEs(code), {fehler: 'Kein Internet. Der Abgleich holt das nach.'});

  // --- Alte Einträge werden nicht bei jedem Abgleich wieder gelesen ---
  zeit += 10 * 60000; await B.A.jetzt();
  const n1 = FS.anzahl(); zeit += 30000; r = await B.A.jetzt();
  eq('Nichts Neues: eine Anfrage, nichts geholt', [FS.anzahl() - n1, r.total], [1, 0]);

  // --- Leeres Gerät richtet den Abgleich ein, das Gerät mit den Daten kommt dazu ---
  const code2 = A0.A.neuerCode();
  const L1 = geraet(leer()); zeit += 1000;
  r = await L1.A.einschalten(code2, {stand: 0});
  eq('Leeres Gerät: nur Einstellungen gesendet', r.gesendet, 4);
  const SV = leer(); SV.einst.inhaberin = 'Erika Muster'; SV.kat = ['Diverses', 'Futter'];
  SV.regeln.ausgaben['Migros'] = {st: 'priv'}; SV.kundinnen.push({id: 'q1', name: 'Bea Test', tel: '', ort: '', preis: 90, notiz: '', zahler: []});
  const V1 = geraet(SV); zeit += 1000;
  r = await V1.A.einschalten(code2, {stand: zeit - 86400000, verbinden: true});   // vor einem Tag zuletzt geändert, aber neuer als die Leer-Vorgaben
  zeit += 1000; await L1.A.jetzt();
  eq('Eigene Einstellungen bleiben, auch auf dem leeren Gerät', [V1.S.einst.inhaberin, L1.S.einst.inhaberin], ['Erika Muster', 'Erika Muster']);
  eq('Regeln bleiben', [!!V1.S.regeln.ausgaben['Migros'], !!L1.S.regeln.ausgaben['Migros']], [true, true]);
  eq('Kategorien zusammengelegt, „Futter“ bleibt', [V1.S.kat.includes('Futter'), L1.S.kat.includes('Futter'), L1.S.kat.includes('Fahrzeug & Fahrten') === V1.S.kat.includes('Fahrzeug & Fahrten')], [true, true, true]);
  eq('Kundin angekommen', L1.S.kundinnen.map(k => k.name), ['Bea Test']);

  // --- Gerät mit Daten richtet ein, ein zweites ersetzt seine Daten (stand 0): dessen Vorgaben überschreiben nichts ---
  const code3 = A0.A.neuerCode();
  const SW = leer(); SW.einst.inhaberin = 'Erika Muster'; SW.regeln.privatEin['Mama'] = 1; SW.geaendert = new Date(zeit - 3600000).toISOString();
  const W1 = geraet(SW); zeit += 1000; await W1.A.einschalten(code3, {stand: Date.parse(SW.geaendert)});
  const W2 = geraet(leer()); zeit += 1000; await W2.A.einschalten(code3, {stand: 0});
  zeit += 1000; await W1.A.jetzt();
  eq('Neues Gerät übernimmt Einstellungen und Regeln', [W2.S.einst.inhaberin, !!W2.S.regeln.privatEin['Mama'], W1.S.einst.inhaberin], ['Erika Muster', true, 'Erika Muster']);

  console.log(bad ? `${bad} Fehler, ${ok} ok` : `Alle ${ok} Tests ok`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('Abbruch:', e); process.exit(2); });
