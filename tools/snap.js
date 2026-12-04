// Fotografa il gioco: esegue N secondi in Node con DOM finto e salva l'ultimo fotogramma (RGBA grezzo + json).
// uso: node snap.js <cartella app> "<query>" <secondi> <out senza estensione>   (poi: python snap.py out ... per il PNG)
const fs = require('fs'), path = require('path');
const [dir, query, secs, out] = [process.argv[2], process.argv[3] || '', parseFloat(process.argv[4] || '3'), process.argv[5]];
let now = 0, rafCb = null, last = null;
const ctx = { createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData(img) { last = img; } };
const el = { getContext: () => ctx, style: {}, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) };
global.window = global;
global.innerWidth = 390; global.innerHeight = 844;
global.location = { search: '?' + query };
global.document = { getElementById: () => el, title: '' };
global.getComputedStyle = () => ({ paddingTop: '47px', paddingBottom: '34px' });
global.performance = { now: () => now };
global.requestAnimationFrame = (cb) => { rafCb = cb; };
global.setInterval = () => {};
global.addEventListener = () => {};
global.DeviceMotionEvent = undefined;
const code = ['font.js', 'cats.js', 'sound.js', 'main.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
new Function(code)();
for (let t = 0; t < secs * 1000; t += 1000 / 60) { now += 1000 / 60; const cb = rafCb; rafCb = null; cb(now); }
fs.writeFileSync(out + '.rgba', Buffer.from(last.data.buffer));
fs.writeFileSync(out + '.json', JSON.stringify({ w: last.width, h: last.height }));
