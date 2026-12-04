/* Physio-Agenda: Oberfläche. Daten bleiben auf dem Gerät (localStorage, auf dem iPhone zusätzlich als Datei, siehe native.js).
   bank.js liefert Import und Zuordnung. */
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const rid = () => Math.random().toString(36).slice(2,10);
const fmtA = n => { n = r2(n); return Math.abs(n).toLocaleString('de-CH', {minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2}); };
const chf = n => (n < -0.004 ? '−' : '') + 'CHF ' + fmtA(n);
const eqName = (a, b) => norm(a) === norm(b);

/* ---------- Datum ---------- */
const pad = n => String(n).padStart(2,'0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const dObj = iso => new Date(iso + 'T12:00:00');
const addDays = (iso, n) => { const d = dObj(iso); d.setDate(d.getDate() + n); return ymd(d); };
const monday = iso => addDays(iso, -((dObj(iso).getDay() + 6) % 7));
const daysBetween = (a, b) => Math.round((dObj(b) - dObj(a)) / 864e5);
const WT = ['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
const MONATE = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const dm = iso => { const p = iso.split('-'); return `${+p[2]}.${+p[1]}.`; };
const dmy = iso => { const p = iso.split('-'); return `${+p[2]}.${+p[1]}.${p[0]}`; };
const monatName = ym => { const [y, m] = ym.split('-'); return `${MONATE[+m-1]} ${y}`; };
function isoWeek(iso){ const d = dObj(iso); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7); const w1 = new Date(d.getFullYear(), 0, 4, 12); return 1 + Math.round(((d - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7); }
const byTime = (a, b) => (a.z || '99:99').localeCompare(b.z || '99:99');

/* ---------- Daten ---------- */
const KEY = 'physioAgenda.v1';
const KATEGORIEN = ['Material & Geräte','Weiterbildung','Fahrzeug & Fahrten','Versicherungen','Telefon & Internet','Werbung & Website','Gebühren','Diverses'];
const VORLAGE = 'Hallo {vorname}\n\nEine kurze Erinnerung: Für {liste} sind noch {betrag} offen.\n\nHerzlichen Dank und liebe Grüsse\n{inhaberin}';
function leer(){ return {v:1, kundinnen:[], pferde:[], termine:[], tx:[], regeln:{ausgaben:{}, privatEin:{}}, kat:KATEGORIEN.slice(),
  einst:{inhaberin:'', konto:'Privatkonto', mahnTage:30, ruecklage:0, vorlage:VORLAGE}, sicherung:'', letzterImport:null, demo:false}; }
function ladeDaten(raw){
  const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if(!s || s.v !== 1 || !Array.isArray(s.termine)) return null;
  const L = leer();
  return Object.assign(L, s, {einst: Object.assign(L.einst, s.einst || {}), regeln: Object.assign(L.regeln, s.regeln || {})});
}
let S = null;
try{ S = ladeDaten(localStorage.getItem(KEY)); }catch(e){}
if(!S) S = leer();
// Abgleich mit anderen Geräten (abgleich.js), nur wenn ein Firebase-Projekt eingetragen ist (abgleich-konfig.js)
const ABGL = typeof Abgleich !== 'undefined' && Abgleich && Abgleich.bereit() ? Abgleich : null;
const abglAn = () => !!(ABGL && ABGL.aktiv());
function save(){
  S.geaendert = new Date().toISOString();
  const text = JSON.stringify(S);
  try{ localStorage.setItem(KEY, text); }catch(e){ if(!Nativ.aktiv) toast('Speichern fehlgeschlagen. Ist der Speicher voll?'); }
  if(Nativ.aktiv) Nativ.speichern(text);
  if(ABGL) ABGL.gespeichert();
}
if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const ANSICHT_KEY = 'physioAgenda.ansicht';   // Liste, Woche oder Monat: nur eine Vorliebe, nicht Teil der Daten
const U = {tab:'agenda', woche: monday(today()), monat: today().slice(0,7), auf:{}, mehr:false, privat:false, ausgaben:false,
  ansicht: (() => { try{ return ['liste','woche','monat'].includes(localStorage.getItem(ANSICHT_KEY)) ? localStorage.getItem(ANSICHT_KEY) : 'woche'; }catch(e){ return 'woche'; } })(),
  tag: today(), kmon: today().slice(0,7)};
let D = null;   // Entwurf im Bearbeiten-Blatt

/* ---------- Nachschlagen ---------- */
const K = id => S.kundinnen.find(k => k.id === id);
const P = id => S.pferde.find(p => p.id === id);
const pferdeVon = kid => S.pferde.filter(p => p.kid === kid);
const vorname = k => String(k && k.name || '').split(' ')[0];
const sortName = (a, b) => a.name.localeCompare(b.name, 'de');
function letzterPreis(pid){
  let best = null;
  S.termine.forEach(tm => (tm.posten||[]).forEach(p => { if(p.pid === pid && +p.a > 0 && (!best || tm.d > best.d)) best = {d: tm.d, a: +p.a}; }));
  return best ? best.a : null;
}
function postenName(p){ const h = p.pid && P(p.pid); return h ? h.name : (p.art && p.art !== 'Behandlung' ? p.art : (K(p.kid) || {}).name || 'Behandlung'); }
function zugeteilt(){
  const m = {};
  S.termine.forEach(tm => (tm.posten||[]).forEach(p => (p.zahl||[]).forEach(z => { if(!vonHand(z)) m[z.b] = r2((m[z.b]||0) + z.a); })));
  return m;
}
/* Von Hand abhaken: bar, per Twint oder per Überweisung */
const PER = {bar: 'bar', twint: 'per Twint', ueberw: 'per Überweisung'};
function abhaken(p, b, betrag){ const offen = r2(betrag - bezahltVon(p)); if(offen > 0.004) (p.zahl = p.zahl || []).push({b, a: offen, d: today()}); }
const zahlKnoepfe = (act, attrs) => Object.keys(ZAHLART).map(b => `<button class="btn small" data-act="${act}" data-b="${b}" ${attrs}>${ZAHLART[b]}</button>`).join('');
function guthaben(){
  const zu = zugeteilt(), g = {};
  S.tx.filter(t => t.st === 'zu' && t.kid && t.a > 0).sort((a, b) => a.d.localeCompare(b.d)).forEach(t => {
    const rest = r2(t.a - (zu[t.id] || 0)); if(rest > 0.004) (g[t.kid] = g[t.kid] || []).push({tx: t, rest});
  });
  return g;
}
function offenFaellig(){
  const m = {}, t = today();
  offenePosten(S).filter(o => o.d <= t).forEach(o => {
    const x = m[o.kid] = m[o.kid] || {kid: o.kid, sum: 0, list: []};
    x.sum = r2(x.sum + o.offen); x.list.push(o);
  });
  return Object.values(m).sort((a, b) => a.list[0].d.localeCompare(b.list[0].d));
}

/* ---------- Kleinigkeiten ---------- */
let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
function openSheet(title, html){ $('#stitle').textContent = title; $('#sbody').innerHTML = html; $('#sheet').classList.remove('hidden'); $('#sbody').scrollTop = 0; document.body.style.overflow = 'hidden'; }
function closeSheet(){ $('#sheet').classList.add('hidden'); document.body.style.overflow = ''; D = null; spaeterZeigen(); }
// Änderungen vom anderen Gerät erst zeigen, wenn kein Formular und keine Rückfrage mehr offen ist
const ruhig = () => $('#sheet').classList.contains('hidden') && !document.querySelector('.frage');
function spaeterZeigen(){ if(U.spaeter) setTimeout(() => { if(U.spaeter && ruhig()){ U.spaeter = false; render(); } }, 0); }
/* Datei weitergeben: auf iPhone und iPad das Teilen-Menü öffnen, sonst herunterladen. true = erledigt, false = abgebrochen. */
async function download(name, text, type){
  if(Nativ.aktiv){
    try{ return await Nativ.teilen(name, text); }catch(e){ toast('Die Datei konnte nicht erstellt werden.'); return false; }
  }
  const geteilt = await Web.teilen(name, text, type);   // ruft navigator.share noch im Tipp auf
  if(geteilt !== null) return geteilt;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return true;
}
/* Rückfrage mit deutschen Knöpfen (auf dem iPhone zeigt confirm() „Cancel“ und „Ok“).
   waehle: knoepfe = [{k, l, art}], gibt k zurück, oder null bei Abbrechen bzw. Tipp daneben. */
function waehle(text, knoepfe, abbrechen = true){
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'frage';
    d.innerHTML = `<div class="box" role="alertdialog" aria-modal="true"><p>${esc(text)}</p><div class="btns">${abbrechen ? '<button class="btn" data-f="0">Abbrechen</button>' : ''}${knoepfe.map(b => `<button class="btn ${b.art || ''}" data-f="${esc(b.k)}">${esc(b.l)}</button>`).join('')}</div></div>`;
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-f]'); if(!b && e.target !== d) return;
      e.stopPropagation(); d.remove(); res(b && b.dataset.f !== '0' ? b.dataset.f : null); spaeterZeigen();
    });
    document.body.appendChild(d); const alle = d.querySelectorAll('[data-f]'); alle[alle.length - 1].focus();
  });
}
function frage(text, ja = 'OK', gefahr = false){ return waehle(text, [{k: '1', l: ja, art: gefahr ? 'danger' : 'primary'}]).then(k => k === '1'); }
function updateDatalists(){
  $('#dlPferde').innerHTML = S.pferde.slice().sort(sortName).map(p => `<option value="${esc(p.name)}">${esc((K(p.kid)||{}).name || '')}</option>`).join('');
  $('#dlKundinnen').innerHTML = S.kundinnen.slice().sort(sortName).map(k => `<option value="${esc(k.name)}">`).join('');
  $('#dlOrte').innerHTML = [...new Set([...S.kundinnen.map(k => k.ort), ...S.termine.map(t => t.ort)].filter(Boolean))].sort().map(o => `<option value="${esc(o)}">`).join('');
}

/* =================== Ansichten =================== */
function render(){
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === U.tab));
  const kb = $('#tabs [data-tab=konto]'), n = S.tx.filter(t => t.st === 'neu' && t.a > 0).length;
  let bd = kb.querySelector('.badge'); if(!bd){ bd = document.createElement('span'); bd.className = 'badge'; kb.appendChild(bd); }
  bd.textContent = n; bd.style.display = n ? '' : 'none';
  const V = VIEWS[U.tab];
  $('#title').textContent = V.title; $('#hact').innerHTML = V.action ? V.action() : '';
  $('#main').classList.toggle('weit', U.tab === 'agenda' && U.ansicht !== 'liste');   // Kalender darf auf dem Mac breiter sein
  $('#main').innerHTML = V.render();
  document.documentElement.style.setProperty('--hh', $('header.top').offsetHeight + 'px');   // für die mitlaufende Tageszeile
  updateDatalists();
}
const VIEWS = {
  agenda: {title:'Agenda', action: () => `<button class="hbtn" data-act="tnew">+ Termin</button>`, render: viewAgenda},
  offen: {title:'Offen', render: viewOffen},
  konto: {title:'Konto', render: viewKonto},
  uebersicht: {title:'Übersicht', action: () => `<button class="hbtn ghost" data-act="einst">Einstellungen</button>`, render: viewUebersicht},
  kundinnen: {title:'Kundinnen', action: () => `<button class="hbtn" data-act="knew">+ Neu</button>`, render: viewKundinnen},
};

/* ---------- Agenda ---------- */
function terminTitel(tm){
  if(tm.typ === 'notiz') return tm.text || 'Notiz';
  return [...new Set((tm.posten||[]).map(postenName))].join(', ') || tm.text || 'Behandlung';
}
function terminSub(tm){
  const ks = [...new Set((tm.posten||[]).map(p => p.kid).filter(Boolean))].map(id => (K(id)||{}).name).filter(Boolean);
  return [ks.join(', '), tm.ort].filter(Boolean).join(' · ');
}
function terminChip(tm){
  const ps = (tm.posten||[]).filter(p => +p.a > 0); if(!ps.length) return '';
  const total = r2(ps.reduce((s, p) => s + +p.a, 0)), offen = r2(ps.reduce((s, p) => s + Math.max(0, +p.a - bezahltVon(p)), 0));
  if(offen <= 0.004) return `<span class="chip ok">✓ ${fmtA(total)}</span>`;
  if(tm.d > today()) return `<span class="chip info">${fmtA(total)}</span>`;
  const late = daysBetween(tm.d, today()) > S.einst.mahnTage;
  return `<span class="chip ${late ? 'late' : 'open'}">${offen < total ? 'noch ' : ''}${fmtA(offen)}</span>`;
}
/* Zeit und Dauer. Termine ohne Zeit stehen im Kalender oben als „ganztägig“. */
const DAUER_STD = 60;
const minuten = z => { const m = /^(\d{1,2}):(\d{2})/.exec(z || ''); return m ? +m[1] * 60 + +m[2] : null; };
const hhmm = min => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const zeitKurz = z => String(z || '').replace(/^0(\d)/, '$1');
const dauerVon = tm => +tm.dauer > 0 ? +tm.dauer : DAUER_STD;
function dauerText(m){ const h = Math.floor(m / 60), r = m % 60; if(!h) return `${r} Min.`; if(!r) return `${h} Std.`; return r === 30 ? `${h}½ Std.` : `${h} Std. ${r} Min.`; }
// Zahlungsstand einer Behandlung als Zeichen im Kalender: ✓ bezahlt, ● offen, ● (rot) überfällig
function terminStand(tm){
  if(tm.typ === 'notiz') return '';
  const ps = (tm.posten||[]).filter(p => +p.a > 0); if(!ps.length) return '';
  const offen = r2(ps.reduce((s, p) => s + Math.max(0, +p.a - bezahltVon(p)), 0));
  if(offen <= 0.004) return 'bezahlt';
  if(tm.d > today()) return '';
  return daysBetween(tm.d, today()) > S.einst.mahnTage ? 'spaet' : 'offen';
}
const STAND = {bezahlt: '✓', offen: '●', spaet: '●'};
const standZeichen = tm => { const s = terminStand(tm); return s ? ` <span class="st-${s}">${STAND[s]}</span>` : ''; };
const katKlasse = tm => tm.typ === 'notiz' ? 'k-notiz' : 'k-beh';

function viewAgenda(){
  let h = '';
  if(!Nativ.aktiv && Web.ios && !Web.homescreen) h += `<div class="card" style="border-color:var(--acc)"><b>Als App auf den Home-Bildschirm</b><p class="small mut" style="margin:6px 0 0">Tippe in Safari auf <b>Teilen</b> (bei neueren iPhones zuerst auf <b>⋯</b>) und dann auf <b>Zum Home-Bildschirm</b>. Öffne die App danach immer über das neue Symbol: So läuft sie auch ohne Internet. Safari und das Symbol haben getrennte Daten.</p></div>`;
  if(!S.termine.length && !S.kundinnen.length) h += `<div class="card"><b>Willkommen!</b><p class="mut" style="margin:6px 0 0">Mit <b>+</b> trägst du einen Termin ein. Neue Pferde und Kundinnen legt die App dabei gleich mit an. ${abglAn() ? '' : 'Wenn du zuerst sehen möchtest, wie alles zusammenspielt, lade die Beispieldaten.'}</p>${abglAn() ? '' : '<div class="btns"><button class="btn primary" data-act="demo">Beispieldaten ansehen</button></div>'}</div>`;
  h += `<div class="seg ansicht">${[['liste','Liste'],['woche','Woche'],['monat','Monat']].map(([v, l]) => `<button data-act="ansicht" data-v="${v}" class="${U.ansicht === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if(U.ansicht === 'monat') return h + viewMonat();
  const mo = U.woche, t = today();
  h += `<div class="weekbar"><button data-act="wk" data-n="-7" aria-label="Woche zurück">‹</button><div class="t"><b>Woche ${isoWeek(mo)}</b><span>${dm(mo)} – ${dmy(addDays(mo, 6))}</span></div><button data-act="wk" data-n="7" aria-label="Woche vor">›</button></div>`;
  if(mo !== monday(t)) h += `<div style="text-align:center;margin:-4px 0 10px"><button class="btn small" data-act="heute">Zur aktuellen Woche</button></div>`;
  h += U.ansicht === 'liste' ? [...Array(7)].map((_, i) => tagListe(addDays(mo, i))).join('') : viewWoche();
  const woche = r2(S.termine.filter(tm => tm.d >= mo && tm.d <= addDays(mo, 6)).reduce((s, tm) => s + (tm.posten||[]).reduce((a, p) => a + (+p.a || 0), 0), 0));
  if(U.ansicht === 'woche') h += legende();
  if(woche) h += `<p class="small mut" style="text-align:center">Behandlungen diese Woche: ${chf(woche)}</p>`;
  return h;
}
const legende = () => `<p class="legende small mut"><span><i class="lg k-beh"></i>Behandlung</span><span><i class="lg k-notiz"></i>Notiz / Privat</span><span><b class="st-bezahlt">✓</b> bezahlt</span><span><b class="st-offen">●</b> offen</span><span><b class="st-spaet">●</b> überfällig</span></p>`;
// Ein Tag als Liste (Ansicht „Liste“ und unter dem Monat)
function tagListe(d){
  const t = today(), evs = S.termine.filter(x => x.d === d).sort(byTime);
  const sum = r2(evs.reduce((s, tm) => s + (tm.posten||[]).reduce((a, p) => a + (+p.a || 0), 0), 0));
  let h = `<section class="day${d === t ? ' today' : ''}"><div class="dh"><b>${WT[dObj(d).getDay()]}, ${dm(d)}</b>${sum ? `<span class="daysum num">${chf(sum)}</span>` : ''}<button class="add" data-act="tnew" data-d="${d}" aria-label="Termin am ${dm(d)} hinzufügen">+</button></div>`;
  evs.forEach(tm => {
    const note = tm.typ === 'notiz', sub = note ? '' : terminSub(tm), m = minuten(tm.z);
    h += `<div class="ev${note ? ' note' : ''}" data-act="tedit" data-id="${tm.id}"><div class="tm">${esc(zeitKurz(tm.z))}${m != null ? `<span>${zeitKurz(hhmm(Math.min(m + dauerVon(tm), 1440)))}</span>` : ''}</div><div class="bd"><b>${esc(terminTitel(tm))}${tm.serie ? ' <span class="mut" title="Serie">↻</span>' : ''}</b>${sub ? `<span class="small mut">${esc(sub)}</span>` : ''}${!note && tm.text ? `<span class="small mut">${esc(tm.text)}</span>` : ''}</div><div class="st">${note ? '' : terminChip(tm)}</div></div>`;
  });
  if(!evs.length && U.ansicht === 'monat') h += `<div class="ev leer mut small" data-act="tnew" data-d="${d}">Keine Termine. Tippe hier, um einen einzutragen.</div>`;
  return h + `</section>`;
}
/* Überlappende Termine nebeneinander: Spalte (lane) und Anzahl Spalten (n) pro Gruppe */
function spalten(evs){
  const out = []; let gruppe = [], ende = -1;
  const fertig = () => { const enden = []; gruppe.forEach(x => { let l = enden.findIndex(e => e <= x.s); if(l < 0){ l = enden.length; enden.push(0); } enden[l] = x.e; x.lane = l; }); gruppe.forEach(x => x.n = enden.length); out.push(...gruppe); gruppe = []; };
  evs.forEach(x => { if(gruppe.length && x.s >= ende) fertig(); ende = gruppe.length ? Math.max(ende, x.e) : x.e; gruppe.push(x); });
  if(gruppe.length) fertig();
  return out;
}
const STD_PX = 48;   // Höhe einer Stunde im Wochenkalender
function viewWoche(){
  const mo = U.woche, t = today(), tage = [...Array(7)].map((_, i) => addDays(mo, i));
  const woche = S.termine.filter(tm => tm.d >= mo && tm.d <= tage[6]);
  const mitZeit = woche.filter(tm => minuten(tm.z) != null), ohne = woche.filter(tm => minuten(tm.z) == null);
  let von = 7, bis = 19;
  mitZeit.forEach(tm => { const s = minuten(tm.z); von = Math.min(von, Math.floor(s / 60)); bis = Math.max(bis, Math.ceil((s + dauerVon(tm)) / 60)); });
  bis = Math.min(24, bis);
  const px = STD_PX / 60;
  let h = `<div class="cal" style="--std:${STD_PX}px"><div class="cal-kopf"><div></div>${tage.map(d => `<div class="ck${d === t ? ' heute' : ''}"><span>${WT[dObj(d).getDay()].slice(0, 2)}</span><b>${+d.slice(8)}</b></div>`).join('')}</div>`;
  if(ohne.length) h += `<div class="cal-ganz"><div class="ax">ganzer Tag</div>${tage.map(d => `<div>${ohne.filter(tm => tm.d === d).map(tm => `<div class="ev2 ${katKlasse(tm)}" data-act="tedit" data-id="${tm.id}"><b>${esc(terminTitel(tm))}${standZeichen(tm)}</b></div>`).join('')}</div>`).join('')}</div>`;
  h += `<div class="cal-body" style="height:${(bis - von) * STD_PX}px"><div class="ax">${[...Array(bis - von)].map((_, i) => `<span style="top:${i * STD_PX}px">${von + i}:00</span>`).join('')}</div>`;
  tage.forEach(d => {
    const evs = spalten(mitZeit.filter(tm => tm.d === d).map(tm => { const s = minuten(tm.z); return {tm, s, e: s + Math.max(dauerVon(tm), 30)}; }).sort((a, b) => a.s - b.s || b.e - a.e));
    h += `<div class="cal-tag${d === t ? ' heute' : ''}" data-act="slot" data-d="${d}" data-von="${von}">`;
    evs.forEach(x => {
      const tm = x.tm, top = (x.s - von * 60) * px, hoehe = Math.max(dauerVon(tm) * px, 18), sub = tm.typ === 'notiz' ? '' : terminSub(tm);
      h += `<div class="ev2 ${katKlasse(tm)}${hoehe < 44 || x.n > 1 ? ' kurz' : ''}${x.n > 1 ? ' eng' : ''}" data-act="tedit" data-id="${tm.id}" style="top:${top}px;height:${hoehe - 2}px;left:calc(${x.lane} * 100% / ${x.n} + 1px);width:calc(100% / ${x.n} - 3px)">`
        + `<span class="z">${esc(zeitKurz(tm.z))}${tm.serie ? ' ↻' : ''}${standZeichen(tm)}</span><b>${esc(terminTitel(tm))}</b>${sub ? `<span class="s">${esc(sub)}</span>` : ''}</div>`;
    });
    if(d === t){ const n = new Date(), m = n.getHours() * 60 + n.getMinutes(); if(m >= von * 60 && m <= bis * 60) h += `<div class="jetzt" style="top:${(m - von * 60) * px}px"></div>`; }
    h += `</div>`;
  });
  return h + `</div></div>`;
}
function viewMonat(){
  const ym = U.kmon, [y, m] = ym.split('-').map(Number), t = today();
  const start = monday(`${ym}-01`), letzter = `${ym}-${pad(new Date(y, m, 0).getDate())}`, zellen = Math.ceil((daysBetween(start, letzter) + 1) / 7) * 7;
  let h = `<div class="weekbar"><button data-act="kmon" data-n="-1" aria-label="Monat zurück">‹</button><div class="t"><b>${monatName(ym)}</b></div><button data-act="kmon" data-n="1" aria-label="Monat vor">›</button></div>`;
  if(ym !== t.slice(0, 7)) h += `<div style="text-align:center;margin:-4px 0 10px"><button class="btn small" data-act="heute">Zum aktuellen Monat</button></div>`;
  h += `<div class="mon"><div class="mon-kopf">${['Mo','Di','Mi','Do','Fr','Sa','So'].map(x => `<span>${x}</span>`).join('')}</div><div class="mon-g">`;
  for(let i = 0; i < zellen; i++){
    const d = addDays(start, i), evs = S.termine.filter(tm => tm.d === d).sort(byTime);
    h += `<button class="mz${d.slice(0, 7) !== ym ? ' aus' : ''}${d === t ? ' heute' : ''}${d === U.tag ? ' sel' : ''}" data-act="mtag" data-d="${d}" aria-label="${WT[dObj(d).getDay()]}, ${dm(d)}: ${evs.length} Termine"><span class="n">${+d.slice(8)}</span>`
      + evs.slice(0, 3).map(tm => `<i class="${katKlasse(tm)}">${tm.z ? `<span class="mzt">${esc(zeitKurz(tm.z))} </span>` : ''}${esc(terminTitel(tm))}</i>`).join('')
      + (evs.length > 3 ? `<i class="mehr">+${evs.length - 3}</i>` : '') + `</button>`;
  }
  h += `</div></div>`;
  return h + `<div class="mon-tag">${tagListe(U.tag)}</div><div class="btns" style="justify-content:center;margin-top:0"><button class="btn small" data-act="zurwoche">Woche vom ${dm(U.tag)} ansehen</button></div>`;
}

/* ---------- Offen ---------- */
function viewOffen(){
  const list = offenFaellig(), g = guthaben(), mahn = S.einst.mahnTage, t = today();
  const total = r2(list.reduce((s, x) => s + x.sum, 0));
  const spaet = r2(list.reduce((s, x) => s + x.list.filter(o => daysBetween(o.d, t) > mahn).reduce((a, o) => a + o.offen, 0), 0));
  let h = `<div class="kpi"><div class="card"><div class="l">Offen</div><div class="v">${chf(total)}</div><div class="small mut">${list.length} ${list.length === 1 ? 'Kundin' : 'Kundinnen'}</div></div><div class="card"><div class="l">Länger als ${mahn} Tage</div><div class="v ${spaet ? 'neg' : ''}">${chf(spaet)}</div><div class="small mut">zum Erinnern</div></div></div>`;
  if(!list.length) h += `<div class="card empty">Alle bisherigen Behandlungen sind bezahlt ✓</div>`;
  list.forEach(x => {
    const k = K(x.kid) || {name:'?'}, alt = daysBetween(x.list[0].d, t), auf = U.auf[x.kid], gh = g[x.kid];
    const ghSum = gh ? r2(gh.reduce((s, y) => s + y.rest, 0)) : 0;
    h += `<div class="card"><div class="row" data-act="oauf" data-kid="${x.kid}" style="cursor:pointer"><div class="grow"><b>${esc(k.name)}</b><div class="small mut">${x.list.length} ${x.list.length === 1 ? 'Behandlung' : 'Behandlungen'} · ${alt === 0 ? 'von heute' : `älteste vor ${alt} ${alt === 1 ? 'Tag' : 'Tagen'}`}${ghSum ? ` · Guthaben ${chf(ghSum)}` : ''}</div></div><span class="chip ${alt > mahn ? 'late' : 'open'}">${chf(x.sum)}</span></div>`;
    if(auf) h += `<div class="list" style="margin-top:8px">` + x.list.map(o => `<div><div class="row"><div class="grow">${dm(o.d)} · ${esc(postenName(o.p))}${o.offen < +o.p.a ? ` <span class="small mut">(Rest von ${fmtA(o.p.a)})</span>` : ''}</div><span class="num">${fmtA(o.offen)}</span></div><div class="zb"><span class="small mut">Bezahlt:</span>${zahlKnoepfe('obez', `data-tid="${o.tm.id}" data-pid="${o.p.id}"`)}</div></div>`).join('') + `</div>`;
    h += `<div class="btns"><span class="small mut">Alles bezahlt:</span>${zahlKnoepfe('kbez', `data-kid="${x.kid}"`)}</div>`;
    h += `<div class="btns" style="margin-top:8px">${auf ? '' : `<button class="btn small" data-act="oauf" data-kid="${x.kid}">Details</button>`}<button class="btn small primary" data-act="erinnern" data-kid="${x.kid}">Erinnern</button>${ghSum ? `<button class="btn small" data-act="gverr" data-kid="${x.kid}">Guthaben verrechnen</button>` : ''}</div></div>`;
  });
  const nurGuthaben = Object.keys(g).filter(kid => !list.some(x => x.kid === kid));
  if(nurGuthaben.length){
    h += `<h2>Guthaben</h2><div class="card list">` + nurGuthaben.map(kid => `<div class="row"><div class="grow">${esc((K(kid)||{}).name || '?')}</div><span class="num pos">${chf(g[kid].reduce((s, y) => s + y.rest, 0))}</span></div>`).join('') + `</div><p class="small mut">Guthaben entsteht, wenn jemand mehr oder im Voraus bezahlt. Es wird mit der nächsten Behandlung verrechnet, sobald du „Guthaben verrechnen“ tippst.</p>`;
  }
  return h;
}

/* ---------- Konto ---------- */
function importInfo(){
  const L = S.letzterImport; if(!L) return '';
  const was = L.ein != null ? `${L.ein} Zahlungen, davon ${L.ein - L.offen} selbst zugeordnet` : `${L.neu} neue Buchungen, ${L.auto} automatisch erledigt`;
  let s = `<div class="small mut" style="margin-top:8px">Zuletzt am ${dmy(L.am)}: ${was}${L.doppelt ? ` (${L.doppelt} Buchungen waren schon da)` : ''}.</div>`;
  if(L.saldo) s += L.saldo.bad
    ? `<div class="small warn" style="margin-top:4px">⚠ Saldo-Kontrolle: ${L.saldo.bad} von ${L.saldo.n} Buchungen passen nicht zum Kontostand. Fehlen Zeilen in der Datei?</div>`
    : `<div class="small pos" style="margin-top:4px">✓ Saldo-Kontrolle: Alle Buchungen passen. Kontostand am ${dm(L.saldo.d)}: ${chf(L.saldo.v)}</div>`;
  return s;
}
function postenListe(alloc){ return alloc.map(x => `${esc(postenName(x.o.p))} ${dm(x.o.d)} (${fmtA(x.a)})`).join(', '); }
/* Eine Gutschrift, bei der die App nicht sicher ist: eine Frage, darunter die Antworten als Knöpfe */
function txEinCard(t){
  const m = zuordnen(t, S), ab = absender(t.t), name = ab.name || t.t, art = /twint/i.test(t.t) ? 'TWINT' : 'Überweisung';
  const knopf = (act, titel, info, art2 = '') => `<button class="wahl ${art2}" data-act="${act}" data-id="${t.id}"><b>${titel}</b>${info ? `<span>${info}</span>` : ''}</button>`;
  let h = '';
  // Vorschlag der App hervorheben, ausser nur der Betrag passt
  if(m.kid) h += knopf('txok', `Ja, von ${esc(kundinName(S, m.kid))}`, [esc(m.grund), m.alloc.length ? 'für ' + postenListe(m.alloc) : ''].filter(Boolean).join(' · '), m.nurBetrag ? 'ja' : 'ja haupt');
  // Kundin wählen: öffnet ein Fenster mit Namensfeld, der Liste der Kundinnen und „neue Kundin“
  h += knopf('txwahl', m.kid ? 'Ja, von einer anderen Kundin …' : S.kundinnen.length ? 'Ja, Kundin wählen …' : 'Ja, Kundin erfassen …', '', 'liste');
  h += knopf('txpriv', 'Nein, privat', '', 'nein');
  return `<div class="card tx ein"><div class="kopf"><div class="grow"><div class="wer">${esc(name)}</div><div class="small mut">${art} · ${dmy(t.d)}${ab.rest ? ' · ' + esc(ab.rest) : ''}</div></div><b class="num pos betrag">+${fmtA(t.a)}</b></div>
    <div class="q">Ist das eine Zahlung für eine Behandlung?</div><div class="wahlen">${h}</div>
    ${ab.key ? `<label class="chk"><input type="checkbox" id="merk-${t.id}" checked> Antwort für „${esc(name)}“ merken, nächstes Mal geht es automatisch</label>` : ''}</div>`;
}
/* Fenster „Kundin wählen“: oben ein Namensfeld, darunter die passenden Kundinnen.
   Was nicht in der Liste ist, wird mit einem Tipp als neue Kundin gespeichert. */
function kundinWahl(t, q){
  const ab = absender(t.t), nq = norm(q), name = q.trim() || ab.name;
  const list = S.kundinnen.slice().sort(sortName).filter(k => !nq || norm(k.name).includes(nq));
  let h = '';
  if(name && !S.kundinnen.some(k => eqName(k.name, name)))
    h += `<button class="wahl ja kwneu" data-act="kwneu" data-id="${t.id}"><b>＋ Neue Kundin: ${esc(name)}</b><span>${q.trim() ? 'wird gespeichert und zugeordnet' : 'Name aus der Buchung. Für einen anderen Namen oben tippen.'}</span></button>`;
  if(list.length) h += `<div class="card list kwl">${list.map(k => `<div><button class="kw" data-act="kwpick" data-id="${t.id}" data-kid="${k.id}">${esc(k.name)}</button></div>`).join('')}</div>`;
  else if(S.kundinnen.length) h += `<p class="small mut" style="margin:10px 4px">Keine Kundin mit diesem Namen.</p>`;
  return h;
}
function txAusCard(t){
  const key = payeeKey(t.t);
  return `<div class="card tx"><div class="top"><span>${dmy(t.d)}</span><b class="num">−${fmtA(t.a)}</b></div><div class="txt">${esc(t.t)}</div>
    <div class="btns"><select class="btn small" id="kat-${t.id}">${S.kat.map(k => `<option>${esc(k)}</option>`).join('')}</select><button class="btn small primary" data-act="exges" data-id="${t.id}">Geschäftlich</button><button class="btn small" data-act="expriv" data-id="${t.id}">Privat</button></div>
    ${key ? `<label class="chk"><input type="checkbox" id="merk-${t.id}" checked> Für „${esc(key)}“ merken</label>` : ''}</div>`;
}
function txDoneRow(t, zu){
  let label;
  if(t.st === 'zu'){ const rest = r2(t.a - (zu[t.id] || 0)); label = `→ ${esc(kundinName(S, t.kid))}${rest > 0.004 ? ` · Guthaben ${fmtA(rest)}` : ''}`; }
  else if(t.st === 'ges') label = t.a > 0 ? (t.kid ? `→ ${esc(kundinName(S, t.kid))}` : 'Geschäftlich, ohne Termin') : `Geschäftlich · ${esc(t.kat || 'Diverses')}`;
  else label = 'Privat';
  return `<div class="row"><div class="grow"><div class="small mut">${dmy(t.d)} · ${label}${t.acc === 'Bar' ? ' · bar' : ''}</div><div>${esc(t.t)}</div></div><b class="num ${t.a > 0 ? 'pos' : ''}">${t.a > 0 ? '+' : '−'}${fmtA(t.a)}</b><button class="btn small" data-act="txundo" data-id="${t.id}" aria-label="Rückgängig">↺</button></div>`;
}
function viewKonto(){
  const ein = S.tx.filter(t => t.st === 'neu' && t.a > 0).sort((a, b) => a.d.localeCompare(b.d));
  const aus = S.tx.filter(t => t.st === 'neu' && t.a < 0).sort((a, b) => a.d.localeCompare(b.d));
  let h = `<div class="card"><b>Kontoauszug einlesen</b><div class="small mut">Monatsauszug als PDF, oder CSV- bzw. Excel-Datei aus dem E-Banking. Doppelte Buchungen erkennt die App selbst.</div>${importInfo()}
    <div class="btns"><button class="btn primary" data-act="import">Datei wählen</button><button class="btn" data-act="barausgabe">+ Barausgabe</button>${ein.length ? `<button class="btn" data-act="nochmal">Erneut zuordnen</button>` : ''}${S.demo ? `<button class="btn" data-act="demoimport">Beispiel-Auszug</button>` : ''}</div></div>`;
  if(ein.length) h += `<h2>Zahlungen prüfen (${ein.length})</h2><p class="small mut" style="margin:-4px 4px 10px">Bei diesen Gutschriften weiss die App nicht sicher, ob sie für eine Behandlung sind. Tippe bei jeder die passende Antwort an. Alle anderen Zahlungen hat sie selbst zugeordnet.</p>` + ein.map(txEinCard).join('');
  else if(S.tx.length) h += `<div class="card empty">Alle Zahlungen sind zugeordnet ✓</div>`;
  const zu = zugeteilt();
  const done = S.tx.filter(t => t.st !== 'neu' && (U.privat || t.st !== 'priv')).sort((a, b) => b.d.localeCompare(a.d));
  if(S.tx.some(t => t.st !== 'neu')){
    h += `<h2>Erledigt</h2>` + (done.length ? `<div class="card list">${done.slice(0, U.mehr ? 1000 : 25).map(t => txDoneRow(t, zu)).join('')}</div>` : '');
    h += `<div class="btns" style="margin-top:0">${done.length > 25 && !U.mehr ? `<button class="btn small" data-act="mehr">Alle anzeigen</button>` : ''}<button class="btn small" data-act="privzeigen">${U.privat ? 'Private ausblenden' : 'Private anzeigen'}</button></div>`;
  }
  // Ausgaben sind meist privat und darum ausgeblendet. Nur wer eine geschäftliche erfassen will, blendet sie ein.
  if(aus.length && !U.ausgaben) h += `<p class="small mut" style="margin:18px 4px 0">${aus.length} Ausgaben sind ausgeblendet und zählen nicht. Nur nötig, falls eine geschäftlich war (z.B. Material).</p><div class="btns" style="margin-top:6px"><button class="btn small" data-act="ausgaben">Ausgaben anzeigen</button></div>`;
  if(aus.length && U.ausgaben) h += `<h2>Ausgaben (${aus.length})</h2><p class="small mut" style="margin:-4px 4px 8px">Nur geschäftliche markieren, der Rest bleibt privat. Mit „merken“ macht die App das nächstes Mal selbst.</p>` + aus.map(txAusCard).join('') + `<div class="btns" style="margin:0 0 10px"><button class="btn" data-act="restprivat">Alle übrigen privat</button><button class="btn" data-act="ausgaben">Ausblenden</button></div>`;
  return h;
}

/* ---------- Übersicht ---------- */
function einnahmenIn(pre){
  let konto = 0, bar = 0, ohne = 0;
  S.tx.forEach(t => { if(t.a > 0 && t.d.startsWith(pre)){ if(t.st === 'zu' || (t.st === 'ges' && t.kid)) konto += t.a; else if(t.st === 'ges') ohne += t.a; } });
  // Von Hand als Twint oder Überweisung abgehakt: zählt, bis die Buchung aus dem Kontoauszug sie ersetzt
  S.termine.forEach(tm => (tm.posten||[]).forEach(p => (p.zahl||[]).forEach(z => { if(z.d && z.d.startsWith(pre)){ if(z.b === 'bar') bar += z.a; else if(erwartet(z)) konto += z.a; } })));
  return {konto: r2(konto), bar: r2(bar), ohne: r2(ohne), total: r2(konto + bar + ohne)};
}
function ausgabenIn(pre){
  const by = {}; let total = 0;
  S.tx.forEach(t => { if(t.a < 0 && t.st === 'ges' && t.d.startsWith(pre)){ const k = t.kat || 'Diverses'; by[k] = r2((by[k] || 0) - t.a); total -= t.a; } });
  return {total: r2(total), by};
}
function leistungIn(pre){
  let n = 0, wert = 0, offen = 0;
  S.termine.forEach(tm => { if(tm.d.startsWith(pre) && tm.typ !== 'notiz') (tm.posten||[]).forEach(p => { if(+p.a > 0){ n++; wert += +p.a; offen += Math.max(0, +p.a - bezahltVon(p)); } }); });
  return {n, wert: r2(wert), offen: r2(offen)};
}
function viewUebersicht(){
  const ym = U.monat, y = ym.slice(0,4), e = einnahmenIn(ym), a = ausgabenIn(ym), l = leistungIn(ym);
  const offenTotal = r2(offenFaellig().reduce((s, x) => s + x.sum, 0));
  const res = r2(e.total - a.total);
  let h = `<div class="weekbar"><button data-act="mon" data-n="-1" aria-label="Monat zurück">‹</button><div class="t"><b>${monatName(ym)}</b></div><button data-act="mon" data-n="1" aria-label="Monat vor">›</button></div>`;
  const alt = S.sicherung ? daysBetween(S.sicherung, today()) : null;
  if((S.termine.length || S.tx.length) && (alt === null || alt > (Nativ.aktiv ? 30 : 14))) h += `<div class="card" style="border-color:var(--warn)"><b class="warn">Sicherung</b><div class="small mut">${alt === null ? 'Es gibt noch keine Sicherung.' : `Die letzte Sicherung ist ${alt} Tage alt.`} ${abglAn() ? 'Der Abgleich ist keine Sicherung: Was du löschst, verschwindet auf allen Geräten.' : Nativ.aktiv ? 'Die täglichen Kopien liegen nur auf diesem iPhone. Speichere eine Sicherung in iCloud Drive.' : 'Die Daten liegen nur auf diesem Gerät.'}</div><div class="btns"><button class="btn small primary" data-act="backup">Jetzt sichern</button></div></div>`;
  const ab = abglAn() && ABGL.status();
  if(ab && ab.fehler && (!ab.zuletzt || Date.now() - Date.parse(ab.zuletzt) > 2 * 86400000)) h += `<div class="card" style="border-color:var(--warn)"><b class="warn">Abgleich</b><div class="small mut">${ab.zuletzt ? `Seit ${zeitpunkt(ab.zuletzt)} nicht mehr abgeglichen.` : 'Noch nie abgeglichen.'} ${esc(ab.fehler)}</div><div class="btns"><button class="btn small" data-act="abgljetzt">Nochmals versuchen</button></div></div>`;
  h += `<div class="kpi">
    <div class="card"><div class="l">Eingenommen</div><div class="v pos">${chf(e.total)}</div></div>
    <div class="card"><div class="l">Ausgaben</div><div class="v">${chf(a.total)}</div></div>
    <div class="card"><div class="l">Ergebnis</div><div class="v ${res < 0 ? 'neg' : ''}">${chf(res)}</div></div>
    <div class="card"><div class="l">Offen (alle Monate)</div><div class="v ${offenTotal ? 'warn' : ''}">${chf(offenTotal)}</div></div></div>`;
  h += `<div class="card"><b>Behandlungen im ${MONATE[+ym.slice(5)-1]}</b><div class="list" style="margin-top:6px">
    <div class="row"><span class="grow">Anzahl</span><span class="num">${l.n}</span></div>
    <div class="row"><span class="grow">Wert</span><span class="num">${chf(l.wert)}</span></div>
    <div class="row"><span class="grow">davon noch nicht bezahlt</span><span class="num ${l.offen ? 'warn' : ''}">${chf(l.offen)}</span></div></div></div>`;
  h += `<div class="card"><b>Eingenommen</b><div class="list" style="margin-top:6px">
    <div class="row"><span class="grow">Überweisung und Twint</span><span class="num">${chf(e.konto)}</span></div>
    <div class="row"><span class="grow">Bar</span><span class="num">${chf(e.bar)}</span></div>
    ${e.ohne ? `<div class="row"><span class="grow">Geschäftlich ohne Termin</span><span class="num">${chf(e.ohne)}</span></div>` : ''}</div></div>`;
  const kats = Object.entries(a.by).sort((x, z) => z[1] - x[1]), max = kats.length ? kats[0][1] : 0;
  h += `<div class="card"><b>Ausgaben nach Kategorie</b>${kats.length ? `<div class="list" style="margin-top:6px">${kats.map(([k, v]) => `<div><div class="row"><span class="grow">${esc(k)}</span><span class="num">${chf(v)}</span></div><div class="bar"><i style="width:${Math.max(3, v / max * 100)}%"></i></div></div>`).join('')}</div>` : `<div class="small mut" style="margin-top:4px">Keine geschäftlichen Ausgaben in diesem Monat.</div>`}</div>`;
  const ej = einnahmenIn(y), aj = ausgabenIn(y), rj = r2(ej.total - aj.total), pct = +S.einst.ruecklage || 0;
  h += `<h2>Jahr ${y}</h2><div class="card list">
    <div class="row"><span class="grow">Eingenommen</span><span class="num pos">${chf(ej.total)}</span></div>
    <div class="row"><span class="grow">Ausgaben</span><span class="num">${chf(aj.total)}</span></div>
    <div class="row"><b class="grow">Ergebnis</b><b class="num">${chf(rj)}</b></div>
    ${pct ? `<div class="row"><span class="grow">Rücklage Steuern & AHV (${fmtA(pct)} %)</span><span class="num">${chf(Math.max(0, rj) * pct / 100)}</span></div>` : ''}</div>
    <div class="btns" style="margin-top:0"><button class="btn small" data-act="export" data-y="${y}">Jahresliste ${y} exportieren (CSV)</button></div>`;
  if(!pct) h += `<p class="small mut">Tipp: In den Einstellungen kannst du einen Prozentsatz für die Rücklage (Steuern und AHV) eintragen. Den Satz legst du am besten mit deiner Treuhänderin fest.</p>`;
  return h;
}

/* ---------- Kundinnen ---------- */
function viewKundinnen(){
  if(!S.kundinnen.length) return `<div class="card empty">Noch keine Kundinnen. Lege sie mit „+ Neu“ an, oder trag einfach einen Termin ein: Neue Pferde und Besitzerinnen entstehen dabei von selbst.</div>`;
  const om = {}; offenFaellig().forEach(x => om[x.kid] = x.sum);
  return `<label class="f" style="margin:0 0 10px"><input type="search" placeholder="Suchen (Name, Pferd, Ort)" data-inp="ksuche"></label>` +
    S.kundinnen.slice().sort(sortName).map(k => {
      const pf = pferdeVon(k.id).map(p => p.name).join(', ');
      return `<div class="card krow" data-act="kedit" data-id="${k.id}" data-s="${esc(norm([k.name, pf, k.ort].join(' ')))}" style="cursor:pointer"><div class="row"><div class="grow"><b>${esc(k.name)}</b><div class="small mut">${esc([pf, k.ort].filter(Boolean).join(' · ') || 'noch kein Pferd')}</div></div>${om[k.id] ? `<span class="chip open">${fmtA(om[k.id])}</span>` : ''}</div></div>`;
    }).join('');
}

/* =================== Blätter =================== */
/* ---------- Termin ---------- */
function postenEntwurf(p){ return Object.assign({id: rid(), pid: null, kid: null, art: 'Behandlung', a: '', zahl: []}, p, {_pf: p && p.pid && P(p.pid) ? P(p.pid).name : '', _kn: p && p.kid && K(p.kid) ? K(p.kid).name : ''}); }
function terminSheet(id, d, z){
  if(id){ const tm = S.termine.find(x => x.id === id); if(!tm) return; D = JSON.parse(JSON.stringify(tm)); D.posten = (D.posten||[]).map(postenEntwurf); D._neu = false; D.dauer = dauerVon(tm); }
  else D = {id: rid(), d: d || (U.ansicht === 'monat' ? U.tag : U.woche === monday(today()) ? today() : U.woche), z: z || '', dauer: DAUER_STD, typ: 'beh', text: '', ort: '', posten: [postenEntwurf()], _neu: true};
  D._regel = ''; D._anzahl = 4;
  openSheet(D._neu ? 'Neuer Termin' : 'Termin', terminForm());
}
/* ---------- Wiederholen ---------- */
const DAUERN = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480];
const REGELN = {'': 'Nicht wiederholen', w1: 'Jede Woche', w2: 'Alle 2 Wochen', w3: 'Alle 3 Wochen', w4: 'Alle 4 Wochen', m1: 'Jeden Monat'};
// Datum des k-ten Termins einer Serie (k = 0 ist der erste). Monatlich: gleicher Tag, sonst der letzte des Monats.
function serienDatum(d, regel, k){
  if(regel === 'm1'){ const [y, m, t] = d.split('-').map(Number), n = new Date(y, m - 1 + k, 1, 12), max = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate(); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(Math.min(t, max))}`; }
  return addDays(d, 7 * (+regel.slice(1) || 1) * k);
}
const serieVon = tm => tm.serie ? S.termine.filter(x => x.serie === tm.serie).sort((a, b) => a.d.localeCompare(b.d)) : [];
function serieInfo(){
  const n = Math.max(2, Math.min(100, parseInt(D._anzahl) || 2)), letzter = serienDatum(D.d || today(), D._regel, n - 1);
  return `${n} Termine, der letzte am ${WT[dObj(letzter).getDay()]}, ${dmy(letzter)}.`;
}
function serieFelder(){
  if(D.serie){
    const s = serieVon(D), i = s.findIndex(x => x.id === D.id);
    return `<div class="f">Serie<div class="serie">↻ ${esc(REGELN[D.regel] || 'Serie')}, Termin ${i + 1} von ${s.length}</div></div>`;
  }
  return `<label class="f">Wiederholen<select id="tRegel" data-chg="tregel">${Object.entries(REGELN).map(([k, l]) => `<option value="${k}"${k === D._regel ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
}
// Neue Serie: dieser Termin ist der erste, die übrigen werden als Kopien ohne Zahlungen angelegt
function serieAnlegen(tm, regel, anzahl){
  const sid = rid(); tm.serie = sid; tm.regel = regel;
  for(let k = 1; k < anzahl; k++) S.termine.push({id: rid(), d: serienDatum(tm.d, regel, k), z: tm.z, dauer: tm.dauer, typ: tm.typ, text: tm.text, ort: tm.ort, serie: sid, regel,
    posten: tm.posten.map(p => ({id: rid(), pid: p.pid, kid: p.kid, art: p.art, a: p.a, zahl: []}))});
}
const serienTeil = tm => JSON.stringify([tm.d, tm.z, dauerVon(tm), tm.typ, tm.text, tm.ort, (tm.posten||[]).map(p => [p.pid, p.kid, p.art, +p.a])]);
// Änderung auf die folgenden Termine der Serie übertragen. Zahlungen bleiben, wo sie sind.
function serieUebernehmen(tm, folgende, tage){
  folgende.forEach(f => {
    if(tm.typ === 'notiz' && (f.posten||[]).some(p => (p.zahl||[]).length)) return;
    Object.assign(f, {d: addDays(f.d, tage), z: tm.z, dauer: tm.dauer, typ: tm.typ, text: tm.text, ort: tm.ort});
    f.posten = tm.typ === 'notiz' ? [] : tm.posten.map((p, i) => { const o = (f.posten||[])[i] || {}; return {id: o.id || rid(), pid: p.pid, kid: p.kid, art: p.art, a: p.a, zahl: o.zahl || []}; });
  });
}
function zahlText(p){
  return (p.zahl||[]).map(z => vonHand(z) ? `${ZAHLART[z.b]} ${fmtA(z.a)} am ${dm(z.d)}` : `${fmtA(z.a)} über Konto am ${dm(z.d)}`).join(', ');
}
function rueckgaengigText(p){ const arten = [...new Set((p.zahl||[]).filter(vonHand).map(z => z.b))]; return arten.length === 1 ? `${ZAHLART[arten[0]]} rückgängig` : 'Abhaken rückgängig'; }
function terminForm(){
  const beh = D.typ === 'beh';
  const dauern = DAUERN.includes(+D.dauer) ? DAUERN : [...DAUERN, +D.dauer].sort((a, b) => a - b);
  let h = `<div class="r2"><label class="f">Datum<input type="date" id="tD" value="${D.d}" data-chg="tdatum"></label><label class="f">Zeit<input type="time" id="tZ" value="${esc(D.z)}"></label></div>
    <div class="r2"><label class="f">Dauer<select id="tDauer">${dauern.map(m => `<option value="${m}"${m === +D.dauer ? ' selected' : ''}>${dauerText(m)}</option>`).join('')}</select></label>${serieFelder()}</div>
    ${D._regel && !D.serie ? `<div class="r2"><label class="f">Wie oft insgesamt<input type="number" id="tAnzahl" min="2" max="100" inputmode="numeric" value="${esc(D._anzahl)}" data-inp="tanzahl"></label><div class="small mut serie-info" id="tSerieInfo">${serieInfo()}</div></div>` : ''}
    <div class="seg"><button data-act="ttyp" data-typ="beh" class="${beh ? 'on' : ''}">Behandlung</button><button data-act="ttyp" data-typ="notiz" class="${beh ? '' : 'on'}">Notiz / Privat</button></div>`;
  if(beh){
    D.posten.forEach((p, i) => {
      const a = parseNum(p.a) || 0, bez = bezahltVon(p), offen = r2(a - bez), hatHand = (p.zahl||[]).some(vonHand);
      h += `<div class="pl" data-i="${i}">
        <input class="pPf" list="dlPferde" placeholder="Pferd" value="${esc(p._pf)}" data-chg="pPf" data-i="${i}" autocomplete="off">
        <input class="pKn" list="dlKundinnen" placeholder="Besitzerin (zahlt)" value="${esc(p._kn)}" data-chg="pKn" data-i="${i}" autocomplete="off">
        <div class="r2"><input class="pArt" list="dlArten" placeholder="Leistung" value="${esc(p.art)}"><input class="pA" type="number" inputmode="decimal" step="0.05" min="0" placeholder="CHF" value="${p.a === '' ? '' : esc(p.a)}"></div>
        <div class="pst"><span class="small ${bez ? (offen <= 0.004 ? 'pos' : 'warn') : 'mut'}">${bez ? (offen <= 0.004 ? '✓ bezahlt: ' : 'teilweise: ') + zahlText(p) : (a ? 'noch nicht bezahlt' : '')}</span><span class="grow"></span>
          ${hatHand ? `<button class="btn small" data-act="pbezweg" data-i="${i}">${rueckgaengigText(p)}</button>` : ''}
          ${D.posten.length > 1 ? `<button class="btn small danger" data-act="pdel" data-i="${i}">Entfernen</button>` : ''}</div>
        ${offen > 0.004 ? `<div class="zb"><span class="small mut">Bezahlt:</span>${zahlKnoepfe('pbez', `data-i="${i}"`)}</div>` : ''}</div>`;
    });
    h += `<div class="btns"><button class="btn" data-act="padd">+ weiteres Pferd</button></div>
      <label class="f">Ort / Stall<input id="tOrt" list="dlOrte" value="${esc(D.ort)}" autocomplete="off"></label>`;
  }
  h += `<label class="f">${beh ? 'Bemerkung' : 'Text'}<textarea id="tText" placeholder="${beh ? 'z.B. Befund, Hinweise für das nächste Mal' : 'z.B. Squash mit Doris'}">${esc(D.text)}</textarea></label>
    <div class="btns"><button class="btn primary" data-act="tsave">Speichern</button>${D._neu ? '' : `${beh ? '<button class="btn" data-act="tcopy">In 1 Woche wieder</button>' : ''}<button class="btn danger" data-act="tdel">Löschen</button>`}</div>`;
  return h;
}
function syncD(){
  if(!D) return;
  D.d = $('#tD').value; D.z = $('#tZ').value; D.text = $('#tText').value; D.dauer = +$('#tDauer').value || DAUER_STD;
  if($('#tRegel')) D._regel = $('#tRegel').value;
  if($('#tAnzahl')) D._anzahl = $('#tAnzahl').value;
  if(D.typ === 'beh'){
    D.ort = $('#tOrt').value;
    $$('#sbody .pl').forEach(el => { const p = D.posten[+el.dataset.i]; p._pf = el.querySelector('.pPf').value; p._kn = el.querySelector('.pKn').value; p.art = el.querySelector('.pArt').value; p.a = el.querySelector('.pA').value; });
  }
}
function redrawTermin(){ syncD(); const st = $('#sbody').scrollTop; $('#sbody').innerHTML = terminForm(); $('#sbody').scrollTop = st; }
function saveTermin(){
  syncD();
  if(!D.d) { toast('Bitte ein Datum wählen.'); return null; }
  if(D._regel && !D.serie && !(parseInt(D._anzahl) >= 2)){ toast('Wie oft soll der Termin stattfinden? Bitte mindestens 2 eingeben.'); return null; }
  const tm = {id: D.id, d: D.d, z: D.z, dauer: +D.dauer || DAUER_STD, typ: D.typ, text: D.text.trim(), ort: (D.ort || '').trim(), posten: []};
  if(D.serie){ tm.serie = D.serie; tm.regel = D.regel; }
  if(D.typ === 'notiz'){
    if(!tm.text){ toast('Bitte einen Text eingeben.'); return null; }
    if(D.posten.some(p => (p.zahl||[]).length)){ toast('Dieser Termin hat Zahlungen. Bitte zuerst im Konto rückgängig machen.'); return null; }
  } else {
    const rows = D.posten.filter(p => p._pf.trim() || p._kn.trim() || parseNum(p.a));
    for(const p of rows){
      const pf = p._pf.trim(), kn = p._kn.trim();
      const known = pf && S.pferde.find(h => eqName(h.name, pf) && (!kn || eqName((K(h.kid)||{}).name, kn)));
      if(!kn && !known){ toast(pf ? `Wem gehört „${pf}“? Bitte die Besitzerin eintragen.` : 'Bitte Pferd oder Besitzerin eintragen.'); return null; }
    }
    for(const p of rows){
      const pf = p._pf.trim(), kn = p._kn.trim();
      let k = kn ? S.kundinnen.find(x => eqName(x.name, kn)) : null;
      let horse = pf ? S.pferde.find(h => eqName(h.name, pf) && (!k || h.kid === k.id)) : null;
      if(!k && horse) k = K(horse.kid);
      if(!k){ k = {id: rid(), name: kn, tel: '', ort: tm.ort, preis: parseNum(p.a) || '', notiz: '', zahler: []}; S.kundinnen.push(k); }
      if(pf && !horse){ horse = {id: rid(), name: pf, kid: k.id}; S.pferde.push(horse); }
      if(!k.ort && tm.ort) k.ort = tm.ort;
      tm.posten.push({id: p.id, pid: horse ? horse.id : null, kid: k.id, art: (p.art || '').trim() || 'Behandlung', a: r2(parseNum(p.a) || 0), zahl: p.zahl || []});
    }
  }
  const i = S.termine.findIndex(x => x.id === tm.id);
  if(i >= 0) S.termine[i] = tm; else S.termine.push(tm);
  save();
  return tm;
}

/* ---------- Kundin ---------- */
function kundinSheet(id){
  const k = id ? K(id) : null;
  D = {id: k ? k.id : rid(), _neu: !k, name: k ? k.name : '', tel: k ? k.tel : '', ort: k ? k.ort : '', preis: k ? k.preis : '', notiz: k ? k.notiz : '',
       zahler: k ? (k.zahler||[]).slice() : [], pferde: k ? pferdeVon(k.id).map(p => ({id: p.id, name: p.name})) : [{id: rid(), name: ''}]};
  openSheet(k ? k.name : 'Neue Kundin', kundinForm());
}
function kundinForm(){
  const k = !D._neu && K(D.id);
  let h = `<label class="f">Name<input id="kName" value="${esc(D.name)}" autocomplete="off"></label>
    <div class="r2"><label class="f">Telefon<input id="kTel" type="tel" value="${esc(D.tel)}"></label><label class="f">Üblicher Preis (CHF)<input id="kPreis" type="number" inputmode="decimal" step="0.05" value="${esc(D.preis)}"></label></div>
    <label class="f">Ort / Stall<input id="kOrt" list="dlOrte" value="${esc(D.ort)}"></label>
    <label class="f">Pferde</label>` +
    D.pferde.map((p, i) => `<div class="row" style="margin-top:6px"><input class="kPf" data-i="${i}" value="${esc(p.name)}" placeholder="Name des Pferdes" style="flex:1;border:1px solid var(--line);background:var(--bg);border-radius:10px;padding:9px 10px;font-size:16px"><button class="btn small danger" data-act="kpfdel" data-i="${i}" aria-label="Pferd entfernen">✕</button></div>`).join('') +
    `<div class="btns" style="margin-top:6px"><button class="btn small" data-act="kpfadd">+ Pferd</button></div>
    <label class="f">Notiz<textarea id="kNotiz">${esc(D.notiz)}</textarea></label>`;
  if(D.zahler.length) h += `<label class="f">Zahlungen von diesen Namen gehören zu ihr</label>` + D.zahler.map((z, i) => `<div class="row" style="margin-top:6px"><span class="grow">${esc(z)}</span><button class="btn small" data-act="kzdel" data-i="${i}">Entfernen</button></div>`).join('');
  h += `<div class="btns"><button class="btn primary" data-act="ksave">Speichern</button>${k ? `<button class="btn danger" data-act="kdel">Löschen</button>` : ''}</div>`;
  if(k){
    const beh = []; S.termine.forEach(tm => (tm.posten||[]).forEach(p => { if(p.kid === k.id) beh.push({tm, p}); }));
    beh.sort((a, b) => b.tm.d.localeCompare(a.tm.d));
    if(beh.length) h += `<h2>Letzte Behandlungen</h2><div class="card list">` + beh.slice(0, 12).map(({tm, p}) => { const st = postenStatusText(p); return `<div class="row"><span class="grow">${dmy(tm.d)} · ${esc(postenName(p))}</span><span class="num">${fmtA(p.a)}</span>${st}</div>`; }).join('') + `</div>`;
  }
  return h;
}
function postenStatusText(p){ const a = +p.a || 0, b = bezahltVon(p); if(!a) return ''; return b >= a - 0.004 ? '<span class="chip ok">✓</span>' : `<span class="chip open">${b ? 'teilw.' : 'offen'}</span>`; }
function syncK(){
  D.name = $('#kName').value; D.tel = $('#kTel').value; D.preis = $('#kPreis').value; D.ort = $('#kOrt').value; D.notiz = $('#kNotiz').value;
  $$('#sbody .kPf').forEach(el => D.pferde[+el.dataset.i].name = el.value);
}
function redrawKundin(){ syncK(); $('#sbody').innerHTML = kundinForm(); }

/* ---------- Erinnern ---------- */
function erinnerText(kid){
  const k = K(kid), list = offenePosten(S).filter(o => o.kid === kid && o.d <= today());
  const sum = r2(list.reduce((s, o) => s + o.offen, 0));
  const byD = {}; list.forEach(o => (byD[o.d] = byD[o.d] || []).push(postenName(o.p)));
  const liste = Object.entries(byD).map(([d, n]) => `${[...new Set(n)].join(' und ')} am ${dm(d)}`).join(', ');
  return (S.einst.vorlage || VORLAGE).replace(/\{vorname\}/g, vorname(k)).replace(/\{liste\}/g, liste).replace(/\{betrag\}/g, chf(sum)).replace(/\{inhaberin\}/g, S.einst.inhaberin || '').trim();
}
function telIntl(tel){ let t = String(tel||'').replace(/[^\d+]/g, ''); if(t.startsWith('+')) return t.slice(1); if(t.startsWith('00')) return t.slice(2); if(t.startsWith('0')) return '41' + t.slice(1); return t; }

/* ---------- Abgleich ---------- */
const VOR_ABGLEICH = 'physioAgenda.vorAbgleich';
function zeitpunkt(iso){
  const t = new Date(iso); if(isNaN(t)) return '';
  const d = ymd(t), z = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
  return d === today() ? `heute ${z}` : d === addDays(today(), -1) ? `gestern ${z}` : `${dmy(d)} ${z}`;
}
const eigeneDaten = () => !S.demo && !!(S.termine.length || S.kundinnen.length || S.tx.length);
function vorAbgleich(){ try{ return JSON.parse(localStorage.getItem(VOR_ABGLEICH)); }catch(e){ return null; } }
// Stand vor dem ersten Abgleich aufbewahren (nur eigene Daten)
function merkeVorAbgleich(){ if(eigeneDaten()) try{ localStorage.setItem(VOR_ABGLEICH, JSON.stringify({am: today(), daten: S})); }catch(e){} }
function abglInhalt(){
  const st = ABGL.status();
  if(!st.an) return `<p class="small mut" style="margin:0 4px">Damit siehst du auf dem Handy und auf dem Computer dieselben Termine, Kundinnen und Buchungen. Änderungen gehen nach wenigen Sekunden ans andere Gerät. Alles wird vorher auf dem Gerät verschlüsselt. Lesen kann es nur, wer den Abgleich-Code kennt.</p>
    <p class="small mut" style="margin:6px 4px 0">Zuerst auf dem Gerät mit deinen Daten „Abgleich einschalten“ tippen, dann auf dem anderen Gerät den Code eingeben.</p>
    <div class="btns"><button class="btn primary" data-act="abglneu">Abgleich einschalten</button><button class="btn" data-act="abglcode">Code vom anderen Gerät eingeben</button></div>`;
  const wann = st.laeuft ? 'Gleicht gerade ab …' : st.zuletzt ? `Zuletzt abgeglichen: ${zeitpunkt(st.zuletzt)}.` : 'Noch nicht abgeglichen.';
  const v = vorAbgleich();
  return `<p class="small" style="margin:0 4px"><b class="pos">Eingeschaltet.</b> <span class="mut">${esc(wann)}</span></p>${st.fehler ? `<p class="small warn" style="margin:4px 4px 0">${esc(st.fehler)}</p>` : ''}
    <div class="btns"><button class="btn" data-act="abgljetzt">Jetzt abgleichen</button><button class="btn" data-act="abglzeigen">Code anzeigen</button><button class="btn danger" data-act="abglaus">Ausschalten</button></div>
    ${v && v.daten ? `<p class="small mut" style="margin:6px 4px 0">Der Stand vor dem ersten Abgleich (${dmy(v.am)}) ist auf diesem Gerät aufbewahrt.</p><div class="btns"><button class="btn small" data-act="abglvorher">Stand vor dem Abgleich speichern</button></div>` : ''}`;
}
function abglStatus(){ const a = $('#abgl'); if(a) a.innerHTML = abglInhalt(); }
function codeBlatt(code, text){
  openSheet('Abgleich-Code', `<p style="margin-top:0">${text}</p>
    <div class="abgl-code" id="abglCode">${esc(code)}</div>
    <div class="btns"><button class="btn" data-act="abglkopie" data-code="${esc(code)}">Code kopieren</button><button class="btn primary" data-act="sclose">Fertig</button></div>
    <p class="small mut" id="abglInfo"></p>
    <p class="small mut">${Web.ios ? 'Tipp: Was du auf dem iPhone kopierst, kannst du auf dem Mac einfügen und umgekehrt (gleiche Apple-ID, WLAN und Bluetooth an).' : 'Tipp: Was du auf dem Mac kopierst, kannst du auf dem iPhone einfügen und umgekehrt (gleiche Apple-ID, WLAN und Bluetooth an).'}</p>
    <p class="small mut">Bewahre den Code auf wie ein Passwort, zum Beispiel in den Notizen oder im Schlüsselbund. Wer ihn kennt, kann deine Daten lesen. Gib ihn niemandem weiter.</p>`);
}
// Änderungen vom anderen Gerät sind in S übernommen: hier speichern (ohne neuen Abgleich) und zeigen
function vomAnderenGeraet(n){
  const text = JSON.stringify(S);
  try{ localStorage.setItem(KEY, text); }catch(e){}
  if(Nativ.aktiv) Nativ.speichern(text);
  if(ruhig()) render(); else U.spaeter = true;
  toast(n === 1 ? '1 Änderung vom anderen Gerät übernommen' : `${n} Änderungen vom anderen Gerät übernommen`);
}
let abglGestartet = false;
function abglStarten(){
  if(!ABGL) return;
  ABGL.start({daten: () => S, angewendet: vomAnderenGeraet, status: abglStatus});
  if(abglGestartet) return; abglGestartet = true;
  setInterval(() => { if(document.visibilityState === 'visible') ABGL.jetzt(); }, 30000);
  document.addEventListener('visibilitychange', () => ABGL.jetzt());   // beim Öffnen holen, beim Wegwechseln senden
  window.addEventListener('online', () => ABGL.jetzt());
}

/* ---------- Einstellungen ---------- */
function einstForm(){
  const E = S.einst, R = S.regeln;
  const regeln = [...Object.keys(R.privatEin).map(k => ({typ:'pe', k, l:'Zahlung immer privat'})), ...Object.entries(R.ausgaben).map(([k, v]) => ({typ:'au', k, l: v.st === 'ges' ? `Ausgabe geschäftlich · ${v.kat || ''}` : 'Ausgabe privat'}))].sort((a, b) => a.k.localeCompare(b.k));
  return `<label class="f">Dein Name (für Erinnerungen)<input id="eName" value="${esc(E.inhaberin)}"></label>
    <div class="r2"><label class="f">Erinnern nach (Tagen)<input id="eMahn" type="number" min="1" value="${esc(E.mahnTage)}"></label><label class="f">Rücklage Steuern & AHV (%)<input id="eRueck" type="number" min="0" max="100" step="0.5" value="${esc(E.ruecklage)}"></label></div>
    <label class="f">Name des Kontos<input id="eKonto" value="${esc(E.konto)}"></label>
    <label class="f">Ausgaben-Kategorien (eine pro Zeile)<textarea id="eKat" rows="6">${esc(S.kat.join('\n'))}</textarea></label>
    <label class="f">Erinnerungstext. Platzhalter: {vorname}, {liste}, {betrag}, {inhaberin}<textarea id="eVorl" rows="7">${esc(E.vorlage)}</textarea></label>
    <div class="btns"><button class="btn primary" data-act="esave">Speichern</button></div>
    <h2>Gemerkte Regeln</h2>${regeln.length ? `<div class="card list">${regeln.map(r => `<div class="row"><div class="grow"><div>${esc(r.k)}</div><div class="small mut">${esc(r.l)}</div></div><button class="btn small" data-act="rdel" data-typ="${r.typ}" data-k="${esc(r.k)}">Entfernen</button></div>`).join('')}</div>` : '<p class="small mut">Noch keine. Sie entstehen, wenn du im Konto „merken“ angekreuzt lässt.</p>'}
    ${ABGL ? `<h2>Abgleich mit anderen Geräten</h2><div id="abgl">${abglInhalt()}</div>` : ''}
    <h2>Sicherung</h2><p class="small mut" style="margin:0 4px">${abglAn() ? `Der Abgleich ist keine Sicherung: Was du auf einem Gerät löschst oder änderst, ändert sich auch auf den anderen. Speichere darum trotzdem ab und zu eine Sicherung${Web.ios || Nativ.aktiv ? ': „Sicherung speichern“ und dann „In Dateien sichern“ › iCloud Drive.' : ', z.B. in iCloud Drive.'}` : Nativ.aktiv
      ? 'Die App legt jeden Tag eine Kopie ab: Dateien › Auf meinem iPhone › Physio-Agenda › Sicherungen (die letzten 30 Tage, im iCloud-Backup des iPhones enthalten). Falls das iPhone verloren geht, hilft nur eine Sicherung ausserhalb: Tippe auf „Sicherung speichern“ und wähle „In Dateien sichern“ › iCloud Drive.'
      : `Die Daten liegen nur auf diesem Gerät, in dieser App. Wird sie gelöscht, sind die Daten weg. Speichere darum regelmässig eine Sicherung${Web.ios ? ': „Sicherung speichern“ und dann „In Dateien sichern“ › iCloud Drive.' : ', z.B. in iCloud Drive.'}`}${S.sicherung ? ` Letzte Sicherung: ${dmy(S.sicherung)}.` : ''}</p>
    <div class="btns"><button class="btn" data-act="backup">Sicherung speichern</button><button class="btn" data-act="restore">Sicherung laden</button></div>
    <h2>Daten</h2><div class="btns"><button class="btn" data-act="demo">Beispieldaten laden</button><button class="btn danger" data-act="wipe">Alle Daten löschen</button></div>
    <h2>Hilfe</h2><p class="small mut" style="margin:0 4px">Physio-Agenda, Version 0.5. Die Anleitung beschreibt alle Funktionen.</p>
    <div class="btns"><a class="btn" style="text-decoration:none" href="https://github.com/jovancvet1412/physio-agenda/blob/main/WEBAPP.md#was-die-app-kann" target="_blank" rel="noopener">Anleitung öffnen</a></div>`;
}

/* =================== Import =================== */
async function importFile(f){
  const name = (f.name || '').toLowerCase();
  if(/\.(png|jpe?g|heic)$/.test(name)) return toast('Bilder kann die App nicht lesen. Bitte die PDF-, CSV- oder Excel-Datei aus dem E-Banking wählen.');
  try{
    const buf = await f.arrayBuffer(); let rows, xlsx = false, bank = '';
    if(/\.pdf$/.test(name) || /^%PDF/.test(new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(5, buf.byteLength))))){
      const p = await PdfAuszug.lesen(buf); rows = p.rows; bank = p.bank;
      if(!rows.length) return toast('In diesem PDF wurde keine Tabelle mit Buchungen gefunden. Bitte den Auszug als CSV- oder Excel-Datei wählen.');
    }
    else if(/\.xlsx$/.test(name)){ rows = xlsxTable(await readXlsx(buf)); xlsx = true; } else rows = parseCSV(decodeText(buf));
    const im = detectImport(rows, f.name); im.xlsx = xlsx; if(!im.acc) im.acc = bank;
    importRows(importRowsOf(im, S.einst.konto || im.acc), saldoCheck(im), f.name);
  }catch(e){ toast('Die Datei konnte nicht gelesen werden: ' + (e && e.message || e)); }
}
function regelFuer(map, key){ if(!key) return null; if(map[key]) return map[key]; const k = Object.keys(map).find(r => key.startsWith(r + ' ')); return k ? map[k] : null; }
/* Gutschrift den Posten zuteilen. War ein Posten schon von Hand als Twint oder Überweisung abgehakt, ersetzt die
   Buchung diese Markierung (sonst zählte das Geld doppelt). Die ersetzte Markierung bleibt für „Rückgängig“ gespeichert. */
function zuweisen(t, kid, alloc){
  alloc.forEach(({o, a}) => {
    const p = o.p, ersetzt = []; let rest = cents(a);
    p.zahl = (p.zahl || []).filter(z => {
      if(rest <= 0 || !erwartet(z)) return true;
      const c = Math.min(rest, cents(z.a)); rest -= c; ersetzt.push({b: z.b, a: c / 100, d: z.d});
      if(c < cents(z.a)){ z.a = r2(z.a - c / 100); return true; }
      return false;
    });
    p.zahl.push(Object.assign({b: t.id, a: r2(a), d: t.d}, ersetzt.length ? {ersetzt} : {}));
  });
  t.st = 'zu'; t.kid = kid;
}
/* Gutschrift einer Kundin geben: offene Behandlungen abhaken (alloc wie bei zuordnen, sonst die passenden suchen).
   Ist bei ihr nichts offen, steht die Behandlung nicht in der Agenda: dann zählt die Zahlung als Einnahme dieser Kundin. */
function zuKundin(t, kid, alloc){
  if(!alloc){ const list = offenePosten(S, true).filter(o => o.kid === kid), kombi = kombiKonto(list, t.a); alloc = kombi ? kombi.map(o => ({o, a: o.offen})) : verteile(list, t.a); }
  if(alloc.length) zuweisen(t, kid, alloc); else { t.st = 'ges'; t.kid = kid; delete t.kat; }
}
function neueKundin(name, tel){
  let k = S.kundinnen.find(x => eqName(x.name, name));
  if(!k){ k = {id: rid(), name, tel: tel || '', ort: '', preis: '', notiz: '', zahler: []}; S.kundinnen.push(k); }
  else if(tel && !k.tel) k.tel = tel;
  return k;
}
// Nach einer Antwort: Was die App jetzt weiss (neue Kundin, gemerkte Zahlerin), gleich auf die übrigen Zahlungen anwenden
function weiter(msg){
  const n = autoZuordnen(S.tx.filter(x => x.st === 'neu' && x.a > 0)); save(); render();
  toast(msg + (n ? ` · ${n} weitere selbst zugeordnet` : ''));
}
// Regeln anwenden und sichere Zuordnungen abhaken. Gibt die Zahl der erledigten Buchungen zurück.
function autoZuordnen(list){
  let n = 0;
  list.slice().sort((a, b) => a.d.localeCompare(b.d)).forEach(t => {
    if(t.st !== 'neu') return;
    if(t.a < 0){ const r = regelFuer(S.regeln.ausgaben, payeeKey(t.t)); if(r){ t.st = r.st; if(r.kat) t.kat = r.kat; n++; } return; }
    if(regelFuer(S.regeln.privatEin, zahlerKey(t.t)) || keinePhysio(t.t)){ t.st = 'priv'; n++; return; }
    const m = zuordnen(t, S); if(m.stufe === 'sicher'){ zuKundin(t, m.kid, m.alloc); n++; }
  });
  return n;
}
function importRows(parsed, sc, fname){
  if(!parsed.length) return toast('In der Datei wurden keine Buchungen gefunden.');
  const {neu, doppelt} = trenneDoppelte(parsed, S.tx);
  neu.forEach(t => { t.id = rid(); t.st = 'neu'; S.tx.push(t); });
  const auto = autoZuordnen(neu), ein = neu.filter(t => t.a > 0), offen = ein.filter(t => t.st === 'neu').length;
  S.letzterImport = {am: today(), datei: fname, n: parsed.length, neu: neu.length, doppelt: doppelt.length, auto, ein: ein.length, offen, saldo: sc ? {n: sc.n, bad: sc.bad, d: sc.last.d, v: sc.last.v} : null};
  save(); U.tab = 'konto'; render(); window.scrollTo(0, 0);
  toast(!neu.length ? 'Diese Buchungen sind schon alle eingelesen.' : !ein.length ? 'Keine neuen Zahlungen im Auszug.' : `${ein.length} Zahlungen: ${ein.length - offen} selbst zugeordnet${offen ? `, ${offen} bitte prüfen` : ''}`);
}
function merkeZahler(t, kid){
  const box = $('#merk-' + t.id); if(!box || !box.checked) return;
  const k = K(kid), key = zahlerKey(t.t);
  if(k && key && nameScore(k, t.t, key) < 3 && !(k.zahler||[]).includes(key)) (k.zahler = k.zahler || []).push(key);
}
function jahresCSV(y){
  const rows = [];
  S.tx.forEach(t => {
    if(!t.d.startsWith(y)) return;
    if(t.a > 0 && t.st === 'zu') rows.push([t.d, 'Einnahme Konto', kundinName(S, t.kid), t.t, '', t.a]);
    else if(t.a > 0 && t.st === 'ges') rows.push([t.d, t.kid ? 'Einnahme Konto' : 'Einnahme ohne Termin', t.kid ? kundinName(S, t.kid) : '', t.t, '', t.a]);
    else if(t.a < 0 && t.st === 'ges') rows.push([t.d, t.acc === 'Bar' ? 'Ausgabe bar' : 'Ausgabe', '', t.t, t.kat || 'Diverses', t.a]);
  });
  S.termine.forEach(tm => (tm.posten||[]).forEach(p => (p.zahl||[]).forEach(z => { if(vonHand(z) && z.d && z.d.startsWith(y)) rows.push([z.d, z.b === 'bar' ? 'Einnahme bar' : `Einnahme ${ZAHLART[z.b]}`, kundinName(S, p.kid), `${postenName(p)} (${dmy(tm.d)})`, '', z.a]); })));
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  const q = v => /[;"\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  return '﻿' + [['Datum','Art','Kundin','Beschreibung','Kategorie','Betrag CHF'], ...rows.map(r => [dmy(r[0]), r[1], r[2], r[3], r[4], (+r[5]).toFixed(2)])].map(r => r.map(q).join(';')).join('\r\n');
}

/* =================== Aktionen =================== */
const findTx = el => S.tx.find(t => t.id === el.dataset.id);
const ACT = {
  tab: el => { U.tab = el.dataset.tab; render(); window.scrollTo(0, 0); },
  wk: el => { U.woche = addDays(U.woche, +el.dataset.n); render(); },
  heute: () => { U.woche = monday(today()); U.kmon = today().slice(0, 7); U.tag = today(); render(); },
  // Kalender: Liste, Woche, Monat
  ansicht: el => {
    const v = el.dataset.v, wo = U.woche, t = today();
    if(v === 'monat' && U.ansicht !== 'monat'){ if(!(U.tag >= wo && U.tag <= addDays(wo, 6))) U.tag = t >= wo && t <= addDays(wo, 6) ? t : wo; U.kmon = U.tag.slice(0, 7); }
    if(v !== 'monat' && U.ansicht === 'monat') U.woche = monday(U.tag);
    U.ansicht = v; try{ localStorage.setItem(ANSICHT_KEY, v); }catch(e){}
    render();
  },
  kmon: el => { const [y, m] = U.kmon.split('-').map(Number), d = new Date(y, m - 1 + +el.dataset.n, 1); U.kmon = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; U.tag = today().slice(0, 7) === U.kmon ? today() : `${U.kmon}-01`; render(); },
  mtag: el => { U.tag = el.dataset.d; U.kmon = U.tag.slice(0, 7); render(); const l = $('.mon-tag'); if(l && l.getBoundingClientRect().top > window.innerHeight - 140) l.scrollIntoView({behavior: 'smooth', block: 'center'}); },
  zurwoche: () => { U.woche = monday(U.tag); U.ansicht = 'woche'; try{ localStorage.setItem(ANSICHT_KEY, 'woche'); }catch(e){} render(); window.scrollTo(0, 0); },
  // Tipp in eine freie Stelle im Wochenkalender: neuer Termin zu dieser Zeit (halbe Stunden)
  slot: (el, e) => { const r = el.getBoundingClientRect(), y = Math.max(0, e.clientY - r.top), m = +el.dataset.von * 60 + Math.floor(y / STD_PX * 2) * 30; terminSheet(null, el.dataset.d, hhmm(Math.min(m, 23 * 60 + 30))); },
  mon: el => { const [y, m] = U.monat.split('-').map(Number), d = new Date(y, m - 1 + +el.dataset.n, 1); U.monat = `${d.getFullYear()}-${pad(d.getMonth()+1)}`; render(); },
  sclose: () => closeSheet(),
  // Termine
  tnew: el => terminSheet(null, el.dataset.d),
  tedit: el => terminSheet(el.dataset.id),
  ttyp: el => { syncD(); D.typ = el.dataset.typ; if(D.typ === 'beh' && !D.posten.length) D.posten.push(postenEntwurf()); redrawTermin(); },
  padd: () => { syncD(); const last = D.posten[D.posten.length - 1]; D.posten.push(Object.assign(postenEntwurf(), {_kn: last ? last._kn : ''})); redrawTermin(); },
  pdel: async el => { syncD(); const p = D.posten[+el.dataset.i]; if((p.zahl||[]).some(z => !vonHand(z)) && !await frage('Für dieses Pferd ist schon eine Zahlung vom Konto zugeordnet. Sie wird zu Guthaben. Trotzdem entfernen?', 'Entfernen', true)) return; D.posten.splice(+el.dataset.i, 1); redrawTermin(); },
  pbez: el => { syncD(); const p = D.posten[+el.dataset.i]; abhaken(p, el.dataset.b, parseNum(p.a) || 0); redrawTermin(); },
  pbezweg: el => { syncD(); const p = D.posten[+el.dataset.i]; p.zahl = (p.zahl||[]).filter(z => !vonHand(z)); redrawTermin(); },
  tsave: async () => {
    const alt = !D._neu && S.termine.find(x => x.id === D.id), altTeil = alt ? serienTeil(alt) : '', altD = alt ? alt.d : null;
    const regel = D._regel;
    const tm = saveTermin(); if(!tm) return;
    let msg = 'Gespeichert';
    if(regel && !tm.serie){ const n = Math.min(100, parseInt(D._anzahl) || 2); serieAnlegen(tm, regel, n); save(); msg = `${n} Termine eingetragen`; }
    else if(tm.serie && alt && serienTeil(tm) !== altTeil){
      const folgende = S.termine.filter(x => x.serie === tm.serie && x.id !== tm.id && x.d > altD);
      if(folgende.length && await waehle(`Dieser Termin gehört zu einer Serie. Die Änderung auch für die ${folgende.length} folgenden Termine übernehmen?`, [{k: 'nur', l: 'Nur diesen'}, {k: 'alle', l: 'Alle folgenden', art: 'primary'}], false) === 'alle'){
        serieUebernehmen(tm, folgende, daysBetween(altD, tm.d)); save(); msg = `Gespeichert, auch für ${folgende.length} folgende Termine`;
      }
    }
    closeSheet(); render(); toast(msg);
  },
  tcopy: () => {
    const tm = saveTermin(); if(!tm) return;
    const neu = {id: rid(), d: addDays(tm.d, 7), z: tm.z, dauer: tm.dauer, typ: tm.typ, text: '', ort: tm.ort, posten: tm.posten.map(p => ({id: rid(), pid: p.pid, kid: p.kid, art: p.art, a: p.a, zahl: []}))};
    S.termine.push(neu); save(); closeSheet(); U.woche = monday(neu.d); render(); toast(`Für ${WT[dObj(neu.d).getDay()]}, ${dm(neu.d)} eingetragen`);
  },
  tdel: async () => {
    const tm = S.termine.find(x => x.id === D.id); if(!tm){ closeSheet(); return; }
    const folgende = tm.serie ? S.termine.filter(x => x.serie === tm.serie && x.id !== tm.id && x.d > tm.d) : [];
    let weg = [tm];
    if(folgende.length){
      const k = await waehle('Dieser Termin gehört zu einer Serie. Was möchtest du löschen?', [{k: 'nur', l: 'Nur diesen'}, {k: 'alle', l: `Auch die ${folgende.length} folgenden`, art: 'danger'}]);
      if(!k) return; if(k === 'alle') weg = weg.concat(folgende);
    }
    const hat = weg.some(x => (x.posten||[]).some(p => (p.zahl||[]).some(z => !vonHand(z))));
    if(!folgende.length && !await frage('Diesen Termin löschen?' + (hat ? ' Zugeordnete Zahlungen werden zu Guthaben.' : ''), 'Löschen', true)) return;
    if(folgende.length && hat && !await frage('Zugeordnete Zahlungen vom Konto werden zu Guthaben. Trotzdem löschen?', 'Löschen', true)) return;
    const ids = new Set(weg.map(x => x.id)); S.termine = S.termine.filter(x => !ids.has(x.id));
    save(); closeSheet(); render(); toast(weg.length > 1 ? `${weg.length} Termine gelöscht` : 'Gelöscht');
  },
  // Offen
  oauf: el => { U.auf[el.dataset.kid] = !U.auf[el.dataset.kid]; render(); },
  obez: el => { const b = el.dataset.b, tm = S.termine.find(x => x.id === el.dataset.tid), p = tm && tm.posten.find(x => x.id === el.dataset.pid); if(!p || !ZAHLART[b]) return; abhaken(p, b, +p.a || 0); save(); render(); toast(`Als ${PER[b]} bezahlt markiert`); },
  kbez: async el => {
    const b = el.dataset.b, kid = el.dataset.kid, list = offenePosten(S).filter(o => o.kid === kid && o.d <= today()), sum = r2(list.reduce((s, o) => s + o.offen, 0));
    if(!ZAHLART[b] || !list.length) return;
    const hinweis = erwartet({b}) ? '\n\nKommt die Zahlung später im Kontoauszug, ordnet die App sie diesen Behandlungen zu. Sie zählt nicht doppelt.' : '';
    if(!await frage(`Alle offenen Behandlungen von ${kundinName(S, kid)} (${chf(sum)}) als ${PER[b]} bezahlt markieren?${hinweis}`, `${ZAHLART[b]} bezahlt`)) return;
    list.forEach(o => (o.p.zahl = o.p.zahl || []).push({b, a: o.offen, d: today()})); save(); render(); toast(`Als ${PER[b]} bezahlt markiert`);
  },
  gverr: el => {
    const kid = el.dataset.kid; let n = 0;
    (guthaben()[kid] || []).forEach(({tx, rest}) => { const list = offenePosten(S).filter(o => o.kid === kid); verteile(list, rest).forEach(({o, a}) => { (o.p.zahl = o.p.zahl || []).push({b: tx.id, a: r2(a), d: tx.d}); n++; }); });
    save(); render(); toast(n ? 'Guthaben verrechnet' : 'Nichts zu verrechnen');
  },
  erinnern: el => {
    const k = K(el.dataset.kid);
    openSheet('Erinnern', `<p class="small mut">An ${esc(k.name)}${k.tel ? ` (${esc(k.tel)})` : ' (keine Telefonnummer gespeichert)'}. Du kannst den Text noch anpassen.</p>
      <label class="f"><textarea id="remText" rows="9">${esc(erinnerText(k.id))}</textarea></label>
      <div class="btns">${k.tel ? `<button class="btn primary" data-act="remwa" data-kid="${k.id}">WhatsApp</button><button class="btn" data-act="remsms" data-kid="${k.id}">SMS</button>` : ''}<button class="btn" data-act="remcopy">Text kopieren</button></div>`);
  },
  remwa: el => { window.open(`https://wa.me/${telIntl(K(el.dataset.kid).tel)}?text=${encodeURIComponent($('#remText').value)}`, '_blank'); },
  remsms: el => { location.href = `sms:${String(K(el.dataset.kid).tel).replace(/[^\d+]/g, '')}&body=${encodeURIComponent($('#remText').value)}`; },
  remcopy: () => { const t = $('#remText'); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => toast('Text kopiert'), () => { t.select(); document.execCommand('copy'); toast('Text kopiert'); }); },
  // Konto
  import: () => $('#fImport').click(),
  nochmal: () => { const n = autoZuordnen(S.tx.filter(t => t.st === 'neu')); save(); render(); toast(n ? `${n} Buchungen zugeordnet` : 'Keine weiteren sicheren Zuordnungen gefunden'); },
  txok: el => { const t = findTx(el), m = zuordnen(t, S); if(!m.kid) return; merkeZahler(t, m.kid); zuKundin(t, m.kid, m.alloc); weiter(`Zugeordnet: ${kundinName(S, m.kid)}`); },
  txwahl: el => { const t = findTx(el), ab = absender(t.t);
    openSheet('Kundin wählen', `<div class="small mut" style="margin:8px 4px 0">${esc(ab.name || t.t)} · <span class="pos">+${fmtA(t.a)}</span> · ${dmy(t.d)}</div>
      <label class="f">Name<input id="kwName" type="search" placeholder="Name eingeben oder suchen" autocomplete="off" data-inp="kwsuche" data-id="${t.id}"></label>
      <div id="kwInhalt" style="margin-top:10px">${kundinWahl(t, '')}</div>`); },
  kwpick: el => { const t = findTx(el), kid = el.dataset.kid; merkeZahler(t, kid); closeSheet(); zuKundin(t, kid); weiter(`Zugeordnet: ${kundinName(S, kid)}`); },
  kwneu: el => {
    const t = findTx(el), ab = absender(t.t), name = ($('#kwName').value.trim() || ab.name).replace(/\s+/g, ' ');
    if(!name) return toast('Bitte einen Namen eingeben.');
    // Die Telefonnummer aus TWINT gehört der Person, die bezahlt hat: nur übernehmen, wenn sie die Kundin ist
    const k = neueKundin(name, eqName(name, ab.name) ? t.tel : ''); merkeZahler(t, k.id); closeSheet(); zuKundin(t, k.id); weiter(`${k.name} gespeichert und zugeordnet`);
  },
  txpriv: el => { const t = findTx(el), box = $('#merk-' + t.id), key = zahlerKey(t.t); if(box && box.checked && key) S.regeln.privatEin[key] = 1; t.st = 'priv'; weiter('Als privat markiert'); },
  ausgaben: () => { U.ausgaben = !U.ausgaben; render(); },
  exges: el => { const t = findTx(el), kat = $('#kat-' + t.id).value, box = $('#merk-' + t.id), key = payeeKey(t.t); if(box && box.checked && key) S.regeln.ausgaben[key] = {st: 'ges', kat}; t.st = 'ges'; t.kat = kat; autoZuordnen(S.tx.filter(x => x.st === 'neu' && x.a < 0)); save(); render(); },
  expriv: el => { const t = findTx(el), box = $('#merk-' + t.id), key = payeeKey(t.t); if(box && box.checked && key) S.regeln.ausgaben[key] = {st: 'priv'}; t.st = 'priv'; autoZuordnen(S.tx.filter(x => x.st === 'neu' && x.a < 0)); save(); render(); },
  restprivat: async () => { const l = S.tx.filter(t => t.st === 'neu' && t.a < 0); if(!await frage(`${l.length} Ausgaben als privat markieren?`, 'Privat')) return; l.forEach(t => t.st = 'priv'); save(); render(); },
  txundo: async el => {
    const t = findTx(el); if(!t) return;
    if(t.acc === 'Bar' && t.a < 0){ if(!await frage('Diese Barausgabe löschen?', 'Löschen', true)) return; S.tx = S.tx.filter(x => x !== t); save(); render(); return; }
    S.termine.forEach(tm => (tm.posten||[]).forEach(p => {
      if(!p.zahl) return;
      const weg = p.zahl.filter(z => z.b === t.id); p.zahl = p.zahl.filter(z => z.b !== t.id);
      // Was die Buchung ersetzt hatte (von Hand abgehakte Twint-Zahlung oder Überweisung), gilt wieder
      weg.forEach(z => (z.ersetzt || []).forEach(e => { const g = p.zahl.find(x => x.b === e.b && x.d === e.d); if(g) g.a = r2(g.a + e.a); else p.zahl.push({b: e.b, a: e.a, d: e.d}); }));
    }));
    if(t.st === 'priv' && t.a > 0){ const key = zahlerKey(t.t), r = Object.keys(S.regeln.privatEin).find(x => x === key || key.startsWith(x + ' ')); if(r) delete S.regeln.privatEin[r]; }
    t.st = 'neu'; delete t.kid; delete t.kat; save(); render(); toast('Wieder offen zum Prüfen');
  },
  mehr: () => { U.mehr = true; render(); },
  privzeigen: () => { U.privat = !U.privat; render(); },
  barausgabe: () => openSheet('Barausgabe', `<div class="r2"><label class="f">Datum<input type="date" id="bD" value="${today()}"></label><label class="f">Betrag (CHF)<input type="number" id="bA" inputmode="decimal" step="0.05" min="0"></label></div>
      <label class="f">Wofür<input id="bT" placeholder="z.B. Tape, Parkgebühr"></label><label class="f">Kategorie<select id="bK">${S.kat.map(k => `<option>${esc(k)}</option>`).join('')}</select></label>
      <div class="btns"><button class="btn primary" data-act="barsave">Speichern</button></div>`),
  barsave: () => {
    const a = parseNum($('#bA').value), d = $('#bD').value, t = $('#bT').value.trim();
    if(!a || !d || !t) return toast('Bitte Datum, Betrag und Beschreibung eingeben.');
    S.tx.push({id: rid(), d, a: -Math.abs(r2(a)), t, acc: 'Bar', st: 'ges', kat: $('#bK').value}); save(); closeSheet(); render(); toast('Barausgabe gespeichert');
  },
  demoimport: () => importRows(importRowsOf(detectImport(parseCSV(demoAuszug()), 'beispiel-lukb.csv'), S.einst.konto), saldoCheck(detectImport(parseCSV(demoAuszug()), 'x.csv')), 'Beispiel-Auszug'),
  // Übersicht
  export: el => download(`einnahmen-ausgaben-${el.dataset.y}.csv`, jahresCSV(el.dataset.y), 'text/csv;charset=utf-8'),
  einst: () => openSheet('Einstellungen', einstForm()),
  esave: () => {
    const E = S.einst; E.inhaberin = $('#eName').value.trim(); E.mahnTage = Math.max(1, parseInt($('#eMahn').value) || 30); E.ruecklage = Math.min(100, Math.max(0, parseNum($('#eRueck').value) || 0));
    E.konto = $('#eKonto').value.trim() || 'Privatkonto'; E.vorlage = $('#eVorl').value.trim() || VORLAGE;
    const kat = $('#eKat').value.split('\n').map(s => s.trim()).filter(Boolean); S.kat = kat.length ? [...new Set(kat)] : KATEGORIEN.slice();
    save(); closeSheet(); render(); toast('Gespeichert');
  },
  rdel: el => { if(el.dataset.typ === 'pe') delete S.regeln.privatEin[el.dataset.k]; else delete S.regeln.ausgaben[el.dataset.k]; save(); $('#sbody').innerHTML = einstForm(); },
  backup: async () => {
    const t = today(), ok = await download(`physio-agenda-sicherung-${t}.json`, JSON.stringify(Object.assign({}, S, {sicherung: t})), 'application/json');
    if(!ok) return; S.sicherung = t; save(); render(); toast('Sicherung gespeichert');
  },
  restore: () => $('#fRestore').click(),
  demo: async () => { if(abglAn()) return toast('Solange der Abgleich eingeschaltet ist, lassen sich keine Beispieldaten laden.');
    if((S.termine.length || S.tx.length) && !S.demo && !await frage('Die Beispieldaten ersetzen alle eigenen Daten. Fortfahren?', 'Ersetzen', true)) return; S = demoDaten(); save(); closeSheet(); U.tab = 'agenda'; U.woche = monday(today()); render(); toast('Beispieldaten geladen. Tipp: Im Konto den Beispiel-Auszug einlesen.'); },
  wipe: async () => { if(!await frage(abglAn() ? 'Wirklich alle Termine, Kundinnen und Buchungen löschen? Der Abgleich löscht sie auch auf deinen anderen Geräten. Das lässt sich nicht rückgängig machen.' : 'Wirklich alle Termine, Kundinnen und Buchungen auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.', 'Alles löschen', true)) return; S = leer(); save(); closeSheet(); U.tab = 'agenda'; render(); toast('Alle Daten gelöscht'); },
  // Abgleich
  abglneu: async () => {
    if(S.demo){ if(!await frage('Auf diesem Gerät sind die Beispieldaten geladen. Sie werden nicht abgeglichen, sondern zuerst gelöscht.', 'Löschen und weiter', true)) return; S = leer(); save(); render(); }
    merkeVorAbgleich();
    const code = ABGL.neuerCode(), stand = eigeneDaten() ? Date.parse(S.geaendert) || 0 : 0;
    codeBlatt(code, 'Gib diesen Code auf dem anderen Gerät ein: Einstellungen › Abgleich › „Code vom anderen Gerät eingeben“.');
    $('#abglInfo').textContent = 'Deine Daten werden verschlüsselt hochgeladen …';
    const r = await ABGL.einschalten(code, {stand}), i = $('#abglInfo');
    if(i) i.innerHTML = r.fehler ? `<span class="warn">${esc(r.fehler)}</span> Der Abgleich ist trotzdem eingeschaltet und versucht es später nochmals.` : '<b class="pos">Fertig.</b> Deine Daten sind verschlüsselt gespeichert. Gib den Code jetzt auf dem anderen Gerät ein.';
    abglStatus();
  },
  abglcode: () => openSheet('Code eingeben', `<p style="margin-top:0">Gib den Abgleich-Code vom anderen Gerät ein. Du findest ihn dort unter Einstellungen › Abgleich › „Code anzeigen“.</p>
    <label class="f">Abgleich-Code<input id="abglEin" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"></label>
    <div class="btns"><button class="btn primary" data-act="abglstart">Abgleichen</button></div><p class="small mut" id="abglInfo"></p>`),
  abglstart: async el => {
    const code = $('#abglEin').value, info = t => { const i = $('#abglInfo'); if(i) i.innerHTML = t; };
    if(!ABGL.pruefeCode(code)) return info('<span class="warn">Dieser Code stimmt nicht. Prüfe jedes Zeichen; Gross- und Kleinschreibung spielen keine Rolle.</span>');
    el.disabled = true; info('Prüfe den Code …');
    const g = await ABGL.gibtEs(code); el.disabled = false;
    if(g.fehler) return info(`<span class="warn">${esc(g.fehler)}</span>`);
    if(!g.da) return info('<span class="warn">Unter diesem Code ist nichts gespeichert.</span> Ist der Abgleich auf dem anderen Gerät eingeschaltet? Stimmt der Code?');
    let opt = {stand: 0};
    if(eigeneDaten()){
      info('');
      const anz = [[S.termine.length, 'Termin', 'Termine'], [S.kundinnen.length, 'Kundin', 'Kundinnen'], [S.tx.length, 'Buchung', 'Buchungen']].filter(x => x[0]).map(x => `${x[0]} ${x[0] === 1 ? x[1] : x[2]}`);
      const w = await waehle(`Auf diesem Gerät sind schon ${anz.length > 1 ? anz.slice(0, -1).join(', ') + ' und ' + anz[anz.length - 1] : anz[0]} gespeichert. Was soll damit geschehen?`,
        [{k: 'z', l: 'Mit dem anderen Gerät zusammenführen', art: 'primary'}, {k: 'e', l: 'Durch die Daten vom anderen Gerät ersetzen', art: 'danger'}]);
      if(!w) return;
      merkeVorAbgleich();
      if(w === 'z') opt = {stand: Date.parse(S.geaendert) || 0, verbinden: true}; else { S = leer(); save(); }
    } else if(S.demo){ S = leer(); save(); }
    el.disabled = true; info('Die Daten werden geholt …');
    const r = await ABGL.einschalten(code, opt);
    closeSheet(); U.tab = 'agenda'; U.woche = monday(today()); render();
    toast(r.fehler ? r.fehler : 'Abgleich eingeschaltet. Die Daten vom anderen Gerät sind da.');
  },
  abgljetzt: async () => { const r = await ABGL.jetzt(); if(r.fehler) toast(r.fehler); else if(!r.geholt) toast(r.gesendet ? 'Abgeglichen: Änderungen gesendet' : 'Alles ist auf dem neusten Stand'); if(ruhig()) render(); },
  abglzeigen: () => codeBlatt(ABGL.status().code, 'Mit diesem Code gleichst du ein weiteres Gerät ab: dort Einstellungen › Abgleich › „Code vom anderen Gerät eingeben“.'),
  abglkopie: async el => {
    try{ await navigator.clipboard.writeText(el.dataset.code); toast('Code kopiert'); }
    catch(e){ const c = $('#abglCode'); if(c) getSelection().selectAllChildren(c); toast('Bitte den markierten Code kopieren.'); }
  },
  abglaus: async () => {
    if(!await frage('Abgleich auf diesem Gerät ausschalten? Die Daten bleiben hier, aber Änderungen gehen nicht mehr an die anderen Geräte. Zum Wiedereinschalten brauchst du den Code (er steht auf dem anderen Gerät unter „Code anzeigen“).', 'Ausschalten', true)) return;
    ABGL.ausschalten(); $('#sbody').innerHTML = einstForm(); render(); toast('Abgleich ausgeschaltet');
  },
  abglvorher: () => { const v = vorAbgleich(); if(v && v.daten) download(`physio-agenda-vor-abgleich-${v.am}.json`, JSON.stringify(v.daten), 'application/json'); },
  // Kundinnen
  knew: () => kundinSheet(null),
  kedit: el => kundinSheet(el.dataset.id),
  kpfadd: () => { syncK(); D.pferde.push({id: rid(), name: ''}); redrawKundin(); },
  kpfdel: el => { syncK(); D.pferde.splice(+el.dataset.i, 1); redrawKundin(); },
  kzdel: el => { syncK(); D.zahler.splice(+el.dataset.i, 1); redrawKundin(); },
  ksave: () => {
    syncK(); const name = D.name.trim(); if(!name) return toast('Bitte einen Namen eingeben.');
    if(S.kundinnen.some(k => k.id !== D.id && eqName(k.name, name))) return toast('Eine Kundin mit diesem Namen gibt es schon.');
    let k = K(D.id); if(!k){ k = {id: D.id}; S.kundinnen.push(k); }
    Object.assign(k, {name, tel: D.tel.trim(), ort: D.ort.trim(), preis: parseNum(D.preis) || '', notiz: D.notiz.trim(), zahler: D.zahler});
    const keep = new Set(); let blieb = 0;
    D.pferde.forEach(p => { const n = p.name.trim(); if(!n) return; const h = P(p.id); if(h) h.name = n; else S.pferde.push({id: p.id, name: n, kid: k.id}); keep.add(p.id); });
    S.pferde = S.pferde.filter(h => { if(h.kid !== k.id || keep.has(h.id)) return true; const used = S.termine.some(tm => (tm.posten||[]).some(p => p.pid === h.id)); if(used) blieb++; return used; });
    save(); closeSheet(); render(); toast(blieb ? 'Gespeichert. Pferde mit Behandlungen bleiben erhalten.' : 'Gespeichert');
  },
  kdel: async () => {
    if(S.termine.some(tm => (tm.posten||[]).some(p => p.kid === D.id))) return toast('Diese Kundin hat Behandlungen und kann nicht gelöscht werden.');
    if(!await frage('Kundin löschen?', 'Löschen', true)) return;
    S.kundinnen = S.kundinnen.filter(k => k.id !== D.id); S.pferde = S.pferde.filter(p => p.kid !== D.id); save(); closeSheet(); render();
  },
};
// Änderungen in Feldern
const CHG = {
  tregel: () => redrawTermin(),
  tdatum: () => { const i = $('#tSerieInfo'); if(i){ syncD(); i.textContent = serieInfo(); } },
  pPf: el => {
    const p = D.posten[+el.dataset.i], row = el.closest('.pl'), name = el.value.trim(); p._pf = name;
    const kn = row.querySelector('.pKn').value.trim();
    const h = S.pferde.find(x => eqName(x.name, name) && (!kn || eqName((K(x.kid)||{}).name, kn))) || S.pferde.find(x => eqName(x.name, name));
    if(!h) return;
    const k = K(h.kid);
    if(k && !kn) row.querySelector('.pKn').value = p._kn = k.name;
    const aEl = row.querySelector('.pA'); if(!aEl.value){ const pr = letzterPreis(h.id) || (k && k.preis); if(pr) aEl.value = pr; }
    const ort = $('#tOrt'); if(ort && !ort.value && k && k.ort) ort.value = k.ort;
  },
  pKn: el => {
    const row = el.closest('.pl'), k = S.kundinnen.find(x => eqName(x.name, el.value)); if(!k) return;
    const aEl = row.querySelector('.pA'); if(!aEl.value && k.preis) aEl.value = k.preis;
    const ort = $('#tOrt'); if(ort && !ort.value && k.ort) ort.value = k.ort;
  },
};
const INP = {
  tanzahl: el => { D._anzahl = el.value; const i = $('#tSerieInfo'); if(i) i.textContent = serieInfo(); },
  ksuche: el => { const q = norm(el.value); $$('.krow').forEach(r => r.style.display = !q || r.dataset.s.includes(q) ? '' : 'none'); },
  kwsuche: el => { const t = findTx(el); if(t) $('#kwInhalt').innerHTML = kundinWahl(t, el.value); },
};
// Im Namensfeld mit Eingabe bestätigen: eine einzige passende Kundin wählen, sonst den Namen als neue Kundin speichern
document.addEventListener('keydown', e => {
  if(e.key !== 'Enter' || !e.target.matches || !e.target.matches('#kwName')) return;
  e.preventDefault(); const kw = $$('#kwInhalt .kw'), neu = $('#kwInhalt .kwneu');
  if(kw.length === 1) kw[0].click(); else if(neu && e.target.value.trim()) neu.click();
});
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if(!el) return; const f = ACT[el.dataset.act]; if(f){ e.preventDefault(); f(el, e); } });
document.addEventListener('change', e => { const el = e.target.closest('[data-chg]'); if(el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el, e); });
document.addEventListener('input', e => { const el = e.target.closest('[data-inp]'); if(el && INP[el.dataset.inp]) INP[el.dataset.inp](el, e); });
$('#fImport').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if(f) importFile(f); });
$('#fRestore').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  try{
    const s = ladeDaten(await f.text()); if(!s) return toast('Das ist keine Sicherung dieser App.');
    if(!await frage(`Sicherung laden? Sie enthält ${s.termine.length} Termine und ${s.kundinnen.length} Kundinnen und ersetzt alle aktuellen Daten${abglAn() ? ', auch auf deinen anderen Geräten' : ''}.`, 'Laden', true)) return;
    S = s; save(); closeSheet(); render(); toast('Sicherung geladen');
  }catch(err){ toast('Die Sicherung konnte nicht gelesen werden.'); }
});

/* =================== Beispieldaten (alles erfunden) =================== */
function demoDaten(){
  const L = leer(); L.demo = true; L.einst.inhaberin = 'Deine Pferdephysio';
  const kd = (id, name, tel, ort, preis, pf) => { L.kundinnen.push({id, name, tel, ort, preis, notiz: '', zahler: []}); pf.forEach(n => L.pferde.push({id: id + n, name: n, kid: id})); };
  kd('ka', 'Anna Brunner', '079 111 22 33', 'Reitstall Sonnhalde, Hägglingen', 110, ['Fuego', 'Lucky']);
  kd('kc', 'Claudia Meier', '078 222 33 44', 'Hof Eichmatt, Muri', 120, ['Nala']);
  kd('ks', 'Sandra Keller', '076 333 44 55', 'Pensionsstall Moos, Hirzel', 100, ['Merlin']);
  kd('kp', 'Petra Huber', '079 444 55 66', 'Stall Riedhof, Zofingen', 120, ['Amira', 'Balou']);
  kd('kl', 'Lea Frei', '077 555 66 77', 'Weidhof, Maschwanden', 95, ['Sunny']);
  kd('kg', 'Monika Graf', '079 666 77 88', 'Reitanlage Buchrain, Oberfrick', 130, ['Diego']);
  const M = monday(today()), pr = {ka:110, kc:120, ks:100, kp:120, kl:95, kg:130};
  const T = (off, z, kid, pferde, bar) => L.termine.push({id: rid(), d: addDays(M, off), z, dauer: 60 * pferde.length, typ: 'beh', text: '', ort: L.kundinnen.find(k => k.id === kid).ort,
    posten: pferde.map(n => ({id: rid(), pid: kid + n, kid, art: 'Behandlung', a: pr[kid], zahl: bar ? [{b: 'bar', a: pr[kid], d: addDays(M, off)}] : []}))});
  const N = (off, z, text, dauer = 60) => L.termine.push({id: rid(), d: addDays(M, off), z, dauer, typ: 'notiz', text, ort: '', posten: []});
  // Schule als wöchentliche Serie (Donnerstag und Freitag)
  const SCHULE = (off, z, dauer) => { const serie = rid(); for(let k = 0; k < 7; k++) L.termine.push({id: rid(), d: addDays(M, off + 7 * k), z, dauer, typ: 'notiz', text: 'Schule', ort: '', serie, regel: 'w1', posten: []}); };
  SCHULE(-18, '08:00', 240); SCHULE(-17, '13:00', 180);
  T(-21, '09:00', 'ka', ['Fuego', 'Lucky']); T(-20, '10:30', 'kc', ['Nala']); T(-18, '14:00', 'kl', ['Sunny'], true); T(-17, '08:00', 'kg', ['Diego']);
  T(-14, '09:00', 'ka', ['Fuego']); T(-13, '13:00', 'kp', ['Amira', 'Balou']); T(-12, '16:00', 'ks', ['Merlin']); T(-10, '17:30', 'kl', ['Sunny'], true);
  T(-7, '09:00', 'ka', ['Lucky']); T(-6, '10:30', 'kc', ['Nala']); N(-4, '18:30', 'Squash mit Doris', 90); T(-3, '08:00', 'kg', ['Diego']);
  T(0, '09:00', 'ka', ['Fuego', 'Lucky']); N(1, '07:00', 'Besprechung Schule', 45); T(2, '14:00', 'kp', ['Amira']); T(3, '16:30', 'ks', ['Merlin']); T(5, '10:00', 'kl', ['Sunny']);
  T(7, '09:00', 'ka', ['Fuego']); T(9, '11:00', 'kc', ['Nala']); N(9, '', 'Hufschmied eigenes Pferd');
  return L;
}
// Ein erfundener Kontoauszug im LUKB-Format, passend zu den Beispieldaten
function demoAuszug(){
  const M = monday(today());
  const b = [
    [-19, 'Gutschrift TWINT von Anna Brunner +41791112233', 220], [-16, 'Gutschrift Claudia Meier, Muri', 120], [-15, 'Einkauf Physio-Shop AG', -89.5],
    [-12, 'Gutschrift Schulgemeinde Musterdorf Lohn', 2850], [-11, 'Kartenzahlung Migros Muri', -64.3], [-10, 'Gutschrift TWINT von Marco Rossi +41795554433', 100],
    [-9, 'Gutschrift TWINT von Petra Huber +41794445566', 120], [-8, 'Kartenzahlung Coop Pronto Tankstelle', -78], [-6, 'Gutschrift M. Graf', 130],
    [-5, 'Lastschrift Swisscom', -59], [-4, 'Kursgebühr Equine Taping Kurs', -350], [-2, 'Gutschrift TWINT von Anna Brunner +41791112233', 110]];
  let saldo = 1500; const lines = b.map(([off, t, a]) => { saldo = r2(saldo + a); const d = dmy(addDays(M, off)).split('.').map(x => x.padStart(2, '0')).join('.'); return [d, d, t, a < 0 ? (-a).toFixed(2) : '', a > 0 ? a.toFixed(2) : '', saldo.toFixed(2)].join(';'); });
  return ['Buchung;Valuta;Buchungstext;Belastung;Gutschrift;Saldo (CHF)', ...lines.reverse()].join('\n');
}

render();
/* iPhone: Die Datei im App-Ordner gilt, wenn sie neuer ist (z.B. nachdem iOS den Browser-Speicher geleert hat). */
if(Nativ.aktiv){
  Nativ.laden().then(raw => {
    let f = null; try{ f = raw && ladeDaten(raw); }catch(e){}
    if(f && (f.geaendert || '') > (S.geaendert || '')){ S = f; try{ localStorage.setItem(KEY, raw); }catch(e){} render(); }
    else if(S.termine.length || S.tx.length || S.kundinnen.length) Nativ.speichern(JSON.stringify(S));
  }).finally(abglStarten);
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') Nativ.jetzt(); });
}
/* Web-App: offline verfügbar machen. Eine neue Version gilt nach einem Neuladen. Gleich nach dem Start oder beim
   Zurückkehren in die App, aber nie, solange ein Formular oder eine Rückfrage offen ist (die Daten selbst sind schon gespeichert). */
if(!Nativ.aktiv){
  let neueVersion = false;
  const neuLaden = () => { if(neueVersion && $('#sheet').classList.contains('hidden') && !document.querySelector('.frage')) location.reload(); };
  Web.start(() => { neueVersion = true; if(performance.now() < 10000) neuLaden(); });
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') neuLaden(); });
  abglStarten();
}
