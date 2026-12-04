// Swipe nel vuoto (fuori dai gatti) e verifica che la camera arrivi sul gatto successivo;
// poi lascia girare a lungo per far passare la farfalla.
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
let now = 0, rafCb = null, intervals = [], listeners = {};
const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
const el = { getContext: () => ctx, style: {}, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
global.window = global; global.innerWidth = 390; global.innerHeight = 844;
global.location = { search: '?cat=0&awake&debug' };
global.document = { getElementById: () => el, title: '' };
global.getComputedStyle = () => ({ paddingTop: '47px', paddingBottom: '34px' });
global.performance = { now: () => now };
global.requestAnimationFrame = (cb) => { rafCb = cb; };
global.setInterval = (fn) => intervals.push(fn);
global.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
new Function(['font.js', 'cats.js', 'sound.js', 'main.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n'))();
const fire = (t, x, y) => (listeners[t] || []).forEach((f) => f({ type: t, clientX: x * 3, clientY: y * 3 }));
const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60; rafCb(now); } intervals.forEach((f) => f()); return JSON.parse(document.title.match(/meta=(\{.*?\})/)[1]); };
step(30);
// swipe verso sinistra in una zona vuota (in alto a destra, sotto il ramo)
fire('pointerdown', 120, 150);
for (let i = 1; i <= 10; i++) { fire('pointermove', 120 - i * 6, 150); step(); }
fire('pointerup', 60, 150);
const m1 = step(1), m2 = step(90);
console.log('dopo lo swipe: cam', m1.cam, '-> dopo 1.5s cam', m2.cam, 'gatto', m2.cat, '(atteso 130 / 1)');
// sessione lunga: deve passare la farfalla senza errori
let t0 = Date.now(); step(60 * 60);
console.log('60 s simulati senza errori in', Date.now() - t0, 'ms');
