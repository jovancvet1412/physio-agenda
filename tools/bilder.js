// App-Symbol und Startbild zeichnen: node tools/bilder.js
// Ein Hufeisen mit Häkchen („bezahlt“) in den Farben der App. Ohne Bibliotheken: Formen als Abstandsfunktionen, PNG mit zlib.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const IOS = path.join(__dirname, '..', 'ios', 'App', 'App', 'Assets.xcassets');

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x;

// ---- Formen im 1024er-Raster. Abstand < 0 heisst innen. ----
const C = [512, 482], R = 255, W = 150, GAP = 40 * Math.PI / 180;  // Hufeisen: Bogen um C, oben offen
const UP = -Math.PI / 2;
const ende = s => [C[0] + R * Math.cos(UP + s * GAP), C[1] + R * Math.sin(UP + s * GAP)];
const E1 = ende(1), E2 = ende(-1);
function dHuf(x, y){
  const dx = x - C[0], dy = y - C[1];
  let a = Math.atan2(dy, dx) - UP; a = Math.atan2(Math.sin(a), Math.cos(a));
  const d = Math.abs(a) > GAP ? Math.abs(Math.hypot(dx, dy) - R) : Math.min(Math.hypot(x - E1[0], y - E1[1]), Math.hypot(x - E2[0], y - E2[1]));
  return d - W / 2;
}
// Nagellöcher: kleine abgerundete Rechtecke entlang des Bogens, etwas nach aussen versetzt
const LOECHER = [];
for(const g of [32, 62, 92, 122]) for(const s of [1, -1]){
  const a = Math.PI / 2 + s * g * Math.PI / 180;   // vom tiefsten Punkt aus gemessen
  LOECHER.push({x: C[0] + (R + 22) * Math.cos(a), y: C[1] + (R + 22) * Math.sin(a), a});
}
function dLoch(x, y){
  let m = Infinity;
  for(const l of LOECHER){
    const dx = x - l.x, dy = y - l.y, t = Math.abs(-dx * Math.sin(l.a) + dy * Math.cos(l.a)), r = Math.abs(dx * Math.cos(l.a) + dy * Math.sin(l.a));
    const qx = t - 13, qy = r - 4, rad = 7;    // halbe Länge entlang des Bogens, halbe Breite, Rundung
    m = Math.min(m, Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad);
  }
  return m;
}
// Häkchen: zwei Striche mit runden Enden
const H = [[428, 478], [492, 542], [604, 414]], HW = 46;
function dSeg(x, y, a, b){
  const vx = b[0] - a[0], vy = b[1] - a[1], t = clamp(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy));
  return Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy);
}
const dHaken = (x, y) => Math.min(dSeg(x, y, H[0], H[1]), dSeg(x, y, H[1], H[2])) - HW / 2;

// ---- Zeichnen ----
// size: Bildgrösse in Pixeln; s: Pixel pro Einheit; bg(y) liefert die Hintergrundfarbe der Zeile; fg: Farbe der Formen
function zeichne(size, s, bg, fg){
  const raw = Buffer.alloc((size * 3 + 1) * size), mitte = size / 2;
  const lo = Math.floor(mitte + (150 - 512) * s), hi = Math.ceil(mitte + (880 - 512) * s);   // nur hier liegen Formen
  for(let py = 0; py < size; py++){
    const row = py * (size * 3 + 1), b = bg(py / size);
    raw[row] = 0;
    for(let px = 0; px < size; px++){
      let c = b;
      if(px >= lo && px <= hi && py >= lo && py <= hi){
        const x = (px + .5 - mitte) / s + 512, y = (py + .5 - mitte) / s + 512;
        const hu = clamp(.5 - dHuf(x, y) * s), lo2 = clamp(.5 - dLoch(x, y) * s), ha = clamp(.5 - dHaken(x, y) * s);
        c = mix(c, fg, hu); c = mix(c, b, lo2 * hu); c = mix(c, fg, ha);
      }
      const o = row + 1 + px * 3; raw[o] = Math.round(c[0]); raw[o + 1] = Math.round(c[1]); raw[o + 2] = Math.round(c[2]);
    }
  }
  return png(size, size, raw);
}
function png(w, h, raw){
  const crcT = []; for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = buf => { let c = 0xffffffff; for(const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (typ, data) => { const len = Buffer.alloc(4), t = Buffer.from(typ), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;   // 8 Bit, RGB ohne Transparenz
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}

// ---- App-Symbol 1024 × 1024: grüner Verlauf, helles Hufeisen ----
const top = hex('#3a8571'), unten = hex('#265c4e'), creme = hex('#f4f1ea');
const icon = zeichne(1024, 1, t => mix(top, unten, t), creme);
fs.writeFileSync(path.join(IOS, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), icon);
// Web-App: 180 (Home-Bildschirm iPhone), 192 und 512 (Manifest; die Formen liegen im sicheren Kreis, darum auch „maskable“)
for(const [name, n] of [['icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]])
  fs.writeFileSync(path.join(__dirname, '..', 'www', name), zeichne(n, n / 1024, t => mix(top, unten, t), creme));

// ---- Startbild 2732 × 2732, hell und dunkel: Hintergrund der App, Hufeisen in der Akzentfarbe ----
const splash = {hell: zeichne(2732, .8, () => hex('#f4f1ea'), hex('#2f6f5e')), dunkel: zeichne(2732, .8, () => hex('#1b1a18'), hex('#7cc4ad'))};
const dir = path.join(IOS, 'Splash.imageset'), bilder = [];
for(const f of fs.readdirSync(dir)) if(f.endsWith('.png')) fs.unlinkSync(path.join(dir, f));
for(const [art, buf] of Object.entries(splash)) for(const sc of ['1x', '2x', '3x']){
  const name = `splash-${art}-${sc}.png`; fs.writeFileSync(path.join(dir, name), buf);
  bilder.push(Object.assign({idiom: 'universal', filename: name, scale: sc}, art === 'dunkel' ? {appearances: [{appearance: 'luminosity', value: 'dark'}]} : {}));
}
fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({images: bilder, info: {version: 1, author: 'xcode'}}, null, 2) + '\n');
console.log('App-Symbol und Startbild geschrieben');
