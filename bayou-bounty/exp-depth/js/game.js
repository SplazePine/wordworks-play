/* Bayou Bounty — Gate 2 playable slice. Lane A: Painted Pixels 2.5D, plain Canvas 2D.
   Actors = cutout PNGs from refs/sprites-v1.jpg. Env = painted plate + SurfaceSpell v1 (light shafts, motes, grade).
   Paint & Camera Kit v1.1 = Camspell follow/shake, Depthspell contact pads + haze, Lookspell glow, flame emitters.
   RED is reserved for attack telegraphs only (gator lunge arc, spirit warning ring). Status: PROPOSED. */
(function (root) {
  'use strict';
  const RED = '#ff2b3d';                         // the only red in the game: attack telegraphs
  const WORLD = { w: 1408, h: 792 };            // plate drawn at 1.1x of the 1280x720 base view
  const CANOPY_Y = 270;                          // nothing below the canopy line may cast a pad above it
  const DOCK = { x: 1180, y: 540, s: 0.82, bank: { x: 1040, y: 505, r: 118 } };
  const SPR = { raft: { ax: 0.5, ay: 0.80, s: 0.58 }, gator: { ax: 0.52, ay: 0.80, s: 0.62 }, spirit: { ax: 0.5, ay: 0.93, s: 0.50 },
                chest: { ax: 0.5, ay: 0.88, s: 0.32 }, cypress: { ax: 0.5, ay: 0.92, s: 0.40 }, dock: { ax: 0.5, ay: 0.93, s: DOCK.s } };
  const IMG = {}; const IMG_NAMES = ['raft', 'gator', 'spirit', 'chest', 'cypress', 'dock', 'hunter'];
  const X = () => root.Actors25D;                 // EXP depth-slice raft + spine gator + upright hunter
  const SUN = { x: 700, y: -60 };                 // canopy sun (matches the plate + SurfaceSpell shafts)
  const HUNTER_S = 0.14, DECK_H = 2.5 * 3 + 1;
  const angLerp = (a, b, t) => { let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; return a + d * t; };
  const cv = document.getElementById('game'); const ctx = cv.getContext('2d');
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  let seedN = 7; const rnd = () => { seedN = (seedN * 1664525 + 1013904223) >>> 0; return seedN / 4294967296; };
  const SND = (n) => { if (root.BayouAudio && G.sfxOn) BayouAudio.play(n); };

  const G = {
    mode: 'title', t: 0, tick: 0, ready: false, err: '',
    surfaceOn: true, paintOn: true, lighting: 1, sfxOn: true,
    score: 0, haul: [], wave: 0, waveT: 0, banner: '', bannerT: 0,
    planks: 3, maxPlanks: 3, hitstop: 0, inv: 0, flash: 0,
    player: null, gators: [], spirits: [], chests: [], knees: [], bolts: [], parts: [], floats: [], pads: [], ripples: [],
    harpoon: null, hcd: 0, HCD: 0.55, dashCd: 0, dash: 0,
    keys: {}, mouse: { x: 640, y: 400, moved: 0, down: false },
    cam: { x: 64, y: 36 }, VW: 1280, VH: 720, K: 1, dpr: 1, cssW: 1280, cssH: 720,
    events: [], stats: { kills: 0, chests: 0, banks: 0, telegraphs: 0, spiritWarn: 0, hurts: 0, bumps: 0, harpoonHits: 0 },
    packets: { surface: false, paintcam: false }, frameMs: 0
  };
  const mark = (name, extra) => { G.events.push(Object.assign({ t: +G.t.toFixed(2), name }, extra || {})); if (G.events.length > 200) G.events.shift(); };

  /* ---------------- water bounds (painted plate) ---------------- */
  const WTOP = 318, WBOT = 760;
  function xMin(y) { return 300 - (y - WTOP) * 0.17; }
  function xMax(y) { return 1150 + (y - WTOP) * 0.06; }
  function clampWater(o, pad) {
    pad = pad || 0; o.y = clamp(o.y, WTOP + pad, WBOT - pad);
    o.x = clamp(o.x, xMin(o.y) + pad, xMax(o.y) - pad);
  }

  /* ---------------- SurfaceSpell v1 ---------------- */
  const SS = { S: null, ok: false, err: '', hook: null };
  function initSurface() {
    try {
      if (!(root.ST && ST.SURFACE && root.SurfaceSpell)) throw new Error('SurfaceSpell scripts missing');
      SS.S = SurfaceSpell.create({
        seed: 29, motes: true, grade: { grain: 0.12, tint: [235, 190, 110, 0.06] },
        view: { w: 1280, h: 720 }, world: { w: WORLD.w, d: WORLD.h },
        shaftParallax: 1.0,
        shafts: [
          { x: 690, lean: -30, w: 120, c: '#ffe7a6', k: 1.25, land: 470, top: -10 },
          { x: 560, lean: 120, w: 84, c: '#ffd98a', k: 0.95, land: 600, top: -10 },
          { x: 840, lean: -120, w: 92, c: '#ffe7a6', k: 0.9, land: 580, top: -10 },
          { x: 380, lean: 150, w: 64, c: '#ffdca0', k: 0.6, land: 520, top: 0 },
          { x: 1010, lean: -110, w: 70, c: '#ffdca0', k: 0.6, land: 540, top: 0 }
        ],
        props: []
      });
      SS.S.resize(G.cssW, G.cssH, 'cover');
      SS.hook = SurfaceSpell.hook(root, SS.S);
      SS.ok = true; G.packets.surface = true;
    } catch (e) { SS.err = String(e && e.message || e); }
  }

  /* ---------------- Paint & Camera Kit v1.1 ---------------- */
  const PC = { kit: null, ok: false, err: '', hook: null };
  function initPaintCam() {
    try {
      if (!(root.ST && ST.PAINTCAM && ST.DEPTH && ST.LOOKSPELL && ST.CAM)) throw new Error('PaintCam scripts missing');
      const camText = 'view 1280 720\nroom ' + WORLD.w + ' ' + WORLD.h + '\ncell 1\ndeadzone 60 40\nsmooth 5\nlookahead 50\nshakeamp 16\nshakedur 0.4\npunch 1.06 0.35';
      const kit = ST.PAINTCAM.create({ preset: 'canvas25d', w: 1280, camText: camText,
        depthText: 'height shadow 0.85 ao 0.6\nhaze far 0.34 color #17352f desat 0.10\n' });
      kit.setLook('glow 0.40 3 5\nglow 0.30 6 22');
      kit.setMood({ hazeStrength: 0.30, hazeStart: 0.34, hazeDesat: 0.10 });
      PC.kit = kit; PC.ok = true; G.packets.paintcam = true;
    } catch (e) { PC.err = String(e && e.message || e); }
  }
  function camView() {
    if (PC.ok && PC.kit.cam && G.paintOn) {
      const v = PC.kit.cam.view();
      return { x: v.ox, y: WORLD.h - (v.oy + v.h), w: v.w, h: v.h };
    }
    // PaintCam off: plain clamped centre on the raft, no shake
    const p = G.player || { x: WORLD.w / 2, y: WORLD.h / 2 };
    return { x: clamp(p.x - G.VW / 2, 0, WORLD.w - G.VW), y: clamp(p.y - G.VH / 2, 0, WORLD.h - G.VH), w: G.VW, h: G.VH };
  }
  function shake(a, d) { if (PC.ok && PC.kit.cam && G.paintOn) PC.kit.cam.hit(a * G.lighting * 0 + a, d); }

  /* ---------------- layout / fullscreen ---------------- */
  function layout() {
    const w = root.innerWidth || 1280, h = root.innerHeight || 720, dpr = Math.min(2, root.devicePixelRatio || 1);
    G.cssW = w; G.cssH = h; G.dpr = dpr;
    const s = Math.max(w / 1280, h / 720);         // cover: never letterbox, never stretch
    G.VW = w / s; G.VH = h / s; G.K = s * dpr;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    if (PC.ok && PC.kit.cam) PC.kit.cam.resize(G.VW, G.VH);
    if (SS.ok) SS.S.resize(w, h, 'cover');
  }
  function toggleFS() {
    const d = document;
    if (!d.fullscreenElement) { (d.documentElement.requestFullscreen || function () {}).call(d.documentElement).catch && d.documentElement.requestFullscreen().catch(() => {}); }
    else if (d.exitFullscreen) d.exitFullscreen();
  }

  /* ---------------- entities ---------------- */
  function newPlayer() { return { x: 560, y: 600, vx: 0, vy: 0, face: 1, tilt: 0, squash: 0, aim: -0.35, r: 46, hd: 0, hfx: 1, lean: 0 }; }
  function hunterFeet(p) { const o = X().raftLocal(p.hd, -8, 2, DECK_H); return { x: p.x + o.x, y: p.y + o.y + Math.sin(G.t * 2.2) * 2.2 }; }
  function gripPos(p) { const f = hunterFeet(p); return X().hunterGrip({ x: f.x, y: f.y }, p.hfx, HUNTER_S, p.lean); }
  function lanternPos(p) { const L = X().raft.LN, o = X().raftLocal(p.hd, L.lx, L.ly, 2.5 * 6); return { x: p.x + o.x, y: p.y + o.y + Math.sin(G.t * 2.2) * 2.2 }; }
  const KNEES = [[470, 430, 0.36], [820, 400, 0.30], [690, 660, 0.34], [380, 640, 0.32], [990, 650, 0.30]];
  function resetWorld() {
    seedN = 7; G.hold = false; G.t = 0; G.tick = 0; G.score = 0; G.haul = []; G.wave = 0; G.planks = 3; G.hitstop = 0; G.inv = 0; G.flash = 0;
    G.gators = []; G.spirits = []; G.chests = []; G.bolts = []; G.parts = []; G.floats = []; G.harpoon = null; G.hcd = 0; G.dashCd = 0; G.dash = 0;
    G.player = newPlayer(); G.knees = KNEES.map(k => ({ x: k[0], y: k[1], s: k[2], r: 34 * k[2] / 0.34 }));
    G.stats = { kills: 0, chests: 0, banks: 0, telegraphs: 0, spiritWarn: 0, hurts: 0, bumps: 0, harpoonHits: 0 };
    G.pads = []; for (let i = 0; i < 16; i++) { const y = WTOP + 20 + rnd() * (WBOT - WTOP - 30); G.pads.push({ x: lerp(xMin(y), xMax(y), rnd()), y, r: 7 + rnd() * 9, a: rnd() * 6.28, v: 4 + rnd() * 6, ph: rnd() * 6.28 }); }
    if (PC.ok && PC.kit.cam) PC.kit.cam.follow(G.player.x, WORLD.h - G.player.y).snap();
  }
  function spawnEdge() {
    const side = rnd() < 0.5 ? -1 : 1, y = WTOP + 30 + rnd() * (WBOT - WTOP - 60);
    return { x: side < 0 ? xMin(y) + 10 : xMax(y) - 40, y };
  }
  function addGator(speed) { const p = spawnEdge(); G.gators.push({ x: p.x, y: p.y, vx: 0, vy: 0, hp: 2, st: 'swim', stT: 1.2 + rnd() * 1.5, face: p.x < 700 ? 1 : -1, dir: 0, lx: 0, ly: 0, hitT: 0, squash: 0, sp: speed, sink: 0 }); SND('hiss'); }
  function addSpirit(rate) { const y = WTOP + 30 + rnd() * 250; G.spirits.push({ x: lerp(xMin(y) + 60, xMax(y) - 60, rnd()), y, hp: 2, st: 'drift', stT: 2 + rnd() * 1.5, ph: rnd() * 6, hitT: 0, rate, fade: 0 }); SND('chime'); }
  function addChest() { const y = WTOP + 40 + rnd() * (WBOT - WTOP - 80); G.chests.push({ x: lerp(xMin(y) + 40, xMax(y) - 140, rnd()), y, ph: rnd() * 6, v: 200, pull: 0, spawnT: 0 }); }
  const WAVES = [
    { gators: 3, spirits: 1, gSpeed: 70, sRate: 3.6, chests: 3 },
    { gators: 4, spirits: 2, gSpeed: 85, sRate: 3.1, chests: 4 },
    { gators: 5, spirits: 3, gSpeed: 100, sRate: 2.6, chests: 5 }
  ];
  function startWave(n) {
    G.wave = n; const W = WAVES[n - 1]; G.banner = 'Wave ' + n + (n === 3 ? ' — The Deep Bayou' : n === 2 ? ' — Spirits Rising' : ' — Gator Waters'); G.bannerT = 2.4;
    G.spawnQ = []; for (let i = 0; i < W.gators; i++) G.spawnQ.push({ k: 'g', at: 0.8 + i * 1.6 }); for (let i = 0; i < W.spirits; i++) G.spawnQ.push({ k: 's', at: 2.0 + i * 2.8 });
    G.waveT = 0; G.chestTimer = 0.5; G.chestBudget = W.chests; mark('wave', { n });
  }
  function play() { resetWorld(); G.mode = 'play'; startWave(1); showOv(null); if (root.BayouAudio) BayouAudio.unlock(); mark('play'); }
  function win() { G.mode = 'win'; SND('win'); mark('win'); showOv('end', 'Bounty Banked!', 'The lantern dock rings out — you hauled <b>' + fmt(G.score) + '</b> Bounty out of the bayou.'); }
  function lose() { G.mode = 'over'; SND('lose'); mark('over'); showOv('end', 'Raft Sunk', 'The bayou keeps its gold tonight. Bounty: <b>' + fmt(G.score) + '</b>'); }
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  /* ---------------- FX helpers ---------------- */
  function burst(x, y, n, col, sp, life, up) { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = sp * (0.4 + rnd() * 0.8); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - (up || 0), life: life * (0.6 + rnd() * 0.6), t: 0, col, r: 1.5 + rnd() * 2.5, g: 260 }); } }
  function splash(x, y, k) { burst(x, y, Math.round(14 * k), 'rgba(235,250,245,0.95)', 170 * k, 0.6, 120 * k); G.ripples.push({ x, y, t: 0, life: 1.1, r: 18 * k }); SND('splash'); }
  function floatText(x, y, txt, col, big) { G.floats.push({ x, y, txt, col: col || '#ffe08a', t: 0, life: big ? 1.8 : 1.1, big: !!big }); }
  function hurt(src) {
    if (G.inv > 0 || G.dash > 0 || G.mode !== 'play') return false;
    G.planks--; G.inv = 1.2; G.flash = 0.25; G.hitstop = 0.09; G.stats.hurts++; shake(15, 0.4); SND('hurt'); mark('damage', { src, planks: G.planks });
    const p = G.player; burst(p.x, p.y - 30, 16, 'rgba(150,105,60,1)', 220, 0.8, 140);
    if (G.haul.length) { const lost = G.haul.pop(); G.chests.push({ x: p.x + (rnd() - 0.5) * 120, y: clamp(p.y + 50, WTOP, WBOT), ph: 0, v: lost, pull: 0, spawnT: 0 }); floatText(p.x, p.y - 110, 'Chest overboard!', '#cfe8ff'); }
    if (G.planks <= 0) { G.planks = 0; setTimeout(() => { if (G.mode === 'play') lose(); }, 450); }
    return true;
  }

  /* ---------------- input ---------------- */
  function aimVec() {
    const p = G.player, cam = camView();
    const mx = G.mouse.x + cam.x, my = G.mouse.y + cam.y;
    const gp = gripPos(p), sx = gp.x, sy = gp.y;
    if (G.mouse.moved > 0) { const a = Math.atan2(my - sy, mx - sx); return a; }
    // Space without a recent mouse move: aim at the nearest threat, else forward
    let best = null, bd = 1e9; G.gators.concat(G.spirits).forEach(e => { if (e.hp <= 0) return; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } });
    if (best && bd < 640) return Math.atan2(best.y - 40 - sy, best.x - sx);
    return p.face > 0 ? -0.35 : Math.PI + 0.35;
  }
  function fire() {
    if (G.mode !== 'play' || G.hcd > 0 || G.harpoon) return false;
    const p = G.player, a = aimVec(); p.face = Math.cos(a) >= 0 ? 1 : -1;
    const gp = gripPos(p), sx = gp.x + Math.cos(a) * 100, sy = gp.y + Math.sin(a) * 100;
    G.harpoon = { x: sx, y: sy, ox: sx, oy: sy, vx: Math.cos(a) * 980, vy: Math.sin(a) * 980, a, st: 'out', t: 0, hit: null, range: 560 };
    G.hcd = G.HCD; p.squash = 1; SND('twang'); mark('fire'); return true;
  }
  function dash() {
    if (G.mode !== 'play' || G.dashCd > 0) return false;
    const p = G.player; let dx = 0, dy = 0; const k = G.keys;
    if (k.left) dx -= 1; if (k.right) dx += 1; if (k.up) dy -= 1; if (k.down) dy += 1;
    if (!dx && !dy) { dx = p.face; }
    const L = Math.hypot(dx, dy); p.vx += dx / L * 560; p.vy += dy / L * 420; G.dash = 0.32; G.dashCd = 1.2;
    burst(p.x - dx / L * 40, p.y, 22, 'rgba(230,250,248,0.95)', 240, 0.6, 80); SND('dash'); shake(5, 0.15); mark('dash'); return true;
  }
  const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  function setToggle(name, on) {
    if (name === 'surface') { G.surfaceOn = !!on; if (SS.ok) SS.S.setOff(!G.surfaceOn); }
    if (name === 'paintcam') { G.paintOn = !!on; if (PC.ok) { PC.kit.setOff(!G.paintOn); if (G.paintOn && G.player) PC.kit.cam.follow(G.player.x, WORLD.h - G.player.y).snap(); } }
    const a = document.getElementById('cb-ss'), b = document.getElementById('cb-pc'); if (a) a.checked = G.surfaceOn; if (b) b.checked = G.paintOn;
    mark('toggle', { name, on: !!on });
  }
  function pauseToggle() {
    if (G.mode === 'play') { G.mode = 'pause'; showOv('pause'); mark('pause'); }
    else if (G.mode === 'pause') { G.mode = 'play'; showOv(null); mark('resume'); }
  }
  function onKey(e, down) {
    const c = e.code;
    if (KEYMAP[c]) { G.keys[KEYMAP[c]] = down; e.preventDefault && e.preventDefault(); return; }
    if (!down) return;
    if (root.BayouAudio) BayouAudio.unlock();
    if (c === 'Space') { e.preventDefault && e.preventDefault(); if (G.mode === 'play') fire(); return; }
    if (c === 'ShiftLeft' || c === 'ShiftRight') { dash(); return; }
    if (c === 'Digit1' || c === 'Numpad1') { setToggle('surface', !G.surfaceOn); SND('ui'); return; }
    if (c === 'Digit2' || c === 'Numpad2') { setToggle('paintcam', !G.paintOn); SND('ui'); return; }
    if (c === 'KeyF') { toggleFS(); return; }
    if (c === 'Escape') { pauseToggle(); return; }
    if (c === 'KeyR') { play(); return; }
    if (c === 'Enter' || c === 'NumpadEnter') { if (G.mode !== 'play' && G.mode !== 'pause') play(); return; }
  }
  root.addEventListener('keydown', (e) => onKey(e, true));
  root.addEventListener('keyup', (e) => onKey(e, false));
  root.addEventListener('blur', () => { G.keys = {}; });
  cv.addEventListener('mousemove', (e) => { G.mouse.x = e.clientX / G.cssW * G.VW; G.mouse.y = e.clientY / G.cssH * G.VH; G.mouse.moved = 2.5; });
  cv.addEventListener('mousedown', (e) => {
    if (root.BayouAudio) BayouAudio.unlock();
    G.mouse.x = e.clientX / G.cssW * G.VW; G.mouse.y = e.clientY / G.cssH * G.VH; G.mouse.moved = 2.5;
    if (G.mode === 'title') { play(); return; }
    if (e.button === 2) dash(); else if (e.button === 0) fire();
  });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('resize', layout);

  /* ---------------- overlays (DOM) ---------------- */
  const $ = (id) => document.getElementById(id);
  function showOv(which, title, text) {
    ['ov-title', 'ov-pause', 'ov-end'].forEach(id => $(id).classList.remove('show'));
    if (which === 'title') $('ov-title').classList.add('show');
    if (which === 'pause') $('ov-pause').classList.add('show');
    if (which === 'end') { $('end-title').textContent = title; $('end-text').innerHTML = text; $('ov-end').classList.add('show'); }
  }
  $('btn-start').onclick = () => play(); $('btn-retry').onclick = () => play();
  $('btn-resume').onclick = () => pauseToggle(); $('btn-restart').onclick = () => play();
  $('sl-music').oninput = (e) => root.BayouAudio && BayouAudio.setMusic(e.target.value / 100);
  $('sl-sfx').oninput = (e) => { G.sfxOn = e.target.value > 0; root.BayouAudio && BayouAudio.setSfx(e.target.value / 100); };
  $('sl-light').oninput = (e) => { G.lighting = e.target.value / 100; };
  $('cb-ss').onchange = (e) => setToggle('surface', e.target.checked);
  $('cb-pc').onchange = (e) => setToggle('paintcam', e.target.checked);
  root.addEventListener('keydown', (e) => { if (G.mode === 'pause' && e.code === 'Escape') return; }, true);

  /* ---------------- simulation ---------------- */
  function step(dt) {
    G.t += dt; G.tick++;
    if (PC.ok) PC.kit.step(dt);
    G.mouse.moved = Math.max(0, G.mouse.moved - dt);
    // ambient water life always moves (title too)
    G.pads.forEach(pd => { pd.x += Math.cos(pd.a) * pd.v * dt; pd.y += Math.sin(pd.a) * pd.v * dt * 0.4; if (pd.x < xMin(pd.y) || pd.x > xMax(pd.y) || pd.y < WTOP || pd.y > WBOT) pd.a += Math.PI; clampWater(pd, 2); });
    stepFx(dt);
    if (G.mode !== 'play') { if (PC.ok && G.player) PC.kit.cam.follow(G.player.x, WORLD.h - G.player.y + 0); return; }
    if (G.hitstop > 0) { G.hitstop -= dt; return; }
    G.inv = Math.max(0, G.inv - dt); G.flash = Math.max(0, G.flash - dt); G.hcd = Math.max(0, G.hcd - dt); G.dashCd = Math.max(0, G.dashCd - dt); G.dash = Math.max(0, G.dash - dt);
    G.bannerT = Math.max(0, G.bannerT - dt);
    const p = G.player, k = G.keys;
    let ix = (k.right ? 1 : 0) - (k.left ? 1 : 0), iy = (k.down ? 1 : 0) - (k.up ? 1 : 0); const il = Math.hypot(ix, iy) || 1; ix /= il; iy /= il;
    const acc = 760; p.vx += ix * acc * dt; p.vy += iy * acc * 0.8 * dt;
    const drag = Math.pow(0.12, dt); p.vx *= drag; p.vy *= drag;
    p.vx += Math.sin(G.t * 0.7) * 6 * dt; // lazy current
    const sp = Math.hypot(p.vx, p.vy), maxS = G.dash > 0 ? 620 : 300; if (sp > maxS) { p.vx *= maxS / sp; p.vy *= maxS / sp; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const bx = p.x, by = p.y; clampWater(p, 6); if (bx !== p.x) p.vx *= -0.3; if (by !== p.y) p.vy *= -0.3;
    if (ix) p.face = ix > 0 ? 1 : -1;
    if (G.mouse.moved > 0) { const cam = camView(); p.face = (G.mouse.x + cam.x) >= p.x ? 1 : -1; }
    p.tilt = lerp(p.tilt, clamp(p.vx / 300, -1, 1) * 0.06, 1 - Math.pow(0.001, dt));
    p.squash = Math.max(0, p.squash - dt * 4);
    if (sp > 45) p.hd = angLerp(p.hd, Math.atan2(p.vy, p.vx), 1 - Math.pow(0.04, dt));   // raft carves toward its heading
    p.aim = G.harpoon ? p.aim : aimVec(); p.face = Math.cos(p.aim) >= 0 ? 1 : -1;
    p.hfx += clamp(p.face - p.hfx, -dt * 7, dt * 7);                                     // flip-squash turnaround
    p.lean += (clamp(Math.sin(p.aim) * 0.05 + Math.cos(p.aim) * 0.07 + p.vx / 300 * 0.04, -0.12, 0.12) - p.lean) * (1 - Math.pow(0.002, dt));
    if (sp > 60 && G.tick % 2 === 0) G.parts.push({ x: p.x - p.vx * 0.12 + (rnd() - 0.5) * 70, y: p.y + 8 + (rnd() - 0.5) * 10, vx: -p.vx * 0.2, vy: -p.vy * 0.2, life: 0.9, t: 0, col: 'rgba(240,252,250,0.85)', r: 2 + rnd() * 3, g: 0, foam: true });
    // dock collider (solid planks) + bank zone
    if (p.x > DOCK.bank.x + 30 && p.y < 610 && p.y > 360) { p.x = DOCK.bank.x + 30; p.vx = Math.min(0, p.vx); }
    const dB = Math.hypot(p.x - DOCK.bank.x, p.y - DOCK.bank.y);
    if (dB < DOCK.bank.r && G.haul.length) bank();
    // cypress knees
    G.knees.forEach(kn => {
      const dx = p.x - kn.x, dy = (p.y - kn.y) * 1.6, d = Math.hypot(dx, dy), R = kn.r + 52;
      if (d < R) {
        const nx = dx / (d || 1), ny = dy / (d || 1); p.x = kn.x + nx * R; p.y = kn.y + ny * R / 1.6;
        const vn = p.vx * nx + p.vy * ny; if (vn < 0) { p.vx -= 1.6 * vn * nx; p.vy -= 1.6 * vn * ny; }
        if (Math.abs(vn) > 170 && G.inv <= 0 && G.dash <= 0) { G.stats.bumps++; hurt('cypress'); }
        else if (Math.abs(vn) > 40) { SND('bump'); shake(4, 0.12); p.squash = 0.6; }
      }
    });
    stepHarpoon(dt); stepGators(dt); stepSpirits(dt); stepBolts(dt); stepChests(dt);
    // spawning
    G.waveT += dt;
    G.spawnQ = G.spawnQ.filter(s => { if (G.waveT >= s.at) { const W = WAVES[G.wave - 1]; if (s.k === 'g') addGator(W.gSpeed); else addSpirit(W.sRate); return false; } return true; });
    G.chestTimer -= dt; if (G.chestTimer <= 0 && G.chestBudget > 0 && G.chests.length < 3) { addChest(); G.chestBudget--; G.chestTimer = 4.5; }
    const alive = G.gators.some(g => g.hp > 0) || G.spirits.some(s => s.hp > 0) || G.spawnQ.length;
    if (!alive && G.mode === 'play' && !G.hold) { if (G.wave >= 3) { if (!G.haul.length || G.waveT > 999) win(); else { G.banner = 'Bank your haul at the dock!'; G.bannerT = 0.2; } } else startWave(G.wave + 1); }
    if (G.score >= 2500 && G.mode === 'play') win();
    if (PC.ok) PC.kit.cam.follow(p.x, WORLD.h - p.y + 40, { vx: p.vx, vy: -p.vy });
  }
  function bank() {
    const n = G.haul.length, base = G.haul.reduce((a, b) => a + b, 0), mult = 1 + 0.25 * (n - 1), v = Math.round(base * mult);
    G.score += v; G.haul = []; G.stats.banks++;
    if (G.planks < G.maxPlanks) { G.planks++; floatText(DOCK.bank.x + 40, DOCK.bank.y - 150, '+1 Plank repaired', '#d8f5c0'); }
    floatText(DOCK.bank.x + 20, DOCK.bank.y - 110, '+' + fmt(v) + ' BOUNTY', '#ffd76a', true);
    burst(DOCK.bank.x + 60, DOCK.bank.y - 60, 40, 'rgba(255,215,110,1)', 300, 1.1, 200);
    SND('bell'); SND('coin'); shake(6, 0.25); G.hitstop = 0.05; mark('bank', { v, n });
  }
  function stepHarpoon(dt) {
    const h = G.harpoon; if (!h) return; const p = G.player; h.t += dt;
    const gp = gripPos(p); h.ox = gp.x; h.oy = gp.y;
    if (h.st === 'out') {
      h.x += h.vx * dt; h.y += h.vy * dt;
      const tr = Math.hypot(h.x - h.ox, h.y - h.oy);
      const targets = [];
      G.gators.forEach(g => { if (g.hp > 0) targets.push({ e: g, kind: 'gator', x: g.x, y: g.y - 30, r: 62 }); });
      G.spirits.forEach(s => { if (s.hp > 0) targets.push({ e: s, kind: 'spirit', x: s.x, y: s.y - 70 + Math.sin(G.t * 2 + s.ph) * 6, r: 46 }); });
      G.chests.forEach(c => { if (!c.pull) targets.push({ e: c, kind: 'chest', x: c.x, y: c.y - 20, r: 40 }); });
      for (const T of targets) {
        if (Math.hypot(h.x - T.x, (h.y - T.y) * 1.2) < T.r) {
          if (T.kind === 'chest') { T.e.pull = 1; h.st = 'back'; h.hit = T.e; SND('coin'); mark('hook_chest'); break; }
          hitEnemy(T.e, T.kind, h.vx, h.vy); h.st = 'back'; break;
        }
      }
      if (h.st === 'out' && (tr > h.range || h.y < CANOPY_Y - 60 || h.x < 120 || h.x > WORLD.w - 60)) { h.st = 'back'; if (h.y > WTOP) splash(h.x, Math.max(h.y, WTOP), 0.5); }
    } else {
      const dx = h.ox - h.x, dy = h.oy - h.y, d = Math.hypot(dx, dy), v = 1250 * dt;
      if (d <= v + 4) { if (h.hit && h.hit.pull) { h.hit.x = p.x; h.hit.y = p.y; } G.harpoon = null; return; }
      h.x += dx / d * v; h.y += dy / d * v;
      if (h.hit && h.hit.pull) { h.hit.x = h.x; h.hit.y = Math.max(WTOP, h.y + 20); }
    }
  }
  function hitEnemy(e, kind, vx, vy) {
    e.hp--; e.hitT = 0.18; const L = Math.hypot(vx, vy) || 1; e.x += vx / L * 34; e.y += vy / L * 14; if (e.vx != null) { e.vx = vx / L * 260; e.vy = vy / L * 120; }
    if (kind === 'gator') { e.st = 'stun'; e.stT = 0.7; e.squash = 1; }
    if (kind === 'spirit') { e.st = 'drift'; e.stT = 1.6; }
    G.hitstop = 0.07; G.stats.harpoonHits++; shake(9, 0.22); SND('hit'); splash(e.x, e.y + 4, 0.8);
    burst(e.x, e.y - (kind === 'spirit' ? 70 : 30), 12, kind === 'spirit' ? 'rgba(120,255,220,1)' : 'rgba(255,240,200,1)', 220, 0.5, 60);
    mark('harpoon_hit', { kind, hp: e.hp });
    if (e.hp <= 0) {
      const mult = 1 + 0.5 * G.haul.length, v = Math.round((kind === 'gator' ? 100 : 150) * mult); G.score += v; G.stats.kills++;
      floatText(e.x, e.y - 90, '+' + v + (mult > 1 ? '  x' + mult.toFixed(1) : ''), '#ffe08a');
      if (kind === 'gator') { e.sink = 1; SND('splash'); } else { e.fade = 1; SND('chime'); }
      mark('kill', { kind, v });
    }
  }
  function stepGators(dt) {
    const p = G.player;
    G.gators.forEach(g => {
      g.hitT = Math.max(0, g.hitT - dt); g.squash = Math.max(0, g.squash - dt * 3);
      if (g.hp <= 0) { g.sink = Math.max(0, g.sink - dt * 0.9); return; }
      g.stT -= dt; const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1;
      if (g.st === 'swim' || g.st === 'stun') {
        const sp = g.st === 'stun' ? 0 : g.sp; g.vx = lerp(g.vx, dx / d * sp, 1 - Math.pow(0.2, dt)); g.vy = lerp(g.vy, dy / d * sp * 0.7, 1 - Math.pow(0.2, dt));
        if (g.st === 'stun' && g.stT <= 0) { g.st = 'swim'; g.stT = 1.0; }
        if (g.st === 'swim' && g.stT <= 0 && d < 330) { g.st = 'tele'; g.stT = 0.95; g.dir = Math.atan2(dy, dx); g.lx = g.x; g.ly = g.y; G.stats.telegraphs++; SND('hiss'); mark('gator_telegraph'); }
      } else if (g.st === 'tele') {
        g.vx *= 0.85; g.vy *= 0.85; g.dir = Math.atan2(p.y - g.y, p.x - g.x) * 0.15 + g.dir * 0.85;
        if (g.stT <= 0) { g.st = 'lunge'; g.stT = 0.42; g.vx = Math.cos(g.dir) * 620; g.vy = Math.sin(g.dir) * 520; g.squash = 1; SND('splash'); mark('gator_lunge'); }
      } else if (g.st === 'lunge') {
        if (Math.hypot(p.x - g.x, (p.y - g.y) * 1.4) < 80) { if (hurt('gator')) { p.vx += g.vx * 0.6; p.vy += g.vy * 0.6; } g.st = 'swim'; g.stT = 1.6; g.vx *= 0.2; g.vy *= 0.2; }
        if (g.stT <= 0) { g.st = 'swim'; g.stT = 1.5 + rnd(); }
      }
      g.x += g.vx * dt; g.y += g.vy * dt; clampWater(g, 10);
      spine(g, dt);
      if (g.st === 'lunge' && G.tick % 2 === 0) G.parts.push({ x: g.x - g.face * 70, y: g.y + 6, vx: -g.vx * 0.1, vy: 0, life: 0.7, t: 0, col: 'rgba(240,252,250,0.85)', r: 3, g: 0, foam: true });
      G.knees.forEach(kn => { const ex = g.x - kn.x, ey = (g.y - kn.y) * 1.6, ed = Math.hypot(ex, ey), R = kn.r + 50; if (ed < R) { g.x = kn.x + ex / ed * R; g.y = kn.y + ey / ed * R / 1.6; } });
    });
    G.gators = G.gators.filter(g => g.hp > 0 || g.sink > 0);
  }
  function spine(g, dt) {
    if (g.hd == null) { g.hd = g.face > 0 ? 0 : Math.PI; g.fx = g.face; g.rH = g.rT = g.rL = 0; }
    const spd = Math.hypot(g.vx, g.vy), want = g.st === 'tele' || g.st === 'lunge' ? g.dir : (spd > 10 ? Math.atan2(g.vy, g.vx) : g.hd);
    g.hd = angLerp(g.hd, want, 1 - Math.pow(0.02, dt));
    const c = Math.cos(g.hd); if (c > 0.25) g.face = 1; else if (c < -0.25) g.face = -1;
    g.fx += clamp(g.face - g.fx, -dt * 6, dt * 6);
    const pitch = clamp(Math.atan2(Math.sin(g.hd) * 0.55, Math.abs(c) + 0.15), -0.5, 0.5);
    const wag = Math.sin(G.t * 7 + g.x * 0.01) * 0.09 * clamp(spd / 120, 0.2, 1);
    g.rH += (pitch - g.rH) * (1 - Math.pow(0.0001, dt));
    g.rT += (g.rH * 0.8 - g.rT) * (1 - Math.pow(0.003, dt));
    g.rL += (g.rT * 0.7 + wag - g.rL) * (1 - Math.pow(0.03, dt));
  }
  function stepSpirits(dt) {
    const p = G.player;
    G.spirits.forEach(s => {
      s.hitT = Math.max(0, s.hitT - dt);
      if (s.hp <= 0) { s.fade = Math.max(0, s.fade - dt * 1.2); return; }
      s.stT -= dt; s.x += Math.sin(G.t * 0.6 + s.ph) * 22 * dt; s.y += Math.cos(G.t * 0.45 + s.ph) * 14 * dt; clampWater(s, 30);
      if (s.st === 'drift' && s.stT <= 0) { s.st = 'warn'; s.stT = 0.85; G.stats.spiritWarn++; SND('chime'); mark('spirit_telegraph'); }
      else if (s.st === 'warn' && s.stT <= 0) {
        const sy = s.y - 70, a = Math.atan2(p.y - 50 - sy, p.x - s.x);
        G.bolts.push({ x: s.x, y: sy, vx: Math.cos(a) * 330, vy: Math.sin(a) * 330, t: 0 }); SND('bolt'); mark('spirit_bolt');
        s.st = 'drift'; s.stT = s.rate + rnd();
      }
    });
    G.spirits = G.spirits.filter(s => s.hp > 0 || s.fade > 0);
  }
  function stepBolts(dt) {
    const p = G.player;
    G.bolts.forEach(b => { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; if (G.tick % 2 === 0) G.parts.push({ x: b.x, y: b.y, vx: 0, vy: -10, life: 0.4, t: 0, col: 'rgba(110,255,215,0.9)', r: 3, g: 0 });
      if (Math.hypot(b.x - p.x, b.y - (p.y - 50)) < 52) { b.t = 99; hurt('spirit'); burst(b.x, b.y, 14, 'rgba(140,255,230,1)', 200, 0.5); } });
    G.bolts = G.bolts.filter(b => b.t < 2.6);
  }
  function stepChests(dt) {
    const p = G.player;
    G.chests.forEach(c => { c.spawnT = Math.min(1, c.spawnT + dt * 2); if (!c.pull) { c.x += Math.sin(G.t * 0.5 + c.ph) * 8 * dt; clampWater(c, 20); }
      if (Math.hypot(c.x - p.x, (c.y - p.y) * 1.3) < 70) { c.taken = true; G.haul.push(c.v); G.stats.chests++; SND('coin'); floatText(c.x, c.y - 70, 'Treasure! x' + (1 + 0.5 * G.haul.length).toFixed(1), '#ffe08a'); burst(c.x, c.y - 20, 18, 'rgba(255,215,110,1)', 200, 0.7, 120); mark('chest_pickup', { haul: G.haul.length }); if (G.harpoon && G.harpoon.hit === c) G.harpoon.hit = null; } });
    G.chests = G.chests.filter(c => !c.taken);
  }
  function stepFx(dt) {
    G.parts.forEach(q => { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt; q.vx *= 0.97; if (q.foam) { q.vx *= 0.94; q.vy *= 0.94; } });
    G.parts = G.parts.filter(q => q.t < q.life); if (G.parts.length > 700) G.parts.splice(0, G.parts.length - 700);
    G.floats.forEach(f => { f.t += dt; f.y -= 34 * dt; }); G.floats = G.floats.filter(f => f.t < f.life);
    G.ripples.forEach(r => r.t += dt); G.ripples = G.ripples.filter(r => r.t < r.life);
  }

  /* ---------------- rendering ---------------- */
  let PLATE = null;
  function drawSprite(name, x, y, o) {
    o = o || {}; const im = IMG[name]; if (!im) return; const S = SPR[name], s = (o.s || S.s), w = im.naturalWidth * s, h = im.naturalHeight * s;
    ctx.save(); ctx.translate(x, y); if (o.rot) ctx.rotate(o.rot);
    const sx = (o.flip ? -1 : 1) * (1 + (o.sq || 0) * 0.12), sy = 1 - (o.sq || 0) * 0.1; ctx.scale(sx, sy);
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.drawImage(im, -w * S.ax, -h * S.ay, w, h);
    if (o.white) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = o.white; ctx.drawImage(im, -w * S.ax, -h * S.ay, w, h); }
    ctx.restore();
  }
  function ripple(x, y, rx, a) {
    ctx.save(); ctx.strokeStyle = 'rgba(225,250,240,' + a + ')'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i++) { const u = ((G.t * 0.7 + i * 0.5) % 1); ctx.globalAlpha = (1 - u); ctx.beginPath(); ctx.ellipse(x, y, rx * (0.8 + u * 0.6), rx * 0.22 * (0.8 + u * 0.6), 0, 0, 6.283); ctx.stroke(); }
    ctx.restore();
  }
  function drawWater(cam) {
    // animated shimmer on the painted water: short warm/teal glints that breathe (deterministic)
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 150; i++) {
      const h1 = ((i * 7919) % 1000) / 1000, h2 = ((i * 104729) % 1000) / 1000, y = WTOP - 120 + h2 * (WBOT - WTOP + 120);
      const x = lerp(xMin(Math.max(y, WTOP)) - 40, xMax(Math.max(y, WTOP)) + 40, h1) + Math.sin(G.t * 0.4 + i) * 10;
      const a = Math.max(0, Math.sin(G.t * 1.6 + i * 1.7)) * 0.32, warm = Math.abs(x - 700) < 140 && y < 560;
      ctx.globalAlpha = a; ctx.strokeStyle = warm ? '#ffe2a0' : '#9ff2dc'; ctx.lineWidth = 1.4;
      const L = 6 + h1 * 12; ctx.beginPath(); ctx.moveTo(x - L, y); ctx.lineTo(x + L, y); ctx.stroke();
    }
    ctx.restore();
    // drifting lily pads
    G.pads.forEach(pd => {
      const bob = Math.sin(G.t * 1.3 + pd.ph) * 1.2; ctx.save(); ctx.translate(pd.x, pd.y + bob); ctx.scale(1, 0.42); ctx.rotate(pd.ph);
      ctx.fillStyle = '#3f6b2c'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, pd.r, 0.35, 6.0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(160,200,90,0.55)'; ctx.beginPath(); ctx.arc(-pd.r * 0.25, -pd.r * 0.25, pd.r * 0.45, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(20,40,20,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, pd.r, 0.35, 6.0); ctx.stroke(); ctx.restore();
    });
    G.ripples.forEach(r => { const u = r.t / r.life; ctx.save(); ctx.globalAlpha = (1 - u) * 0.7; ctx.strokeStyle = '#eafcf6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r + u * 60, (r.r + u * 60) * 0.28, 0, 0, 6.283); ctx.stroke(); ctx.restore(); });
    // foam wake
    G.parts.forEach(q => { if (!q.foam) return; const u = q.t / q.life; ctx.globalAlpha = (1 - u) * 0.8; ctx.fillStyle = q.col; ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r * (1 + u * 2), q.r * 0.5 * (1 + u * 2), 0, 0, 6.283); ctx.fill(); });
    ctx.globalAlpha = 1;
  }
  function drawTelegraphs() {
    // RED: gator lunge arc (dashed) — the only red besides the spirit warning ring
    G.gators.forEach(g => {
      if (g.st !== 'tele' || g.hp <= 0) return; const u = clamp(1 - g.stT / 0.95, 0, 1), R = 120 + u * 70;
      ctx.save(); ctx.translate(g.x, g.y - 10); ctx.scale(1, 0.62);
      ctx.strokeStyle = RED; ctx.lineWidth = 5; ctx.setLineDash([16, 11]); ctx.lineDashOffset = -G.t * 60; ctx.globalAlpha = 0.82 + 0.18 * Math.sin(G.t * 22);
      ctx.beginPath(); ctx.arc(0, 0, R, g.dir - 0.55, g.dir + 0.55); ctx.stroke();
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, R * 0.7, g.dir - 0.4, g.dir + 0.4); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 0.9; ctx.fillStyle = RED;
      const tx = Math.cos(g.dir) * (R + 14), ty = Math.sin(g.dir) * (R + 14); ctx.beginPath();
      ctx.moveTo(tx + Math.cos(g.dir) * 16, ty + Math.sin(g.dir) * 16); ctx.lineTo(tx + Math.cos(g.dir + 2.2) * 12, ty + Math.sin(g.dir + 2.2) * 12); ctx.lineTo(tx + Math.cos(g.dir - 2.2) * 12, ty + Math.sin(g.dir - 2.2) * 12); ctx.fill();
      ctx.restore();
    });
  }
  function drawSpiritRings() {
    G.spirits.forEach(s => {
      if (s.st !== 'warn' || s.hp <= 0) return; const u = clamp(1 - s.stT / 0.85, 0, 1), y = s.y - 70 + Math.sin(G.t * 2 + s.ph) * 6;
      ctx.save(); ctx.strokeStyle = RED; ctx.globalAlpha = 0.8 + 0.2 * Math.sin(G.t * 26);
      ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(s.x, y, 78 - u * 36, 0, 6.283); ctx.stroke();
      ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.lineDashOffset = G.t * 40; ctx.beginPath(); ctx.arc(s.x, y, 96 - u * 30, 0, 6.283); ctx.stroke();
      ctx.restore();
    });
  }
  function drawHarpoon() {
    const h = G.harpoon; if (!h) return;
    ctx.save(); ctx.strokeStyle = 'rgba(225,200,150,0.9)'; ctx.lineWidth = 1.6;
    const mx = (h.ox + h.x) / 2, my = (h.oy + h.y) / 2 + 18 * (h.st === 'out' ? 1 : 0.3);
    ctx.beginPath(); ctx.moveTo(h.ox, h.oy); ctx.quadraticCurveTo(mx, my, h.x, h.y); ctx.stroke();
    const a = h.st === 'out' ? h.a : Math.atan2(h.oy - h.y, h.ox - h.x) + Math.PI;
    ctx.translate(h.x, h.y); ctx.rotate(a);
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-34, -2, 30, 4);
    const gr = ctx.createLinearGradient(-6, 0, 16, 0); gr.addColorStop(0, '#b8862f'); gr.addColorStop(1, '#ffe08a'); ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-4, -8); ctx.lineTo(2, 0); ctx.lineTo(-4, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawActors(cam) {
    const list = [];
    G.knees.forEach(k => list.push({ y: k.y, f: () => { ripple(k.x, k.y, 46 * k.s / 0.34, 0.25); drawSprite('cypress', k.x, k.y + 6, { s: k.s }); } }));
    G.chests.forEach(c => list.push({ y: c.y, f: () => { const b = Math.sin(G.t * 2 + c.ph) * 3; ripple(c.x, c.y, 36, 0.35); drawSprite('chest', c.x, c.y + b, { rot: Math.sin(G.t * 1.6 + c.ph) * 0.05, s: SPR.chest.s * (0.5 + 0.5 * c.spawnT) }); } }));
    G.gators.forEach(g => list.push({ y: g.y, f: () => {
      const sink = g.hp <= 0 ? g.sink : 1; if (sink <= 0) return;
      ripple(g.x, g.y, 70, 0.3);
      ctx.save(); if (g.hp <= 0) { ctx.beginPath(); ctx.rect(g.x - 200, g.y - 300, 400, 300 + 10 * sink); ctx.clip(); }
      const sq = g.st === 'lunge' ? -0.6 : g.st === 'tele' ? 0.35 + 0.25 * Math.sin(G.t * 30) : g.squash;
      if (g.hd == null) spine(g, 0);
      X().drawGator(ctx, { x: g.x, y: g.y + (1 - sink) * 80 + Math.sin(G.t * 2 + g.x) * 1.5, fx: g.fx, rH: g.rH, rT: g.rT, rL: g.rL }, SUN, { s: SPR.gator.s, sq, white: g.hitT > 0 ? 0.7 : 0, alpha: sink, rim: 0.55 * G.lighting });
      ctx.restore();
    } }));
    G.spirits.forEach(s => list.push({ y: s.y, f: () => {
      const a = s.hp <= 0 ? s.fade : 0.86 + 0.14 * Math.sin(G.t * 5 + s.ph), y = s.y + Math.sin(G.t * 2 + s.ph) * 6;
      ripple(s.x, s.y + 4, 30, 0.25 * a);
      drawSprite('spirit', s.x, y, { alpha: a, sq: Math.sin(G.t * 3 + s.ph) * 0.2, white: s.hitT > 0 ? 0.8 : 0, s: SPR.spirit.s * (s.hp <= 0 ? 1 + (1 - s.fade) * 0.4 : 1) });
    } }));
    const p = G.player;
    if (p) list.push({ y: p.y, f: () => {
      ripple(p.x, p.y + 4, 92, 0.35);
      const bob = Math.sin(G.t * 2.2) * 2.2, blink = G.inv > 0 && Math.floor(G.t * 16) % 2 === 0;
      const al = blink ? 0.45 : 1, A5 = X();
      A5.drawRaftStack(ctx, p.x, p.y + bob, p.hd, { alpha: al }, 'back');
      // carried haul: small painted chests riding on the deck (deck-local, rotate with the raft)
      G.haul.forEach((v, i) => { const o = A5.raftLocal(p.hd, 10 - i * 26, -34, DECK_H); drawSprite('chest', p.x + o.x, p.y + bob + o.y, { s: 0.15, alpha: al }); });
      const f = hunterFeet(p), held = !G.harpoon, gp = gripPos(p), up = Math.sin(p.aim) < -0.15;
      if (held && up) A5.drawHarpoonHeld(ctx, gp, p.aim);
      A5.drawHunter(ctx, { x: f.x, y: f.y, fx: p.hfx, lean: p.lean }, SUN, { s: HUNTER_S, sq: p.squash * 0.7, alpha: al, white: G.flash > 0 ? 0.6 : 0, rim: 0.5 * G.lighting });
      if (held && !up) A5.drawHarpoonHeld(ctx, gp, p.aim);
      A5.drawRaftStack(ctx, p.x, p.y + bob, p.hd, { alpha: al }, 'front');
    } });
    list.sort((a, b) => a.y - b.y).forEach(o => o.f());
  }
  function drawBolts() {
    G.bolts.forEach(b => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 18); gr.addColorStop(0, 'rgba(230,255,250,1)'); gr.addColorStop(0.4, 'rgba(90,240,210,0.8)'); gr.addColorStop(1, 'rgba(120,80,220,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(b.x, b.y, 18, 0, 6.283); ctx.fill(); ctx.restore(); });
  }
  function drawParts() {
    G.parts.forEach(q => { if (q.foam) return; const u = q.t / q.life; ctx.globalAlpha = 1 - u; ctx.fillStyle = q.col; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 - u * 0.5), 0, 6.283); ctx.fill(); });
    ctx.globalAlpha = 1;
    G.floats.forEach(f => { const u = f.t / f.life; ctx.save(); ctx.globalAlpha = Math.min(1, (1 - u) * 2); ctx.font = (f.big ? 'bold 34px ' : 'bold 20px ') + 'Georgia, serif'; ctx.textAlign = 'center';
      const sc = f.big ? 1 + Math.max(0, 0.3 - f.t) * 1.5 : 1; ctx.translate(f.x, f.y); ctx.scale(sc, sc);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(30,18,6,0.85)'; ctx.strokeText(f.txt, 0, 0); ctx.fillStyle = f.col; ctx.fillText(f.txt, 0, 0); ctx.restore(); });
  }
  function warmGlows() {
    // amber lantern pools (PaintCam on only)
    const p = G.player, L = [[DOCK.x - 82, DOCK.y - 181, 150], [DOCK.x + 84, DOCK.y - 132, 150]];
    if (p) { const lp = lanternPos(p); L.push([lp.x, lp.y, 120]); }
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    L.forEach(([x, y, r]) => { const fl = 0.85 + 0.15 * Math.sin(G.t * 9 + x); const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,196,96,' + (0.55 * fl * G.lighting) + ')'); gr.addColorStop(0.5, 'rgba(255,160,60,' + (0.18 * fl * G.lighting) + ')'); gr.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); });
    G.haul.length && p && (() => { const gr = ctx.createRadialGradient(p.x, p.y - 20, 0, p.x, p.y - 20, 110); gr.addColorStop(0, 'rgba(255,214,110,' + 0.35 * G.lighting + ')'); gr.addColorStop(1, 'rgba(255,214,110,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y - 20, 110, 0, 6.283); ctx.fill(); })();
    ctx.restore();
  }
  function mist() {
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 5; i++) { const x = ((i * 337 + G.t * (8 + i * 3)) % (WORLD.w + 600)) - 300, y = 300 + i * 85; const gr = ctx.createRadialGradient(x, y, 0, x, y, 260); gr.addColorStop(0, 'rgba(150,200,180,' + 0.07 * G.lighting + ')'); gr.addColorStop(1, 'rgba(150,200,180,0)'); ctx.fillStyle = gr; ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.3); ctx.translate(-x, -y); ctx.beginPath(); ctx.arc(x, y, 260, 0, 6.283); ctx.fill(); ctx.restore(); }
    ctx.restore();
  }
  function fireflies() {
    // a few drifting fireflies near the banks (environment life; motes in the shafts come from SurfaceSpell)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 26; i++) { const x = (i < 13 ? 120 + (i * 53) % 240 : WORLD.w - 380 + (i * 61) % 300) + Math.sin(G.t * 0.7 + i) * 30, y = 280 + (i * 97) % 420 + Math.cos(G.t * 0.9 + i * 2) * 18, a = Math.max(0, Math.sin(G.t * 2.3 + i * 3)) * G.lighting;
      ctx.globalAlpha = a * 0.9; ctx.fillStyle = '#fff1a0'; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 6.283); ctx.fill(); ctx.globalAlpha = a * 0.25; ctx.beginPath(); ctx.arc(x, y, 6, 0, 6.283); ctx.fill(); }
    ctx.restore();
  }
  // PaintCam actor bodies: device-px boxes, feet on the WATER, never above the canopy line
  function bodies(cam) {
    const K = G.K, out = [];
    const add = (name, x, y, s, padW, padH, flip) => {
      if (y < CANOPY_Y + 30) return;                        // horizon guard: no pad may sit in the canopy band
      const noCast = name === 'raft' || name === 'gator';   // EXP: posed/segmented actors get a grounded contact pad only (a flat silhouette cast would not match the pose)
      const im = noCast ? null : IMG[name]; if (!im && !noCast) return; const S = SPR[name], w = im ? im.naturalWidth * s : 200, h = im ? im.naturalHeight * s : 40;
      const sx = (x - cam.x) * K, sy = (y - cam.y) * K; if (sx < -300 || sx > cv.width + 300) return;
      const b = { x: sx, y: sy, w: w * K, h: h * K, padW: padW * K, padH: padH * K, flip: !!flip, name }; if (im) b.img = im; out.push(b);
    };
    const p = G.player; if (p) add('raft', p.x, p.y + 10, SPR.raft.s, 210, 40);
    G.gators.forEach(g => { if (g.hp > 0) add('gator', g.x, g.y + 6, SPR.gator.s, 170, 30); });
    G.spirits.forEach(s => { if (s.hp > 0) add('spirit', s.x, s.y + 6, SPR.spirit.s, 54, 10); });
    G.chests.forEach(c => add('chest', c.x, c.y + 2, SPR.chest.s, 56, 10));
    G.knees.forEach(k => add('cypress', k.x, k.y + 4, k.s, 80 * k.s / 0.34, 14));
    return out;
  }
  function emitters(cam) {
    if (!PC.ok || !ST.PAINTCAM.flameEmitter) return [];
    const K = G.K, out = [], sc = (x, y) => ({ x: (x - cam.x) * K, y: (y - cam.y) * K });
    const fl = 0.85 + 0.15 * Math.sin(G.t * 11);
    [[DOCK.x - 82, DOCK.y - 181], [DOCK.x + 84, DOCK.y - 132]].forEach(([x, y]) => { const q = sc(x, y); out.push(ST.PAINTCAM.flameEmitter({ cx: q.x, cy: q.y, w: 26 * K, h: 36 * K, k: 0.8 * fl * G.lighting })); });
    const p = G.player; if (p) { const lp = lanternPos(p), q = sc(lp.x, lp.y); out.push(ST.PAINTCAM.flameEmitter({ cx: q.x, cy: q.y, w: 20 * K, h: 28 * K, k: 0.75 * fl * G.lighting })); }
    // spirits glow at their own unlit teal/violet colour
    G.spirits.forEach(s => { if (s.hp <= 0) return; const im = IMG.spirit, S = SPR.spirit, w = im.naturalWidth * S.s, h = im.naturalHeight * S.s, y = s.y + Math.sin(G.t * 2 + s.ph) * 6; const q = sc(s.x - w * S.ax, y - h * S.ay); out.push({ img: im, x: q.x, y: q.y, w: w * K, h: h * K, k: 0.55 * G.lighting }); });
    G.bolts.forEach(b => { const q = sc(b.x, b.y); out.push(ST.PAINTCAM.flameEmitter({ cx: q.x, cy: q.y, w: 22 * K, h: 22 * K, k: 0.6 })); });
    return out;
  }
  function render() {
    const t0 = performance.now();
    const cam = camView(); G.cam = cam; const K = G.K;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0b1714'; ctx.fillRect(0, 0, cv.width, cv.height);
    const world = () => ctx.setTransform(K, 0, 0, K, -cam.x * K, -cam.y * K);
    const albedo = () => {
      world();
      if (PLATE) ctx.drawImage(PLATE, 0, 0, WORLD.w, WORLD.h);
      drawWater(cam);
      ctx.drawImage(IMG.dock, DOCK.x - IMG.dock.naturalWidth * DOCK.s * SPR.dock.ax, DOCK.y - IMG.dock.naturalHeight * DOCK.s * SPR.dock.ay, IMG.dock.naturalWidth * DOCK.s, IMG.dock.naturalHeight * DOCK.s);
      ripple(DOCK.bank.x + 30, DOCK.bank.y + 70, 60, 0.2);
      if (G.haul.length && G.mode === 'play') { ctx.save(); ctx.globalAlpha = 0.35 + 0.25 * Math.sin(G.t * 4); ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.ellipse(DOCK.bank.x, DOCK.bank.y + 40, DOCK.bank.r * 0.8, DOCK.bank.r * 0.3, 0, 0, 6.283); ctx.stroke(); ctx.restore(); }
      if (G.surfaceOn && SS.ok) { world(); SS.S.drawGrade(ctx, 640); }   // SurfaceSpell paintGrade: environment pass only
    };
    const ysort = () => { world(); drawActors(cam); drawTelegraphs(); drawSpiritRings(); drawBolts(); drawHarpoon(); };
    const light = () => {
      // game light stage (runs with PaintCam on or off, per P2): a soft warm late-day wash scaled by the Lighting slider
      if (G.lighting <= 0.001) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.22 * G.lighting;
      const g = ctx.createLinearGradient(0, 0, 0, cv.height); g.addColorStop(0, '#ffe7b0'); g.addColorStop(1, '#0e3a36'); ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore();
    };
    const fore = () => {
      world();
      if (G.paintOn && PC.ok) { warmGlows(); mist(); }
      if (G.surfaceOn && SS.ok) SS.S.drawShafts(ctx, 640, G.tick, 2.1 * G.lighting, {});   // SurfaceSpell lightShaft: beams, pools, motes
      fireflies(); drawParts();
    };
    if (PC.ok) {
      PC.kit.setOff(!G.paintOn);
      PC.kit.draw(ctx, G.t, bodies(cam), { albedo, ysort, light, fore, view: { ox: cam.x, oy: cam.y },
        underOpt: { actors: bodies(cam), crisp: 0, umbra: 0 }, overOpt: { hazeStrength: 0.30 * G.lighting, hazeStartY: (CANOPY_Y - cam.y) * K, hazeDesat: 0.1 }, emit: G.paintOn ? emitters(cam) : [] });
      G.pcStats = PC.kit.lastStats;
    } else { albedo(); ysort(); light(); fore(); }
    ctx.setTransform(G.K, 0, 0, G.K, 0, 0); drawHUD();
    G.frameMs = performance.now() - t0;
  }

  /* ---------------- HUD (timber + brass, no red) ---------------- */
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function timberPanel(x, y, w, h) {
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#4a321b'); g.addColorStop(1, '#2a1c0f');
    ctx.fillStyle = g; rr(x, y, w, h, 7); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#b8893c'; ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,220,150,0.25)'; rr(x + 4, y + 4, w - 8, h - 8, 5); ctx.stroke();
    ctx.fillStyle = '#d9a344'; [[x + 7, y + 7], [x + w - 7, y + 7], [x + 7, y + h - 7], [x + w - 7, y + h - 7]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a, b, 2.4, 0, 6.283); ctx.fill(); });
  }
  function coin(x, y, r) { const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r); g.addColorStop(0, '#fff2b0'); g.addColorStop(0.6, '#e5b23e'); g.addColorStop(1, '#9a6a1c'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); ctx.strokeStyle = '#6b4a14'; ctx.lineWidth = 1.5; ctx.stroke(); }
  function plank(x, y, on) {
    ctx.save(); ctx.globalAlpha = on ? 1 : 0.28; const g = ctx.createLinearGradient(0, y, 0, y + 16); g.addColorStop(0, '#b88a52'); g.addColorStop(1, '#6e4a26');
    ctx.fillStyle = g; rr(x, y, 46, 15, 3); ctx.fill(); ctx.strokeStyle = '#2c1c0c'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(40,24,10,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 4, y + 5); ctx.lineTo(x + 42, y + 5); ctx.moveTo(x + 4, y + 10); ctx.lineTo(x + 40, y + 10); ctx.stroke();
    ctx.fillStyle = '#d9b46a'; ctx.beginPath(); ctx.arc(x + 5, y + 7.5, 1.6, 0, 6.283); ctx.arc(x + 41, y + 7.5, 1.6, 0, 6.283); ctx.fill(); ctx.restore();
  }
  function drawHUD() {
    const VW = G.VW, VH = G.VH;
    if (G.mode !== 'title') {
      timberPanel(14, 12, 190, 66);
      ctx.font = 'bold 15px Georgia, serif'; ctx.fillStyle = '#f2dfb0'; ctx.textAlign = 'left'; ctx.fillText('BOUNTY', 30, 34);
      ctx.font = 'bold 27px Georgia, serif'; ctx.fillStyle = '#fff0c8'; ctx.fillText(fmt(G.score), 30, 64); coin(178, 52, 12);
      for (let i = 0; i < G.maxPlanks; i++) plank(16 + i * 54, 86, i < G.planks);
      if (G.haul.length) {
        const n = G.haul.length, m = 1 + 0.5 * n; timberPanel(14, 110, 150, 34);
        if (IMG.chest) ctx.drawImage(IMG.chest, 22, 113, 30, 30 * IMG.chest.naturalHeight / IMG.chest.naturalWidth);
        ctx.font = 'bold 15px Georgia, serif'; ctx.fillStyle = '#ffe08a'; ctx.fillText('x' + n + '  haul  x' + m.toFixed(1), 58, 132);
      }
      // harpoon cooldown badge (top-right)
      const cx = VW - 46, cy = 44, R = 30; ctx.save();
      ctx.fillStyle = 'rgba(30,22,12,0.82)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#b8893c'; ctx.stroke();
      const f = G.hcd / G.HCD; if (f > 0) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R - 2, -Math.PI / 2, -Math.PI / 2 + 6.283 * f); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = f > 0 ? '#9c8a66' : '#ffe08a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - 16, cy + 16); ctx.lineTo(cx + 14, cy - 14); ctx.stroke();
      ctx.fillStyle = f > 0 ? '#9c8a66' : '#ffe08a'; ctx.beginPath(); ctx.moveTo(cx + 19, cy - 19); ctx.lineTo(cx + 7, cy - 15); ctx.lineTo(cx + 15, cy - 7); ctx.fill();
      ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#f2dfb0'; ctx.fillText(f > 0 ? (G.hcd).toFixed(1) + 's' : 'READY', cx, cy + R + 14);
      // dash pip
      ctx.fillStyle = G.dashCd > 0 ? 'rgba(160,200,190,0.35)' : 'rgba(170,240,225,0.95)'; ctx.beginPath(); ctx.arc(cx - R - 12, cy + 18, 5, 0, 6.283); ctx.fill();
      ctx.restore();
      // wave + banner
      ctx.textAlign = 'center'; ctx.font = 'bold 14px Georgia, serif'; ctx.fillStyle = 'rgba(242,223,176,0.85)'; ctx.fillText('WAVE ' + G.wave + ' / 3', VW / 2, 26);
      if (G.bannerT > 0) { ctx.save(); ctx.globalAlpha = Math.min(1, G.bannerT * 1.5); ctx.font = 'bold 30px Georgia, serif'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,18,6,0.8)'; ctx.strokeText(G.banner, VW / 2, VH * 0.22); ctx.fillStyle = '#ffe08a'; ctx.fillText(G.banner, VW / 2, VH * 0.22); ctx.restore(); }
    }
    // tool toggle pill (bottom)
    const txt = '[1] SurfaceSpell ' + (G.surfaceOn ? 'ON' : 'OFF') + '   ·   [2] PaintCam v1.1 ' + (G.paintOn ? 'ON' : 'OFF');
    ctx.font = '12px Georgia, serif'; const w = ctx.measureText(txt).width + 26; ctx.fillStyle = 'rgba(20,16,10,0.55)'; rr(VW / 2 - w / 2, VH - 30, w, 20, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(184,137,60,0.6)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = '#e9d8ae'; ctx.textAlign = 'center'; ctx.fillText(txt, VW / 2, VH - 16);
    ctx.textAlign = 'left';
  }

  /* ---------------- window.__game: game first, kits merge (never clobber) ---------------- */
  function getState() {
    const p = G.player;
    return { ready: G.ready, mode: G.mode, t: +G.t.toFixed(3), tick: G.tick, wave: G.wave, score: G.score, haul: G.haul.length, planks: G.planks,
      player: p ? { x: +p.x.toFixed(1), y: +p.y.toFixed(1), vx: +p.vx.toFixed(1), vy: +p.vy.toFixed(1), face: p.face } : null,
      gators: G.gators.map(g => ({ x: +g.x.toFixed(1), y: +g.y.toFixed(1), hp: g.hp, st: g.st })), spirits: G.spirits.map(s => ({ x: +s.x.toFixed(1), y: +s.y.toFixed(1), hp: s.hp, st: s.st })),
      chests: G.chests.map(c => ({ x: +c.x.toFixed(1), y: +c.y.toFixed(1) })), harpoon: G.harpoon ? G.harpoon.st : null, hcd: +G.hcd.toFixed(2),
      toggles: { surface: G.surfaceOn, paintcam: G.paintOn }, lighting: G.lighting, packets: Object.assign({}, G.packets),
      errors: { surface: SS.err, paintcam: PC.err, game: G.err, ssBake: SS.ok ? SS.S.getState().errors : [] }, stats: Object.assign({}, G.stats),
      view: { cssW: G.cssW, cssH: G.cssH, VW: +G.VW.toFixed(1), VH: +G.VH.toFixed(1), K: +G.K.toFixed(3), canvasW: cv.width, canvasH: cv.height },
      cam: G.cam ? { x: +G.cam.x.toFixed(1), y: +G.cam.y.toFixed(1) } : null, pads: lastPads(), frameMs: +G.frameMs.toFixed(2),
      sprites: IMG_NAMES.map(n => ({ n, w: IMG[n] ? IMG[n].naturalWidth : 0, h: IMG[n] ? IMG[n].naturalHeight : 0 })), lookMode: 'Painted Pixels (Lane A 2.5D)', hook: G.hookInfo };
  }
  function lastPads() { if (!G.cam) return []; return bodies(G.cam).map(b => ({ n: b.name, yFrac: +(b.y / cv.height).toFixed(3) })); }
  const api = {
    game: 'bayou-bounty', version: '0.2.0-proposed', lookMode: 'Painted Pixels (Lane A 2.5D)',
    getState, play, restart: play, render, step(n) { n = n || 1; for (let i = 0; i < n; i++) step(1 / 60); render(); },
    setToggle, toggleFS, fire, dash, pause: pauseToggle, win, lose, events: () => G.events.slice(),
    input(o) { if (!o) return; if (o.type === 'key') onKey({ code: o.code, preventDefault() {} }, !!o.down); if (o.type === 'aim') { G.mouse.x = o.x; G.mouse.y = o.y; G.mouse.moved = 2.5; } },
    debug: {
      place(kind, x, y, extra) { const arr = kind === 'gator' ? G.gators : kind === 'spirit' ? G.spirits : kind === 'chest' ? G.chests : null; if (kind === 'player') { Object.assign(G.player, { x, y, vx: 0, vy: 0 }); return; } if (!arr) return; if (kind === 'gator') addGator(80); if (kind === 'spirit') addSpirit(3); if (kind === 'chest') addChest(); const e = arr[arr.length - 1]; Object.assign(e, { x, y }, extra || {}); return arr.length - 1; },
      clear() { G.gators = []; G.spirits = []; G.chests = []; G.bolts = []; G.floats = []; G.spawnQ = []; G.chestBudget = 0; G.hold = true; }, release() { G.hold = false; },
      setWave(n) { startWave(n); },
      pose(deg, bendDeg) { const a = deg * Math.PI / 180, b = (bendDeg || 0) * Math.PI / 180, p = G.player; p.hd = a; p.face = Math.cos(a) >= -0.01 ? 1 : -1; p.hfx = p.face; p.aim = a - 0.35 * p.face;
        G.gators.forEach(g => { g.hd = a; g.face = Math.cos(a) >= -0.01 ? 1 : -1; g.fx = g.face; const pitch = Math.max(-0.5, Math.min(0.5, Math.atan2(Math.sin(a) * 0.55, Math.abs(Math.cos(a)) + 0.15))); g.rH = pitch + b; g.rT = pitch; g.rL = pitch - b * 1.2; }); }, setScore(v) { G.score = v; }, freezeSpawns() { G.spawnQ = []; G.chestBudget = 0; }, G
    }
  };
  if (!root.__game || typeof root.__game !== 'object') root.__game = {};
  const kept = [];
  Object.keys(api).forEach(k => { if (Object.prototype.hasOwnProperty.call(root.__game, k)) kept.push(k); else root.__game[k] = api[k]; });

  /* ---------------- boot ---------------- */
  function loadImg(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img ' + src)); im.src = src; }); }
  let last = 0;
  function frame(ts) {
    const dt = Math.min(0.05, last ? (ts - last) / 1000 : 1 / 60); last = ts;
    try { if (G.mode !== 'pause') step(dt); render(); } catch (e) { G.err = String(e && e.stack || e); console.error(e); }
    requestAnimationFrame(frame);
  }
  async function boot() {
    try {
      layout();
      initSurface(); initPaintCam(); layout();
      const before = Object.keys(root.__game).slice();
      if (PC.ok && root.PaintCamHook) PC.hook = PaintCamHook.install({ getState: () => ({ preset: PC.kit.lookState().preset, on: G.paintOn, version: ST.PAINTCAM.version, stats: PC.kit.lastStats ? { light: PC.kit.lastStats.light, under: !!PC.kit.lastStats.under, over: !!PC.kit.lastStats.over } : null }) });
      const after = Object.keys(root.__game);
      G.hookInfo = { gameKeysKept: kept, surface: SS.hook, paintcamAdded: after.filter(k => before.indexOf(k) < 0), gameOwnedIntact: ['getState', 'step', 'input', 'pause'].every(k => root.__game[k] === api[k]) };
      const ims = await Promise.all(IMG_NAMES.map(n => loadImg('assets/sprites/' + n + '.png')));
      IMG_NAMES.forEach((n, i) => { IMG[n] = ims[i]; });
      X().build(IMG);
      PLATE = await loadImg('assets/plate/bayou-plate-v1.jpg');
      resetWorld(); G.ready = true; showOv('title');
      requestAnimationFrame(frame);
    } catch (e) { G.err = String(e && e.stack || e); console.error(e); }
  }
  boot();
})(window);
