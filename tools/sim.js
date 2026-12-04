// Banco di prova: esegue il gioco in Node con un DOM finto.
// uso: node sim.js <cartella app> "<query>" <secondi> [tiltDopo]
const fs = require('fs'), path = require('path');
const [dir, query, secs] = [process.argv[2], process.argv[3] || '', parseFloat(process.argv[4] || '5')];
let now = 0, rafCb = null, intervals = [], listeners = {};
const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
const el = { getContext: () => ctx, style: {}, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) };
global.window = global;
global.innerWidth = 390; global.innerHeight = 844;
global.location = { search: '?' + query };
global.document = { getElementById: () => el, title: '' };
global.getComputedStyle = () => ({ paddingTop: '47px', paddingBottom: '34px' });
global.performance = { now: () => now };
global.requestAnimationFrame = (cb) => { rafCb = cb; };
global.setInterval = (fn) => intervals.push(fn);
global.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
global.DeviceMotionEvent = undefined;
const code = ['font.js', 'cats.js', 'sound.js', 'main.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
new Function(code + '\n;globalThis.__x=1;')();
// esegui
const frameMs = 1000 / 60;
let renderT = 0, frames = 0, samples = [];
for (let t = 0; t < secs * 1000; t += frameMs) {
  now += frameMs;
  const cb = rafCb; rafCb = null;
  const t0 = process.hrtime.bigint();
  cb(now);
  renderT += Number(process.hrtime.bigint() - t0) / 1e6; frames++;
  if (frames % 6 === 0) { intervals.forEach((f) => f()); samples.push(document.title); }
}
console.log('frame medio (fisica+disegno):', (renderT / frames).toFixed(2), 'ms');
const pick = samples.filter((_, i) => i % Math.max(1, Math.floor(samples.length / 8)) === 0);
pick.forEach((s) => console.log(s));
