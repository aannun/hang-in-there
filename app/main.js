'use strict';
(() => {
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d', { alpha: false });
  const safeEl = document.getElementById('safe');

  // ---- Parametri fisica ----
  const STEP = 1 / 120;   // passo fisso
  const ITER = 12;        // iterazioni vincoli
  const DAMP = 0.992;     // smorzamento
  const GPX = 77;         // px/s^2 per ogni m/s^2 del sensore
  const SHAKE = 2.2;      // amplificazione degli scossoni
  const SEG = 3;          // lunghezza segmento del corpo (px logici)
  const STAMP = 1;        // passo di disegno lungo i tubi
  const VERSION = 32;     // mostrata piccola mentre dorme (per capire se il telefono ha la versione nuova)

  // ---- Colori ----
  const cache = new Map();
  function col(hex) {
    let v = cache.get(hex);
    if (v === undefined) {
      const n = parseInt(hex.slice(1), 16);
      v = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0;
      cache.set(hex, v);
    }
    return v;
  }
  const SKY = ['#9ccfe6', '#b5dcea', '#cfe8e8', '#e7ead9', '#f6e5c8'];
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // ---- Stato ----
  let W = 0, H = 0, SCALE = 1, img, buf;
  // Il "mondo" è un ramo lungo con tutti i gatti, uno per schermata; la camera scorre tra loro.
  // BW/BH: dimensioni del buffer su cui si sta disegnando; OFF: x del mondo che finisce in colonna 0
  let BW = 0, BH = 0, OFF = 0;
  let sky;            // cielo e nuvole (fermi, grandi come lo schermo)
  let wbg, wfg;       // strati del mondo: rami e foglie / solo ramo principale (0 = trasparente)
  let WW = 0, WX0 = 0; // larghezza e x di partenza degli strati del mondo
  const L = {};
  let catIndex = 0, cat = null, P = null, CX = 0; // gatto "attivo" per le funzioni sotto (vedi use())
  const CS = [];      // stato di ogni gatto: { cat, P, cx, blink, nextBlink }
  let camX = 0, camTarget = 0, camDrag = false, camForce = 0, camV = 0;
  let sleeping = true, time = 0;
  let keyTilt = 0;
  const motion = { active: false, sign: 0, lx: 0, ly: 9.81, sx: 0, sy: 0, init: false };
  const isIOSPerm = typeof DeviceMotionEvent !== 'undefined' &&
    typeof DeviceMotionEvent.requestPermission === 'function';

  // ---- Primitive di disegno ----
  function put(x, y, c) {
    x = Math.floor(x - OFF); y = Math.floor(y);
    if (x >= 0 && y >= 0 && x < BW && y < BH) buf[y * BW + x] = c;
  }
  function disc(cx, cy, r, c) {
    cx -= OFF;
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r), r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= BH) continue;
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= BW) continue;
        const dx = x + 0.5 - cx;
        if (dx * dx + dy * dy <= r2) buf[y * BW + x] = c;
      }
    }
  }
  function hash2(a, b) {
    let n = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  // Disco "di pelo": righe, chiazze, pancia, ombra e luce calcolate rispetto all'asse del corpo
  function fur(cx, cy, r, s, tx, ty, st, total, half) {
    cx -= OFF;
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r), r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= BH) continue;
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= BW) continue;
        const dx = x + 0.5 - cx;
        const proj = dx * tx + dy * ty;
        if (half && (proj > half || proj < -half)) continue; // solo la "fetta" di questo passo
        if (dx * dx + dy * dy > r2) continue;
        const lr = (dx * ty - dy * tx) / r; // -1 sinistra .. +1 destra
        const along = s + proj;
        const alr = Math.abs(lr);
        // bordi irregolari "a ciuffi", legati alla posizione lungo il corpo
        const jag = hash2(Math.floor(along * 0.7), lr > 0 ? 1 : 2) - 0.5;
        let c;
        if (st.belly && alr < st.bellyW + jag * 0.16) {
          c = lr > st.bellyW * 0.45 + jag * 0.12 ? st.bellyD : st.belly;
        } else {
          let pal = st;
          if (st.patches) {
            for (const p of st.patches) {
              const a = (along - p.t * total) / p.ra, b = (lr - p.l) / p.rl;
              const wob = (hash2(Math.floor(along / 2), Math.round(lr * 3)) - 0.5) * 0.6;
              if (a * a + b * b < 1 + wob) { pal = p.pal; break; }
            }
          }
          let striped = false;
          if (pal.period) {
            const a = along + lr * lr * pal.chev;
            const m = ((a % pal.period) + pal.period) % pal.period;
            striped = m < pal.sw;
          }
          if (lr > 0.45 + jag * 0.18) c = striped ? pal.sd : pal.d;
          else if (lr < -0.58 + jag * 0.18) c = striped ? pal.s : pal.h;
          else c = striped ? pal.s : pal.f;
          // texture del pelo: ciuffi più scuri legati al corpo (si muovono con lui)
          if (st.noise && hash2(Math.floor(along * 0.8) + 7, Math.round(lr * r * 0.8)) < st.noise)
            c = c === pal.h ? pal.f : c === pal.f ? pal.d : c;
        }
        buf[y * BW + x] = c;
      }
    }
  }
  // Percorre una polilinea a passi piccoli: fn(x, y, distanza, t 0..1, tangenteX, tangenteY)
  function walk(list, fn) {
    const lens = [];
    let total = 0;
    for (let i = 0; i < list.length - 1; i++) {
      const l = Math.hypot(list[i + 1].x - list[i].x, list[i + 1].y - list[i].y);
      lens.push(l); total += l;
    }
    total = total || 1;
    let s = 0, tx = 0, ty = 1;
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1], l = lens[i];
      if (l > 0.001) { tx = (b.x - a.x) / l; ty = (b.y - a.y) / l; }
      const steps = Math.max(1, Math.ceil(l / STAMP));
      for (let k = 0; k < steps; k++) {
        const u = k / steps;
        fn(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, s + l * u, (s + l * u) / total, tx, ty, total, i === 0 && k === 0);
      }
      s += l;
    }
    const e = list[list.length - 1];
    fn(e.x, e.y, s, 1, tx, ty, total, true);
  }
  // Contorno a fette (come fur ma tinta unita)
  function discSlice(cx, cy, r, c, tx, ty, half) {
    cx -= OFF;
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r), r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= BH) continue;
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= BW) continue;
        const dx = x + 0.5 - cx, proj = dx * tx + dy * ty;
        if (proj > half || proj < -half) continue;
        if (dx * dx + dy * dy <= r2) buf[y * BW + x] = c;
      }
    }
  }
  // Tubo: ogni passo dipinge solo una fetta perpendicolare (veloce); le estremità sono dischi interi (rotonde)
  function tube(list, rf, st, outline) {
    const half = STAMP / 2 + 0.75;
    walk(list, (x, y, s, t, tx, ty, total, end) => {
      if (end) disc(x, y, rf(t) + 1, outline);
      else discSlice(x, y, rf(t) + 1, outline, tx, ty, half);
    });
    // st può essere uno stile fisso o una funzione di t (per i "calzini")
    walk(list, (x, y, s, t, tx, ty, total, end) =>
      fur(x, y, rf(t), s, tx, ty, typeof st === 'function' ? st(t) : st, total, end ? 0 : half));
  }

  // ---- Testo ----
  function glyphs(str, x, y, fn) {
    let cx = x;
    for (const ch of str) {
      const g = FONT[ch] || FONT[' '];
      const top = g.length > 5 ? y - 1 : y; // lettere accentate: l'accento sta sopra la riga
      for (let r = 0; r < g.length; r++)
        for (let i = 0; i < g[r].length; i++) if (g[r][i] === '#') fn(cx + i, top + r);
      cx += g[0].length + 1;
    }
  }
  function textWidth(str) {
    let w = 0;
    for (const ch of str) w += (FONT[ch] || FONT[' '])[0].length + 1;
    return w - 1;
  }
  function drawText(str, x, y, c, outline) {
    if (outline !== undefined)
      glyphs(str, x, y, (px, py) => {
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) put(px + ox, py + oy, outline);
      });
    glyphs(str, x, y, (px, py) => put(px, py, c));
  }
  function drawTextCentered(str, y, c, outline) {
    drawText(str, Math.round(L.cx - textWidth(str) / 2), y, c, outline);
  }

  // ---- Sfondo: cielo, nuvole, ramo ----
  function by(x) { return L.branchY + Math.round(Math.sin(x * 0.06 + 0.8) * 1.1); }

  function cloud(x, y, s) {
    s *= 1.4;
    const parts = [[0, 0, 4], [5, -2, 5], [10, -1, 4], [14, 1, 3], [-4, 1, 3]];
    for (const [dx, dy, r] of parts) disc(x + dx * s, y + dy * s + 1, r * s, col('#dcecf2'));
    for (const [dx, dy, r] of parts) disc(x + dx * s, y + dy * s, r * s, col('#ffffff'));
  }
  // Foglia: base in (x0, y0), direzione ang (radianti), lunghezza len, mezza larghezza wid
  function leaf(x0, y0, ang, len, wid) {
    const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(len + wid + 2);
    const OUT = col('#1f3f22'), SH = col('#3d7438'), MID = col('#5b9a45'), LT = col('#7fba58'), VEIN = col('#a6d37a');
    const shape = (dx, dy, grow) => {
      const u = (dx * ca + dy * sa) / len, v = -dx * sa + dy * ca;
      if (u < -grow / len || u > 1 + grow / len) return null;
      const uu = Math.max(0, Math.min(1, u));
      const hw = wid * Math.pow(Math.sin(Math.PI * Math.pow(uu, 0.75)), 0.85) + grow;
      return Math.abs(v) <= hw ? { u, v, hw } : null;
    };
    for (let pass = 0; pass < 2; pass++) {
      for (let y = Math.floor(y0 - R); y <= y0 + R; y++) {
        for (let x = Math.floor(x0 - R); x <= x0 + R; x++) {
          const dx = x + 0.5 - x0, dy = y + 0.5 - y0;
          if (pass === 0) { if (shape(dx, dy, 0.9)) put(x, y, OUT); continue; }
          const q = shape(dx, dy, 0);
          if (!q) continue;
          let c = q.v < 0 ? MID : SH;
          if (q.v < 0 && q.v < -q.hw * 0.45 && q.u > 0.15 && q.u < 0.7) c = LT;
          if (Math.abs(q.v) < 0.5 && q.u > 0.08 && q.u < 0.85) c = VEIN;
          put(x, y, c);
        }
      }
    }
  }
  // Rametto: polilinea che si assottiglia da w0 a w1
  function twig(list, w0, w1) {
    const O = col('#2e1d14'), MID = col('#7d5335'), HI = col('#a8784c');
    walk(list, (x, y, s, t) => disc(x, y, w0 + (w1 - w0) * t + 1, O));
    walk(list, (x, y, s, t) => {
      const r = w0 + (w1 - w0) * t;
      disc(x, y, r, MID);
      if (r > 1.2) disc(x - r * 0.35, y - r * 0.35, r * 0.45, HI);
    });
  }
  function curve(x0, y0, x1, y1, bend, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push({ x: x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * bend, y: y0 + (y1 - y0) * t });
    }
    return pts;
  }
  // disegna su un buffer qualsiasi: target(buffer, larghezza, x del mondo in colonna 0)
  function target(b, bw, off) { buf = b; BW = bw; BH = H; OFF = off; }

  function buildBackground() {
    const keep = buf;
    // ---- cielo (fermo) ----
    sky = new Uint32Array(W * H);
    target(sky, W, 0);
    const skyC = SKY.map(col);
    for (let y = 0; y < H; y++) {
      const t = (y / (H - 1)) * (skyC.length - 1);
      const i = Math.min(Math.floor(t), skyC.length - 2), f = t - i;
      for (let x = 0; x < W; x++) {
        const th = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        buf[y * W + x] = f > th ? skyC[i + 1] : skyC[i];
      }
    }
    cloud(W * 0.14, H * 0.36, 1);
    cloud(W * 0.78, H * 0.27, 0.8);
    cloud(W * 0.72, H * 0.58, 1.1);
    cloud(W * 0.16, H * 0.74, 0.8);

    // ---- mondo: un ramo lungo, una schermata per gatto più un margine per lato ----
    const n = CATS.length;
    WX0 = -W; WW = (n + 2) * W;
    wbg = new Uint32Array(WW * H);
    wfg = new Uint32Array(WW * H);
    target(wbg, WW, WX0);

    const O = col('#2e1d14'), HI = col('#c3915d'), HI2 = col('#a6774b'), MID = col('#86593a'),
      DK = col('#683f27'), DK2 = col('#4f2f1d');
    const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 2246822519); n = Math.imul(n ^ (n >>> 13), 3266489917); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const DEG = Math.PI / 180;
    // le decorazioni stanno lontano dalle zampe: nella schermata k usiamo solo [0, 0.3] e [0.7, 1]
    const at = (k, f) => Math.round(k * W + f * W);

    // rametto che sale (dir 1 = verso destra, -1 = verso sinistra), con un ramoscello e foglie
    const upTwigs = [];
    const upTwig = (x, dir) => {
      const ty = by(x) - 2;
      const main = curve(x, ty, x + 12 * dir, ty - 24, -4 * dir, 12);
      twig(main, 2.4, 0.9);
      const mid = main[6];
      const side = curve(mid.x, mid.y, mid.x + 13 * dir, mid.y - 7, -2 * dir, 6);
      twig(side, 1.4, 0.6);
      upTwigs.push({ main, side, dir });
    };
    // rametto che pende
    const hangs = [];
    const hangTwig = (x, dir) => {
      const ly = by(x) + 3;
      const hang = curve(x, ly, x - 9 * dir, ly + 15, 3 * dir, 8);
      twig(hang, 1.6, 0.7);
      hangs.push({ hang, dir });
    };
    // ogni schermata ha un rametto che sale e uno che pende, su lati alterni
    for (let k = 0; k < n; k++) {
      const j = (hash(k * 7 + 3) - 0.5) * 0.06;
      if (k % 2 === 0) { upTwig(at(k, 0.8 + j), 1); hangTwig(at(k, 0.12 - j), 1); }
      else { upTwig(at(k, 0.22 + j), -1); hangTwig(at(k, 0.9 - j), -1); }
    }
    upTwig(at(-1, 0.5), -1); upTwig(at(n, 0.45), 1);
    hangTwig(at(-1, 0.85), 1); hangTwig(at(n, 0.2), -1);

    const thick = (x) => Math.round(9 - 2.5 * ((x - WX0) / WW));
    const mainBranch = () => {
      // ramo principale: più spesso a sinistra (verso il tronco)
      for (let x = WX0; x < WX0 + WW; x++) {
        const top = by(x) - 4, th = thick(x);
        for (let j = 0; j <= th; j++) {
          const t = j / th;
          const c = j === 0 || j === th ? O : t < 0.22 ? HI : t < 0.42 ? HI2 : t < 0.72 ? MID : t < 0.88 ? DK : DK2;
          put(x, top + j, c);
        }
      }
      // venature: tratti orizzontali di lunghezza variabile
      for (let k = 0; k < WW / 3; k++) {
        const x0 = WX0 + Math.floor(hash(k * 7 + 1) * WW), len = 2 + Math.floor(hash(k * 7 + 2) * 8);
        const rel = 0.3 + hash(k * 7 + 3) * 0.55;
        const c = hash(k * 7 + 4) < 0.6 ? DK : DK2;
        for (let x = x0; x < x0 + len; x++) put(x, by(x) - 4 + Math.round(rel * thick(x)), c);
      }
      // riflessi chiari sulla parte alta
      for (let k = 0; k < WW / 6; k++) {
        const x0 = WX0 + Math.floor(hash(k * 5 + 99) * WW), len = 1 + Math.floor(hash(k * 5 + 98) * 4);
        for (let x = x0; x < x0 + len; x++) put(x, by(x) - 3 + (hash(k) < 0.5 ? 0 : 1), HI);
      }
      // nodi
      for (let k = -1; k <= n; k++) for (const f of [0.27, 0.93]) {
        const kx = at(k, f), ky = by(kx) - 4 + Math.round(thick(kx) * 0.55);
        for (const [dx, dy] of [[-2, 0], [-1, -1], [0, -1], [1, -1], [2, 0], [1, 1], [0, 1], [-1, 1]]) put(kx + dx, ky + dy, DK2);
        put(kx - 1, ky, MID); put(kx, ky, DK); put(kx + 1, ky, HI2);
      }
      // moncherini di rametti spezzati
      for (const sx of [at(0, 0.2), at(1, 0.78), at(2, 0.25)]) {
        disc(sx + 0.5, by(sx) - 5, 2, O); disc(sx + 0.5, by(sx) - 5, 1.1, HI2); put(sx, by(sx) - 6, HI);
      }
    };
    mainBranch();
    // copia del ramo su uno strato a parte: va disegnato davanti alle braccia
    target(wfg, WW, WX0); mainBranch(); target(wbg, WW, WX0);

    // foglie (specchiate per i rametti che vanno a sinistra)
    for (const { main, side, dir } of upTwigs) {
      const A = (deg) => (dir > 0 ? deg * DEG : Math.PI - deg * DEG);
      const tip = main[main.length - 1];
      leaf(tip.x, tip.y, A(-70), 10, 3.2);
      leaf(tip.x, tip.y + 1, A(-20), 8, 2.8);
      leaf(main[9].x, main[9].y, A(-140), 8, 2.8);
      leaf(main[4].x, main[4].y, A(-15), 7, 2.5);
      leaf(main[3].x, main[3].y, A(-160), 6, 2.2);
      const stip = side[side.length - 1];
      leaf(stip.x, stip.y, A(-10), 8, 2.8);
      leaf(stip.x, stip.y, A(-60), 6, 2.2);
      leaf(side[3].x, side[3].y, A(40), 6, 2.2);
    }
    for (const { hang, dir } of hangs) {
      const A = (deg) => (dir > 0 ? deg * DEG : Math.PI - deg * DEG);
      const htip = hang[hang.length - 1];
      leaf(htip.x, htip.y, A(110), 9, 3);
      leaf(hang[5].x, hang[5].y, A(30), 7, 2.6);
      leaf(hang[3].x, hang[3].y, A(160), 7, 2.5);
      leaf(hang[1].x, hang[1].y, A(70), 6, 2.2);
    }
    // foglie appoggiate sul ramo
    for (const [k, f, dir] of [[0, 0.71, 1], [1, 0.27, -1], [2, 0.75, 1]]) {
      const x = at(k, f);
      leaf(x, by(x) - 4, dir > 0 ? -150 * DEG : -30 * DEG, 7, 2.5);
    }
    // righe occupate dagli strati (per copiarli più in fretta)
    const rows = (layer) => {
      let lo = H, hi = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < WW; x++) if (layer[y * WW + x]) { lo = Math.min(lo, y); hi = y; break; }
      return [lo, hi];
    };
    wbg.rows = rows(wbg); wfg.rows = rows(wfg);
    buildHills();
    target(keep, W, 0);
  }
  // copia uno strato largo lw sullo schermo; x0 = colonna dello strato che va in colonna 0
  function blitL(layer, lw, x0) {
    const [lo, hi] = layer.rows;
    for (let y = Math.max(0, lo); y <= hi; y++) {
      const row = y * lw, srow = y * W;
      for (let x = 0; x < W; x++) {
        const bx = x0 + x;
        if (bx < 0 || bx >= lw) continue;
        const v = layer[row + bx];
        if (v) buf[srow + x] = v;
      }
    }
  }
  function blit(layer) { blitL(layer, WW, Math.round(camX) - WX0); }
  function layerRows(layer, lw) {
    let lo = H, hi = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < lw; x++) if (layer[y * lw + x]) { lo = Math.min(lo, y); hi = y; break; }
    return [lo, hi];
  }
  // ---- colline lontane: due piani che scorrono più lenti del ramo (parallasse) ----
  const HILLS = [
    { k: 0.12, top: 0.68, amp: 7, f: [0.045, 0.11], c: '#d3e3dc', e: '#e2ece4' },
    { k: 0.28, top: 0.79, amp: 6, f: [0.06, 0.15], c: '#bdd6c2', e: '#cfe2d2' },
  ];
  let hills = [];
  function buildHills() {
    hills = HILLS.map((h, n) => {
      const lw = W + Math.ceil((CATS.length + 1) * W * h.k) + 4;
      const layer = new Uint32Array(lw * H), c = col(h.c), e = col(h.e);
      for (let x = 0; x < lw; x++) {
        const y0 = Math.round(H * h.top + Math.sin(x * h.f[0] + n * 2) * h.amp + Math.sin(x * h.f[1] + n) * h.amp * 0.4);
        for (let y = Math.max(0, y0); y < H; y++) layer[y * lw + x] = y === y0 || (y === y0 + 1 && (x & 1)) ? e : c;
      }
      layer.rows = layerRows(layer, lw);
      return { layer, lw, k: h.k, x0: Math.ceil(W * h.k) + 2 };
    });
  }

  // ---- Gatto ----
  function prepCat(d) {
    const C = {};
    for (const k in d.colors) C[k] = col(d.colors[k]);
    const stripes = (sd) => sd ? { period: sd.period, sw: sd.width, chev: sd.chev } : { period: 0, sw: 0, chev: 0 };
    // stile per zampe e coda: niente pancia né chiazze
    const limb = Object.assign({ f: C.f, s: C.s, d: C.d, sd: C.sd, h: C.h, noise: d.noise || 0 }, stripes(d.stripes));
    // stile del corpo
    const st = Object.assign({}, limb, {
      belly: d.colors.belly ? C.belly : 0, bellyD: d.colors.bellyD ? C.bellyD : 0, bellyW: d.bellyW || 0.4,
      patches: (d.patches || []).map((p) => ({
        t: p.t, l: p.l, ra: p.ra, rl: p.rl,
        pal: Object.assign(
          { f: col(p.colors.f), s: col(p.colors.s), d: col(p.colors.d), sd: col(p.colors.sd), h: col(p.colors.h) },
          stripes(p.stripes === undefined ? d.stripes : p.stripes)),
      })),
    });
    const paw = { f: C.paw, s: C.paw, d: C.pawD, sd: C.pawD, h: C.paw, period: 0, sw: 0, chev: 0, noise: 0 };
    const R = d.bodyR;
    const rAt = (t) => {
      const x = Math.max(0, Math.min(1, t)) * (R.length - 1);
      const i = Math.min(R.length - 2, Math.floor(x)), f = x - i;
      return R[i] * (1 - f) + R[i + 1] * f;
    };
    // pantaloni (gambe e parte bassa del busto) e scarpe, se definiti
    const pants = d.pants ? { f: col(d.pants.f), s: col(d.pants.f), d: col(d.pants.d), sd: col(d.pants.d), h: col(d.pants.h),
      period: 0, sw: 0, chev: 0, noise: 0 } : null;
    const legSt = pants || limb;
    const foot = d.shoe ? { f: col(d.shoe.f), d: col(d.shoe.d) } : { f: C.paw, d: C.pawD };
    const bodySt = pants && d.waist ? (t) => (t > d.waist ? pants : st) : st;
    return Object.assign({}, d, { c: C, pal: C, st, limb, paw, rAt, legSt, foot, bodySt });
  }

  // rende "attivo" il gatto i per le funzioni di fisica e disegno
  function use(i) { const c = CS[i]; cat = c.cat; P = c.P; CX = c.cx; }

  function buildCat(i) {
    const d = CATS[i];
    cat = prepCat(d);
    const pts = [], cons = [], bends = []; // cons: lunghezze (rigide) · bends: morbidezza (una volta per passo)
    const add = (x, y, pinned, reach, rad) => {
      pts.push({ x, y, ox: x, oy: y, w: pinned ? 0 : 1, pin: !!pinned, reach: reach || 0, rad: rad || 0 });
      return pts.length - 1;
    };
    const cx = i * W + Math.floor(W / 2), neckY = L.headTop + 9, chestY = L.headTop + 19; // centro del gatto nel mondo
    // 'fill': la coda deve finire sopra la frase in basso
    let len = d.length === 'fill' ? (L.phraseY - 7 - d.tailLen * 0.9) - chestY : d.length;
    len = Math.max(15, len);
    const n = Math.round(len / SEG);

    // corpo: collo e petto fissi (sotto la testa), il resto libero
    const body = [add(cx, neckY, true), add(cx, chestY, true)];
    for (let i = 1; i <= n; i++) body.push(add(cx, chestY + i * SEG, false, i * SEG, cat.rAt(i / n)));
    cons.push([body[0], body[1], chestY - neckY, 1]);
    for (let i = 1; i < body.length - 1; i++) cons.push([body[i], body[i + 1], SEG, 1]);
    for (let i = 0; i < body.length - 2; i++)
      bends.push([body[i], body[i + 2], i === 0 ? chestY - neckY + SEG : 2 * SEG, d.bend]);
    const endY = chestY + n * SEG;
    len = n * SEG;

    // zampe posteriori
    // la zampa parte dal fianco, dentro al corpo: aggiungiamo la parte nascosta
    const legTot = d.legLen + cat.rAt(1) * 0.8;
    const legN = Math.max(3, Math.round(legTot / 2.5) + 1), legSeg = legTot / (legN - 1);
    const mkLeg = (side) => {
      const x0 = cx + side * 4;
      const idx = [add(x0, endY - SEG, true)];
      for (let i = 1; i < legN; i++) idx.push(add(x0, endY - SEG + i * legSeg, false, len + i * legSeg, d.legR * 1.3 + 1));
      for (let i = 0; i < legN - 1; i++) cons.push([idx[i], idx[i + 1], legSeg, 1]);
      for (let i = 0; i < legN - 2; i++) bends.push([idx[i], idx[i + 2], 2 * legSeg, 0.35]);
      return idx;
    };
    const legL = mkLeg(-1), legR = mkLeg(1);

    // coda
    const tailN = Math.max(3, Math.round(d.tailLen / SEG) + 1);
    const tail = [add(cx, endY, true)];
    for (let i = 1; i < tailN; i++) tail.push(add(cx + i * 0.4, endY + i * SEG, false, len + i * SEG, d.tailR[0]));
    if (d.noTail) for (const t of tail) pts[t].hidden = true;
    for (let i = 0; i < tailN - 1; i++) cons.push([tail[i], tail[i + 1], SEG, 1]);
    for (let i = 0; i < tailN - 2; i++) bends.push([tail[i], tail[i + 2], 2 * SEG, 0.04]);

    P = { pts, cons, bends, body, legL, legR, tail, grab: -1, tx: 0, ty: 0, chestY, legSeg };
    CS[i] = { cat, P, cx, blink: 0, nextBlink: 1 + Math.random() * 4 };
  }

  // Aggiorna i punti agganciati al corpo (radici di zampe e coda)
  function setPin(i, x, y) { const p = P.pts[i]; p.x = p.ox = x; p.y = p.oy = y; }
  function attach() {
    const pts = P.pts, b = P.body, n = b.length;
    const e = pts[b[n - 1]], h = pts[b[n - 2]], a = pts[b[n - 3]];
    let tx = e.x - a.x, ty = e.y - a.y;
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const nx = -ty, ny = tx, off = cat.rAt(0.97) * 0.55;
    setPin(P.legL[0], h.x + nx * off, h.y + ny * off);
    setPin(P.legR[0], h.x - nx * off, h.y - ny * off);
    setPin(P.tail[0], e.x, e.y);
  }

  function gravity() {
    let gx = keyTilt, gy = 9.81;
    if (motion.active) {
      // se il telefono è sdraiato la gravità "sul piano" sparisce: aggiungiamo un minimo verso il basso
      const m = Math.hypot(motion.lx, motion.ly);
      const base = 9.81 * Math.max(0, 1 - m / 9.81) * 0.9;
      gx = motion.lx + motion.sx * SHAKE + keyTilt;
      gy = motion.ly + base + motion.sy * SHAKE;
      const mag = Math.hypot(gx, gy), max = 9.81 * 4;
      if (mag > max) { gx *= max / mag; gy *= max / mag; }
    }
    return [gx * GPX + camForce, gy * GPX];
  }

  function solve(c) {
    const a = P.pts[c[0]], b = P.pts[c[1]], ws = a.w + b.w;
    if (ws === 0) return;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
    const k = ((d - c[2]) / d) * c[3] / ws;
    a.x += dx * k * a.w; a.y += dy * k * a.w;
    b.x -= dx * k * b.w; b.y -= dy * k * b.w;
  }

  function step(dt) {
    const [gx, gy] = gravity();
    const pts = P.pts, d2 = dt * dt;
    for (const p of pts) {
      if (p.w === 0) continue;
      const vx = (p.x - p.ox) * DAMP, vy = (p.y - p.oy) * DAMP;
      p.ox = p.x; p.oy = p.y;
      p.x += vx + gx * d2; p.y += vy + gy * d2;
    }
    // la coda si muove un po' da sola
    const tip = pts[P.tail[P.tail.length - 1]];
    if (tip.w) tip.x += Math.sin(time * 2.3) * 42 * d2;
    // punto trascinato col dito
    if (P.grab >= 0) {
      const g = pts[P.grab];
      g.ox = g.x; g.oy = g.y;
      g.x += (P.tx - g.x) * 0.5; g.y += (P.ty - g.y) * 0.5;
    }
    const minY = L.branchY + 5;
    attach();
    for (const c of P.bends) solve(c);
    for (let k = 0; k < ITER; k++) {
      attach();
      for (const c of P.cons) solve(c);
      for (const p of pts) {
        if (p.pin) continue;
        // nessun limite ai lati né in fondo: se serve, il gatto esce dallo schermo
        if (p.y < minY) p.y = minY;
      }
    }
    // mentre lo trascini: nessun segmento può allungarsi troppo (il gatto si piega, non si stira)
    if (P.grab >= 0) {
      noStretch(P.body, 1, SEG);
      attach();
      noStretch(P.legL, 0, P.legSeg);
      noStretch(P.legR, 0, P.legSeg);
      noStretch(P.tail, 0, SEG);
    }
  }
  function noStretch(idx, from, rest) {
    const pts = P.pts;
    for (let i = from + 1; i < idx.length; i++) {
      const a = pts[idx[i - 1]], b = pts[idx[i]];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const max = rest * 1.08;
      if (d > max) {
        const k = max / d, nx = a.x + dx * k, ny = a.y + dy * k;
        b.ox += (nx - b.x) * 0.5; b.oy += (ny - b.y) * 0.5; // niente "spinta" in più
        b.x = nx; b.y = ny;
      }
    }
  }

  function kick(vx, vy) {
    for (const p of P.pts) {
      if (p.w === 0) continue;
      const f = Math.min(1, (p.y - P.chestY) / 85); // più forte in basso
      p.ox -= vx * f * STEP; p.oy -= vy * f * STEP;
    }
  }

  // ---- Rendering ----
  function drawHead(x0, y0, closed) {
    const spr = HEADS[headKey(closed)];
    for (let r = 0; r < spr.length; r++) {
      const row = spr[r];
      for (let i = 0; i < row.length; i++) {
        const k = row[i];
        if (k !== '.') put(x0 + i, y0 + r, cat.pal[k]);
      }
    }
  }

  // dietro al ramo: coda, zampe posteriori, corpo, braccia
  function renderBack() {
    const pts = P.pts, c = cat, O = c.c.o;
    const map = (idx) => idx.map((i) => pts[i]);
    if (!c.noTail) tube(map(P.tail), (t) => c.tailR[0] + (c.tailR[1] - c.tailR[0]) * t, c.limb, O);
    // zampe posteriori: coscia più grossa, poi si assottigliano; "calzino" in fondo
    const legStyle = (t) => (t > c.legSock ? c.paw : c.legSt);
    for (const leg of [P.legL, P.legR]) {
      const ll = map(leg);
      tube(ll, (t) => c.legR * (1.2 - 0.3 * t), legStyle, O);
      const f = ll[ll.length - 1];
      disc(f.x, f.y + 0.5, c.legR + 1.7, O);
      disc(f.x, f.y + 0.5, c.legR + 0.7, c.foot.f);
      disc(f.x + 1, f.y + 1, c.legR * 0.5, c.foot.d);
    }
    tube(map(P.body.slice(1)), c.rAt, c.bodySt, O);
    // stampa sulla maglietta, nel punto del busto indicato (segue il corpo)
    if (c.shirtIcon) {
      const ic = c.shirtIcon, list = map(P.body.slice(1));
      let total = 0;
      for (let i = 0; i < list.length - 1; i++) total += Math.hypot(list[i + 1].x - list[i].x, list[i + 1].y - list[i].y);
      let want = ic.t * total, i = 0;
      for (; i < list.length - 2; i++) {
        const l = Math.hypot(list[i + 1].x - list[i].x, list[i + 1].y - list[i].y);
        if (want <= l) break;
        want -= l;
      }
      const l = Math.hypot(list[i + 1].x - list[i].x, list[i + 1].y - list[i].y) || 1, f = Math.min(1, want / l);
      const w0 = ic.rows[0].length, h0 = ic.rows.length;
      const cx = Math.round(list[i].x + (list[i + 1].x - list[i].x) * f - w0 / 2) + w0 / 2;
      const cy = Math.round(list[i].y + (list[i + 1].y - list[i].y) * f - h0 / 2) + h0 / 2;
      // direzione del busto (media dei segmenti vicini, per non scattare): la stampa ruota con lui
      const a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 2)];
      let tx = b.x - a.x, ty = b.y - a.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const w = ic.rows[0].length, h = ic.rows.length, R = Math.ceil(Math.hypot(w, h) / 2) + 1;
      ic.cols = ic.cols || Object.fromEntries(Object.entries(ic.pal).map(([k, v]) => [k, col(v)]));
      for (let y = Math.floor(cy - R); y <= cy + R; y++)
        for (let x = Math.floor(cx - R); x <= cx + R; x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
          const u = Math.floor(dx * ty - dy * tx + w / 2), v = Math.floor(dx * tx + dy * ty + h / 2);
          if (u < 0 || v < 0 || u >= w || v >= h) continue;
          const k = ic.rows[v][u];
          if (k !== '.') put(x, y, ic.cols[k]);
        }
      // i dettagli da un pixel (occhi, naso) li ristampiamo nella posizione ruotata: così non spariscono
      for (let r = 0; r < h; r++)
        for (let k = 0; k < w; k++) {
          const ch = ic.rows[r][k];
          if (!ic.keep.includes(ch)) continue;
          const ox = k + 0.5 - w / 2, oy = r + 0.5 - h / 2;
          put(Math.floor(cx + ox * ty + oy * tx), Math.floor(cy - ox * tx + oy * ty), ic.cols[ch]);
        }
    }
    // braccia (statiche, dal ramo alle spalle), polso sottile e spalla più larga
    const armStyle = (t) => (t < c.armSock ? c.paw : c.limb);
    for (const s of [-1, 1]) {
      const px = CX + s * c.pawX;
      tube([{ x: px, y: by(px) - 2 }, { x: CX + s * c.shoulderX, y: L.headTop + 19 }],
        (t) => c.armR * (0.85 + 0.4 * t), armStyle, O);
    }
  }
  // davanti al ramo: testa, zampe aggrappate, "Z" del sonno
  function renderFront(st) {
    const pts = P.pts, c = cat, O = c.c.o;
    const p5 = pts[P.body[Math.min(6, P.body.length - 1)]];
    const off = Math.max(-2, Math.min(2, Math.round((p5.x - CX) / 4)));
    drawHead(CX - 13 + off, L.headTop, sleeping || st.blink > 0 || P.grab >= 0);
    for (const s of [-1, 1]) {
      const px = CX + s * c.pawX, py = by(px) - 3;
      disc(px, py, c.armR + 1.6, O);
      disc(px, py, c.armR + 0.7, c.c.paw);
      // dita: piccole tacche sul bordo inferiore della zampa
      const bx = Math.floor(px), byy = Math.floor(py + c.armR + 0.7);
      put(bx - 1, byy, O); put(bx + 1, byy, O);
    }
    if (sleeping) for (let k = 0; k < 2; k++) {
      const ph = (time * 0.45 + k * 0.5 + st.cx * 0.013) % 1;
      drawText('Z', CX + 23 + Math.round(ph * 7), Math.round(L.headTop + 2 - ph * 22), col('#ffffff'), O);
    }
  }
  // ---- Farfalla: ogni tanto attraversa la scena, i gatti la seguono con gli occhi ----
  const BF = {
    a: ['.oo.oo.', 'oYybyYo', 'oyybyyo', '.oybyo.', '..o.o..'],
    b: ['..o.o..', '..YbY..', '..yby..', '...b...', '.......'],
    pal: { o: '#3a2418', y: '#f2a33a', Y: '#ffd27a', b: '#3a2418' },
  };
  const bf = { active: false, x: 0, y0: 0, t: 0, dir: 1, next: 6 };
  function updateButterfly(dt) {
    if (sleeping) return;
    if (!bf.active) {
      bf.next -= dt;
      if (bf.next > 0) return;
      bf.active = true; bf.t = 0;
      bf.dir = Math.random() < 0.5 ? 1 : -1;
      bf.x = bf.dir > 0 ? camX - 8 : camX + W + 8;
      bf.y0 = L.branchY + 25 + Math.random() * (H * 0.6 - L.branchY - 25);
      return;
    }
    bf.t += dt;
    bf.x += bf.dir * 20 * dt;
    if (bf.x < camX - 20 || bf.x > camX + W + 20 || bf.t > 25) { bf.active = false; bf.next = 15 + Math.random() * 20; }
  }
  function drawButterfly() {
    if (!bf.active) return;
    const spr = Math.floor(bf.t * 9) % 2 ? BF.b : BF.a;
    const y = bf.y0 + Math.sin(bf.t * 1.7) * 10 + Math.sin(bf.t * 5.3) * 2;
    for (let r = 0; r < spr.length; r++)
      for (let i = 0; i < spr[r].length; i++) {
        const k = spr[r][i];
        if (k !== '.') put(bf.x - 3 + i, y - 2 + r, col(BF.pal[k]));
      }
  }
  // testa da usare: base del gatto, eventualmente con lo sguardo verso la farfalla
  function headKey(closed) {
    const base = cat.head || 'normal';
    if (closed) return HEADS[base + '_closed'] ? base + '_closed' : 'closed';
    if (!bf.active) return base;
    const dx = bf.x - CX, k = base + (dx < -10 ? '_L' : dx > 10 ? '_R' : '');
    return HEADS[k] ? k : base;
  }

  // il gatto i è (almeno in parte) nell'inquadratura?
  function visible(i) {
    let lo = 1e9, hi = -1e9;
    for (const p of CS[i].P.pts) { if (p.x < lo) lo = p.x; if (p.x > hi) hi = p.x; }
    lo = Math.min(lo, CS[i].cx - 30) - 25; hi = Math.max(hi, CS[i].cx + 30) + 25;
    return hi >= camX && lo <= camX + W;
  }

  function render() {
    target(img.buf32, W, 0);
    buf.set(sky);
    for (const h of hills) blitL(h.layer, h.lw, h.x0 + Math.round(camX * h.k));
    blit(wbg);
    const vis = CS.map((_, i) => visible(i));
    OFF = Math.round(camX); // da qui si disegna in coordinate del mondo
    CS.forEach((st, i) => { if (vis[i]) { use(i); renderBack(); } });
    OFF = 0; blit(wfg); // il ramo passa davanti alle braccia
    OFF = Math.round(camX);
    CS.forEach((st, i) => { if (vis[i]) { use(i); renderFront(st); } });
    drawButterfly();
    OFF = 0;

    // testi (fissi sullo schermo)
    const dark = col('#3d2a2a'), cream = col('#fff6e6');
    drawTextCentered('HANG IN THERE', L.textY, dark, cream);
    // la frase compare solo da svegli; mentre dormono, al suo posto lampeggia "SVEGLIA ..."
    const lines = sleeping ? [] : wrap(phraseFor(catIndex)).slice(0, 2);
    // se la frase ha meno righe dello spazio riservato, la centriamo nello spazio
    lines.forEach((ln, k) => drawTextCentered(ln, L.phraseY + k * 8 + (L.phraseLines - lines.length) * 4, col('#7a5a48'), cream));
    if (sleeping) {
      if (time % 1.2 < 0.8) drawTextCentered('SVEGLIA ' + CATS[catIndex].name, L.phraseY + (L.phraseLines - 1) * 4, dark, cream);
      drawText(String(VERSION), W - 6, L.dotsY - 2, col('#b9a48a'));
    }
    // pallini
    for (let i = 0; i < CATS.length; i++) {
      const x = dotX(i);
      const cc = i === catIndex ? dark : col('#b9a48a');
      for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) put(x + xx, L.dotsY + yy, cc);
    }
    ctx.putImageData(img, 0, 0);
  }
  function dotX(i) { return Math.round(L.cx + (i - (CATS.length - 1) / 2) * 9); }

  // ---- Ciclo principale ----
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; acc += dt; time += dt;
    updateCamera(dt);
    updateButterfly(dt);
    while (acc >= STEP) {
      for (let i = 0; i < CS.length; i++) { use(i); step(STEP); }
      acc -= STEP;
    }
    for (const st of CS) {
      if (st.blink > 0) st.blink -= dt;
      st.nextBlink -= dt;
      if (st.nextBlink <= 0) { st.blink = 0.14; st.nextBlink = 2 + Math.random() * 4; }
    }
    render();
    requestAnimationFrame(frame);
  }

  // ---- Camera ----
  function updateCamera(dt) {
    const prev = camX;
    if (!camDrag) {
      camX += (camTarget - camX) * (1 - Math.exp(-dt * 7)); // si posa morbida sul gatto scelto
      if (Math.abs(camTarget - camX) < 0.05) camX = camTarget;
    }
    // quando la camera accelera, i gatti oscillano un pochino (come un soffio d'aria)
    const v = dt > 0 ? (camX - prev) / dt : 0;
    const a = dt > 0 ? (v - camV) / dt : 0;
    camV = v;
    camForce += (Math.max(-600, Math.min(600, -a * 0.1)) - camForce) * 0.3;
  }
  function goTo(i) {
    i = Math.max(0, Math.min(CATS.length - 1, i));
    if (i !== catIndex) { catIndex = i; pickPhrase(i); if (!sleeping) SFX.say(CATS[i], 0.6); }
    camTarget = i * W;
  }

  // ---- Layout ----
  function resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const ew = Math.min(vw, vh * 0.6); // su desktop resta in formato verticale
    SCALE = Math.max(2, Math.round(ew / 130));
    W = Math.ceil(ew / SCALE); H = Math.ceil(vh / SCALE);
    canvas.width = W; canvas.height = H;
    canvas.style.width = W * SCALE + 'px'; canvas.style.height = H * SCALE + 'px';
    img = ctx.createImageData(W, H);
    buf = new Uint32Array(img.data.buffer);
    const cs = getComputedStyle(safeEl);
    const st = Math.ceil((parseFloat(cs.paddingTop) || 0) / SCALE);
    const sb = Math.ceil((parseFloat(cs.paddingBottom) || 0) / SCALE);
    L.cx = Math.floor(W / 2);
    // in alto il titolo, sotto il ramo; in basso frase (1-2 righe) e pallini
    L.branchY = st + Math.max(26, Math.round(H * 0.14));
    L.textY = Math.round((st + L.branchY - 4) / 2 - 2.5); // centrata tra bordo alto e ramo (testo alto 5)
    L.headTop = L.branchY + 5;
    L.dotsY = H - sb - 6;
    const lines = maxPhraseLines();
    L.phraseLines = lines;
    L.phraseY = L.dotsY - 6 - lines * 8;
    img.buf32 = buf;
    buildBackground();
    for (let i = 0; i < CATS.length; i++) buildCat(i);
    camX = camTarget = catIndex * W;
  }

  // ---- Frasi ----
  const PICKED = CATS.map(() => '');
  // nuova frase a caso per il gatto i, diversa dall'ultima mostrata (se ne ha più di una)
  // ultime frasi mostrate (da qualunque personaggio): scorrendo non si ripetono
  const RECENT = [];
  function pickPhrase(i) {
    const list = (CATS[i].phrases || []).concat(typeof COMMON_PHRASES !== 'undefined' ? COMMON_PHRASES : []);
    if (!list.length) { PICKED[i] = ''; return; }
    let pool = list.filter((q) => !RECENT.includes(q));
    if (!pool.length) pool = list.filter((q) => q !== RECENT[RECENT.length - 1]);
    if (!pool.length) pool = list;
    const p = pool[Math.floor(Math.random() * pool.length)];
    PICKED[i] = p;
    RECENT.push(p);
    if (RECENT.length > 5) RECENT.shift();
  }
  function phraseFor(i) {
    const now = new Date();
    for (const d of (typeof SPECIAL_DAYS !== 'undefined' ? SPECIAL_DAYS : []))
      if (now.getMonth() + 1 === d.month && now.getDate() === d.day) return d.text;
    return PICKED[i];
  }
  // spezza la frase in righe che stanno nello schermo
  function wrap(str) {
    const max = W - 6, out = [];
    let line = '';
    for (const w of str.split(' ')) {
      const t = line ? line + ' ' + w : w;
      if (textWidth(t) <= max || !line) line = t;
      else { out.push(line); line = w; }
    }
    if (line) out.push(line);
    return out;
  }
  function maxPhraseLines() {
    let n = 0;
    const all = CATS.flatMap((c) => c.phrases || []).concat(typeof COMMON_PHRASES !== 'undefined' ? COMMON_PHRASES : []).concat((typeof SPECIAL_DAYS !== 'undefined' ? SPECIAL_DAYS : []).map((d) => d.text));
    for (const p of all) n = Math.max(n, Math.min(2, wrap(p).length));
    return n;
  }

  // ---- Sensori ----
  let lastAcc = null;
  function onMotion(e) {
    const a = e.accelerationIncludingGravity;
    motionEvents++;
    lastAcc = a;
    if (!a || a.x == null) return;
    let x = -a.x, y = a.y;
    // iOS e Android hanno segni opposti: lo deduciamo assumendo il telefono tenuto dritto
    if (!motion.sign && Math.abs(y) > 5) motion.sign = y > 0 ? 1 : -1;
    const s = motion.sign || (isIOSPerm ? -1 : 1);
    x *= s; y *= s;
    if (!motion.init) { motion.lx = x; motion.ly = y; motion.init = true; }
    motion.lx += (x - motion.lx) * 0.12;
    motion.ly += (y - motion.ly) * 0.12;
    motion.sx = x - motion.lx;
    motion.sy = y - motion.ly;
    motion.active = true;
  }
  let listening = false, motionState = 'idle', motionErr = '', motionEvents = 0; // stato: idle | asking | granted | denied
  function listenMotion() {
    if (listening) return;
    listening = true;
    window.addEventListener('devicemotion', onMotion);
  }
  // iOS accetta la richiesta solo da touchend/click: la chiamiamo da lì, e riproviamo finché non è concessa
  function askMotion() {
    if (motionState === 'granted' || motionState === 'asking' || motionState === 'denied') return;
    if (!isIOSPerm) { motionState = 'granted'; listenMotion(); return; }
    motionState = 'asking';
    try {
      DeviceMotionEvent.requestPermission()
        .then((r) => {
          motionState = r === 'granted' ? 'granted' : 'denied';
          if (r === 'granted') listenMotion();
        })
        .catch((err) => { motionState = 'idle'; motionErr = String(err && err.message || err); });
    } catch (err) { motionState = 'idle'; motionErr = String(err && err.message || err); }
  }

  function wake() {
    if (!sleeping) return;
    sleeping = false;
    SFX.say(CATS[catIndex]);
    for (let i = 0; i < CS.length; i++) { use(i); kick((Math.random() < 0.5 ? -1 : 1) * 150, -40); }
  }

  // ---- Input ----
  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / SCALE, y: (e.clientY - r.top) / SCALE };
  }
  let ptr = null, grabCat = -1;
  window.addEventListener('pointerdown', (e) => {
    SFX.unlock();
    const p = toLogical(e);
    ptr = { x0: p.x, y0: p.y, x: p.x, y: p.y, handled: false, cam0: camX };
    if (Math.abs(p.y - L.dotsY) < 5) {
      for (let i = 0; i < CATS.length; i++) {
        if (Math.abs(p.x - dotX(i)) < 4) { goTo(i); ptr.handled = true; return; }
      }
    }
    // afferra il punto più vicino, di qualunque gatto (coordinate del mondo)
    const wx = p.x + camX;
    let best = -1, bc = -1, bd = 16 * 16;
    CS.forEach((st, ci) => st.P.pts.forEach((q, i) => {
      if (q.pin || q.hidden) return;
      const dx = q.x - wx, dy = q.y - p.y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; bc = ci; }
    }));
    if (best >= 0) {
      grabCat = bc; use(bc);
      P.grab = best; P.pts[best].w = 0; setTarget({ x: wx, y: p.y });
      if (!sleeping) SFX.grab(CATS[bc]);
    } else camDrag = true; // altrimenti si trascina la camera
  });
  function setTarget(p) {
    const q = P.pts[P.grab];
    let dx = p.x - CX, dy = p.y - P.chestY;
    const d = Math.hypot(dx, dy), max = q.reach + 2;
    if (d > max) { dx *= max / d; dy *= max / d; }
    P.tx = CX + dx; P.ty = P.chestY + dy;
  }
  window.addEventListener('pointermove', (e) => {
    if (!ptr) return;
    const p = toLogical(e);
    ptr.x = p.x; ptr.y = p.y;
    if (grabCat >= 0) { use(grabCat); setTarget({ x: p.x + camX, y: p.y }); }
    else if (camDrag) {
      // la camera segue il dito; oltre il primo e l'ultimo gatto fa "elastico"
      let x = ptr.cam0 - (p.x - ptr.x0);
      const max = (CATS.length - 1) * W;
      if (x < 0) x *= 0.35; else if (x > max) x = max + (x - max) * 0.35;
      camX = camTarget = x;
    }
  });
  function release(e) {
    // iOS non genera 'click' su un canvas: svegliamo qui
    if (e && e.type === 'pointerup' && sleeping) wake();
    if (grabCat >= 0) { use(grabCat); P.pts[P.grab].w = 1; P.grab = -1; grabCat = -1; SFX.release(); }
    else if (camDrag && ptr) {
      const dx = ptr.x - ptr.x0, from = Math.round(ptr.cam0 / W);
      // swipe deciso = gatto successivo/precedente; altrimenti il più vicino
      goTo(Math.abs(dx) > W * 0.15 ? from + (dx < 0 ? 1 : -1) : Math.round(camX / W));
    }
    camDrag = false;
    ptr = null;
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  // pulsante invisibile a tutto schermo mentre dorme: su iOS è il gesto più affidabile per i permessi
  const wakeBtn = document.getElementById('wake');
  wakeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    SFX.unlock(); askMotion(); wake();
    wakeBtn.style.display = 'none';
  });
  window.addEventListener('click', () => { SFX.unlock(); askMotion(); wake(); });
  window.addEventListener('touchend', () => { SFX.unlock(); askMotion(); wake(); });

  // tastiera per provare dal PC: frecce = inclina, spazio = scossone, N = gatto successivo
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') keyTilt = -6;
    else if (e.key === 'ArrowRight') keyTilt = 6;
    else if (e.key === ' ') { wake(); for (let i = 0; i < CS.length; i++) { use(i); kick((Math.random() - 0.5) * 560, -140); } }
    else if (e.key === 'n' || e.key === 'N') goTo((catIndex + 1) % CATS.length);
  });
  window.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow')) keyTilt = 0; });

  // per i test: ?cat=1&awake
  const qs = new URLSearchParams(location.search);
  catIndex = Math.min(CATS.length - 1, parseInt(qs.get('cat'), 10) || 0);
  if (qs.has('awake')) sleeping = false;
  if (qs.has('tilt')) keyTilt = parseFloat(qs.get('tilt')) || 0;
  if (!sleeping) wakeBtn.style.display = 'none';
  if (qs.has('debug') && document.getElementById('dbg')) {
    const dbg = document.getElementById('dbg');
    dbg.style.display = 'block';
    setInterval(() => {
      const a = lastAcc;
      dbg.textContent = 'v' + VERSION + ' · iOS perm: ' + isIOSPerm + ' · stato: ' + motionState +
        (motionErr ? ' · errore: ' + motionErr : '') + ' · eventi: ' + motionEvents +
        (a && a.x != null ? ' · acc: ' + a.x.toFixed(1) + ', ' + a.y.toFixed(1) + ', ' + a.z.toFixed(1) : '') +
        ' · segno: ' + motion.sign;
    }, 250);
  }
  if (qs.has('debug')) setInterval(() => {
    use(catIndex);
    const e = P.pts[P.body[P.body.length - 1]], sx = CX - Math.round(camX);
    document.title = 't=' + time.toFixed(2) + ' end=' + (e.x - CX).toFixed(1) + ',' + (e.y - P.chestY).toFixed(1) + ' g=' + gravity().map((v) => v.toFixed(0)) +
      ' meta=' + JSON.stringify({ W, H, cx: sx, chest: P.chestY, cam: +camX.toFixed(1), cat: catIndex }) +
      ' edge=' + Math.min(...P.pts.map((q) => q.x - q.rad - Math.round(camX))).toFixed(1) + ',' + (W - Math.max(...P.pts.map((q) => q.x + q.rad - Math.round(camX)))).toFixed(1);
  }, 250);

  pickPhrase(catIndex);
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
