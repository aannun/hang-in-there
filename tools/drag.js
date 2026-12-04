// Simula un trascinamento e misura il tremolio col dito fermo.
const fs = require('fs'), path = require('path');
const [dir, query, tx, ty] = [process.argv[2], process.argv[3], +process.argv[4], +process.argv[5]];
let now = 0, rafCb = null, intervals = [], listeners = {};
const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
const el = { getContext: () => ctx, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
global.window = global; global.innerWidth = 390; global.innerHeight = 844;
global.location = { search: '?' + query };
global.document = { getElementById: () => el, title: '' };
global.getComputedStyle = () => ({ paddingTop: '47px', paddingBottom: '34px' });
global.performance = { now: () => now };
global.requestAnimationFrame = (cb) => { rafCb = cb; };
global.setInterval = (fn) => intervals.push(fn);
global.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
const code = ['font.js', 'cats.js', 'main.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
new Function(code)();
const fire = (t, x, y) => (listeners[t] || []).forEach((f) => f({ type: t, clientX: x, clientY: y, pointerId: 1 }));
const ends = [];
const step = () => { now += 1000 / 60; const cb = rafCb; cb(now); intervals.forEach((f) => f());
  const m = document.title.match(/end=([-\d.]+),([-\d.]+)/); ends.push([+m[1], +m[2]]); };
for (let i = 0; i < 120; i++) step();
const [ex, ey] = ends[ends.length - 1];
// punto del fondo del corpo in coordinate schermo (scala 3, cx=65, chest=79)
fire('pointerdown', (65 + ex) * 3, (79 + ey) * 3);
for (let i = 1; i <= 30; i++) { fire('pointermove', (65 + ex + (tx - ex) * i / 30) * 3, (79 + ey + (ty - ey) * i / 30) * 3); step(); }
const hold = ends.length;
for (let i = 0; i < 180; i++) step();
const tail = ends.slice(hold + 60);
let jit = 0; for (let i = 1; i < tail.length; i++) jit += Math.hypot(tail[i][0] - tail[i - 1][0], tail[i][1] - tail[i - 1][1]);
console.log('tremolio medio col dito fermo:', (jit / (tail.length - 1)).toFixed(3), 'px/frame   posizione:', tail[tail.length - 1].map((v) => v.toFixed(1)).join(','));
fire('pointerup', 0, 0);
