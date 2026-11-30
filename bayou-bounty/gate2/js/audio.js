/* Bayou Bounty — procedural WebAudio SFX + bayou ambience (no files, no network). */
(function (root) {
  'use strict';
  const A = { ctx: null, music: 0.5, sfx: 0.7, master: null, mBus: null, sBus: null, amb: null, started: false };
  function ensure() {
    if (A.ctx) return A.ctx;
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
    const c = A.ctx = new AC();
    A.master = c.createGain(); A.master.gain.value = 0.9; A.master.connect(c.destination);
    A.mBus = c.createGain(); A.mBus.gain.value = A.music; A.mBus.connect(A.master);
    A.sBus = c.createGain(); A.sBus.gain.value = A.sfx; A.sBus.connect(A.master);
    return c;
  }
  let NOISE = null;
  function noiseBuf(c) {
    if (NOISE) return NOISE;
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
    let s = 12345; for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = s / 0x3fffffff - 1; }
    return (NOISE = b);
  }
  function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function osc(type, f, t, dur, peak, f2, bus) {
    const c = A.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    env(g, t, 0.005, peak, dur); o.connect(g); g.connect(bus || A.sBus); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, peak, type, f, q, bus) {
    const c = A.ctx, n = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    n.buffer = noiseBuf(c); fl.type = type || 'bandpass'; fl.frequency.value = f || 1200; fl.Q.value = q || 0.8;
    env(g, t, 0.01, peak, dur); n.connect(fl); fl.connect(g); g.connect(bus || A.sBus); n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.05);
  }
  const SFX = {
    twang(t) { osc('sawtooth', 420, t, 0.22, 0.18, 160); osc('triangle', 840, t, 0.12, 0.1, 300); noise(t, 0.06, 0.12, 'highpass', 3000); },
    splash(t) { noise(t, 0.35, 0.35, 'bandpass', 900, 0.6); noise(t + 0.03, 0.25, 0.18, 'highpass', 2500); },
    hit(t) { osc('square', 160, t, 0.12, 0.22, 60); noise(t, 0.12, 0.3, 'lowpass', 1400); },
    bump(t) { osc('sine', 110, t, 0.25, 0.45, 50); noise(t, 0.08, 0.25, 'lowpass', 600); },
    hiss(t) { noise(t, 0.55, 0.16, 'highpass', 3800, 0.4); },
    chime(t) { [880, 1318, 1760].forEach((f, i) => osc('sine', f * (1 + i * 0.003), t + i * 0.06, 0.9, 0.08)); },
    bolt(t) { osc('sine', 600, t, 0.35, 0.1, 1400); osc('triangle', 300, t, 0.3, 0.06, 900); },
    coin(t) { osc('square', 988, t, 0.08, 0.07); osc('square', 1318, t + 0.07, 0.2, 0.07); },
    bell(t) { [523, 1046 * 1.003, 1568 * 0.997, 2093 * 1.01, 659].forEach((f, i) => osc('sine', f, t, 2.2 - i * 0.25, 0.16 / (i + 1))); osc('triangle', 261, t, 1.5, 0.08); },
    dash(t) { noise(t, 0.3, 0.25, 'bandpass', 1800, 0.5); osc('sine', 300, t, 0.2, 0.08, 700); },
    hurt(t) { osc('sawtooth', 220, t, 0.3, 0.16, 90); noise(t, 0.25, 0.25, 'lowpass', 900); },
    ui(t) { osc('triangle', 660, t, 0.07, 0.07); },
    win(t) { [392, 494, 587, 784].forEach((f, i) => osc('triangle', f, t + i * 0.14, 0.5, 0.12)); },
    lose(t) { [392, 349, 311, 262].forEach((f, i) => osc('triangle', f, t + i * 0.2, 0.6, 0.1)); }
  };
  function startAmbience() {
    const c = A.ctx; if (!c || A.amb) return;
    // water hum: looped noise through lowpass with slow wobble
    const n = c.createBufferSource(); n.buffer = noiseBuf(c); n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const g = c.createGain(); g.gain.value = 0.10; n.connect(lp); lp.connect(g); g.connect(A.mBus); n.start();
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 180; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    // drone pad
    const pad = c.createGain(); pad.gain.value = 0.035; pad.connect(A.mBus);
    [110, 164.8, 220.5].forEach((f) => { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(pad); o.start(); });
    A.amb = { n, lfo };
    // crickets + soft pluck melody, scheduled
    let step = 0; const scale = [220, 247, 277, 330, 370, 440, 494];
    A.timer = setInterval(() => {
      if (!A.ctx || A.ctx.state !== 'running') return;
      const t = A.ctx.currentTime + 0.05;
      if (step % 3 === 0) for (let i = 0; i < 4; i++) osc('sine', 4300 + (step % 5) * 60, t + i * 0.045, 0.03, 0.012, null, A.mBus);
      if (step % 2 === 0) { const f = scale[(step * 5 + (step >> 3)) % scale.length]; osc('triangle', f, t, 0.9, 0.05, null, A.mBus); osc('sine', f * 2, t, 0.5, 0.015, null, A.mBus); }
      step++;
    }, 420);
  }
  const API = {
    unlock() { const c = ensure(); if (!c) return; if (c.state === 'suspended') c.resume(); if (!A.started) { A.started = true; startAmbience(); } },
    play(name) { const c = A.ctx; if (!c || c.state !== 'running' || !SFX[name]) return; try { SFX[name](c.currentTime + 0.005); } catch (e) {} },
    setMusic(v) { A.music = v; if (A.mBus) A.mBus.gain.value = v; },
    setSfx(v) { A.sfx = v; if (A.sBus) A.sBus.gain.value = v; },
    state() { return { ctx: A.ctx ? A.ctx.state : 'none', music: A.music, sfx: A.sfx } }
  };
  root.BayouAudio = API;
})(window);
