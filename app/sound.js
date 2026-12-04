// Suoni sintetici (Web Audio): nessun file da scaricare.
// Ogni personaggio in cats.js ha `voice` (curve della voce sintetica, vedi speak) e, opzionale,
// `sounds: { wake: 'file.m4a', grab: 'file.m4a' }`: se c'è un file, si usa quello al posto del suono sintetico.
const SFX = (() => {
  let ctx = null, master = null, pending = null, purr = null;
  const files = {}; // url -> AudioBuffer (o promessa)

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // iOS: "ambient" = rispetta il tasto silenzioso e non interrompe la musica in corso
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) {}
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    return ctx;
  }
  // da chiamare dentro un gesto (tocco): sblocca l'audio su iOS
  function unlock() {
    if (!ensure()) return;
    if (ctx.state !== 'running') ctx.resume().then(flush, () => {});
    else flush();
  }
  function flush() {
    if (pending && ctx.state === 'running' && performance.now() - pending.t < 1500) pending.fn();
    pending = null;
  }
  // suona subito se l'audio è attivo, altrimenti appena viene sbloccato (solo l'ultimo suono)
  function run(fn, kind) {
    if (!ensure()) return;
    if (ctx.state === 'running') fn();
    else { pending = { fn, kind, t: performance.now() }; ctx.resume().then(flush, () => {}); }
  }

  // ---- file registrati (per quando ci saranno i versi veri) ----
  function playFile(url, vol) {
    const go = (buf) => {
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buf; g.gain.value = vol; s.connect(g).connect(master); s.start();
    };
    const f = files[url];
    if (f instanceof AudioBuffer) return go(f);
    if (!f) files[url] = fetch(url).then((r) => r.arrayBuffer()).then((a) => new Promise((ok, ko) => ctx.decodeAudioData(a, ok, ko)))
      .then((b) => { files[url] = b; go(b); }, () => { delete files[url]; });
  }

  // ---- voci sintetiche ----
  // Ogni voce è descritta da curve nel tempo (t da 0 a 1 sulla durata `len`), ricavate dalla traccia registrata:
  //   pitch    : altezza (Hz)           amp   : volume della parte "vocale" (0..1)
  //   formant  : centro del filtro che dà la vocale (Hz), formant2 opzionale (seconda formante, per le vocali umane)
  //   rough    : quanto è roca/raschiata (0..1), alla frequenza roughHz
  //   noise    : volume del soffio (0..1), colore noiseHz
  //   gain     : volume complessivo della voce
  const curve = (param, pts, t, d, k = 1) => {
    param.setValueAtTime(pts[0][1] * k, t);
    for (const [u, v] of pts.slice(1)) param.linearRampToValueAtTime(v * k, t + u * d);
  };
  let noiseBuf = null;
  function noiseSource() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    return n;
  }
  function speak(v, vol) {
    const t = ctx.currentTime + 0.01, d = v.len, end = t + d + 0.05;
    const out = ctx.createGain(); out.gain.value = vol * (v.gain || 1); // gain: porta il picco a ~0.45
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = v.lowpass || 4000;
    lp.connect(out).connect(master);
    const stops = [];
    // parte vocale: dente di sega -> raucedine -> formanti -> volume
    if (v.amp) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      curve(o.frequency, v.pitch, t, d);
      const vib = ctx.createOscillator(), vg = ctx.createGain();
      vib.frequency.value = 5.5; vg.gain.value = v.pitch[0][1] * 0.012; vib.connect(vg).connect(o.frequency);
      let src = o;
      if (v.rough) {
        // modulazione d'ampiezza veloce e irregolare: voce roca / "creak"
        const rg = ctx.createGain(), lfo = ctx.createOscillator(), dg = ctx.createGain();
        lfo.type = 'square'; lfo.frequency.value = v.roughHz || 30;
        curve(rg.gain, v.rough.map(([u, x]) => [u, 1 - x * 0.5]), t, d);
        curve(dg.gain, v.rough.map(([u, x]) => [u, x * 0.5]), t, d);
        lfo.connect(dg).connect(rg.gain); o.connect(rg); src = rg;
        lfo.start(t); stops.push(lfo);
      }
      const g = ctx.createGain(); curve(g.gain, v.amp, t, d);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = v.q || 4;
      curve(f1.frequency, v.formant, t, d);
      src.connect(f1).connect(g);
      if (v.formant2) {
        const f2 = ctx.createBiquadFilter(), m2 = ctx.createGain(); f2.type = 'bandpass'; f2.Q.value = v.q2 || 6; m2.gain.value = v.mix2 || 0.6;
        curve(f2.frequency, v.formant2, t, d);
        src.connect(f2).connect(m2).connect(g);
      }
      g.connect(lp);
      o.start(t); vib.start(t); stops.push(o, vib);
    }
    // soffio
    if (v.noise) {
      const n = noiseSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
      nf.type = 'bandpass'; nf.frequency.value = v.noiseHz || 3000; nf.Q.value = 0.9;
      curve(ng.gain, v.noise, t, d);
      n.connect(nf).connect(ng).connect(lp);
      n.start(t); stops.push(n);
    }
    stops.forEach((x) => x.stop(end));
  }

  // fusa: impulsi bassi che seguono il respiro (inspira più piano e acuto, espira più forte e grave),
  // ogni respiro un po' diverso; continua finché non si lascia
  function purrStart(v) {
    purrStop();
    const t = ctx.currentTime, base = v.purr || 70;
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), am = ctx.createGain(), bg = ctx.createGain(), g = ctx.createGain();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = base;
    f.type = 'lowpass'; f.frequency.value = 380;
    lfo.type = 'sine'; lfo.frequency.value = 24; lg.gain.value = 0.5; am.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain);
    bg.gain.value = 0;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.2);
    o.connect(f).connect(am).connect(bg).connect(g).connect(master);
    o.start(t); lfo.start(t);
    let next = t, inhale = false;
    const R = Math.random;
    const plan = () => {
      while (next < ctx.currentTime + 1.5) {
        const d = inhale ? 0.55 + R() * 0.3 : 0.75 + R() * 0.45;
        const peak = inhale ? 0.45 + R() * 0.2 : 0.8 + R() * 0.2;
        const k = 0.3 * d;
        bg.gain.setValueAtTime(0.06, next);
        bg.gain.linearRampToValueAtTime(peak, next + d * 0.25);
        bg.gain.linearRampToValueAtTime(peak * (0.7 + R() * 0.25), next + d * 0.75);
        bg.gain.linearRampToValueAtTime(0.06, next + d);
        lfo.frequency.setValueAtTime(lfo.frequency.value, next);
        lfo.frequency.linearRampToValueAtTime((inhale ? 26.5 : 22.5) + R() * 2.5, next + k);
        o.frequency.linearRampToValueAtTime(base * (inhale ? 1.12 : 1) * (0.94 + R() * 0.12), next + k);
        f.frequency.linearRampToValueAtTime((inhale ? 460 : 340) + R() * 80, next + k);
        next += d + (R() < 0.3 ? 0.06 + R() * 0.18 : 0); // ogni tanto una pausa
        inhale = !inhale;
      }
    };
    plan();
    purr = { o, lfo, g, timer: setInterval(plan, 250) };
  }
  function purrStop() {
    if (!purr || !ctx) return;
    const t = ctx.currentTime, { o, lfo, g, timer } = purr;
    clearInterval(timer);
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.25);
    o.stop(t + 0.3); lfo.stop(t + 0.3);
    purr = null;
  }
  // "boing" (per l'umano quando lo tiri)
  function boing(vol) {
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.18);
    lfo.frequency.value = 18; lg.gain.value = 40; lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(master); o.start(t); lfo.start(t); o.stop(t + 0.42); lfo.stop(t + 0.42);
  }

  function voice(c, vol) {
    const v = c.voice || {};
    if (c.sounds && c.sounds.wake) return playFile(c.sounds.wake, vol);
    if (v.amp || v.noise) speak(v, vol);
  }
  return {
    unlock,
    // il personaggio "parla" (risveglio, cambio personaggio)
    say(c, vol = 1) { run(() => voice(c, vol)); },
    // inizio/fine trascinamento
    grab(c) {
      run(() => {
        if (c.sounds && c.sounds.grab) return playFile(c.sounds.grab, 1);
        if ((c.voice || {}).human) boing(0.22); else purrStart(c.voice || {});
      }, 'grab');
    },
    // lasciato: niente fusa (nemmeno quelle in attesa che l'audio si sblocchi)
    release() { if (pending && pending.kind === 'grab') pending = null; if (ctx && ctx.state === 'running') purrStop(); },
  };
})();
