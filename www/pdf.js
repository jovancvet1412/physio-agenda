/* Physio-Agenda: Kontoauszug als PDF lesen, ohne Bibliothek (nach MaxMons PdfText.cs, hier im Browser).
   Liest jeden Buchstaben mit seiner Position, setzt daraus Zeilen und Spalten zusammen und sucht die Tabelle mit den
   Buchungen (Kopfzeile mit Datum und Beträgen). Heraus kommen Zeilen wie aus einer CSV-Datei. Erkennen,
   Saldo-Kontrolle und Zuordnung macht danach bank.js.
   Entpacken mit DecompressionStream (Safari ab iOS 16.4). Läuft auch in Node, für die Tests. */
'use strict';
const PdfAuszug = (() => {
  /* ---------- Bytes ---------- */
  function latin1(u8){ let s = ''; for(let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; }
  async function inflate(u8){
    if(typeof DecompressionStream === 'undefined') throw new Error('Dieses Gerät kann keine PDF-Dateien lesen. Bitte den Auszug als CSV- oder Excel-Datei wählen.');
    const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(), r = ds.readable.getReader();
    w.write(u8).catch(() => {}); w.close().catch(() => {});
    const teile = []; let n = 0;
    try{ for(;;){ const {value, done} = await r.read(); if(done) break; teile.push(value); n += value.length; } }
    catch(e){ if(!n) return new Uint8Array(0); }   // Bytes nach dem Ende der Daten stören nicht
    const out = new Uint8Array(n); let o = 0; for(const t of teile){ out.set(t, o); o += t.length; }
    return out;
  }

  /* ---------- PDF-Syntax ---------- */
  const WS = '\0\t\n\f\r ', DELIM = '()<>[]{}/%';
  class Op { constructor(o){ this.o = o; } }
  function skip(s, i){
    for(;;){
      while(i < s.length && WS.includes(s[i])) i++;
      if(s[i] !== '%') return i;
      while(i < s.length && s[i] !== '\n' && s[i] !== '\r') i++;
    }
  }
  const REF = /^[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/;
  // Ein Wert ab Position i: Zahl, Name ('/Name'), {str}, Array, Dict, {ref}, true/false/null oder Operator (Op)
  function wert(s, i){
    i = skip(s, i); const c = s[i];
    if(c === '<' && s[i+1] === '<'){
      const d = Object.create(null); i += 2;
      for(;;){
        i = skip(s, i);
        if(i >= s.length) return {v: d, i};
        if(s[i] === '>'){ return {v: d, i: s[i+1] === '>' ? i + 2 : i + 1}; }
        const k = wert(s, i); i = k.i;
        if(typeof k.v !== 'string' || k.v[0] !== '/') continue;
        const v = wert(s, i); i = v.i; d[k.v.slice(1)] = v.v;
      }
    }
    if(c === '['){
      const a = []; i++;
      for(;;){ i = skip(s, i); if(i >= s.length) return {v: a, i}; if(s[i] === ']') return {v: a, i: i + 1}; const r = wert(s, i); a.push(r.v); i = r.i; }
    }
    if(c === '('){
      let o = '', tiefe = 1; i++;
      while(i < s.length){
        const x = s[i];
        if(x === '\\'){
          const e = s[i+1]; i += 2;
          if(e >= '0' && e <= '7'){ let v = e.charCodeAt(0) - 48, k = 1; while(k < 3 && s[i] >= '0' && s[i] <= '7'){ v = v * 8 + s.charCodeAt(i) - 48; i++; k++; } o += String.fromCharCode(v & 255); }
          else if(e === 'n') o += '\n'; else if(e === 'r') o += '\r'; else if(e === 't') o += '\t'; else if(e === 'b') o += '\b'; else if(e === 'f') o += '\f';
          else if(e === '\r'){ if(s[i] === '\n') i++; }
          else if(e !== '\n' && e !== undefined) o += e;
          continue;
        }
        if(x === '(') tiefe++;
        else if(x === ')' && --tiefe === 0){ i++; break; }
        o += x; i++;
      }
      return {v: {str: o}, i};
    }
    if(c === '<'){
      const e = s.indexOf('>', i), ende = e < 0 ? s.length : e;
      let h = s.slice(i + 1, ende).replace(/[^0-9a-fA-F]/g, ''); if(h.length % 2) h += '0';
      let o = ''; for(let k = 0; k < h.length; k += 2) o += String.fromCharCode(parseInt(h.substr(k, 2), 16));
      return {v: {str: o}, i: ende + 1};
    }
    if(c === '/'){
      let j = i + 1; while(j < s.length && !WS.includes(s[j]) && !DELIM.includes(s[j])) j++;
      return {v: '/' + s.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))), i: j};
    }
    let j = i; while(j < s.length && !WS.includes(s[j]) && !DELIM.includes(s[j])) j++;
    if(j === i) return {v: new Op(c || ''), i: i + 1};
    const tok = s.slice(i, j);
    if(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)){
      if(/^\d+$/.test(tok)){ const m = REF.exec(s.slice(j, j + 32)); if(m) return {v: {ref: +tok}, i: j + m[0].length}; }
      return {v: +tok, i: j};
    }
    return {v: tok === 'true' ? true : tok === 'false' ? false : tok === 'null' ? null : new Op(tok), i: j};
  }

  /* ---------- Datei: Objekte, Streams, Seiten ---------- */
  async function oeffnen(u8){
    const s = latin1(u8), objs = new Map();
    if(/\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error('Dieses PDF ist verschlüsselt. Bitte den Auszug als CSV- oder Excel-Datei wählen.');
    const re = /(\d+)[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+obj\b/g; let m;
    while((m = re.exec(s))){
      let r; try{ r = wert(s, m.index + m[0].length); }catch(e){ continue; }
      const o = {v: r.v}; let i = skip(s, r.i);
      if(r.v && typeof r.v === 'object' && s.startsWith('stream', i)){
        i += 6; if(s[i] === '\r') i++; if(s[i] === '\n') i++;
        const len = typeof r.v.Length === 'number' ? r.v.Length : -1;
        let e = len >= 0 && s.startsWith('endstream', skip(s, i + len)) ? i + len : s.indexOf('endstream', i);
        if(e < 0) e = s.length;
        Object.assign(o, {start: i, end: e, gut: len >= 0 && e === i + len});
        re.lastIndex = e;
      } else re.lastIndex = Math.max(i, re.lastIndex);
      objs.set(+m[1], o);
    }
    const hol = x => { for(let k = 0; x && x.ref != null && k < 20; k++){ const o = objs.get(x.ref); x = o ? o.v : null; } return x; };
    async function strom(x){
      const o = x && x.ref != null ? objs.get(x.ref) : null;
      if(!o || o.start == null) return new Uint8Array(0);
      if(o.daten) return o.daten;
      let e = o.end;
      if(!o.gut){
        const len = hol(o.v.Length);
        if(typeof len === 'number' && len >= 0 && o.start + len <= e) e = o.start + len;
        else while(e > o.start && (s[e-1] === '\n' || s[e-1] === '\r')) e--;
      }
      let d = u8.subarray(o.start, e);
      for(const f of [].concat(hol(o.v.Filter) || []).map(hol)){
        if(f === '/FlateDecode' || f === '/Fl') d = await inflate(d);
        else { d = new Uint8Array(0); break; }
      }
      return (o.daten = d);
    }
    // Objekte in Objekt-Streams (PDF 1.5 und neuer)
    for(const [n, o] of [...objs]){
      if(!o.v || hol(o.v.Type) !== '/ObjStm') continue;
      const t = latin1(await strom({ref: n})), first = hol(o.v.First) | 0, N = hol(o.v.N) | 0;
      const kopf = t.slice(0, first).trim().split(/\s+/).map(Number);
      for(let k = 0; k < N; k++){ const num = kopf[2*k]; if(objs.has(num)) continue; try{ objs.set(num, {v: wert(t, first + kopf[2*k+1]).v}); }catch(e){} }
    }
    // Seiten, mit geerbten Ressourcen, Grösse und Drehung
    let kat = null; for(const r of s.matchAll(/\/Root[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R/g)) kat = hol({ref: +r[1]});
    if(!kat || hol(kat.Type) !== '/Catalog') kat = [...objs.values()].map(o => o.v).reverse().find(v => v && hol(v.Type) === '/Catalog');
    const seiten = [], gesehen = new Set();
    (function gehe(knoten, erbe){
      const k = hol(knoten); if(!k || typeof k !== 'object' || gesehen.has(k)) return; gesehen.add(k);
      const e = {res: k.Resources || erbe.res, box: k.MediaBox || erbe.box, rot: k.Rotate != null ? k.Rotate : erbe.rot};
      const kids = hol(k.Kids);
      if(Array.isArray(kids)) kids.forEach(x => gehe(x, e));
      else seiten.push({inhalt: k.Contents, res: e.res, box: (hol(e.box) || [0, 0, 612, 792]).map(x => +hol(x) || 0), rot: ((+hol(e.rot) || 0) % 360 + 360) % 360});
    })(kat && kat.Pages, {res: null, box: null, rot: 0});
    return {hol, strom, seiten};
  }

  /* ---------- Schriften: Zeichen-Codes → Text und Breite ---------- */
  let WIN = null;
  const winAnsi = () => WIN || (WIN = [...new TextDecoder('windows-1252').decode(Uint8Array.from({length: 256}, (_, i) => i))]);
  const GLYPHE = {space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", quoteright: '’', quoteleft: '‘',
    parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', period: '.', slash: '/', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>',
    question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', underscore: '_', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6',
    seven: '7', eight: '8', nine: '9', adieresis: 'ä', odieresis: 'ö', udieresis: 'ü', Adieresis: 'Ä', Odieresis: 'Ö', Udieresis: 'Ü', germandbls: 'ß', eacute: 'é',
    egrave: 'è', agrave: 'à', ecircumflex: 'ê', ccedilla: 'ç', endash: '–', emdash: '—', bullet: '•', minus: '−', guillemotleft: '«', guillemotright: '»'};
  const glyphe = n => GLYPHE[n] || (n.length === 1 ? n : /^uni[0-9A-Fa-f]{4}/.test(n) ? String.fromCharCode(parseInt(n.slice(3, 7), 16)) : '');
  function cmapLesen(t){
    const map = new Map(), hex = h => parseInt(h, 16);
    const uni = h => { if(h.length <= 2) return h ? String.fromCharCode(hex(h)) : ''; let o = ''; for(let k = 0; k + 4 <= h.length; k += 4) o += String.fromCharCode(hex(h.substr(k, 4))); return o; };
    for(const b of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
      for(const p of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(hex(p[1]), uni(p[2]));
    for(const b of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
      for(const p of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g)){
        const lo = hex(p[1]), hi = Math.min(hex(p[2]), lo + 0xFFFF);
        if(p[3] != null){ const z = uni(p[3]); if(!z) continue; const basis = z.slice(0, -1), letzt = z.charCodeAt(z.length - 1); for(let c = lo; c <= hi; c++) map.set(c, basis + String.fromCharCode(letzt + c - lo)); }
        else { const arr = [...p[4].matchAll(/<([0-9a-fA-F]*)>/g)]; for(let c = lo; c <= hi && c - lo < arr.length; c++) map.set(c, uni(arr[c - lo][1])); }
      }
    return map;
  }
  async function schriftLesen(pdf, fd){
    const {hol} = pdf, f = {zwei: hol(fd.Subtype) === '/Type0', uni: null, w: new Map(), dw: 550, enc: winAnsi()};
    if(f.zwei){
      f.dw = 1000;
      const d = hol((hol(fd.DescendantFonts) || [])[0]);
      if(d){
        if(typeof hol(d.DW) === 'number') f.dw = hol(d.DW);
        const W = (hol(d.W) || []).map(hol);
        for(let i = 0; i < W.length;){
          const a = W[i], b = hol(W[i+1]);
          if(Array.isArray(b)){ b.forEach((w, k) => f.w.set(a + k, +hol(w) || 0)); i += 2; }
          else { const w = +W[i+2] || 0; for(let c = a; c <= b && c - a <= 0xFFFF; c++) f.w.set(c, w); i += 3; }
        }
      }
    } else {
      const erste = hol(fd.FirstChar) | 0; (hol(fd.Widths) || []).forEach((w, k) => f.w.set(erste + k, +hol(w) || 0));
      const enc = hol(fd.Encoding);
      if(enc && typeof enc === 'object' && Array.isArray(hol(enc.Differences))){
        f.enc = winAnsi().slice(); let code = 0;
        for(const x of hol(enc.Differences)){ if(typeof x === 'number') code = x; else if(typeof x === 'string'){ f.enc[code] = glyphe(x.slice(1)); code++; } }
      }
    }
    if(fd.ToUnicode) f.uni = cmapLesen(latin1(await pdf.strom(fd.ToUnicode)));
    return f;
  }

  /* ---------- Seiteninhalt: jeder Buchstabe mit Position ---------- */
  const MAL = (m, n) => [m[0]*n[0] + m[1]*n[2], m[0]*n[1] + m[1]*n[3], m[2]*n[0] + m[3]*n[2], m[2]*n[1] + m[3]*n[3], m[4]*n[0] + m[5]*n[2] + n[4], m[4]*n[1] + m[5]*n[3] + n[5]];
  const EINS = [1, 0, 0, 1, 0, 0], ERSATZ = {zwei: false, uni: null, w: new Map(), dw: 550, enc: null};
  async function zeichne(pdf, text, res, ctm, aus, schriften, tiefe){
    const {hol} = pdf; res = hol(res) || {};
    const fonts = hol(res.Font) || {}, xo = hol(res.XObject) || {};
    let gs = {ctm, font: ERSATZ, size: 0, tc: 0, tw: 0, th: 1, tl: 0, rise: 0}, tm = EINS, lm = EINS, ops = [];
    const stapel = [];
    const zeige = x => {
      if(!x || x.str == null || !gs.size) return;
      const f = gs.font, b = x.str, schritt = f.zwei ? 2 : 1;
      for(let k = 0; k + schritt <= b.length; k += schritt){
        const code = schritt === 2 ? (b.charCodeAt(k) << 8) | b.charCodeAt(k + 1) : b.charCodeAt(k);
        let u = f.uni ? f.uni.get(code) : undefined;
        if(u == null) u = f.zwei ? '' : ((f.enc || winAnsi())[code] || '');
        const w = f.w.has(code) ? f.w.get(code) : f.dw, T = MAL(tm, gs.ctm);
        const x0 = T[4] + gs.rise * T[2], y0 = T[5] + gs.rise * T[3], breite = w / 1000 * gs.size * gs.th;
        if(u) aus.push({x: x0, y: y0, x2: x0 + breite * T[0], y2: y0 + breite * T[1], fs: gs.size * Math.hypot(T[2], T[3]), s: u});
        tm = MAL([1, 0, 0, 1, (w / 1000 * gs.size + gs.tc + (schritt === 1 && code === 32 ? gs.tw : 0)) * gs.th, 0], tm);
      }
    };
    const zeile = () => { tm = lm = MAL([1, 0, 0, 1, 0, -gs.tl], lm); };
    let i = 0; const n = text.length;
    while(i < n){
      i = skip(text, i); if(i >= n) break;
      const r = wert(text, i); i = r.i;
      if(!(r.v instanceof Op)){ ops.push(r.v); continue; }
      const z = k => +ops[ops.length - k] || 0, letzt = ops[ops.length - 1];
      switch(r.v.o){
        case 'q': stapel.push(gs); gs = Object.assign({}, gs); break;
        case 'Q': if(stapel.length) gs = stapel.pop(); break;
        case 'cm': gs.ctm = MAL([z(6), z(5), z(4), z(3), z(2), z(1)], gs.ctm); break;
        case 'BT': tm = lm = EINS; break;
        case 'Tm': tm = lm = [z(6), z(5), z(4), z(3), z(2), z(1)]; break;
        case 'TD': gs.tl = -z(1); tm = lm = MAL([1, 0, 0, 1, z(2), z(1)], lm); break;
        case 'Td': tm = lm = MAL([1, 0, 0, 1, z(2), z(1)], lm); break;
        case 'T*': zeile(); break;
        case 'TL': gs.tl = z(1); break;
        case 'Tc': gs.tc = z(1); break;
        case 'Tw': gs.tw = z(1); break;
        case 'Tz': gs.th = z(1) / 100; break;
        case 'Ts': gs.rise = z(1); break;
        case 'Tf': {
          const fd = hol(fonts[String(ops[ops.length - 2] || '').slice(1)]);
          if(fd && typeof fd === 'object'){ if(!schriften.has(fd)) schriften.set(fd, await schriftLesen(pdf, fd)); gs.font = schriften.get(fd); } else gs.font = ERSATZ;
          gs.size = z(1); break;
        }
        case 'Tj': zeige(letzt); break;
        case "'": zeile(); zeige(letzt); break;
        case '"': gs.tw = z(3); gs.tc = z(2); zeile(); zeige(letzt); break;
        case 'TJ': if(Array.isArray(letzt)) for(const x of letzt){ if(typeof x === 'number') tm = MAL([1, 0, 0, 1, -x / 1000 * gs.size * gs.th, 0], tm); else zeige(x); } break;
        case 'Do': {
          const ref = xo[String(letzt || '').slice(1)], o = hol(ref);
          if(tiefe < 6 && o && hol(o.Subtype) === '/Form'){
            const m = hol(o.Matrix);
            await zeichne(pdf, latin1(await pdf.strom(ref)), o.Resources || res, MAL(Array.isArray(m) && m.length === 6 ? m.map(x => +hol(x) || 0) : EINS, gs.ctm), aus, schriften, tiefe + 1);
          }
          break;
        }
        case 'ID': { const e = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g; e.lastIndex = i; const t = e.exec(text); i = t ? t.index + 3 : n; break; }
      }
      ops = [];
    }
  }

  /* ---------- Buchstaben → Zeilen → Textstücke ---------- */
  function zeilenBilden(gl){
    gl.sort((a, b) => a.y - b.y || a.x - b.x);
    const zeilen = [];
    for(const g of gl){
      const z = zeilen[zeilen.length - 1];
      if(z && g.y - z.y <= Math.max(1, 0.35 * Math.min(g.fs, z.fs))) z.gl.push(g);
      else zeilen.push({y: g.y, fs: g.fs, gl: [g]});
    }
    for(const z of zeilen){
      z.gl.sort((a, b) => a.x - b.x); z.items = [];
      let it = null, vorher = null;
      for(const g of z.gl){
        const em = Math.max(g.fs, 1);
        if(vorher && g.s === vorher.s && Math.abs(g.x - vorher.x) < 0.2 * em) continue;   // doppelt gezeichnet (fett)
        vorher = g;
        const luecke = it ? g.x - it.x2 : 0;
        if(!it || luecke > 0.45 * em){ it = {x: g.x, x2: g.x2, s: g.s}; z.items.push(it); continue; }
        if(luecke > 0.15 * em && !/\s$/.test(it.s) && !/^\s/.test(g.s)) it.s += ' ';
        it.s += g.s; it.x2 = Math.max(it.x2, g.x2);
      }
      z.items.forEach(t => { t.s = t.s.replace(/\s+/g, ' ').trim(); });
      z.items = z.items.filter(t => t.s);
      z.fs = Math.max(...z.gl.map(g => g.fs));
    }
    return zeilen.filter(z => z.items.length);
  }
  // In Anzeige-Koordinaten (oben links, y nach unten), nach der Drehung der Seite. Gedrehter Text fällt weg.
  function anzeige(g, box, rot){
    const [x0, y0, x1, y1] = box;
    const p = (x, y) => rot === 90 ? [y - y0, x - x0] : rot === 180 ? [x1 - x, y - y0] : rot === 270 ? [y1 - y, x1 - x] : [x - x0, y1 - y];
    const [ax, ay] = p(g.x, g.y), [bx, by] = p(g.x2, g.y2);
    if(bx - ax < -0.01 || Math.abs(by - ay) > Math.abs(bx - ax) + 0.01) return null;
    return {x: ax, y: ay, x2: bx, fs: g.fs, s: g.s};
  }

  /* ---------- Zeilen → Tabelle ---------- */
  const KOPF_DATUM = /^(datum|date|buchung|buchungsdatum|booked|valuta|valutadatum|wertstellung)$/i;
  const KOPF_BETRAG = /^(belastung|gutschrift|saldo|betrag|soll|haben|lastschrift|debit|credit|amount|balance|kontostand)(\s+chf)?$/i;
  const BETRAG = /^[-−+]?\d{1,3}(?:['’ ]?\d{3})*[.,]\d{2}[-−]?$/;
  const DATUM = /^\d{1,2}\.\d{1,2}\.(?:\d{2}|\d{4})?$/;
  function kopfSpalten(z){
    const t = z.items.map(i => i.s);
    if(!t.some(s => KOPF_DATUM.test(s)) || t.filter(s => KOPF_BETRAG.test(s)).length < 2) return null;
    const sp = z.items.map(i => ({name: i.s, x: i.x, x2: i.x2, art: KOPF_DATUM.test(i.s) ? 'd' : KOPF_BETRAG.test(i.s) || /^(preis|gebühr|gebuehr|fee|spesen|chf)$/i.test(i.s) ? 'n' : 't'}));
    if(!sp.some(c => c.art === 't')){ const k = sp.findIndex(c => c.art === 'd'); if(sp[k+1]) sp[k+1].art = 't'; }
    return sp;
  }
  const abstand = (i, c) => Math.min(Math.abs(i.x - c.x), Math.abs(i.x2 - c.x2), i.x2 < c.x ? c.x - i.x2 : i.x > c.x2 ? i.x - c.x2 : 0);
  function spalteFuer(it, spalten, em){
    const art = BETRAG.test(it.s) ? 'n' : DATUM.test(it.s) ? 'd' : 't';
    let best = -1, bd = Infinity;
    spalten.forEach((c, k) => { if(c.art === art){ const d = abstand(it, c); if(d < bd){ bd = d; best = k; } } });
    if(art === 't' || (best >= 0 && bd <= 3 * em)) return best;
    spalten.forEach((c, k) => { if(c.art === 't'){ const d = abstand(it, c); if(best < 0 || spalten[best].art !== 't' || d < bd){ bd = d; best = k; } } });
    return best;
  }
  function tabelle(seiten){
    // Jahr für Daten ohne Jahr („02.11.“): aus dem spätesten vollen Datum im Auszug
    let ende = null;
    for(const zs of seiten) for(const z of zs) for(const it of z.items) for(const m of it.s.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g)){ const k = +m[3] * 100 + +m[2]; if(!ende || k > ende) ende = k; }
    const mitJahr = d => { const m = d.match(/^(\d{1,2})\.(\d{1,2})\.$/); if(!m || !ende) return d; const y = Math.floor(ende / 100), mo = ende % 100; return `${d}${+m[2] > mo ? y - 1 : y}`; };
    let spalten = null, kopf = null, kopfText = -1; const zeilen = [];
    for(const zs of seiten){
      let start = 0;
      const h = zs.findIndex(kopfSpalten);
      if(h >= 0){
        spalten = kopfSpalten(zs[h]); start = h + 1;
        if(!kopf){ kopf = spalten.map(c => c.name); kopfText = spalten.findIndex(c => c.art === 't'); }
      }
      if(!spalten) continue;
      const dk = spalten.findIndex(c => c.art === 'd'), tk = spalten.findIndex(c => c.art === 't');
      // Spalten dieser Seite in der Reihenfolge der ersten Kopfzeile: ziel[Spalte im Ergebnis] = Spalte auf der Seite
      const frei = spalten.map((c, k) => k), ziel = kopf.map(name => { const j = frei.findIndex(k => spalten[k].name === name); return j < 0 ? -1 : frei.splice(j, 1)[0]; });
      const tAus = tk < 0 ? -1 : ziel.indexOf(tk);
      let cur = null, letztY = 0;
      for(const z of zs.slice(start)){
        const em = z.fs || 8, zellen = spalten.map(() => []);
        z.items.forEach(it => { const k = spalteFuer(it, spalten, em); if(k >= 0) zellen[k].push(it.s); });
        const datum = zellen[dk].join(' '), nurText = zellen.every((x, k) => k === tk || !x.length);
        if(DATUM.test(datum)){
          // Neue Buchung
          zellen[dk] = [mitJahr(datum)];
          cur = ziel.map(k => k < 0 ? '' : zellen[k].join(' ')); zeilen.push(cur); letztY = z.y;
        } else if(cur && nurText && tAus >= 0 && zellen[tk].length && z.y - letztY < 2.5 * em){
          // Fortsetzung des Buchungstexts auf der nächsten Zeile (z.B. Name und Adresse bei einer Überweisung)
          cur[tAus] = (cur[tAus] + ' ' + zellen[tk].join(' ')).trim(); letztY = z.y;
        } else cur = null;   // Summen, Schlusssaldo, Seitenfuss
      }
    }
    if(!kopf) return [];
    const head = kopf.map((name, k) => k === kopfText && !/buchungstext|beschreibung|^text/i.test(name) ? 'Buchungstext' : name);
    return [head, ...zeilen];
  }

  const BANKEN = [[/Zürcher Kantonalbank/i, 'ZKB'], [/Luzerner Kantonalbank/i, 'LUKB'], [/Raiffeisen/i, 'Raiffeisen'], [/PostFinance/i, 'PostFinance'],
    [/\bUBS\b/, 'UBS'], [/Aargauische Kantonalbank/i, 'AKB'], [/Zuger Kantonalbank/i, 'Zuger KB'], [/Berner Kantonalbank|\bBEKB\b/, 'BEKB'], [/Migros Bank/i, 'Migros Bank'], [/Valiant/i, 'Valiant']];

  /* Hauptfunktion: ArrayBuffer oder Uint8Array → {rows, bank}. rows wie aus parseCSV (erste Zeile = Kopf), leer wenn keine Tabelle. */
  async function lesen(buf){
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if(latin1(u8.subarray(0, 1024)).indexOf('%PDF') < 0) throw new Error('Die Datei ist kein PDF.');
    const pdf = await oeffnen(u8), schriften = new Map(), seiten = [];
    for(const sd of pdf.seiten){
      const inhalt = [].concat(pdf.hol(sd.inhalt) || []);
      let text = ''; for(const c of inhalt) text += latin1(await pdf.strom(c && c.ref != null ? c : sd.inhalt)) + '\n';
      const gl = []; await zeichne(pdf, text, sd.res, EINS, gl, schriften, 0);
      seiten.push(zeilenBilden(gl.map(g => anzeige(g, sd.box, sd.rot)).filter(Boolean)));
    }
    const alles = seiten.map(zs => zs.map(z => z.items.map(i => i.s).join(' ')).join('\n')).join('\n');
    const bank = (BANKEN.find(([re]) => re.test(alles)) || [])[1] || '';
    return {rows: tabelle(seiten), bank, seiten: seiten.length};
  }

  return {lesen};
})();

if(typeof module !== 'undefined') module.exports = PdfAuszug;
