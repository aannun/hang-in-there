// Suoni sintetici (Web Audio): nessun file da scaricare.
// Ogni personaggio in cats.js ha `voice` (parametri della voce sintetica) e, opzionale,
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
    master.gain.value = 0.35;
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
  // miao: onda a dente di sega filtrata da una "formante" che si apre e si chiude (m-i-a-o)
  function meow(v, vol) {
    const t = ctx.currentTime, d = v.len, p = v.pitch;
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(p * 0.85, t);
    o.frequency.linearRampToValueAtTime(p * (v.rise || 1.15), t + d * 0.35);
    o.frequency.linearRampToValueAtTime(p * 0.7, t + d);
    // vibrato leggero
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 6; lg.gain.value = p * 0.02; lfo.connect(lg).connect(o.frequency);
    f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(v.formant * 0.5, t);
    f.frequency.linearRampToValueAtTime(v.formant, t + d * 0.4);
    f.frequency.linearRampToValueAtTime(v.formant * 0.45, t + d);
    f2.type = 'lowpass'; f2.frequency.value = 3500;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.04);
    g.gain.setValueAtTime(vol, t + d * 0.6);
    g.gain.linearRampToValueAtTime(0, t + d);
    // "trillo" iniziale (brontolio): modulazione d'ampiezza rapida
    if (v.trill) {
      const tr = ctx.createOscillator(), tg = ctx.createGain();
      tr.frequency.value = 28; tg.gain.setValueAtTime(vol * 0.6, t); tg.gain.linearRampToValueAtTime(0, t + d * v.trill);
      tr.connect(tg).connect(g.gain); tr.start(t); tr.stop(t + d);
    }
    o.connect(f).connect(f2).connect(g).connect(master);
    o.start(t); lfo.start(t); o.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
  }
  // fischio (per l'umano): due note che salgono
  function whistle(v, vol) {
    const t = ctx.currentTime, p = v.pitch;
    [[0, p, p * 1.5, 0.16], [0.22, p * 1.2, p * 1.8, 0.24]].forEach(([dt, a, b, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(a, t + dt); o.frequency.exponentialRampToValueAtTime(b, t + dt + d);
      g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(vol * 0.8, t + dt + 0.03);
      g.gain.linearRampToValueAtTime(0, t + dt + d);
      o.connect(g).connect(master); o.start(t + dt); o.stop(t + dt + d + 0.02);
    });
  }
  // fusa: suono basso pulsante, continua finché non si lascia
  function purrStart(v) {
    purrStop();
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain();
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = v.purr || 70;
    f.type = 'lowpass'; f.frequency.value = 380;
    lfo.type = 'sine'; lfo.frequency.value = 24; lg.gain.value = 0.5; am.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.25);
    o.connect(f).connect(am).connect(g).connect(master);
    o.start(t); lfo.start(t);
    purr = { o, lfo, g };
  }
  function purrStop() {
    if (!purr || !ctx) return;
    const t = ctx.currentTime, { o, lfo, g } = purr;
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
    if (v.type === 'whistle') whistle(v, vol); else meow(v, vol);
  }
  return {
    unlock,
    // il personaggio "parla" (risveglio, cambio personaggio)
    say(c, vol = 1) { run(() => voice(c, vol)); },
    // inizio/fine trascinamento
    grab(c) {
      run(() => {
        if (c.sounds && c.sounds.grab) return playFile(c.sounds.grab, 1);
        if ((c.voice || {}).type === 'whistle') boing(0.9); else purrStart(c.voice || {});
      }, 'grab');
    },
    // lasciato: niente fusa (nemmeno quelle in attesa che l'audio si sblocchi)
    release() { if (pending && pending.kind === 'grab') pending = null; if (ctx && ctx.state === 'running') purrStop(); },
  };
})();
