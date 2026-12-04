// Tests für pdf.js: node test/pdf.test.js
// Baut kleine PDF-Dateien im Aufbau eines ZKB-Monatsauszugs, mit erfundenen Namen und Beträgen, in mehreren
// technischen Varianten (Schriftarten, gedrehte Seite, Formular-Objekt, Objekt-Stream, falsche Längen).
const zlib = require('zlib');
const PdfAuszug = require('../www/pdf.js'), B = require('../www/bank.js');
let ok = 0, bad = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if(g === w) ok++; else { bad++; console.log('✗', name, '\n  erwartet', w, '\n  erhalten', g); } };

/* ---------- Kleiner PDF-Schreiber für die Tests ---------- */
const breite = c => c === ' ' ? 278 : /[0-9]/.test(c) ? 556 : /[A-ZÄÖÜ]/.test(c) ? 667 : 500;
const textBreite = (s, size) => [...s].reduce((a, c) => a + breite(c), 0) / 1000 * size;
// seiten: Listen von {x, y, s, size, r}: x/y in Anzeige-Koordinaten (oben links), r = rechtsbündig bis x
function pdfBauen(seiten, o = {}){
  const W = 842, H = 595, winansi = o.schrift === 'winansi';
  const alle = [...new Set(seiten.flat().map(e => e.s).join(''))].filter(c => !/[0-9]/.test(c)).sort();
  const code = new Map(); [...'0123456789'].forEach((c, i) => code.set(c, 0x100 + i)); alle.forEach((c, i) => code.set(c, 0x200 + i));
  const enc = s => winansi
    ? '(' + [...s].map(c => c === '(' || c === ')' || c === '\\' ? '\\' + c : c.charCodeAt(0) > 126 ? '\\' + c.charCodeAt(0).toString(8) : c).join('') + ')'
    : '<' + [...s].map(c => code.get(c).toString(16).padStart(4, '0')).join('') + '>';
  const inhalt = seite => seite.map((e, k) => {
    const size = e.size || 7, x = e.r ? e.x - textBreite(e.s, size) : e.x;
    const tm = o.drehen ? `0 1 -1 0 ${e.y} ${x}` : `1 0 0 1 ${x} ${H - e.y}`;
    const a = e.s.slice(0, Math.ceil(e.s.length / 2)), b = e.s.slice(a.length);
    const zeig = e.s.length > 14 ? (k % 2 ? `${enc(a)} Tj ${enc(b)} Tj` : `[${enc(a)} -30 ${enc(b)}] TJ`) : `${enc(e.s)} Tj`;
    return `BT /F1 ${size} Tf ${tm} Tm ${zeig} ET`;
  }).join('\n');

  const objs = [];   // [nummer, dict, streamBytes?]
  const strom = (n, dict, text) => { const d = zlib.deflateSync(Buffer.from(text, 'latin1')); objs.push([n, dict.replace('<<', '<< /Filter /FlateDecode'), d]); };
  const n = seiten.length, PAGE0 = 10;
  objs.push([1, '<< /Type /Catalog /Pages 2 0 R >>']);
  const box = o.drehen ? `[0 0 ${H} ${W}]` : `[0 0 ${W} ${H}]`;
  objs.push([2, `<< /Type /Pages /Count ${n} /Kids [${seiten.map((s, i) => `${PAGE0 + 3*i} 0 R`).join(' ')}] /MediaBox ${box}${o.drehen ? ' /Rotate 90' : ''} /Resources << /Font << /F1 3 0 R >> >> >>`]);
  const fontObjs = [];
  if(winansi){
    const w = Array.from({length: 224}, (_, i) => breite(String.fromCharCode(32 + i)));
    fontObjs.push([3, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 32 /LastChar 255 /Widths [${w.join(' ')}] /Encoding << /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [228 /adieresis 252 /udieresis] >> >>`]);
  } else {
    fontObjs.push([3, '<< /Type /Font /Subtype /Type0 /BaseFont /Test /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 5 0 R >>']);
    fontObjs.push([4, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Test /DW 1000 /W [256 [${Array(10).fill(556).join(' ')}] 512 [${alle.map(breite).join(' ')}]] >>`]);
    const hex = c => c.charCodeAt(0).toString(16).padStart(4, '0');
    strom(5, '<< /Length %L >>', `/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfrange <0100> <0109> <0030> endbfrange\n${alle.length} beginbfchar\n${alle.map(c => `<${code.get(c).toString(16).padStart(4, '0')}> <${hex(c)}>`).join('\n')}\nendbfchar\nendcmap CMapName currentdict /CMap defineresource pop end end`);
  }
  if(o.objStm){
    const kopf = fontObjs.map(([nr], i) => `${nr} ${i * 400}`).join(' ') + ' ';
    const body = fontObjs.map(([, d]) => d.padEnd(400)).join('');
    strom(90, `<< /Type /ObjStm /N ${fontObjs.length} /First ${kopf.length} /Length %L >>`, kopf + body);
  } else objs.push(...fontObjs);
  seiten.forEach((s, i) => {
    const nr = PAGE0 + 3*i, text = inhalt(s);
    if(o.formular){
      objs.push([nr, `<< /Type /Page /Parent 2 0 R /Contents ${nr+1} 0 R /Resources << /XObject << /X1 ${nr+2} 0 R >> >> >>`]);
      strom(nr + 1, '<< /Length %L >>', 'q 0.5 0 0 0.5 0 0 cm /X1 Do Q');
      strom(nr + 2, `<< /Type /XObject /Subtype /Form /BBox [0 0 ${W} ${H}] /Matrix [2 0 0 2 0 0] /Resources << /Font << /F1 3 0 R >> >> /Length %L >>`, text);
    } else {
      objs.push([nr, `<< /Type /Page /Parent 2 0 R /Contents [${nr+1} 0 R] >>`]);
      strom(nr + 1, '<< /Length %L >>', text);
    }
  });
  // Schreiben (Länge direkt, als Verweis oder absichtlich falsch)
  const teile = [Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1')]; let pos = teile[0].length, extra = 200;
  const add = b => { teile.push(b); pos += b.length; };
  const ofs = {};
  for(const [nr, dict, daten] of objs.sort((a, b) => a[0] - b[0])){
    let d = dict;
    if(daten){
      if(o.laenge === 'verweis'){ const ln = extra++; d = d.replace('%L', `${ln} 0 R`); ofs[ln] = pos; add(Buffer.from(`${ln} 0 obj\n${daten.length}\nendobj\n`, 'latin1')); }
      else d = d.replace('%L', String(o.laenge === 'falsch' ? daten.length + 7 : daten.length));
    }
    ofs[nr] = pos;
    add(Buffer.from(`${nr} 0 obj\n${d}\n`, 'latin1'));
    if(daten){ add(Buffer.from('stream\r\n', 'latin1')); add(daten); add(Buffer.from('\r\nendstream\n', 'latin1')); }
    add(Buffer.from('endobj\n', 'latin1'));
  }
  const xref = pos, nums = Object.keys(ofs).map(Number), size = Math.max(...nums) + 1;
  let x = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for(let k = 1; k < size; k++) x += ofs[k] != null ? `${String(ofs[k]).padStart(10, '0')} 00000 n \n` : '0000000000 65535 f \n';
  add(Buffer.from(`${x}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(teile);
}

/* ---------- Erfundener Auszug im ZKB-Aufbau ---------- */
const SP = {datum: 57, text: 94, preis: 480, bel: 567, gut: 670, val: 716, saldo: 796};
function kopf(y){ return [{x: SP.datum, y, s: 'Datum'}, {x: SP.text, y, s: 'Geschäftsvorgang'}, {x: SP.preis, y, s: 'Preis', r: 1}, {x: SP.bel, y, s: 'Belastung', r: 1},
  {x: SP.gut, y, s: 'Gutschrift', r: 1}, {x: SP.val, y, s: 'Valuta', r: 1}, {x: SP.saldo, y, s: 'Saldo', r: 1}]; }
function zeile(y, datum, text, {preis, bel, gut, val, saldo} = {}){
  const e = [{x: SP.datum, y, s: datum}, {x: SP.text, y, s: text}];
  if(preis) e.push({x: SP.preis, y, s: preis, r: 1}); if(bel) e.push({x: SP.bel, y, s: bel, r: 1}); if(gut) e.push({x: SP.gut, y, s: gut, r: 1});
  if(val) e.push({x: SP.val, y, s: val, r: 1}); if(saldo) e.push({x: SP.saldo, y, s: saldo, r: 1});
  return e;
}
const fuss = y => [{x: 57, y, s: 'ABCDEFGHIJKLMNOPABCDEF', size: 4}, {x: 57, y: y + 4, s: 'ABCDEFGHIJKLMNOPABCDEF', size: 4}, {x: 106, y: y + 2, s: 'OY5200 1.234.567-8 12345'},
  {x: 796, y, s: 'Zürcher Kantonalbank', r: 1}, {x: 796, y: y + 9, s: 'Versand 011/2026', r: 1}];
const seiten = [
  [{x: 57, y: 300, s: 'Ihr Konto auf einen Blick', size: 14}, {x: 57, y: 330, s: 'Kontobewegungen'}, {x: 540, y: 330, s: 'CHF', r: 1},
   {x: 57, y: 340, s: 'Anfangssaldo per 31.10.2026'}, {x: 540, y: 340, s: "1'000.00", r: 1}, ...fuss(560)],
  [...kopf(180),
   ...zeile(190, '31.10.26', 'Saldovortrag', {preis: '0.00', saldo: "1'000.00"}),
   ...zeile(200, '02.11.26', 'Einkauf ZKB Visa Debit Card Nr. xxxx 1234 Bäckerei Muster 0000 Musterdorf', {bel: '12.50', val: '31.10.26', saldo: '987.50'}),
   ...zeile(210, '02.11.26', 'Gutschrift TWINT: BEISPIEL, LEA +41790000001, Auftrags-Nr. 2', {gut: '120.00', val: '01.11.26', saldo: "1'107.50"}),
   ...zeile(220, '03.11.26', 'Gutschrift, Auftrags-Nr. Z261234567890', {gut: "2'450.00", val: '03.11.26', saldo: "3'557.50"}),
   {x: SP.text, y: 229.5, s: 'Muster-Test, Anna  Dorfstrasse 1  8000 Zürich  CH'},
   ...zeile(239, '04.11.26', 'Online-Einkauf ZKB Visa Debit Card Nr. xxxx 1234 Beispiel Shop 00000 Berlin', {bel: '89.90', val: '02.11.26', saldo: "3'467.60"}),
   {x: SP.text, y: 248.5, s: 'DEU,'},
   ...zeile(258, '05.11.26', 'Online-Einkauf ZKB Visa Debit Card Nr. xxxx 1234 TESTFIRMA LTD 00000 London', {bel: '56.60', val: '04.11.26', saldo: "3'411.00"}),
   {x: SP.text, y: 267.5, s: 'GBR, GBP 50.00 abgerechnet in CHF 1.12 (04.11.2026), Kommission CHF 0.60'},
   ...zeile(277, '05.11.26', 'Belastung TWINT: , MAX TEST +41790000002, Auftrags-Nr. 1', {bel: '20.00', val: '05.11.26', saldo: "3'391.00"}),
   ...fuss(560)],
  [...kopf(180),
   ...zeile(190, '27.11.26', 'Belastung (1) Lastschrift mit Widerspruch, Auftrags-Nr. Z269876543210', {bel: "1'234.56", val: '27.11.26', saldo: "2'156.44"}),
   {x: SP.text, y: 199.5, s: 'Beispiel Kartenfirma AG'}, {x: SP.text + 95, y: 199.5, s: 'Teststrasse 5'}, {x: SP.text + 160, y: 199.5, s: '8050 Zürich'},
   ...zeile(209, '30.11.26', 'Gutschrift TWINT: KUNDIN, ERIKA +41790000003, Auftrags-Nr. 2', {gut: '90.00', val: '30.11.26', saldo: "2'246.44"}),
   {x: SP.text, y: 219, s: 'Additionen'}, {x: SP.preis, y: 219, s: '0.00', r: 1}, {x: SP.bel, y: 219, s: "1'413.56", r: 1}, {x: SP.gut, y: 219, s: "2'660.00", r: 1},
   {x: SP.text, y: 229, s: 'Schlusssaldo zu Ihren Gunsten'}, {x: SP.saldo, y: 229, s: "2'246.44", r: 1},
   {x: 57, y: 250, s: 'Sie haben das Recht, gegen die LSV-Belastung Widerspruch einzulegen.'},
   ...fuss(560)],
];

const ERWARTET = [
  {d: '2026-11-02', a: -12.5, t: 'Einkauf Bäckerei Muster 0000 Musterdorf'},
  {d: '2026-11-02', a: 120, t: 'TWINT Gutschrift BEISPIEL, LEA', tel: '+41790000001'},
  {d: '2026-11-03', a: 2450, t: 'Gutschrift Muster-Test, Anna Dorfstrasse 1 8000 Zürich CH', ref: 'Z261234567890'},
  {d: '2026-11-04', a: -89.9, t: 'Online-Einkauf Beispiel Shop 00000 Berlin DEU'},
  {d: '2026-11-05', a: -56.6, t: 'Online-Einkauf TESTFIRMA LTD 00000 London GBR, GBP 50.00 abgerechnet in CHF 1.12 (04.11.2026), Kommission CHF 0.60'},
  {d: '2026-11-05', a: -20, t: 'TWINT Belastung MAX TEST'},
  {d: '2026-11-27', a: -1234.56, t: 'Lastschrift Beispiel Kartenfirma AG Teststrasse 5 8050 Zürich', ref: 'Z269876543210'},
  {d: '2026-11-30', a: 90, t: 'TWINT Gutschrift KUNDIN, ERIKA', tel: '+41790000003'},
].map(t => ({d: t.d, a: t.a, t: t.t, acc: 'Privatkonto', ...(t.ref ? {ref: t.ref} : {}), ...(t.tel ? {tel: t.tel} : {})}));

if(require.main === module) (async () => {
  const varianten = {
    'Type0-Schrift': {},
    'Seite gedreht': {drehen: true},
    'Einfache Schrift (WinAnsi)': {schrift: 'winansi'},
    'Formular, Objekt-Stream, Länge als Verweis': {formular: true, objStm: true, laenge: 'verweis'},
    'Falsche Stream-Längen': {laenge: 'falsch'},
  };
  for(const [name, o] of Object.entries(varianten)){
    const r = await PdfAuszug.lesen(pdfBauen(seiten, o));
    eq(`${name}: Bank und Seiten`, [r.bank, r.seiten], ['ZKB', 3]);
    eq(`${name}: Kopfzeile`, r.rows[0], ['Datum', 'Buchungstext', 'Preis', 'Belastung', 'Gutschrift', 'Valuta', 'Saldo']);
    eq(`${name}: Saldovortrag als Zeile`, r.rows[1], ['31.10.26', 'Saldovortrag', '0.00', '', '', '', "1'000.00"]);
    const im = B.detectImport(r.rows, 'auszug.pdf');
    eq(`${name}: Buchungen`, B.importRowsOf(im, 'Privatkonto'), ERWARTET);
    eq(`${name}: Saldo-Kontrolle`, B.saldoCheck(im), {n: 7, ok: 7, bad: 0, last: {d: '2026-11-30', v: 2246.44}});
  }

  // Daten ohne Jahr (z.B. LUKB): Jahr aus dem Auszugszeitraum, auch über den Jahreswechsel
  const lukb = [[{x: 57, y: 100, s: 'Kontoauszug 01.12.2026 - 31.01.2027'},
    {x: 57, y: 180, s: 'Datum'}, {x: 94, y: 180, s: 'Text'}, {x: 567, y: 180, s: 'Belastung', r: 1}, {x: 670, y: 180, s: 'Gutschrift', r: 1}, {x: 796, y: 180, s: 'Saldo', r: 1},
    {x: 57, y: 190, s: '28.12.'}, {x: 94, y: 190, s: 'Gutschrift Anna Beispiel'}, {x: 670, y: 190, s: '100.00', r: 1}, {x: 796, y: 190, s: '600.00', r: 1},
    {x: 57, y: 200, s: '03.01.'}, {x: 94, y: 200, s: 'Einkauf Laden'}, {x: 567, y: 200, s: '50.00', r: 1}, {x: 796, y: 200, s: '550.00', r: 1}]];
  const rl = await PdfAuszug.lesen(pdfBauen(lukb));
  eq('Ohne Jahr: Jahr ergänzt', B.importRowsOf(B.detectImport(rl.rows, 'x.pdf')).map(t => [t.d, t.a]), [['2026-12-28', 100], ['2027-01-03', -50]]);
  eq('Unbekannte Bank: leer', rl.bank, '');

  // Ohne Tabelle, kein PDF, verschlüsselt
  const leer = await PdfAuszug.lesen(pdfBauen([seiten[0]]));
  eq('Ohne Buchungstabelle: keine Zeilen', leer.rows, []);
  let fehler = '';
  try{ await PdfAuszug.lesen(Buffer.from('Datum;Betrag\n')); }catch(e){ fehler = e.message; }
  eq('Kein PDF erkannt', fehler, 'Die Datei ist kein PDF.');
  fehler = '';
  try{ await PdfAuszug.lesen(Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R /Encrypt 2 0 R >>\n%%EOF', 'latin1')); }catch(e){ fehler = e.message; }
  eq('Verschlüsseltes PDF gemeldet', /verschlüsselt/.test(fehler), true);

  console.log(bad ? `${bad} Fehler, ${ok} ok` : `Alle ${ok} PDF-Tests ok`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('Abbruch:', e); process.exit(2); });
module.exports = {pdfBauen, seiten};
