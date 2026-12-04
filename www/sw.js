/* Physio-Agenda: Offline-Speicher der Web-App.
   Beim Veröffentlichen trägt der Workflow (webapp.yml) die Commit-Nummer als VERSION ein. Jede neue Version
   lädt alle Dateien auf einmal neu, so passen sie immer zusammen.
   - Veröffentlicht: zuerst aus dem Speicher. Die App startet sofort, auch im Stall ohne Empfang.
   - Lokal beim Entwickeln (VERSION nicht eingetragen): zuerst aus dem Netz, damit Änderungen sofort sichtbar sind. */
'use strict';
const VERSION = '__VERSION__';
const LOKAL = VERSION.startsWith('__');
const CACHE = 'physio-agenda-' + VERSION;
const DATEIEN = ['./', 'app.js', 'bank.js', 'pdf.js', 'native.js', 'web.js', 'abgleich.js', 'abgleich-konfig.js', 'capacitor.js', 'manifest.webmanifest', 'icon.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(DATEIEN.map(u => new Request(u, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('physio-agenda-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if(r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const ausSpeicher = async () => (await c.match(r, {ignoreSearch: true})) || (r.mode === 'navigate' ? c.match('./') : undefined);
    const ausNetz = async () => {
      const res = await fetch(r.url, {cache: 'no-cache'});
      if(res.ok && res.type === 'basic') await c.put(r, res.clone());
      return res;
    };
    if(LOKAL){
      try{ return await ausNetz(); }
      catch(err){ const s = await ausSpeicher(); if(s) return s; throw err; }
    }
    return (await ausSpeicher()) || ausNetz();
  })());
});
