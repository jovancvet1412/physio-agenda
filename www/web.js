/* Physio-Agenda als Web-App (Safari › Teilen › Zum Home-Bildschirm). Nur im Browser über http(s), nicht im iPhone-Build.
   - Offline: Der Service Worker (sw.js) legt alle Dateien der App ab, danach startet sie auch ohne Internet.
   - Neue Version: Der Service Worker holt sie im Hintergrund, die App lädt danach neu (siehe app.js).
   - Sicherung und CSV auf iPhone und iPad: Teilen-Menü (In Dateien sichern, AirDrop, Mail …) statt Herunterladen. */
'use strict';
const Web = (() => {
  const nav = window.navigator || {}, loc = window.location || {};
  const mm = q => !!(window.matchMedia && window.matchMedia(q).matches);
  const http = /^https?:$/.test(loc.protocol || '');
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const homescreen = nav.standalone === true || mm('(display-mode: standalone)');
  const touch = mm('(pointer: coarse)');

  /* Datei übers Teilen-Menü weitergeben. true = erledigt, false = abgebrochen, null = geht hier nicht (dann herunterladen).
     navigator.share muss noch im Tipp passieren: darum hier kein await davor. */
  function teilen(name, text, type){
    if(!touch || typeof nav.share !== 'function' || typeof nav.canShare !== 'function' || typeof File !== 'function') return Promise.resolve(null);
    let f = new File([text], name, {type});
    if(!nav.canShare({files: [f]})){
      f = new File([text], name, {type: 'text/plain'});
      if(!nav.canShare({files: [f]})) return Promise.resolve(null);
    }
    return nav.share({files: [f]}).then(() => true, e => e && e.name === 'AbortError' ? false : null);
  }

  /* Offline-Speicher einrichten. neueVersion() läuft, wenn eine neue Version übernommen wurde (nicht beim ersten Mal). */
  function start(neueVersion){
    if(!http || !nav.serviceWorker) return false;
    const sw = nav.serviceWorker, hatte = !!sw.controller;
    sw.addEventListener('controllerchange', () => { if(hatte) neueVersion(); });
    sw.register('sw.js').catch(e => console.error('Physio-Agenda: Offline-Speicher nicht verfügbar', e));
    // Bitte an den Browser, die Daten nicht bei Platzmangel zu löschen (Safari entscheidet selbst).
    if(nav.storage && typeof nav.storage.persist === 'function') nav.storage.persist().catch(() => {});
    return true;
  }

  return {ios, homescreen, teilen, start};
})();
