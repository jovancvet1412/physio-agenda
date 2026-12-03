// Bundle-ID der App ändern: npm run bundle-id -- ch.beispiel.physio
// Ändert capacitor.config.json und das Xcode-Projekt. Vor der ersten Installation festlegen:
// Eine App mit anderer Bundle-ID ist für das iPhone eine neue App (die Daten kommen dann nur über eine Sicherung mit).
const fs = require('fs'), path = require('path');
const neu = process.argv[2];
if(!/^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/.test(neu || '')){ console.error('Bitte so aufrufen: npm run bundle-id -- ch.beispiel.physio'); process.exit(1); }
const root = path.join(__dirname, '..');
const cfgPfad = path.join(root, 'capacitor.config.json'), cfg = JSON.parse(fs.readFileSync(cfgPfad, 'utf8'));
const alt = cfg.appId; cfg.appId = neu;
fs.writeFileSync(cfgPfad, JSON.stringify(cfg, null, 2) + '\n');
const pbx = path.join(root, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
let t = fs.readFileSync(pbx, 'utf8'); const n = t.split(`PRODUCT_BUNDLE_IDENTIFIER = ${alt};`).length - 1;
t = t.split(`PRODUCT_BUNDLE_IDENTIFIER = ${alt};`).join(`PRODUCT_BUNDLE_IDENTIFIER = ${neu};`);
fs.writeFileSync(pbx, t);
console.log(`Bundle-ID: ${alt} → ${neu} (Xcode-Projekt: ${n} Stellen)`);
