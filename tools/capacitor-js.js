// Nach npm install: die Capacitor-Laufzeit nach www/ kopieren. Die App kommt ohne Bundler aus und lädt sie mit <script src="capacitor.js">.
const fs = require('fs'), path = require('path');
const von = path.join(__dirname, '..', 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
const nach = path.join(__dirname, '..', 'www', 'capacitor.js');
if(fs.existsSync(von)){ fs.copyFileSync(von, nach); console.log('www/capacitor.js aktualisiert'); }
