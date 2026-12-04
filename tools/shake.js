// Inclina e scuote ripetutamente; riporta la distanza minima dai bordi (sx, dx) mai raggiunta.
const fs = require('fs'), path = require('path');
const [dir, query, secs] = [process.argv[2], process.argv[3], +(process.argv[4] || 8)];
let now = 0, rafCb = null, intervals = [], listeners = {};
const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
const el = { getContext: () => ctx, style: {}, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
global.window = global; global.innerWidth = 390; global.innerHeight = 844;
global.location = { search: '?' + query };
global.document = { getElementById: () => el, title: '' };
global.getComputedStyle = () => ({ paddingTop: '47px', paddingBottom: '34px' });
global.performance = { now: () => now };
global.requestAnimationFrame = (cb) => { rafCb = cb; };
global.setInterval = (fn) => intervals.push(fn);
global.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
new Function(['font.js', 'cats.js', 'sound.js', 'main.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n'))();
let minL = 1e9, minR = 1e9, Math_random = Math.random; let seed = 1; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let f = 0; f < secs * 60; f++) {
  now += 1000 / 60; rafCb(now);
  if (f % 40 === 0) (listeners.keydown || []).forEach((fn) => fn({ key: ' ' })); // scossone forte
  if (f % 240 === 0) (listeners.keydown || []).forEach((fn) => fn({ key: (f / 240) % 2 ? 'ArrowLeft' : 'ArrowRight' }));
  intervals.forEach((fn) => fn());
  const m = document.title.match(/edge=([-\d.]+),([-\d.]+)/);
  minL = Math.min(minL, +m[1]); minR = Math.min(minR, +m[2]);
}
console.log('distanza minima dai bordi (px logici)  sinistra:', minL.toFixed(1), ' destra:', minR.toFixed(1));
