/* Physio-Agenda: Kontoauszug lesen und Zahlungen den Behandlungen zuordnen.
   Die Import-Funktionen (CSV, Excel, Datum, Betrag, Empfänger-Schlüssel, Saldo-Kontrolle) stammen aus MaxMon
   und sind hier nur an die Agenda angepasst. Alles läuft ohne Bibliotheken, im Browser und in Node (für Tests). */
'use strict';

const r2 = x => Math.round((+x || 0) * 100) / 100;
const cents = x => Math.round((+x || 0) * 100);

/* ---------------- aus MaxMon: CSV, Datum, Betrag ---------------- */
function parseCSV(text){
  text = String(text||'').replace(/^﻿/, '');
  const first = text.split(/\r?\n/).slice(0,15).join('\n');
  const cands = [';', ',', '\t'];
  const delim = cands.map(d=>({d, n:(first.match(new RegExp(d==='\t'?'\t':'\\'+d,'g'))||[]).length})).sort((a,b)=>b.n-a.n)[0].d;
  const rows = []; let row = [], cell = '', q = false;
  for(let i=0; i<text.length; i++){
    const ch = text[i];
    if(q){ if(ch==='"'){ if(text[i+1]==='"'){ cell+='"'; i++; } else q=false; } else cell += ch; }
    else if(ch==='"' && cell.trim()==='') q = true;
    else if(ch===delim){ row.push(cell); cell=''; }
    else if(ch==='\n' || ch==='\r'){ if(ch==='\r' && text[i+1]==='\n') i++; row.push(cell); rows.push(row); row=[]; cell=''; }
    else cell += ch;
  }
  if(cell || row.length){ row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
}
function validYmd(y, m, d){
  y = +y; m = +m; d = +d;
  if(y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if(d > new Date(y, m, 0).getDate()) return null;
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function parseDate(s){
  s = String(s||'').trim(); let m;
  if(m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[ T])/)) return validYmd(m[1], m[2], m[3]);
  if(m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})(?:$|\s)/)){ let y = m[3]; if(y.length===2) y = '20'+y; return validYmd(y, m[2], m[1]); }
  return null;
}
function parseNum(s){
  s = String(s==null?'':s).replace(/CHF|EUR|USD|\s| |'|’/g,'').trim();
  if(!s) return null;
  let neg = false;
  if(/^\(.*\)$/.test(s)){ neg = true; s = s.slice(1,-1); }
  if(/-$/.test(s)){ neg = true; s = s.slice(0,-1); }
  s = s.replace(/^\+/, '').replace(/^−/, '-');
  if(!/^-?[\d.,]+$/.test(s)) return null;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if(lc >= 0 && ld >= 0){ s = lc > ld ? s.replace(/\./g,'').replace(',', '.') : s.replace(/,/g,''); }
  else if(lc >= 0){ s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g,'') : s.replace(',', '.'); }
  else if(ld >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(s) && (s.match(/\./g)||[]).length > 1){ s = s.replace(/\./g,''); }
  const n = parseFloat(s); if(!isFinite(n)) return null;
  return neg ? -Math.abs(n) : n;
}
function excelDate(v){ const n = +v; if(!(n > 20000 && n < 80000)) return null; const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n)*864e5); return d.toISOString().slice(0,10); }

/* ---------------- Spalten erkennen (aus MaxMon, erweitert) ---------------- */
function guessCol(head, re){ return head.findIndex(h => re.test(String(h||'').trim())); }
function detectImport(rows, fname){
  const HEAD_RE = /datum|date|betrag|amount|buchung|booked|valuta|beschreibung|description|belastung|gutschrift|lastschrift|saldo|balance|text|^art$|^type$|währung|currency/i;
  const looksDate = c => /^\d{1,4}[.\/-]\d{1,2}[.\/-]\d{2,4}/.test(c);
  let hi = rows.slice(0,40).findIndex(r => r.filter(c => HEAD_RE.test(c) && !looksDate(c)).length >= 2);
  if(hi < 0){ hi = 0; for(let i=0; i<Math.min(rows.length-1, 40); i++){ if(rows[i].length>=3 && rows[i+1].some(looksDate) && !rows[i].some(looksDate)){ hi = i; break; } } }
  const head = rows[hi] || [], H = re => guessCol(head, re);
  const first = (...res) => { for(const re of res){ const i = H(re); if(i >= 0) return i; } return -1; };
  const im = {rows, hi, fname, profile:'', acc:'',
    d: Math.max(0, first(/^buchungsdatum$/i, /^buchung$/i, /^datum/i, /booked/i, /abschluss|completed/i, /date/i, /valuta/i)),
    t: first(/buchungstext|beschreibung|description|^text|avis|details|mitteilung|empf/i),
    a: first(/^betrag$|^amount$|^summe|betrag in|^betrag chf/i, /amount/i),
    deb: H(/belastung|^soll|debit|lastschrift/i),
    cre: H(/gutschrift|^haben|credit/i),
    bal: H(/^saldo|^balance|kontostand/i),
    cur: -1, fee: -1, st: -1, ty: -1, extra: []};
  if(im.t < 0) im.t = 1;
  // Eine Spalte „Credit/Debit Amount“ (z.B. Raiffeisen) ist ein Betrag mit Vorzeichen, keine zwei Spalten
  if(im.deb >= 0 && im.deb === im.cre){ if(im.a < 0) im.a = im.deb; im.deb = im.cre = -1; }
  if(H(/^(art|type)$/i) >= 0 && H(/^(status|state)$/i) >= 0 && H(/^(währung|currency)$/i) >= 0){
    Object.assign(im, {profile:'revolut', acc:'Revolut', ty:H(/^(art|type)$/i), st:H(/^(status|state)$/i), cur:H(/^(währung|currency)$/i), fee:H(/^(gebühr|fee)$/i), bal:-1, deb:-1, cre:-1});
    im.d = Math.max(0, first(/abschluss|completed/i, /beginn|started/i, /date|datum/i)); im.t = first(/beschreibung|description/i); im.a = first(/^(betrag|amount)$/i);
  } else if(H(/^buchung$/i) >= 0 && H(/^buchungstext$/i) >= 0 && im.deb >= 0 && im.cre >= 0){
    Object.assign(im, {profile:'lukb', acc:'LUKB'});
  }
  // Weitere Textspalten (Auftraggeber, Mitteilung …): dort steht oft der Name der Zahlerin
  im.extra = head.map((h,i) => i).filter(i => i !== im.t && i !== im.d && /beschreibung|description|details|mitteilung|zahlungszweck|auftraggeber|empfänger|begünstigt|avis|^text/i.test(String(head[i]||'')));
  if(!im.acc){ const f = (fname||'').toLowerCase(); im.acc = /revolut/.test(f)?'Revolut':/yuh/.test(f)?'YUH':/lukb|luzerner/.test(f)?'LUKB':/raiff/.test(f)?'Raiffeisen':/post/.test(f)?'PostFinance':/ubs/.test(f)?'UBS':/zkb/.test(f)?'ZKB':''; }
  return im;
}
function cleanBankText(s){
  s = String(s||'').replace(/\s+/g, ' ').trim();
  let ref = null; const cut = /\s*\.\.\.$/.test(s);
  if(cut) s = s.replace(/\s*\.\.\.$/, '');
  // ZKB: „Einkauf ZKB Visa Debit Card Nr. xxxx 1234 Laden“, „Gutschrift TWINT: NAME, VORNAME +41…, Auftrags-Nr. 2“,
  // „Gutschrift, Auftrags-Nr. Z26… Name Adresse“, „Belastung (1) Lastschrift mit Widerspruch, Auftrags-Nr. … Firma“
  s = s.replace(/\b(?:ZKB\s+)?(?:Visa|Mastercard|Maestro)\s+Debit(?:\s+Card)?\s+Nr\.?\s*x+\s*\d{4}\s*/i, '')
       .replace(/^(Gutschrift|Belastung)\s+TWINT:\s*,?\s*/i, 'TWINT $1 ')
       .replace(/^Belastung\s+\(\d+\)\s+Lastschrift(?:\s+mit\s+Widerspruch)?/i, 'Lastschrift')
       .replace(/^Belastung\s+\(\d+\)\s*/i, 'Belastung ');
  const auftrag = s.match(/,?\s*Auftrags-Nr\.\s*([A-Z0-9]+)/i);
  if(auftrag){ if(auftrag[1].length >= 8) ref = auftrag[1]; s = s.replace(auftrag[0], ' '); }
  const m = s.match(/^(.{3,45}?) \/ (\d{8,12})(?:\s+(.*))?$/);
  if(m){ ref = m[2]; s = (m[1] + ' ' + (m[3]||'').replace(/^Bezugsort:\s*/i, '')).trim(); }
  s = s.replace(/'?\+\d{6,}/g, ' ').replace(/\s\d{2}\.\d{2}\.\d{2}\s*\/?\s*$/, '').replace(/\s+\/\s*$/, '').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/[,\s]+$/, '').trim();
  return {t: cut ? s + ' …' : s, ref};
}
function rowAmount(im, r){
  if(im.deb >= 0 && im.cre >= 0){
    const deb = parseNum(r[im.deb]), cre = parseNum(r[im.cre]);
    if(deb != null || cre != null) return (cre||0) - Math.abs(deb||0);
  }
  return im.a >= 0 ? parseNum(r[im.a]) : null;
}
// Zeilen → Buchungen {d, a, t, acc, ref?}
function importRowsOf(im, acc){
  if(!im) return [];
  acc = acc || im.acc || 'Konto';
  return im.rows.slice(im.hi+1).map(r => {
    const d = parseDate(r[im.d]) || (im.xlsx ? excelDate(r[im.d]) : null); if(!d) return null;
    let a;
    if(im.profile === 'revolut'){
      const st = String(r[im.st]||'').trim().toUpperCase(); if(st && !/^(ABGESCHLOSSEN|COMPLETED)$/.test(st)) return null;
      a = parseNum(r[im.a]); if(a == null) return null;
      a -= Math.abs(parseNum(r[im.fee]) || 0);
    } else a = rowAmount(im, r);
    if(a == null || a === 0) return null;
    const c = cleanBankText(im.profile === 'revolut' ? `${r[im.ty]||''} ${r[im.t]||''}` : r[im.t]);
    const extra = im.extra.map(i => String(r[i]||'').replace(/\s+/g,' ').trim()).filter(x => x && !c.t.includes(x));
    const o = {d, a: r2(a), t: [c.t, ...new Set(extra)].filter(Boolean).join(' · '), acc};
    if(c.ref) o.ref = c.ref;
    // Telefonnummer der Zahlerin (TWINT), falls sie als neue Kundin gespeichert wird
    const tel = a > 0 && String(r[im.t]||'').match(/\+\d{9,13}(?!\d)/); if(tel) o.tel = tel[0];
    return o;
  }).filter(Boolean);
}
// Saldo-Kontrolle: jeder Betrag muss zur Differenz der Saldi passen
function saldoCheck(im){
  if(!im || im.bal < 0) return null;
  const list = im.rows.slice(im.hi+1).map(r => {
    const d = parseDate(r[im.d]), b = parseNum(r[im.bal]), a = rowAmount(im, r);
    return d && a != null && b != null ? {d, a, b} : null; }).filter(Boolean);
  if(list.length < 2) return null;
  let down = 0, up = 0;
  for(let i=0; i<list.length-1; i++){
    if(Math.abs(list[i].b - list[i+1].b - list[i].a) < 0.006) down++;
    if(Math.abs(list[i+1].b - list[i].b - list[i+1].a) < 0.006) up++;
  }
  const n = list.length - 1, ok = Math.max(down, up), newest = down >= up ? list[0] : list[list.length-1];
  return {n, ok, bad: n - ok, last: {d: newest.d, v: newest.b}};
}

/* ---------------- aus MaxMon: Excel (.xlsx) ohne Bibliothek ---------------- */
function zipIndex(buf){
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1; for(let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--){ if(dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; } }
  if(eocd < 0) throw new Error('keine gültige Excel-Datei');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const files = {};
  for(let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++){
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen))] = {method, csize, off};
    p += 46 + nlen + xlen + clen;
  }
  return {dv, u8, files};
}
async function zipText(z, name){
  const e = z.files[name]; if(!e) return null;
  const start = e.off + 30 + z.dv.getUint16(e.off + 26, true) + z.dv.getUint16(e.off + 28, true), data = z.u8.subarray(start, start + e.csize);
  if(e.method === 0) return new TextDecoder().decode(data);
  if(e.method !== 8) throw new Error('unbekannte Kompression');
  return new TextDecoder().decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
async function readXlsx(buf){
  const z = zipIndex(buf), xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const ssx = await zipText(z, 'xl/sharedStrings.xml');
  const ss = ssx ? [...xml(ssx).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheet = Object.keys(z.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a,b) => parseInt(a.replace(/\D/g,'')) - parseInt(b.replace(/\D/g,'')))[0];
  if(!sheet) throw new Error('kein Tabellenblatt gefunden');
  const col = ref => { const m = String(ref||'').match(/^[A-Z]+/); if(!m) return -1; let n = 0; for(const ch of m[0]) n = n*26 + ch.charCodeAt(0) - 64; return n - 1; };
  const rows = [];
  for(const r of xml(await zipText(z, sheet)).getElementsByTagName('row')){
    const row = []; let j = 0;
    for(const c of r.getElementsByTagName('c')){
      const i = c.getAttribute('r') ? col(c.getAttribute('r')) : j; j = i + 1;
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], is = c.getElementsByTagName('is')[0];
      row[i] = t === 's' ? (ss[+(v && v.textContent)] ?? '') : t === 'inlineStr' ? (is ? is.textContent : '') : (v ? v.textContent : '');
    }
    rows.push(Array.from(row, x => x == null ? '' : String(x).trim()));
  }
  return rows;
}
function fixMojibake(s){
  if(!/Ã.|Â./.test(s)) return s;
  try{ return new TextDecoder('utf-8', {fatal:true}).decode(Uint8Array.from(s, ch => { const c = ch.charCodeAt(0); if(c > 255) throw 0; return c; })); }catch(e){ return s; }
}
function xlsxTable(rows){
  const filled = rows.filter(r => r.some(c => c));
  const oneCell = filled.filter(r => r.filter(c => c).length === 1 && /[,;]/.test(r.find(c => c))).length;
  if(filled.length && oneCell >= filled.length * 0.8) return parseCSV(filled.map(r => fixMojibake(r.find(c => c))).join('\n'));
  return rows.map(r => r.map(fixMojibake));
}
// Text einer CSV-Datei: UTF-8, sonst Windows-1252 (ältere Bank-Exporte)
function decodeText(buf){
  try{ return new TextDecoder('utf-8', {fatal:true}).decode(buf); }catch(e){ return new TextDecoder('windows-1252').decode(buf); }
}

/* ---------------- aus MaxMon: Empfänger-Schlüssel ---------------- */
const TX_PREFIX = /^(twint\s+(überweisung|ueberweisung|gutschrift|belastung|zahlung)\s*|warenbezug\/dienstleistung\s*|warenbez\.\/dienstleist\.(\s*ausl\.)?\s*|online[- ]einkauf\s*|einkauf\s*|kartenbezahlung\s*|kartenzahlung\s*|belastung dauerauftrag\s*|dauerauftrag\s*|vergütung\s*|verguetung\s*|zahlung\s*|gutschrift\s*|geldbezug bancomat\s*|bancomat bezug\s*|geldbezug\s*|bancomat\s*|e-banking[- ]auftrag\s*|lastschrift\s*|rückerstattung\s*|einzahlung\s*|rückabwicklung\s*)+/;
function payeeKey(text){
  let s = String(text||'').toLowerCase().replace(/(…|\.\.\.)\s*$/, '');
  s = s.replace(/\s*\[[^\]]*\]/g, ' ').replace(/·\s*iban\s*\S+/g, ' ').trim().replace(TX_PREFIX, '');
  s = s.split(/\s·\s|\bbezahlt für\b|,|\s\/\s/)[0];
  s = s.replace(/'?\+\d{6,}/g, ' ').replace(/\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/g, ' ').replace(/[0-9]+/g, ' ')
       .replace(/[^a-zäöüéèàâêîôûçß&.\- ]+/g, ' ').replace(/(^|\s)[.\-]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  return s.split(' ').filter(Boolean).slice(0, 4).join(' ');
}

/* ---------------- Doppelte Buchungen ---------------- */
function txKey(t){ return `${t.d}|${(+t.a).toFixed(2)}|${String(t.t||'').toLowerCase().slice(0,40)}`; }
// Teilt neu gelesene Buchungen in neue und schon vorhandene. Zwei echte gleiche Buchungen bleiben beide erhalten.
function trenneDoppelte(parsed, bestehend){
  const refs = new Set(bestehend.filter(t => t.ref).map(t => t.ref)), count = {};
  bestehend.forEach(t => { const k = txKey(t); count[k] = (count[k]||0) + 1; });
  const neu = [], doppelt = [];
  parsed.forEach(t => {
    if(t.ref && refs.has(t.ref)){ doppelt.push(t); return; }
    const k = txKey(t);
    if(count[k] > 0){ count[k]--; doppelt.push(t); } else neu.push(t);
  });
  return {neu, doppelt};
}

/* ---------------- Zuordnung: Zahlung → offene Behandlungen ---------------- */
const UML = {'ä':'ae','ö':'oe','ü':'ue','ß':'ss'};
function norm(s){ return String(s||'').toLowerCase().replace(/[äöüß]/g, c => UML[c]).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim(); }
/* Wer hat bezahlt? Aus „TWINT Gutschrift BEISPIEL, LEA“ wird {name: 'Lea Beispiel', key: 'beispiel lea'},
   aus „Gutschrift Anna Muster Dorfstrasse 1 8000 Zürich“ wird {name: 'Anna Muster', key: 'anna muster', rest: 'Dorfstrasse 1 8000 Zürich'}.
   name ist zum Anzeigen, key zum Merken (Reihenfolge wie im Buchungstext). */
const ZAHLER_VORSATZ = /^((twint|gutschrift|überweisung|ueberweisung|e-banking(-auftrag)?|vergütung|verguetung|auftraggeber(in)?|absender(in)?|zahlung)[\s:,]+)+/i;
const gross = w => w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase() ? w.toLowerCase().replace(/(^|[-'’])(\S)/g, (m, a, b) => a + b.toUpperCase()) : w;
function absenderTeil(p){
  const s0 = String(p).split(/\s\/\s|\bbezahlt für\b/i)[0].replace(/\s*…\s*$/, '').replace(/'?\+\d{6,}/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  // „von“ klein ist der Vorsatz („Gutschrift TWINT von Anna Muster“), „VON“ gross gehört zum Namen
  const w = s0.replace(ZAHLER_VORSATZ, '').replace(/^(von|from)\s+/, '').replace(ZAHLER_VORSATZ, '').split(' ').filter(Boolean);
  // Adresse abtrennen: vor der Hausnummer steht der Strassenname
  const z = w.findIndex(x => /\d/.test(x)), n = Math.min(z < 0 ? w.length : Math.max(1, z - 1), 5);
  const s = w.slice(0, n).join(' '), komma = s.match(/^([^,]+),\s*(.*)$/);
  const nach = komma ? komma[1].trim() : s, vor = komma ? komma[2].replace(/,/g, ' ').trim() : '';
  const key = `${nach} ${vor}`.toLowerCase().replace(/[^a-zäöüéèàâêîôûçß\- ]+/g, ' ').replace(/(^|\s)-+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
  return {name: (vor ? `${vor} ${nach}` : nach).replace(/,/g, ' ').split(/\s+/).filter(Boolean).map(gross).join(' '), key, rest: w.slice(n).join(' ')};
}
function absender(text){
  const teile = String(text||'').split(/\s·\s/);
  for(let i = 0; i < teile.length; i++){
    const a = absenderTeil(teile[i]);
    if(a.key.replace(/[^a-zäöüéèà]/g, '').length >= 3) return {name: a.name, key: a.key, rest: [a.rest, ...teile.filter((x, j) => j !== i && j > 0)].filter(Boolean).join(' · ')};
  }
  return {name: '', key: payeeKey(text), rest: ''};
}
// Schlüssel der Zahlerin, für gemerkte Zahlerinnen und Regeln
const zahlerKey = text => absender(text).key;
// Gutschriften, die sicher nicht von einer Behandlung kommen: Lohn, Rückerstattungen, Zinsen, Bareinzahlungen
const KEINE_PHYSIO = /^(rückerstattung|rueckerstattung|rückvergütung|rueckverguetung|rückzahlung|rueckzahlung|gutschrift rückerstattung|zins|zinsgutschrift|bareinzahlung|einzahlung)\b|\b(salär|salaer|lohn|lohnzahlung|gehalt|dividende|zinsen)\b/i;
const keinePhysio = text => KEINE_PHYSIO.test(String(text||'').split(/\s·\s/)[0]);
// Wie gut passt der Buchungstext zu einer Kundin? 4 = gemerkte Zahlerin, 3 = ganzer Name, 2 = Nachname, 1 = nur Vorname
function nameScore(k, text, key){
  const t = ' ' + norm(text) + ' ';
  if((k.zahler||[]).some(z => z && (key === z || (key && key.startsWith(z + ' ')) || t.includes(' ' + norm(z) + ' ')))) return 4;
  const w = norm(k.name).split(' ').filter(x => x.length >= 2);
  if(!w.length) return 0;
  const has = x => t.includes(' ' + x + ' ');
  if(w.length >= 2 && w.every(has)) return 3;
  const last = w[w.length-1];
  if(w.length >= 2 && last.length >= 3 && has(last)) return 2;
  if(w[0].length >= 3 && has(w[0])) return 1;
  return 0;
}
/* Eine Zahlung (p.zahl) ist {b, a, d}. b ist die id einer Buchung aus dem Kontoauszug oder eine Zahlart, die sie
   von Hand abgehakt hat. Twint und Überweisung kommen später auch im Kontoauszug: Die Buchung ersetzt dann die
   Markierung, damit nichts doppelt zählt. */
const ZAHLART = {bar: 'Bar', twint: 'Twint', ueberw: 'Überweisung'};
const vonHand = z => !!z && Object.prototype.hasOwnProperty.call(ZAHLART, z.b);
const erwartet = z => !!z && (z.b === 'twint' || z.b === 'ueberw');
// ohneErwartet: von Hand abgehakte Twint-Zahlungen und Überweisungen nicht mitzählen (für den Kontoauszug)
function bezahltVon(p, ohneErwartet){ return r2((p.zahl||[]).reduce((s, z) => s + (ohneErwartet && erwartet(z) ? 0 : +z.a||0), 0)); }
/* Alle offenen Posten, älteste zuerst: {p, tm, kid, offen, d, erw}
   fuerKonto: auch Posten, die von Hand als Twint oder Überweisung abgehakt sind (erw = true); die Gutschrift gehört wohl dorthin. */
function offenePosten(S, fuerKonto){
  const out = [];
  (S.termine||[]).forEach(tm => (tm.posten||[]).forEach(p => {
    const offen = r2((+p.a||0) - bezahltVon(p, fuerKonto));
    if(p.kid && offen > 0.004) out.push({p, tm, kid: p.kid, offen, d: tm.d, erw: !!fuerKonto && (p.zahl||[]).some(erwartet)});
  }));
  return out.sort((x, y) => (x.d + (x.tm.z||'')).localeCompare(y.d + (y.tm.z||'')));
}
// Welche offenen Posten ergeben genau den Betrag? Bevorzugt die ältesten.
function findeKombi(list, betrag){
  const T = cents(betrag); if(T <= 0 || !list.length) return null;
  const one = list.find(x => cents(x.offen) === T); if(one) return [one];
  let s = 0;
  for(let i=0; i<list.length; i++){ s += cents(list[i].offen); if(s === T) return list.slice(0, i+1); if(s > T) break; }
  const byTermin = {};
  list.forEach(x => (byTermin[x.tm.id] = byTermin[x.tm.id] || []).push(x));
  for(const g of Object.values(byTermin)) if(g.reduce((a, x) => a + cents(x.offen), 0) === T) return g;
  const L = list.slice(0, 14);
  for(let m = 1; m < (1 << L.length); m++){
    let sum = 0; for(let i=0; i<L.length; i++) if(m & (1 << i)) sum += cents(L[i].offen);
    if(sum === T) return L.filter((x, i) => m & (1 << i));
  }
  return null;
}
// Betrag auf die ältesten offenen Posten verteilen (Teilzahlung); was übrig bleibt, ist Guthaben
function verteile(list, betrag){
  let rest = cents(betrag); const out = [];
  for(const o of list){ if(rest <= 0) break; const a = Math.min(rest, cents(o.offen)); out.push({o, a: a/100}); rest -= a; }
  return out;
}
// Wie findeKombi, aber zuerst unter den Posten, die sie schon von Hand als Twint oder Überweisung abgehakt hat
function kombiKonto(list, betrag){ return findeKombi(list.filter(o => o.erw), betrag) || findeKombi(list, betrag); }
const kundinName = (S, kid) => ((S.kundinnen||[]).find(k => k.id === kid) || {}).name || '?';
/* Vorschlag für eine Gutschrift.
   stufe: „sicher“ (wird beim Import automatisch abgehakt), „vorschlag“ (sie bestätigt), „unklar“ (sie wählt selbst). */
function zuordnen(tx, S){
  const key = zahlerKey(tx.t), open = offenePosten(S, true);
  const byK = kid => open.filter(o => o.kid === kid);
  const scored = (S.kundinnen||[]).map(k => ({k, s: nameScore(k, tx.t, key)})).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  const top = scored[0], tie = top && scored[1] && scored[1].s === top.s;
  if(top && top.s >= 2 && !tie){
    const kid = top.k.id, list = byK(kid), kombi = kombiKonto(list, tx.a);
    const wer = top.s === 4 ? 'Gemerkte Zahlerin' : 'Name';
    if(kombi) return {stufe:'sicher', kid, alloc: kombi.map(o => ({o, a: o.offen})), grund: `${wer} und Betrag passen${kombi.every(o => o.erw) ? ' (war schon von Hand abgehakt)' : ''}`};
    // Ganzer Name oder gemerkte Zahlerin: die Zahlung ist von ihr, auch wenn der Betrag nicht genau passt
    const stufe = top.s >= 3 ? 'sicher' : 'vorschlag';
    if(list.length){
      const offen = r2(list.reduce((a, o) => a + o.offen, 0));
      return {stufe, kid, alloc: verteile(list, tx.a),
        grund: tx.a < offen ? `${wer} passt, Teilzahlung (offen sind ${offen.toFixed(2)})` : `${wer} passt, ${r2(tx.a - offen).toFixed(2)} mehr als offen (wird Guthaben)`};
    }
    // Nichts offen: Die Behandlung steht nicht in der Agenda. Die App zählt die Zahlung als Einnahme dieser Kundin.
    return {stufe, kid, alloc: [], grund: `${wer} passt, keine offene Behandlung in der Agenda`};
  }
  const namen = scored.map(x => x.k.id);
  const passend = (S.kundinnen||[]).map(k => ({kid: k.id, kombi: kombiKonto(byK(k.id), tx.a)})).filter(x => x.kombi);
  const mitName = passend.filter(x => namen.includes(x.kid));
  const pick = (x, grund) => ({stufe:'vorschlag', kid: x.kid, alloc: x.kombi.map(o => ({o, a: o.offen})), grund});
  if(mitName.length === 1) return pick(mitName[0], 'Vorname und Betrag passen');
  if(!mitName.length && passend.length === 1) return Object.assign(pick(passend[0], 'Nur der Betrag passt, der Name nicht'), {nurBetrag: true});
  return {stufe:'unklar', kid: null, alloc: [], optionen: (mitName.length ? mitName : passend).map(x => x.kid), grund: passend.length > 1 ? 'Der Betrag passt zu mehreren Kundinnen' : 'Keine Kundin erkannt'};
}

if(typeof module !== 'undefined') module.exports = {parseCSV, parseDate, parseNum, detectImport, importRowsOf, saldoCheck, cleanBankText, payeeKey, zahlerKey, absender, keinePhysio, trenneDoppelte, norm, nameScore, offenePosten, findeKombi, kombiKonto, verteile, zuordnen, bezahltVon, r2, ZAHLART, vonHand, erwartet};
