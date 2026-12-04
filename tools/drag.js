// Simula un trascinamento e misura il tremolio col dito fermo.
// uso: node drag.js <app> "<query>" <targetX> <targetY> [angoloSchermo]
// targetX/Y in pixel logici rispetto a (centro, petto). angolo 90 = telefono ruotato in landscape.
const fs = require('fs'), path = require('path');
const [dir, query, tx, ty] = [process.argv[2], process.argv[3], +process.argv[4], +process.argv[5]];
const ang = +(process.argv[6] || 0);
let now = 0, rafCb = null, intervals = [], listeners = {};
const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
const landscape = ang === 90 || ang === 270;
const VW = landscape ? 844 : 390, VH = landscape ? 390 : 844;
const el = {
  getContext: () => ctx, style: {}, addEventListener() {},
  // rettangolo occupato dal canvas ruotato, centrato nella finestra
  getBoundingClientRect() {
    const w = parseFloat(this.style.width), h = parseFloat(this.style.height);
    const [bw, bh] = landscape ? [h, w] : [w, h];
    return { left: (VW - bw) / 2, top: (VH - bh) / 2, width: bw, height: bh };
  },
};
global.window = global; global.innerWidth = VW; global.innerHeight = VH;
global.screen = { orientation: { angle: ang } };
global.location = { search: '?' + query };
global.document = { getElementById: () => el, title: '' };
global.getComputedStyle = () => ({ paddingTop: landscape ? '0px' : '47px', paddingBottom: landscape ? '21px' : '34px',
  paddingLeft: landscape ? '47px' : '0px', paddingRight: landscape ? '47px' : '0px' });
global.performance = { now: () => now };
global.requestAnimationFrame = (cb) => { rafCb = cb; };
global.setInterval = (fn) => intervals.push(fn);
global.addEventListener = (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); };
const code = ['font.js', 'cats.js', 'sound.js', 'main.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
new Function(code)();
const fire = (t, x, y) => (listeners[t] || []).forEach((f) => f({ type: t, clientX: x, clientY: y, pointerId: 1 }));
// da coordinate logiche del poster a coordinate dello schermo, applicando la rotazione CSS rotate(-ang)
const S = parseFloat(el.style.width) / el.width;
const toScreen = (lx, ly) => {
  const x = (lx - el.width / 2) * S, y = (ly - el.height / 2) * S, t = -ang * Math.PI / 180;
  return [VW / 2 + x * Math.cos(t) - y * Math.sin(t), VH / 2 + x * Math.sin(t) + y * Math.cos(t)];
};
const ends = [];
let chest = 0, cx = 0;
const step = () => { now += 1000 / 60; const cb = rafCb; cb(now); intervals.forEach((f) => f());
  const m = document.title.match(/end=([-\d.]+),([-\d.]+)/); ends.push([+m[1], +m[2]]); };
for (let i = 0; i < 120; i++) step();
const [ex, ey] = ends[ends.length - 1];
const meta = JSON.parse(document.title.match(/meta=(\{.*\})/)[1]);
fire('pointerdown', ...toScreen(meta.cx + ex, meta.chest + ey));
for (let i = 1; i <= 30; i++) { fire('pointermove', ...toScreen(meta.cx + ex + (tx - ex) * i / 30, meta.chest + ey + (ty - ey) * i / 30)); step(); }
const hold = ends.length;
for (let i = 0; i < 180; i++) step();
const tail = ends.slice(hold + 60);
let jit = 0; for (let i = 1; i < tail.length; i++) jit += Math.hypot(tail[i][0] - tail[i - 1][0], tail[i][1] - tail[i - 1][1]);
console.log('W,H=' + meta.W + ',' + meta.H, ' tremolio:', (jit / (tail.length - 1)).toFixed(3), 'px/frame   posizione:', tail[tail.length - 1].map((v) => v.toFixed(1)).join(','));
