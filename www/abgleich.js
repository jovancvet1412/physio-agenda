/* Abgleich zwischen Geräten (Handy, Computer) über Google Firestore.
   Alles wird auf dem Gerät verschlüsselt (AES-GCM), bevor es weggeht. Der Schlüssel kommt aus dem Abgleich-Code,
   den nur sie kennt. Firestore sieht nur einen Raum-Namen und zufällige Dokument-Namen (beide aus dem Code
   abgeleitet), verschlüsselte Daten und den Zeitpunkt.
   Jeder Eintrag ist ein eigenes Dokument: jede Kundin, jedes Pferd, jeder Termin, jede Buchung, dazu Einstellungen,
   Regeln, Kategorien und ein paar Angaben (m). Ändern zwei Geräte denselben Eintrag, gilt die spätere Änderung.
   Gelöschte Einträge bleiben als leeres Dokument stehen, damit sie auf den anderen Geräten auch verschwinden.
   Kommt ein Gerät mit eigenen Daten dazu, gelten seine Einträge als so alt wie seine letzte Änderung (stand), und
   gemerkte Regeln und Kategorien beider Geräte werden zusammengelegt. */
'use strict';
const ABGLEICH_ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford Base32: ohne I, L, O, U

function erzeugeAbgleich(o){
  const holeUrl = o.fetch, speicher = o.speicher, krypto = o.krypto, uhr = o.uhr || (() => Date.now()), konfig = o.konfig || {};
  const planen = o.planen || ((f, ms) => setTimeout(f, ms));   // Tests: kein selbständiges Abgleichen
  const KEY = 'physioAgenda.abgleich', SEITE = 300, PAKET = 200, UEBERLAPPUNG = 120000;
  const LISTEN = {k: 'kundinnen', p: 'pferde', t: 'termine', x: 'tx'};
  let Z = lade(), K = null, bild = new Map(), laeuft = null, nochmal = false, timer = null, kCache = null;
  let hooks = {daten: () => null, angewendet: () => {}, status: () => {}};

  /* ---------- Zustand auf diesem Gerät ---------- */
  function leerZ(){ return {an: false, code: '', seit: 0, basis: {}, aend: {}, zuletzt: '', fehler: '', verbinden: false}; }
  function lade(){ try{ const z = JSON.parse(speicher.getItem(KEY)); if(z && typeof z === 'object') return Object.assign(leerZ(), z); }catch(e){} return leerZ(); }
  function speichern(){ try{ speicher.setItem(KEY, JSON.stringify(Z)); }catch(e){} }

  /* ---------- Code ---------- */
  const wert = c => ABGLEICH_ABC.indexOf(c);
  const normCode = s => String(s || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  const pruefziffer = s => { let sum = 0; for(let i = 0; i < 19; i++) sum += (i + 1) * wert(s[i]); return ABGLEICH_ABC[sum % 32]; };
  const pruefeCode = s => { const n = normCode(s); return n.length === 20 && [...n].every(c => wert(c) >= 0) && pruefziffer(n) === n[19]; };
  const formatCode = s => normCode(s).match(/.{1,4}/g).join('-');
  function neuerCode(){ const s = [...krypto.getRandomValues(new Uint8Array(19))].map(x => ABGLEICH_ABC[x & 31]).join(''); return formatCode(s + pruefziffer(s)); }

  /* ---------- Verschlüsselung ---------- */
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = u8 => { let s = ''; for(let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function schluessel(code){
    const s = krypto.subtle, basis = await s.importKey('raw', te.encode(normCode(code)), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await s.deriveBits({name: 'PBKDF2', salt: te.encode('physio-agenda/abgleich/1'), iterations: 150000, hash: 'SHA-256'}, basis, 768));
    return {aes: await s.importKey('raw', bits.slice(0, 32), {name: 'AES-GCM'}, false, ['encrypt', 'decrypt']),
            mac: await s.importKey('raw', bits.slice(32, 64), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']),
            raum: b64url(bits.slice(64, 96))};
  }
  async function schluesselFuer(code){ const c = formatCode(code); if(!kCache || kCache.code !== c) kCache = {code: c, k: await schluessel(c)}; return kCache.k; }
  async function docId(k){ return b64url(new Uint8Array(await krypto.subtle.sign('HMAC', K.mac, te.encode(k)))).slice(0, 32); }
  async function verschluessle(obj){
    const iv = krypto.getRandomValues(new Uint8Array(12));
    const ct = await krypto.subtle.encrypt({name: 'AES-GCM', iv}, K.aes, te.encode(JSON.stringify(obj)));
    return {d: b64(new Uint8Array(ct)), iv: b64(iv)};
  }
  async function entschluessle(d, iv){ return JSON.parse(td.decode(await krypto.subtle.decrypt({name: 'AES-GCM', iv: unb64(iv)}, K.aes, unb64(d)))); }

  /* ---------- Daten in Einträge zerlegen und wieder einsetzen ---------- */
  function zerlege(S){
    const m = new Map(); if(!S) return m;
    for(const [typ, liste] of Object.entries(LISTEN)) (S[liste] || []).forEach(x => { if(x && x.id) m.set(typ + ':' + x.id, x); });
    m.set('e', S.einst); m.set('r', S.regeln); m.set('c', S.kat);
    m.set('m', {sicherung: S.sicherung || '', letzterImport: S.letzterImport || null, demo: !!S.demo});
    return m;
  }
  function setze(S, k, w){
    const i = k.indexOf(':');
    if(i > 0){
      const liste = S[LISTEN[k.slice(0, i)]]; if(!liste) return;
      const id = k.slice(i + 1), j = liste.findIndex(x => x.id === id);
      if(w == null){ if(j >= 0) liste.splice(j, 1); } else if(j >= 0) liste[j] = w; else liste.push(w);
      return;
    }
    if(w == null) return;
    if(k === 'e') S.einst = w; else if(k === 'r') S.regeln = w; else if(k === 'c') S.kat = w;
    else if(k === 'm'){ S.sicherung = w.sicherung || ''; S.letzterImport = w.letzterImport || null; S.demo = !!w.demo; }
  }
  // Erster Abgleich eines Geräts mit eigenen Daten: gemerkte Regeln und Kategorien von beiden behalten
  function verbinde(k, lokal, fern){
    if(k === 'c' && Array.isArray(lokal) && Array.isArray(fern)) return [...new Set([...fern, ...lokal])];
    if(k === 'r' && lokal && fern) return Object.assign({}, fern, {ausgaben: Object.assign({}, lokal.ausgaben, fern.ausgaben), privatEin: Object.assign({}, lokal.privatEin, fern.privatEin)});
    return fern;
  }
  // Prüfsumme eines Eintrags (cyrb53), '' für „gibt es nicht“
  function hash(v){
    if(v == null) return '';
    const s = JSON.stringify(v); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for(let i = 0; i < s.length; i++){ const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36) + '.' + s.length;
  }
  const hashes = S => { const b = new Map(); for(const [k, v] of zerlege(S)) b.set(k, hash(v)); return b; };
  // Welche Einträge hat sie seit dem letzten Blick geändert? Zeitpunkt merken (entscheidet, wenn beide Geräte denselben Eintrag ändern).
  function merke(){
    const cur = zerlege(hooks.daten()), t = uhr(); let neu = false;
    for(const [k, v] of cur){ const h = hash(v); if(bild.get(k) !== h){ Z.aend[k] = t; bild.set(k, h); neu = true; } }
    for(const k of [...bild.keys()]) if(!cur.has(k)){ Z.aend[k] = t; bild.delete(k); neu = true; }
    if(neu) speichern();
  }

  /* ---------- Firestore (REST) ---------- */
  const API = () => konfig.url || 'https://firestore.googleapis.com/v1';
  const DB = () => `projects/${konfig.projectId}/databases/(default)/documents`;
  const ms = s => Date.parse(String(s || '').replace(/(\.\d{3})\d+/, '$1')) || 0;   // Firestore-Zeit mit Mikrosekunden
  async function rest(pfad, body){
    let r;
    try{ r = await holeUrl(`${API()}/${pfad}${konfig.apiKey ? '?key=' + encodeURIComponent(konfig.apiKey) : ''}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); }
    catch(e){ const f = new Error('offline'); f.art = 'offline'; throw f; }
    const j = await r.json().catch(() => null);
    if(!r.ok){ const f = new Error((j && j.error && j.error.message) || `HTTP ${r.status}`); f.status = r.status; f.art = (j && j.error && j.error.status) || ''; throw f; }
    return j;
  }
  // Neues vom Server holen (seit dem letzten Mal, mit etwas Überlappung) und übernehmen
  async function holen(){
    const ab = new Date(Math.max(0, (Z.seit || 0) - UEBERLAPPUNG)).toISOString(), geholt = [];
    let nach = null, kaputt = 0, lesezeit = 0;
    for(;;){
      const q = {from: [{collectionId: 'e'}], where: {fieldFilter: {field: {fieldPath: 't'}, op: 'GREATER_THAN', value: {timestampValue: ab}}},
        orderBy: [{field: {fieldPath: 't'}, direction: 'ASCENDING'}, {field: {fieldPath: '__name__'}, direction: 'ASCENDING'}], limit: SEITE};
      if(nach) q.startAt = {values: [{timestampValue: nach.t}, {referenceValue: nach.name}], before: false};
      const antw = (await rest(`${DB()}/abgleich/${K.raum}:runQuery`, {structuredQuery: q})) || [];
      if(!lesezeit){ const r = antw.find(x => x && x.readTime); lesezeit = r ? ms(r.readTime) : 0; }
      const docs = antw.filter(x => x && x.document).map(x => x.document);
      for(const doc of docs){
        const f = doc.fields || {}, t = ms(f.t && f.t.timestampValue);
        try{ geholt.push({p: await entschluessle(f.d.stringValue, f.iv.stringValue), t}); }catch(e){ kaputt++; }
      }
      if(docs.length < SEITE) break;
      const l = docs[docs.length - 1]; nach = {t: l.fields.t.timestampValue, name: l.name};
    }
    // Übernehmen, ohne dazwischen zu warten: So kommt keine Eingabe dazwischen.
    const S = hooks.daten(), cur = zerlege(S); let n = 0, maxT = Z.seit || 0;
    geholt.sort((a, b) => a.t - b.t);
    for(const {p, t} of geholt){
      maxT = Math.max(maxT, t);
      if(!p || typeof p.k !== 'string') continue;
      const k = p.k, rh = hash(p.w), ch = hash(cur.get(k));
      if(rh === ch){ Z.basis[k] = rh; delete Z.aend[k]; continue; }
      if(Z.verbinden && (k === 'r' || k === 'c') && p.w && cur.get(k)){
        const v = verbinde(k, cur.get(k), p.w), vh = hash(v);
        if(vh !== ch){ setze(S, k, v); cur.set(k, v); n++; }
        bild.set(k, vh); Z.basis[k] = rh;
        if(vh !== rh) Z.aend[k] = uhr(); else delete Z.aend[k];
        continue;
      }
      const offen = ch !== (Z.basis[k] || '');                       // hier noch nicht gesendete Änderung
      if(offen && (Z.aend[k] || 0) > (p.z || 0)) continue;          // die eigene ist neuer: sie gilt
      setze(S, k, p.w); cur.set(k, p.w); bild.set(k, rh); if(!rh) bild.delete(k);
      Z.basis[k] = rh; delete Z.aend[k]; n++;
    }
    // Nächstes Mal ab der Lesezeit des Servers (minus Überlappung): so liest der Abgleich alte Einträge nicht immer wieder
    Z.seit = Math.max(Z.seit || 0, lesezeit || maxT);
    return {n, kaputt, total: geholt.length + kaputt};
  }
  // Eigene Änderungen senden: alles, was nicht dem letzten gemeinsamen Stand entspricht
  async function senden(){
    const cur = zerlege(hooks.daten()), liste = [];
    for(const [k, v] of cur){ const h = hash(v); if(h !== (Z.basis[k] || '')) liste.push({k, w: JSON.parse(JSON.stringify(v)), h}); }
    for(const k of Object.keys(Z.basis)) if(!cur.has(k) && Z.basis[k] !== '') liste.push({k, w: null, h: ''});
    for(let i = 0; i < liste.length; i += PAKET){
      const teil = liste.slice(i, i + PAKET), writes = [];
      for(const x of teil){
        const {d, iv} = await verschluessle({k: x.k, w: x.w, z: x.k in Z.aend ? Z.aend[x.k] : uhr()});
        writes.push({update: {name: `${DB()}/abgleich/${K.raum}/e/${await docId(x.k)}`, fields: {d: {stringValue: d}, iv: {stringValue: iv}}},
                     updateTransforms: [{fieldPath: 't', setToServerValue: 'REQUEST_TIME'}]});
      }
      await rest(`${DB()}:commit`, {writes});
      const jetzt = zerlege(hooks.daten());
      for(const x of teil){ Z.basis[x.k] = x.h; if(hash(jetzt.get(x.k)) === x.h) delete Z.aend[x.k]; }
      speichern();
    }
    return liste.length;
  }
  function meldung(e){
    if(e.art === 'offline') return 'Kein Internet. Der Abgleich holt das nach.';
    if(e.status === 403) return 'Zugriff verweigert. Sind die Firestore-Regeln eingetragen? (siehe ABGLEICH.md)';
    if(e.status === 404) return 'Die Firestore-Datenbank wurde nicht gefunden. (siehe ABGLEICH.md)';
    if(e.status === 429 || e.art === 'RESOURCE_EXHAUSTED') return 'Das Tageslimit von Firebase ist erreicht. Morgen geht es weiter.';
    return 'Abgleich fehlgeschlagen: ' + (e.message || e);
  }
  function abgleichen(){
    if(!aktiv()) return Promise.resolve({aus: true});
    if(laeuft){ nochmal = true; return laeuft; }
    laeuft = (async () => {
      await null; hooks.status();   // erst jetzt ist laeuft gesetzt
      try{
        if(!K) K = await schluesselFuer(Z.code);
        merke();
        const g = await holen();
        if(g.n){ speichern(); hooks.angewendet(g.n); }   // gleich zeigen, nicht erst nach dem Senden
        const n = await senden();
        Z.zuletzt = new Date(uhr()).toISOString(); Z.verbinden = false;
        Z.fehler = g.kaputt && g.kaputt === g.total ? 'Die Daten vom anderen Gerät lassen sich nicht lesen. Stimmt der Code?' : '';
        speichern();
        return {geholt: g.n, gesendet: n, kaputt: g.kaputt, total: g.total};
      }catch(e){
        Z.fehler = meldung(e); speichern();
        return {fehler: Z.fehler, art: e.art || e.status || ''};
      }finally{
        laeuft = null; hooks.status();
        if(nochmal){ nochmal = false; planen(abgleichen, 0); }
      }
    })();
    return laeuft;
  }
  const bereit = () => !!(konfig.projectId && krypto && krypto.subtle && holeUrl);
  const aktiv = () => !!(Z.an && bereit());

  return {
    bereit, aktiv, neuerCode, pruefeCode, formatCode,
    status: () => ({an: !!Z.an, code: Z.code, zuletzt: Z.zuletzt, fehler: Z.fehler, laeuft: !!laeuft}),
    start(h){ hooks = Object.assign(hooks, h); bild = hashes(hooks.daten()); if(aktiv()) abgleichen(); },
    /* Ab jetzt mit diesem Code abgleichen. Der erste Abgleich holt alles und sendet alles, was hier neu ist.
       opt.stand: wann die Daten hier zuletzt geändert wurden (ms; 0 = nie, das andere Gerät gilt).
       opt.verbinden: gemerkte Regeln und Kategorien von hier und vom anderen Gerät zusammenlegen. */
    einschalten(code, opt = {}){
      Z = Object.assign(leerZ(), {an: true, code: formatCode(code), verbinden: !!opt.verbinden}); K = null; bild = hashes(hooks.daten());
      if(typeof opt.stand === 'number') for(const k of bild.keys()) Z.aend[k] = opt.stand;
      speichern(); return abgleichen();
    },
    // Liegt unter diesem Code schon etwas? {da: true|false} oder {fehler}
    async gibtEs(code){
      try{
        const k = await schluesselFuer(code);
        const r = await rest(`${DB()}/abgleich/${k.raum}:runQuery`, {structuredQuery: {from: [{collectionId: 'e'}], limit: 1}});
        return {da: (r || []).some(x => x && x.document)};
      }catch(e){ return {fehler: meldung(e)}; }
    },
    ausschalten(){ Z = leerZ(); K = null; speichern(); hooks.status(); },
    // Nach jedem Speichern: Änderung merken und kurz danach abgleichen
    gespeichert(){ if(!aktiv()) return; merke(); clearTimeout(timer); timer = planen(abgleichen, 1500); },
    jetzt: abgleichen,
    _zerlege: zerlege, _hash: hash,
  };
}
const Abgleich = typeof window !== 'undefined'
  ? erzeugeAbgleich({fetch: window.fetch ? (u, o) => window.fetch(u, o) : null, speicher: window.localStorage, krypto: window.crypto, konfig: window.ABGLEICH_KONFIG || {}})
  : null;
if(typeof module !== 'undefined') module.exports = {erzeugeAbgleich, ABGLEICH_ABC};
