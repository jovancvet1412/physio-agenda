// Tests für native.js mit einem nachgebauten Capacitor (Dateisystem im Speicher): node test/native.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
let ok = 0, bad = 0;
const eq = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want); if(g === w) ok++; else { bad++; console.log('✗', name, '\n  erwartet', w, '\n  erhalten', g); } };
const code = fs.readFileSync(path.join(__dirname, '..', 'www', 'native.js'), 'utf8') + '\n;globalThis.Nativ = Nativ;';

function lade(capacitor){
  const ctx = {window: {Capacitor: capacitor}, setTimeout, clearTimeout, console: {error(){}}, Promise, Date, String};
  vm.createContext(ctx); vm.runInContext(code, ctx); return ctx.Nativ;
}
function fakeCap(){
  const files = new Map(), geteilt = [];   // Schlüssel: VERZEICHNIS/pfad
  let abbrechen = false;
  const FS = {
    async writeFile({path: p, data, directory, recursive}){
      if(p.includes('/') && !recursive && ![...files.keys()].some(k => k.startsWith(`${directory}/${p.split('/')[0]}/`))) throw new Error('Ordner fehlt');
      files.set(`${directory}/${p}`, data); return {uri: `file:///${directory}/${p}`};
    },
    async readFile({path: p, directory}){ const k = `${directory}/${p}`; if(!files.has(k)) throw new Error('File does not exist'); return {data: files.get(k)}; },
    async readdir({path: p, directory}){ const pre = `${directory}/${p}/`; return {files: [...files.keys()].filter(k => k.startsWith(pre)).map(k => ({name: k.slice(pre.length), type: 'file'}))}; },
    async deleteFile({path: p, directory}){ files.delete(`${directory}/${p}`); },
  };
  const Share = { async share(o){ if(abbrechen) throw new Error('Share canceled'); geteilt.push(o); return {activityType: 'save'}; } };
  return {cap: {isNativePlatform: () => true, registerPlugin: n => ({Filesystem: FS, Share})[n]}, files, geteilt, abbrechen: v => abbrechen = v};
}
const warte = ms => new Promise(r => setTimeout(r, ms));
const heute = (() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; })();

(async () => {
  // Browser: nichts aktiv
  eq('Browser: inaktiv', lade(undefined).aktiv, false);
  eq('Web-Plattform: inaktiv', lade({isNativePlatform: () => false, registerPlugin(){}}).aktiv, false);

  const F = fakeCap(), N = lade(F.cap);
  eq('iPhone: aktiv', N.aktiv, true);
  eq('Ohne Datei: null', await N.laden(), null);

  // Mehrere Änderungen kurz hintereinander: einmal schreiben, mit dem letzten Stand
  N.speichern('{"a":1}'); N.speichern('{"a":2}'); N.speichern('{"a":3}');
  eq('Noch nicht geschrieben (wartet)', F.files.size, 0);
  await warte(700);
  eq('Daten-Datei', F.files.get('DOCUMENTS/physio-agenda.json'), '{"a":3}');
  eq('Tageskopie', F.files.get(`DOCUMENTS/Sicherungen/physio-agenda-${heute}.json`), '{"a":3}');
  eq('Laden liest die Datei', await N.laden(), '{"a":3}');

  // Sofort schreiben, wenn die App in den Hintergrund geht
  N.speichern('{"a":4}'); await N.jetzt();
  eq('jetzt() schreibt sofort', F.files.get('DOCUMENTS/physio-agenda.json'), '{"a":4}');

  // Aufräumen: nur die neusten 30 Tageskopien bleiben (fremde Dateien bleiben unberührt)
  const G = fakeCap(), M = lade(G.cap);
  for(let i = 1; i <= 40; i++) G.files.set(`DOCUMENTS/Sicherungen/physio-agenda-2025-01-${String(i).padStart(2, '0')}.json`, 'x');
  G.files.set('DOCUMENTS/Sicherungen/eigene-notiz.txt', 'x');
  M.speichern('{}'); await M.jetzt();
  const rest = [...G.files.keys()].filter(k => k.includes('Sicherungen/physio-agenda-')).sort();
  eq('30 Tageskopien behalten', rest.length, 30);
  eq('Heutige Kopie ist dabei', rest.includes(`DOCUMENTS/Sicherungen/physio-agenda-${heute}.json`), true);
  eq('Älteste gelöscht', rest.includes('DOCUMENTS/Sicherungen/physio-agenda-2025-01-11.json'), false);
  eq('Fremde Datei bleibt', G.files.has('DOCUMENTS/Sicherungen/eigene-notiz.txt'), true);

  // Teilen: Datei im Cache, Teilen-Menü; Abbrechen gibt false
  eq('Teilen erledigt', await N.teilen('sicherung.json', '{"x":1}'), true);
  eq('Teilen mit Datei', F.geteilt[0].files, ['file:///CACHE/sicherung.json']);
  F.abbrechen(true);
  eq('Teilen abgebrochen', await N.teilen('sicherung.json', '{}'), false);

  console.log(bad ? `${bad} Fehler, ${ok} ok` : `Alle ${ok} Tests ok`);
  process.exit(bad ? 1 : 0);
})();
