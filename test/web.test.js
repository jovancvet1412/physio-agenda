// Tests für web.js (Teilen, Erkennung, Start) und sw.js (Offline-Speicher) mit nachgebautem Browser: node test/web.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
let ok = 0, bad = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if(g === w) ok++; else { bad++; console.log('✗', name, '\n  erwartet', w, '\n  erhalten', g); } };
const lies = f => fs.readFileSync(path.join(__dirname, '..', 'www', f), 'utf8');

/* ---------- web.js ---------- */
function ladeWeb({ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform = 'iPhone', touchPoints = 5, coarse = true, standalone = false, protocol = 'https:', share, canShare, sw, persist} = {}){
  const navigator = {userAgent: ua, platform, maxTouchPoints: touchPoints, standalone, share, canShare, serviceWorker: sw,
    storage: persist ? {persist} : undefined};
  const window = {navigator, location: {protocol}, matchMedia: q => ({matches: q === '(pointer: coarse)' ? coarse : false})};
  const ctx = {window, File, Promise, console: {error(){}}};
  vm.createContext(ctx); vm.runInContext(lies('web.js') + '\n;globalThis.Web = Web;', ctx); return ctx.Web;
}
function fakeSW(mitController){
  const h = {}, reg = [];
  return {sw: {controller: mitController ? {} : null, addEventListener: (n, f) => h[n] = f, register: u => { reg.push(u); return Promise.resolve(); }}, h, reg};
}

(async () => {
  // Erkennung
  eq('iPhone erkannt', ladeWeb().ios, true);
  eq('iPad (meldet sich als Mac) erkannt', ladeWeb({ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', touchPoints: 5}).ios, true);
  eq('Windows ist kein iPhone', ladeWeb({ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', touchPoints: 0}).ios, false);
  eq('Safari-Tab', ladeWeb().homescreen, false);
  eq('Home-Bildschirm', ladeWeb({standalone: true}).homescreen, true);

  // Teilen
  const geteilt = [];
  const share = async o => { geteilt.push(o.files.map(f => [f.name, f.type])); };
  eq('Computer: herunterladen', await ladeWeb({coarse: false, share, canShare: () => true}).teilen('a.json', '{}', 'application/json'), null);
  eq('Ohne Teilen-Funktion: herunterladen', await ladeWeb({share: undefined, canShare: undefined}).teilen('a.json', '{}', 'application/json'), null);
  eq('iPhone: geteilt', await ladeWeb({share, canShare: () => true}).teilen('sicherung.json', '{"a":1}', 'application/json'), true);
  eq('Datei mit Name und Typ', geteilt[0], [['sicherung.json', 'application/json']]);
  eq('Typ nicht erlaubt: als Text', await ladeWeb({share, canShare: o => o.files[0].type === 'text/plain'}).teilen('b.json', '{}', 'application/json'), true);
  eq('Als Text geteilt', geteilt[1], [['b.json', 'text/plain']]);
  eq('Gar nicht erlaubt: herunterladen', await ladeWeb({share, canShare: () => false}).teilen('c.csv', 'x', 'text/csv'), null);
  const fehler = name => async () => { const e = new Error(name); e.name = name; throw e; };
  eq('Abgebrochen', await ladeWeb({share: fehler('AbortError'), canShare: () => true}).teilen('d.json', '{}', 'application/json'), false);
  eq('Verweigert: herunterladen', await ladeWeb({share: fehler('NotAllowedError'), canShare: () => true}).teilen('d.json', '{}', 'application/json'), null);

  // Start
  eq('file:// startet nichts', ladeWeb({protocol: 'file:', sw: fakeSW(false).sw}).start(() => {}), false);
  let neu = 0, persistiert = 0;
  const A = fakeSW(false);
  eq('Start', ladeWeb({sw: A.sw, persist: async () => { persistiert++; return true; }}).start(() => neu++), true);
  eq('sw.js registriert', A.reg, ['sw.js']);
  eq('Speicher dauerhaft angefragt', persistiert, 1);
  A.h.controllerchange(); eq('Erstes Mal: kein Neuladen', neu, 0);
  const B = fakeSW(true); ladeWeb({sw: B.sw}).start(() => neu++);
  B.h.controllerchange(); eq('Neue Version: neu laden', neu, 1);

  /* ---------- sw.js ---------- */
  const BASE = 'https://beispiel.github.io/physio-agenda/sw.js';
  function ladeSW(version){
    const h = {}, speicher = new Map(), netz = {offline: false, inhalt: {}, abrufe: 0}, status = {skip: 0, claim: 0};
    class Req { constructor(u, o = {}){ this.url = new URL(typeof u === 'string' ? u : u.url, BASE).href; this.method = o.method || 'GET'; this.mode = o.mode || 'cors'; this.cache = o.cache; } }
    const ohneSuche = u => { const x = new URL(u, BASE); x.search = ''; return x.href; };
    const antwort = (url, body) => ({ok: true, type: 'basic', url, body, clone(){ return this; }});
    const fetch = async (u, init = {}) => {
      netz.abrufe++; if(netz.offline) throw new TypeError('Failed to fetch');
      const url = typeof u === 'string' ? new URL(u, BASE).href : u.url, p = new URL(url).pathname.replace('/physio-agenda/', '') || 'index';
      netz.letzterCache = init.cache || u.cache;
      return antwort(url, netz.inhalt[p] || `${p} v1`);
    };
    const cache = name => {
      if(!speicher.has(name)) speicher.set(name, new Map());
      const m = speicher.get(name);
      return {
        async addAll(reqs){ for(const r of reqs){ const res = await fetch(r); m.set(ohneSuche(r.url), res); } },
        async put(r, res){ m.set(ohneSuche(r.url || r), res); },
        async match(r, o = {}){ const u = typeof r === 'string' ? new URL(r, BASE).href : r.url; return m.get(o.ignoreSearch || typeof r === 'string' ? ohneSuche(u) : u); },
      };
    };
    const caches = {open: async n => cache(n), keys: async () => [...speicher.keys()], delete: async n => speicher.delete(n)};
    const self = {location: new URL(BASE), addEventListener: (n, f) => h[n] = f, skipWaiting: async () => status.skip++, clients: {claim: async () => status.claim++}};
    const code = lies('sw.js').replace("'__VERSION__'", version ? `'${version}'` : "'__VERSION__'");
    const ctx = {self, caches, fetch, Request: Req, URL, Promise, console};
    vm.createContext(ctx); vm.runInContext(code, ctx);
    const ereignis = async (typ, extra = {}) => { let p = null; const e = Object.assign({waitUntil(x){ p = x; }, respondWith(x){ p = x; this.beantwortet = true; }}, extra); h[typ](e); return {e, r: p && await p}; };
    const abruf = (u, o = {}) => ereignis('fetch', {request: new Req(new URL(u, BASE).href, o)});
    return {speicher, netz, status, ereignis, abruf};
  }

  // Veröffentlicht: zuerst aus dem Speicher
  const W = ladeSW('abc12345');
  W.speicher.set('physio-agenda-alt', new Map()); W.speicher.set('andere-seite', new Map());
  await W.ereignis('install');
  const neuer = W.speicher.get('physio-agenda-abc12345');
  eq('Alle Dateien abgelegt', neuer.size, 12);
  eq('Beim Ablegen am HTTP-Cache vorbei', W.netz.letzterCache, 'reload');
  eq('Sofort übernehmen', W.status.skip, 1);
  await W.ereignis('activate');
  eq('Alte Version gelöscht, Fremdes bleibt', [...W.speicher.keys()].sort(), ['andere-seite', 'physio-agenda-abc12345']);
  eq('Offene Seiten übernommen', W.status.claim, 1);
  W.netz.inhalt['app.js'] = 'app.js v2'; const vorher = W.netz.abrufe;
  eq('Aus dem Speicher (startet ohne Netz)', (await W.abruf('app.js')).r.body, 'app.js v1');
  eq('Dabei kein Netz gebraucht', W.netz.abrufe, vorher);
  eq('Startseite mit ?-Zusatz', (await W.abruf('./?quelle=homescreen', {mode: 'navigate'})).r.body, 'index v1');
  eq('index.html führt zur Startseite', (await W.abruf('index.html', {mode: 'navigate'})).r.body, 'index v1');
  W.netz.offline = true;
  eq('Offline: alles da', (await W.abruf('bank.js')).r.body, 'bank.js v1');
  let geworfen = false; try{ await W.abruf('fehlt.png'); }catch(e){ geworfen = true; }
  eq('Offline und nicht abgelegt: Fehler', geworfen, true);
  eq('Andere Seite: nicht abgefangen', (await W.ereignis('fetch', {request: {method: 'GET', url: 'https://wa.me/41790000000', mode: 'navigate'}})).e.beantwortet, undefined);
  eq('POST: nicht abgefangen', (await W.ereignis('fetch', {request: {method: 'POST', url: 'https://beispiel.github.io/physio-agenda/x', mode: 'cors'}})).e.beantwortet, undefined);

  // Lokal (Version nicht eingetragen): zuerst aus dem Netz, ohne Netz aus dem Speicher
  const L = ladeSW(null);
  await L.ereignis('install');
  L.netz.inhalt['app.js'] = 'app.js v2';
  eq('Lokal: Änderung sofort sichtbar', (await L.abruf('app.js')).r.body, 'app.js v2');
  L.netz.offline = true;
  eq('Lokal offline: letzter Stand', (await L.abruf('app.js')).r.body, 'app.js v2');

  console.log(bad ? `${bad} Fehler, ${ok} ok` : `Alle ${ok} Tests ok`);
  process.exit(bad ? 1 : 0);
})();
