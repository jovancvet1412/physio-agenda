/* Physio-Agenda: Brücke zum iPhone (Capacitor). Im Browser ist Nativ.aktiv false und alles läuft wie bisher.
   Auf dem iPhone:
   - Die Daten liegen zusätzlich als Datei im Ordner der App (Dateien › Auf meinem iPhone › Physio-Agenda).
     Dieser Ordner ist Teil des iCloud-Backups des iPhones. iOS darf den Browser-Speicher (localStorage) leeren, diese Datei nicht.
   - Jeden Tag bleibt eine Kopie in „Sicherungen“ liegen, die letzten 30 Tage.
   - Sicherung und CSV-Export öffnen das Teilen-Menü (In Dateien sichern, AirDrop, Mail …). */
'use strict';
const Nativ = (() => {
  const cap = window.Capacitor;
  const aktiv = !!(cap && cap.isNativePlatform && cap.isNativePlatform() && cap.registerPlugin);
  if(!aktiv) return {aktiv: false};

  const FS = cap.registerPlugin('Filesystem'), Share = cap.registerPlugin('Share');
  const DATEI = 'physio-agenda.json', ORDNER = 'Sicherungen', BEHALTEN = 30;
  const tag = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; };
  let wartet = null, timer = null, aufgeraeumt = '';

  async function schreiben(){
    clearTimeout(timer); timer = null;
    const text = wartet; wartet = null; if(text == null) return;
    await FS.writeFile({path: DATEI, data: text, directory: 'DOCUMENTS', encoding: 'utf8'});
    const t = tag();
    await FS.writeFile({path: `${ORDNER}/physio-agenda-${t}.json`, data: text, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true});
    if(aufgeraeumt !== t){ aufgeraeumt = t; await aufraeumen(); }
  }
  async function aufraeumen(){
    const r = await FS.readdir({path: ORDNER, directory: 'DOCUMENTS'});
    const alt = (r.files || []).map(f => typeof f === 'string' ? f : f.name).filter(n => /^physio-agenda-\d{4}-\d\d-\d\d\.json$/.test(n)).sort().reverse().slice(BEHALTEN);
    for(const n of alt) await FS.deleteFile({path: `${ORDNER}/${n}`, directory: 'DOCUMENTS'});
  }
  const fehler = e => console.error('Physio-Agenda: Datei speichern fehlgeschlagen', e);

  return {
    aktiv: true,
    /* Nach jeder Änderung: kurz warten, dann einmal schreiben. */
    speichern(text){ wartet = text; clearTimeout(timer); timer = setTimeout(() => schreiben().catch(fehler), 600); },
    /* Sofort schreiben, z.B. wenn die App in den Hintergrund geht. */
    jetzt(){ if(wartet != null) return schreiben().catch(fehler); return Promise.resolve(); },
    /* Inhalt der Daten-Datei oder null. */
    async laden(){
      try{ return (await FS.readFile({path: DATEI, directory: 'DOCUMENTS', encoding: 'utf8'})).data; }
      catch(e){ return null; }
    },
    /* Datei erzeugen und das Teilen-Menü öffnen. true = geteilt oder gesichert, false = abgebrochen. */
    async teilen(name, text){
      const w = await FS.writeFile({path: name, data: text, directory: 'CACHE', encoding: 'utf8'});
      try{ await Share.share({title: name, files: [w.uri]}); return true; }
      catch(e){ if(/cancel/i.test(String(e && e.message || e))) return false; throw e; }
    },
  };
})();
