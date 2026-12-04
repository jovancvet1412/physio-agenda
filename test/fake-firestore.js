/* Nachbau des kleinen Teils der Firestore-REST-Schnittstelle, den abgleich.js braucht (für Tests, ohne Google):
   POST …/documents:commit (update + REQUEST_TIME) und POST …/documents/abgleich/{raum}:runQuery
   (t > Zeit, sortiert nach t und Name, startAt-Cursor, limit). Prüft dieselben Regeln wie die echten (ABGLEICH.md).
   fakeFirestore().fetch passt zu window.fetch; .handler passt zu http.createServer. */
'use strict';
function fakeFirestore(opt = {}){
  const docs = new Map();          // Name → {fields, updateTime}
  let letzte = 0, anfragen = 0;
  const uhr = opt.uhr || (() => Date.now());
  // Serverzeit mit Mikrosekunden, streng steigend (wie Firestore)
  function zeit(){ let us = uhr() * 1000; if(us <= letzte) us = letzte + 1; letzte = us; const ms = Math.floor(us / 1000), rest = String(us % 1000).padStart(3, '0'); return new Date(ms).toISOString().replace('Z', rest + 'Z'); }
  const fehler = (status, code, message) => ({status, body: {error: {code: status, status: code, message}}});
  const RAUM = /\/documents\/abgleich\/([^/]+)\/e\/([^/]+)$/;
  function commit(body){
    const writes = body.writes || [], t = zeit(), out = [];
    for(const w of writes){
      const m = RAUM.exec(w.update && w.update.name || '');
      const f = (w.update && w.update.fields) || {};
      const tr = (w.updateTransforms || []).find(x => x.fieldPath === 't' && x.setToServerValue === 'REQUEST_TIME');
      if(!m || m[1].length !== 43 || m[2].length !== 32 || !tr || Object.keys(f).some(k => !['d', 'iv'].includes(k)) || typeof (f.d && f.d.stringValue) !== 'string' || f.d.stringValue.length >= 400000 || typeof (f.iv && f.iv.stringValue) !== 'string' || f.iv.stringValue.length >= 40)
        return fehler(403, 'PERMISSION_DENIED', 'Missing or insufficient permissions.');
    }
    for(const w of writes){ docs.set(w.update.name, {fields: Object.assign({}, w.update.fields, {t: {timestampValue: t}}), updateTime: t}); out.push({updateTime: t}); }
    return {status: 200, body: {writeResults: out, commitTime: t}};
  }
  function runQuery(parent, body){
    const raum = /\/documents\/abgleich\/([^/]+)$/.exec(parent);
    if(!raum || raum[1].length !== 43) return fehler(403, 'PERMISSION_DENIED', 'Missing or insufficient permissions.');
    const q = body.structuredQuery || {}, ab = q.where && q.where.fieldFilter && q.where.fieldFilter.value.timestampValue;
    if(!q.from || q.from[0].collectionId !== 'e') return fehler(400, 'INVALID_ARGUMENT', 'from');
    const key = s => { const m = /^(.*?)(?:\.(\d+))?Z$/.exec(s); return m[1] + '.' + ((m[2] || '') + '000000000').slice(0, 9); };   // vergleichbare Zeit als Text
    let liste = [...docs.entries()].filter(([n]) => n.startsWith(parent + '/e/')).map(([name, d]) => ({name, d}));
    if(ab) liste = liste.filter(x => key(x.d.fields.t.timestampValue) > key(ab));
    liste.sort((a, b) => key(a.d.fields.t.timestampValue).localeCompare(key(b.d.fields.t.timestampValue)) || a.name.localeCompare(b.name));
    if(q.startAt){
      const [t, n] = q.startAt.values, kt = key(t.timestampValue), nn = n.referenceValue;
      liste = liste.filter(x => { const c = key(x.d.fields.t.timestampValue).localeCompare(kt) || x.name.localeCompare(nn); return q.startAt.before ? c >= 0 : c > 0; });
    }
    if(q.limit) liste = liste.slice(0, q.limit);
    const readTime = zeit();
    return {status: 200, body: liste.length ? liste.map(x => ({document: {name: x.name, fields: x.d.fields, createTime: x.d.updateTime, updateTime: x.d.updateTime}, readTime})) : [{readTime}]};
  }
  function antwort(url, body){
    anfragen++;
    const p = decodeURIComponent(new URL(url).pathname).replace(/^\/v1\//, '');
    if(p.endsWith('/documents:commit')) return commit(body);
    if(p.endsWith(':runQuery')) return runQuery(p.slice(0, -':runQuery'.length), body);
    return fehler(404, 'NOT_FOUND', 'unbekannt: ' + p);
  }
  return {
    docs, anzahl: () => anfragen,
    async fetch(url, o){ const r = antwort(url, JSON.parse(o.body)); return new Response(JSON.stringify(r.body), {status: r.status, headers: {'content-type': 'application/json'}}); },
    handler(req, res){
      const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
      if(req.method === 'OPTIONS'){ res.writeHead(204, cors); return res.end(); }
      let b = ''; req.on('data', c => b += c); req.on('end', () => {
        const r = antwort('http://x' + req.url, JSON.parse(b || '{}'));
        res.writeHead(r.status, Object.assign({'content-type': 'application/json'}, cors)); res.end(JSON.stringify(r.body));
      });
    },
  };
}
module.exports = {fakeFirestore};
