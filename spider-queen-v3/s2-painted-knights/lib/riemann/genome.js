/* Creature genome: parse, validate, expand to a numeric "phenotype", blend, randomize.
   Plain browser script (also loads in node for testing). Exposes root.Genome. */
(function (root) {
  'use strict';

  const MAX_SEG = 12;
  const MAX_PAIRS = 12;
  const MAX_EYES = 8;

  // Gait presets: per-pair phase step, left/right offset, duty factor (fraction of cycle a foot is planted).
  const GAITS = {
    tripod:      { pairPhase: 0.5,  sidePhase: 0.5, duty: 0.55 },
    tetrapod:    { pairPhase: 0.5,  sidePhase: 0.5, duty: 0.62 },
    wave:        { pairPhase: 0.14, sidePhase: 0.5, duty: 0.68 },
    metachronal: { pairPhase: 0.14, sidePhase: 0.5, duty: 0.68 },
    trot:        { pairPhase: 0.5,  sidePhase: 0.5, duty: 0.55 },
    walk:        { pairPhase: 0.75, sidePhase: 0.5, duty: 0.72 },
    bound:       { pairPhase: 0.5,  sidePhase: 0.0, duty: 0.5 },
    biped:       { pairPhase: 0.0,  sidePhase: 0.5, duty: 0.58 },
    human:       { pairPhase: 0.0,  sidePhase: 0.5, duty: 0.62 },   // humanoid walk
    run:         { pairPhase: 0.0,  sidePhase: 0.5, duty: 0.40 }    // humanoid run (flight phase)
  };

  // Knee pole directions in the leg's local frame: [forward, up, outward].
  const KNEES = {
    up:      [0.0, 1.0, 0.55],
    out:     [0.0, 0.35, 1.0],
    forward: [1.0, 0.25, 0.12],
    back:    [-1.0, 0.25, 0.12]
  };

  const DEFAULTS = {
    body:   { segments: 5, length: 0.8, width: 0.22, height: 0.15, taper: 0.3, sizes: null, overlap: 1.35, lift: 0 },
    head:   { size: 0.15, length: 1.1, neck: 0, raise: 0, neckThickness: 0.55, eyes: 2, eyeSize: 0.04, pupils: true },
    legs:   { pairs: 3, attach: [0.2, 0.8], femur: 0.22, tibia: 0.26, thickness: 0.04, lengths: null,
              stance: 0.6, fan: 25, reach: 0.82, inset: 0.75, knee: 'up' },
    colors: { body: '#d08850', legs: '#5a2a18', accent: '#f0d090', eyes: '#40ffd0', pupil: '#081010', stripe: 0.15,
              top: '#6f7f9a', bottom: '#3a3f55', hair: '#3b2a1e' },
    gait:   { type: 'tripod', duty: null, pairPhase: null, sidePhase: null, stride: 1, stepHeight: 0.3, speed: 0.35, bob: 0.5,
              armSwing: null, sway: null, twist: null, lean: null }
  };

  const HUM_DEFAULTS = {
    height: 0.9, build: 0.5, headRatio: 0.135, legRatio: 0.5, armRatio: 0.34, shoulderWidth: 0.25, hipWidth: 0.17,
    neckRatio: 0.04, footScale: 1, handScale: 1, fingers: 4, fingerLength: 1, sleeve: 0.5, hair: 1, beard: 0,
    face: { eyes: 1, pupil: 1, nose: 1, ears: 1, earPoint: 0, brow: 0.3, jaw: 0.5, tusks: 0 }
  };

  const EXTRA_DEFAULTS = {
    antennae: { length: 0.3, curl: 0.3, thickness: 0.012 },
    horns:    { length: 0.2, curve: 0.5, spread: 0.6, thickness: 0.03 },
    tail:     { length: 0.4, segments: 4, thickness: 0.05, curl: 0.2, sway: 0.5 },
    wings:    { span: 0.3, chord: 0.1, angle: 20, flap: 0.5, rate: 1.5, attach: 0.3 },
    crown:    { points: 7, height: 0.3, radius: 1.0, thickness: 1.0 }   // SQ: ring of cones on a humanoid head (ACCENT material)
  };
  const EXTRAS = ['antennae', 'horns', 'tail', 'wings', 'crown'];

  // ---------- Polish layer: per-region surface detail, colour patterns and materials ----------
  // Regions are the 8 material slots. Detail = procedural displacement in the SDF; pattern = colour on top.
  const MATS = ['body', 'legs', 'accent', 'eyes', 'pupil', 'top', 'bottom', 'hair'];
  const DETAILS = ['none', 'wrinkles', 'scales', 'plates', 'chitin', 'muscle', 'skin', 'fur', 'hair', 'cloth', 'metal'];
  // default amplitude (world units for a ~1-unit creature) and spatial frequency (cycles per world unit)
  const DET_AF = { none: [0, 1], wrinkles: [0.0022, 45], scales: [0.0026, 95], plates: [0.0032, 26], chitin: [0.0024, 15],
    muscle: [0.0035, 20], skin: [0.0007, 120], fur: [0.0055, 210], hair: [0.0035, 160], cloth: [0.0026, 22], metal: [0.0016, 14] };
  const PATTERNS = ['none', 'stripes', 'spots', 'mottled', 'gradient', 'cells', 'bands'];
  const POSES = {                        // finger curl per finger (index, middle, ring, pinky, thumb) in radians-ish units
    relaxed: [0.45, 0.52, 0.58, 0.64, 0.3], fist: [1.45, 1.5, 1.5, 1.5, 0.95], open: [0.04, 0.04, 0.06, 0.08, 0.0],
    point: [0.04, 1.45, 1.5, 1.5, 0.85], claw: [0.95, 0.95, 0.95, 0.95, 0.6], grip: [1.05, 1.1, 1.15, 1.2, 0.7]
  };
  const REGION_DEFAULT = { detail: 'none', amount: 1, scale: 1, pattern: 'none', patternScale: 1, patternStrength: 0,
    roughness: 0.5, specular: 0.4, sss: 0, metal: 0, glow: 0, belly: 0 };
  /** Sensible polish defaults by body plan, used when a genome has no "polish" section (or leaves fields out). */
  function planPolish(g) {
    const R = (o) => Object.assign({}, REGION_DEFAULT, o);
    if (g.humanoid) return {
      body: R({ detail: 'skin', roughness: 0.5, specular: 0.35, sss: 0.8 }),
      legs: R({ detail: 'wrinkles', amount: 0.5, roughness: 0.42, specular: 0.45 }),
      accent: R({ roughness: 0.3, specular: 0.6, sss: 0.2 }),
      eyes: R({ roughness: 0.04, specular: 1, glow: 0.12 }),
      pupil: R({ roughness: 0.04, specular: 1, glow: 0.08 }),
      top: R({ detail: 'cloth', roughness: 0.8, specular: 0.15 }),
      bottom: R({ detail: 'cloth', roughness: 0.82, specular: 0.15 }),
      hair: R({ detail: 'hair', roughness: 0.48, specular: 0.5, sss: 0.15 })
    };
    if (g.legs && g.legs.pairs >= 3) return {           // arthropods: glossy chitin, faceted eyes
      body: R({ detail: 'chitin', roughness: 0.3, specular: 0.8, belly: 0.2 }),
      legs: R({ detail: 'chitin', amount: 0.8, roughness: 0.3, specular: 0.7 }),
      accent: R({ detail: 'chitin', amount: 0.6, roughness: 0.25, specular: 0.85 }),
      eyes: R({ detail: 'scales', amount: 0.35, scale: 4.5, roughness: 0.05, specular: 1, glow: 0.6 }),
      pupil: R({ roughness: 0.05, specular: 1, glow: 0.3 }),
      top: R({}), bottom: R({}), hair: R({ detail: 'fur' })
    };
    return {                                             // vertebrates: scaly hide, glossy eyes, pale belly
      body: R({ detail: 'scales', roughness: 0.45, specular: 0.4, sss: 0.25, belly: 0.45 }),
      legs: R({ detail: 'scales', amount: 0.8, roughness: 0.45, specular: 0.4, sss: 0.15 }),
      accent: R({ detail: 'wrinkles', amount: 0.6, roughness: 0.35, specular: 0.5 }),
      eyes: R({ roughness: 0.03, specular: 1, glow: 0.35 }),
      pupil: R({ roughness: 0.03, specular: 1, glow: 0.1 }),
      top: R({}), bottom: R({}), hair: R({ detail: 'fur' })
    };
  }
  function normalizePolish(src, g) {
    const sp = isObj(src) ? src : {}, base = planPolish(g), out = { regions: {} };
    const sr = isObj(sp.regions) ? sp.regions : {};
    for (const m of MATS) {
      const r = Object.assign({}, base[m], isObj(sr[m]) ? sr[m] : {});
      if (!DETAILS.includes(r.detail)) r.detail = base[m].detail;
      if (!PATTERNS.includes(r.pattern)) r.pattern = 'none';
      r.amount = num(r.amount, 1, 0, 3); r.scale = num(r.scale, 1, 0.2, 6);
      r.patternScale = num(r.patternScale, 1, 0.1, 10); r.patternStrength = num(r.patternStrength, 0, 0, 1);
      r.roughness = num(r.roughness, 0.5, 0.02, 1); r.specular = num(r.specular, 0.4, 0, 1.5); r.sss = num(r.sss, 0, 0, 1);
      r.metal = num(r.metal, 0, 0, 1); r.glow = num(r.glow, 0, 0, 2); r.belly = num(r.belly, 0, 0, 1);
      out.regions[m] = r;
    }
    const sec = (k, d) => Object.assign({}, d, isObj(sp[k]) ? sp[k] : {});
    const f = out.face = sec('face', { brow: 1, cheeks: 1, sockets: 1, eyelids: 1, lips: 1, nostrils: 1, chin: 1 });
    for (const k of Object.keys(f)) f[k] = num(f[k], 1, 0, 2);
    const e = out.expression = sec('expression', { smile: 0.15, mouthOpen: 0, blink: 0, blinkRate: 0.3, talk: 0 });
    e.smile = num(e.smile, 0.15, -1, 1); e.mouthOpen = num(e.mouthOpen, 0, 0, 1); e.blink = num(e.blink, 0, 0, 1);
    e.blinkRate = num(e.blinkRate, 0.3, 0, 2); e.talk = num(e.talk, 0, 0, 1);
    const hd = out.hands = sec('hands', { pose: 'relaxed', curl: 1, spread: 0.5 });
    if (!POSES[hd.pose]) hd.pose = 'relaxed';
    hd.curl = num(hd.curl, 1, 0, 2); hd.spread = num(hd.spread, 0.5, 0, 2);
    const sc = out.sculpt = sec('sculpt', { bulge: 1, crease: 1 });
    sc.bulge = num(sc.bulge, 1, 0, 2); sc.crease = num(sc.crease, 1, 0, 2);
    out.rim = num(sp.rim, 1, 0, 2);
    return out;
  }

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, d, lo, hi) {
    let x = isNum(v) ? v : d;
    if (lo !== undefined && lo !== null) x = Math.max(lo, x);
    if (hi !== undefined && hi !== null) x = Math.min(hi, x);
    return x;
  }
  function int(v, d, lo, hi) { return Math.round(num(v, d, lo, hi)); }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function frac(x) { return x - Math.floor(x); }
  const DEG = Math.PI / 180;

  function validHex(h) { return typeof h === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h.trim()); }
  function hexToLin(h) {
    h = h.trim().slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => Math.pow(c / 255, 2.2));
  }
  function hslToHex(hh, s, l) {
    hh = ((hh % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (hh < 60) { r = c; g = x; } else if (hh < 120) { r = x; g = c; } else if (hh < 180) { g = c; b = x; }
    else if (hh < 240) { g = x; b = c; } else if (hh < 300) { r = x; b = c; } else { r = c; b = x; }
    const to = v => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
  }

  /** Fill defaults and clamp every value into a safe range. Returns a new, clean genome object. */
  function normalize(src) {
    src = isObj(src) ? src : {};
    const g = { name: (typeof src.name === 'string' && src.name.trim()) ? src.name.trim().slice(0, 40) : 'Unnamed', version: 1 };
    const sec = k => Object.assign({}, DEFAULTS[k], isObj(src[k]) ? src[k] : {});
    const b = g.body = sec('body');
    b.segments = int(b.segments, 5, 1, MAX_SEG);
    b.length = num(b.length, 0.8, 0.1, 3);
    b.width = num(b.width, 0.22, 0.02, 1);
    b.height = num(b.height, 0.15, 0.02, 1);
    b.taper = num(b.taper, 0.3, 0, 0.9);
    b.overlap = num(b.overlap, 1.35, 0.5, 3);
    b.lift = num(b.lift, 0, -0.5, 1);
    b.sizes = Array.isArray(b.sizes) ? b.sizes.slice(0, MAX_SEG).map(x => num(x, 1, 0.05, 4)) : null;

    const h = g.head = sec('head');
    h.size = num(h.size, 0.15, 0.02, 0.6);
    h.length = num(h.length, 1.1, 0.5, 3);
    h.neck = num(h.neck, 0, 0, 1.5);
    h.raise = num(h.raise, 0, -30, 90);
    h.neckThickness = num(h.neckThickness, 0.55, 0.2, 1.5);
    h.eyes = int(h.eyes, 2, 0, MAX_EYES);
    h.eyeSize = num(h.eyeSize, 0.04, 0, 0.2);
    h.pupils = h.pupils !== false;

    const l = g.legs = sec('legs');
    l.pairs = int(l.pairs, 3, 1, MAX_PAIRS);
    l.attach = Array.isArray(l.attach) && l.attach.length >= 2
      ? [num(l.attach[0], 0.2, 0, 1), num(l.attach[1], 0.8, 0, 1)] : DEFAULTS.legs.attach.slice();
    l.femur = num(l.femur, 0.22, 0.02, 1.5);
    l.tibia = num(l.tibia, 0.26, 0.02, 1.5);
    l.thickness = num(l.thickness, 0.04, 0.005, 0.2);
    l.lengths = Array.isArray(l.lengths) ? l.lengths.slice(0, MAX_PAIRS).map(x => num(x, 1, 0.2, 3)) : null;
    l.stance = num(l.stance, 0.6, 0, 1);
    l.fan = num(l.fan, 25, -80, 80);
    l.reach = num(l.reach, 0.82, 0.3, 0.98);
    l.inset = num(l.inset, 0.75, 0, 1.5);
    const kneeOk = k => (typeof k === 'string' && KNEES[k]) || (Array.isArray(k) && k.length === 3 && k.every(isNum));
    if (Array.isArray(l.knee) && l.knee.length && !l.knee.every(isNum)) l.knee = l.knee.map(k => kneeOk(k) ? k : 'up');
    else if (!kneeOk(l.knee)) l.knee = 'up';

    const c = g.colors = sec('colors');
    for (const k of ['body', 'legs', 'accent', 'eyes', 'pupil', 'top', 'bottom', 'hair']) if (!validHex(c[k])) c[k] = DEFAULTS.colors[k];
    c.stripe = num(c.stripe, 0.15, 0, 0.8);

    const gt = g.gait = sec('gait');
    if (!GAITS[gt.type]) gt.type = 'tripod';
    gt.duty = isNum(gt.duty) ? clamp(gt.duty, 0.3, 0.9) : null;
    gt.pairPhase = isNum(gt.pairPhase) ? gt.pairPhase : null;
    gt.sidePhase = isNum(gt.sidePhase) ? gt.sidePhase : null;
    gt.stride = num(gt.stride, 1, 0.2, 3);
    gt.stepHeight = num(gt.stepHeight, 0.3, 0, 1);
    gt.speed = num(gt.speed, 0.35, 0, 3);
    gt.bob = num(gt.bob, 0.5, 0, 3);
    for (const k of ['armSwing', 'sway', 'twist']) gt[k] = isNum(gt[k]) ? clamp(gt[k], 0, 3) : null;
    gt.lean = isNum(gt.lean) ? clamp(gt.lean, -0.3, 0.8) : null;

    for (const k of EXTRAS) {
      if (!isObj(src[k])) { g[k] = null; continue; }
      const e = g[k] = Object.assign({}, EXTRA_DEFAULTS[k], src[k]);
      if (k === 'antennae') { e.length = num(e.length, 0.3, 0, 1.5); e.curl = num(e.curl, 0.3, -1, 1.5); e.thickness = num(e.thickness, 0.012, 0.003, 0.08); }
      if (k === 'horns') { e.length = num(e.length, 0.2, 0, 1.2); e.curve = num(e.curve, 0.5, -1, 1.5); e.spread = num(e.spread, 0.6, 0, 1.5); e.thickness = num(e.thickness, 0.03, 0.005, 0.2); }
      if (k === 'tail') { e.length = num(e.length, 0.4, 0, 2.5); e.segments = int(e.segments, 4, 1, 8); e.thickness = num(e.thickness, 0.05, 0.005, 0.3); e.curl = num(e.curl, 0.2, -1, 2); e.sway = num(e.sway, 0.5, 0, 3); }
      if (k === 'crown') { e.points = int(e.points, 7, 3, 12); e.height = num(e.height, 0.3, 0.05, 1); e.radius = num(e.radius, 1, 0.5, 1.6); e.thickness = num(e.thickness, 1, 0.3, 3); }
      if (k === 'wings') { e.span = num(e.span, 0.3, 0, 2); e.chord = num(e.chord, 0.1, 0.01, 0.8); e.angle = num(e.angle, 20, -60, 90); e.flap = num(e.flap, 0.5, 0, 1.5); e.rate = num(e.rate, 1.5, 0, 8); e.attach = num(e.attach, 0.3, 0, 1); }
    }
    if (isObj(src.humanoid)) {
      const sh = src.humanoid, hm = g.humanoid = Object.assign({}, HUM_DEFAULTS, sh);
      hm.height = num(hm.height, 0.9, 0.2, 3); hm.build = num(hm.build, 0.5, 0, 1);
      hm.headRatio = num(hm.headRatio, 0.135, 0.07, 0.35); hm.legRatio = num(hm.legRatio, 0.5, 0.25, 0.7);
      hm.armRatio = num(hm.armRatio, 0.34, 0.15, 0.6); hm.shoulderWidth = num(hm.shoulderWidth, 0.25, 0.1, 0.6);
      hm.hipWidth = num(hm.hipWidth, 0.17, 0.08, 0.4); hm.neckRatio = num(hm.neckRatio, 0.04, 0, 0.12);
      hm.footScale = num(hm.footScale, 1, 0.4, 2.5); hm.handScale = num(hm.handScale, 1, 0.4, 2.5);
      hm.fingers = num(hm.fingers, 4, 0, 4); hm.fingerLength = num(hm.fingerLength, 1, 0.4, 2.5);
      hm.sleeve = num(hm.sleeve, 0.5, 0, 1); hm.hair = num(hm.hair, 1, 0, 2); hm.beard = num(hm.beard, 0, 0, 1);
      const f = hm.face = Object.assign({}, HUM_DEFAULTS.face, isObj(sh.face) ? sh.face : {});
      f.eyes = num(f.eyes, 1, 0, 2.5); f.pupil = num(f.pupil, 1, 0, 2); f.nose = num(f.nose, 1, 0, 3);
      f.ears = num(f.ears, 1, 0, 3); f.earPoint = num(f.earPoint, 0, 0, 1); f.brow = num(f.brow, 0.3, 0, 1.5);
      f.jaw = num(f.jaw, 0.5, 0, 1.5); f.tusks = num(f.tusks, 0, 0, 0.6);
    } else g.humanoid = null;
    g.polish = normalizePolish(src.polish, g);
    return g;
  }

  /** Expand a genome into a flat numeric phenotype with fixed-size arrays (so any two can be blended). */
  function expand(gIn) {
    const g = normalize(gIn);
    const b = g.body, hd = g.head, lg = g.legs, gt = g.gait, co = g.colors;
    const P = { name: g.name };

    // --- body segments laid along the spine (arc length measured backward from the body front) ---
    const nSeg = b.segments;
    const segs = [];
    let sum = 0;
    for (let i = 0; i < nSeg; i++) {
      const t = nSeg === 1 ? 0.5 : i / (nSeg - 1);
      const taper = 1 - b.taper * Math.abs(t - 0.5) * 2;
      const sz = (b.sizes && isNum(b.sizes[i])) ? b.sizes[i] : 1;
      segs.push({ taper, sz });
      sum += sz;
    }
    let s = 0;
    const arcs = segs.map(sg => {
      const len = b.length * sg.sz / sum;
      const a = { c: s + len * 0.5, start: s, end: s + len, len, w: b.width * sg.taper * sg.sz, h: b.height * sg.taper * sg.sz };
      s += len;
      return a;
    });
    P.segS = []; P.segW = []; P.segH = []; P.segL = []; P.segP = [];
    for (let i = 0; i < MAX_SEG; i++) {
      const a = arcs[Math.min(i, nSeg - 1)];
      P.segS.push(a.c); P.segW.push(a.w); P.segH.push(a.h); P.segL.push(a.len * 0.5 * b.overlap); P.segP.push(i < nSeg ? 1 : 0);
    }
    P.bodyLength = b.length;
    const maxH = Math.max.apply(null, arcs.map(a => a.h));
    const atArc = arc => arcs.find(a => arc <= a.end) || arcs[arcs.length - 1];

    // --- legs ---
    const nP = lg.pairs;
    const gd = GAITS[gt.type];
    const pairPhase = gt.pairPhase !== null ? gt.pairPhase : gd.pairPhase;
    P.duty = gt.duty !== null ? gt.duty : gd.duty;
    P.sidePhase = frac(gt.sidePhase !== null ? gt.sidePhase : gd.sidePhase);
    const ls = i => (lg.lengths && isNum(lg.lengths[i])) ? lg.lengths[i] : 1;
    let Lmin = Infinity, Lsum = 0;
    for (let i = 0; i < nP; i++) { const L = (lg.femur + lg.tibia) * ls(i); Lmin = Math.min(Lmin, L); Lsum += L; }
    const Lmean = Lsum / nP;
    const hipBase = Lmin * lerp(0.9, 0.3, lg.stance);
    P.bodyY = hipBase + maxH * 0.35 + b.lift;
    P.legThick = lg.thickness;
    P.pairP = []; P.pairS = []; P.pairLat = []; P.pairHipY = []; P.pairL1 = []; P.pairL2 = [];
    P.pairRh = []; P.pairFan = []; P.pairPole = []; P.pairPhi = [];
    for (let i = 0; i < MAX_PAIRS; i++) {
      const idx = Math.min(i, nP - 1);
      const t = nP === 1 ? 0.5 : idx / (nP - 1);
      const arc = b.length * lerp(lg.attach[0], lg.attach[1], t);
      const seg = atArc(arc);
      const hipY = P.bodyY - seg.h * 0.35;
      const L1 = lg.femur * ls(idx), L2 = lg.tibia * ls(idx);
      const reach = lg.reach * (L1 + L2);
      let knee = Array.isArray(lg.knee) && !lg.knee.every(isNum) ? lg.knee[Math.min(idx, lg.knee.length - 1)] : lg.knee;
      const pole = Array.isArray(knee) ? knee.slice() : KNEES[knee].slice();
      P.pairP.push(i < nP ? 1 : 0);
      P.pairS.push(arc);
      P.pairLat.push(seg.w * lg.inset);
      P.pairHipY.push(hipY);
      P.pairL1.push(L1); P.pairL2.push(L2);
      // Rest reach: as wide as the genome asks, but shrunk until both ends of the stance stroke stay
      // within 88% of the leg's length, so the IK never has to stretch a planted foot.
      const fan = nP === 1 ? 0 : lg.fan * DEG * lerp(1, -1, t);
      const exc = 0.3 * Lmean * gt.stride;
      let rh = Math.sqrt(Math.max(reach * reach - hipY * hipY, 0));
      const worst = r => Math.max(
        Math.hypot(hipY, r * Math.cos(fan), r * Math.sin(fan) + exc),
        Math.hypot(hipY, r * Math.cos(fan), r * Math.sin(fan) - exc));
      for (let it = 0; it < 60 && rh > 0.005 && worst(rh) > 0.88 * (L1 + L2); it++) rh *= 0.96;
      P.pairRh.push(rh);
      P.pairFan.push(fan);
      P.pairPole.push(pole);
      P.pairPhi.push(frac(idx * pairPhase));
    }
    P.stepH = gt.stepHeight * Lmean;
    P.stride = 2 * 0.3 * Lmean * gt.stride / P.duty;
    P.speed = gt.speed;
    P.bob = gt.bob;

    // --- head ---
    P.headSize = hd.size; P.headLen = hd.length; P.neck = hd.neck; P.raise = hd.raise * DEG;
    P.neckThick = hd.neckThickness; P.eyeN = hd.eyes; P.eyeSize = hd.eyeSize; P.pupil = hd.pupils ? 1 : 0;

    // --- optional extras (absent = zero size, so morphs grow/shrink them) ---
    const an = g.antennae, ho = g.horns, ta = g.tail, wi = g.wings, cw = g.crown;
    P.crownN = cw ? cw.points : 0; P.crownH = cw ? cw.height : 0; P.crownR = cw ? cw.radius : 1; P.crownT = cw ? cw.thickness : 1;   // SQ crown
    P.antLen = an ? an.length : 0; P.antCurl = an ? an.curl : 0.3; P.antThick = an ? an.thickness : 0.012;
    P.hornLen = ho ? ho.length : 0; P.hornCurve = ho ? ho.curve : 0.5; P.hornSpread = ho ? ho.spread : 0.6; P.hornThick = ho ? ho.thickness : 0.03;
    P.tailLen = ta ? ta.length : 0; P.tailN = ta ? ta.segments : 3; P.tailThick = ta ? ta.thickness : 0.04; P.tailCurl = ta ? ta.curl : 0.2; P.tailSway = ta ? ta.sway : 0.5;
    P.wingSpan = wi ? wi.span : 0; P.wingChord = wi ? wi.chord : 0.08; P.wingAngle = (wi ? wi.angle : 20) * DEG;
    P.wingFlap = wi ? wi.flap : 0; P.wingRate = wi ? wi.rate : 1; P.wingAttach = wi ? wi.attach : 0.3;

    // --- colors (linear RGB) ---
    P.cTop = hexToLin(co.top); P.cBottom = hexToLin(co.bottom); P.cHair = hexToLin(co.hair);
    P.cBody = hexToLin(co.body); P.cLegs = hexToLin(co.legs); P.cAccent = hexToLin(co.accent);
    P.cEyes = hexToLin(co.eyes); P.cPupil = hexToLin(co.pupil); P.stripe = co.stripe;
    // --- humanoid (upright biped). Always computed (defaults = average adult) so any genome can blend with one. ---
    const hn = g.humanoid || normalize({ humanoid: {} }).humanoid, fc = hn.face;
    const H = hn.height, bd = hn.build, bw = 0.75 + 0.5 * bd, run = gt.type === 'run';
    const nz = (v, d) => (v === null || v === undefined) ? d : v;
    P.hum = g.humanoid ? 1 : 0;
    P.hH = H;
    P.hFootR = 0.02 * H * (0.8 + 0.4 * bd) * hn.footScale;
    P.hAnkle = Math.max(1.9 * P.hFootR, 0.03 * H);
    const legLen = hn.legRatio * H, Ls = Math.max(legLen - P.hAnkle, 0.05);
    P.hL1 = 0.52 * Ls; P.hL2 = 0.48 * Ls;
    P.hBaseY = P.hAnkle + 0.965 * Ls;
    P.hHeel = 0.035 * H * hn.footScale; P.hBall = 0.07 * H * hn.footScale; P.hToe = 0.125 * H * hn.footScale;
    P.hHeadH = hn.headRatio * H; P.hNeck = hn.neckRatio * H;
    P.hTorso = Math.max(H * (1 - hn.legRatio - hn.headRatio - hn.neckRatio), 0.1 * H);
    P.hHipHalf = hn.hipWidth * H / 2; P.hShoHalf = hn.shoulderWidth * H / 2;
    const T = P.hTorso;
    P.hChestX = 0.105 * H * bw; P.hChestY = 0.30 * T; P.hChestZ = 0.065 * H * bw;
    P.hWaistX = 0.085 * H * bw; P.hWaistY = 0.22 * T; P.hWaistZ = 0.058 * H * bw;
    P.hHipsX = P.hHipHalf * 1.15 + 0.01 * H * bw; P.hHipsY = 0.20 * T; P.hHipsZ = 0.063 * H * bw;
    P.hThigh0 = 0.042 * H * bw; P.hThigh1 = 0.029 * H * bw; P.hShin1 = 0.02 * H * bw;
    P.hUpArm0 = 0.026 * H * bw; P.hUpArm1 = 0.021 * H * bw; P.hFore1 = 0.015 * H * bw; P.hNeckR = 0.03 * H * bw;
    const Larm = hn.armRatio * H;
    P.hArmL1 = 0.54 * Larm; P.hArmL2 = 0.46 * Larm;
    P.hHeadX = 0.32 * P.hHeadH * (0.95 + 0.2 * bd); P.hHeadY = 0.5 * P.hHeadH; P.hHeadZ = 0.42 * P.hHeadH;
    P.hPalmL = 0.05 * H * hn.handScale; P.hPalmW = 0.045 * H * hn.handScale; P.hPalmT = 0.02 * H * hn.handScale;
    P.hFingL = 0.048 * H * hn.handScale * hn.fingerLength; P.hFingR = 0.0085 * H * hn.handScale * (0.8 + 0.4 * bd);
    P.hFingN = hn.fingers; P.hBuild = bd;
    P.hEye = fc.eyes * 0.07 * P.hHeadH; P.hPupil = fc.pupil; P.hNose = fc.nose; P.hEar = fc.ears; P.hEarPt = fc.earPoint;
    P.hBrow = fc.brow; P.hJaw = fc.jaw; P.hTusk = fc.tusks * P.hHeadH; P.hHair = hn.hair; P.hBeard = hn.beard; P.hSleeve = hn.sleeve;
    P.hDuty = gt.duty !== null ? gt.duty : (run ? 0.4 : 0.62);
    P.hStride = gt.stride * (run ? 2.2 : 1.15) * Math.max(legLen, 0.05);
    P.hStepH = gt.stepHeight * Ls * (run ? 0.9 : 0.5);
    P.hArmSwing = nz(gt.armSwing, 1) * (run ? 0.85 : 0.5);
    P.hArmReach = run ? 0.62 : 0.94; P.hCurl = run ? 1.1 : 0.4;
    P.hSway = nz(gt.sway, 1) * H * (run ? 0.008 : 0.02);
    P.hTwist = nz(gt.twist, 1) * (run ? 0.2 : 0.14);
    P.hLeanIdle = nz(gt.lean, 0); P.hLeanMove = run ? 0.2 : 0.03;
    // camera + steering helpers (blend like everything else)
    P.viewSize = g.humanoid ? 0.24 * H : b.length;
    P.centerY = g.humanoid ? 0.5 * H : P.bodyY * 0.8;
    P.centerS = g.humanoid ? 0 : b.length * 0.45;
    // --- polish layer (all numeric so morphs blend it; detail/pattern types are one-hot amplitude vectors) ---
    const pl = g.polish, Sz = g.humanoid ? H / 0.9 : clamp(b.length / 0.8, 0.5, 1.6);
    P.pDet = []; P.pDetF = []; P.pPat = []; P.pPatF = []; P.pM0 = []; P.pGlow = []; P.pBelly = [];
    for (const m of MATS) {
      const r = pl.regions[m], af = DET_AF[r.detail];
      const dv = DETAILS.map(() => 0); dv[DETAILS.indexOf(r.detail)] = r.detail === 'none' ? 0 : af[0] * r.amount * Sz;
      const pv = PATTERNS.map(() => 0); pv[PATTERNS.indexOf(r.pattern)] = r.pattern === 'none' ? 0 : r.patternStrength;
      P.pDet.push(dv); P.pDetF.push(af[1] * r.scale / Sz); P.pPat.push(pv); P.pPatF.push(8 * r.patternScale / Sz);
      P.pM0.push([r.roughness, r.specular, r.sss, r.metal]); P.pGlow.push(r.glow); P.pBelly.push(r.belly);
    }
    const fa = pl.face, ex = pl.expression, hp = pl.hands;
    P.fBrow = fa.brow; P.fCheek = fa.cheeks; P.fSocket = fa.sockets; P.fLid = fa.eyelids; P.fLips = fa.lips; P.fNostril = fa.nostrils; P.fChin = fa.chin;
    P.fSmile = ex.smile; P.fOpen = ex.mouthOpen; P.fBlink = ex.blink; P.fBlinkRate = ex.blinkRate; P.fTalk = ex.talk;
    P.hPose = POSES[hp.pose].map(c => c * hp.curl); P.hSpread = hp.spread;
    P.sBulge = pl.sculpt.bulge; P.sCrease = pl.sculpt.crease; P.pRim = pl.rim;
    P.vert = (!g.humanoid && lg.pairs <= 2) ? 1 : 0;      // vertebrate-style head (eyelids, mouth, nostrils)
    P.turnR = g.humanoid ? Math.max(0.55, 0.35 + 0.6 * gt.speed) : Math.max(0.55, b.length * 0.9 + P.tailLen * 0.3 + 0.35);
    return P;
  }

  function lerpPhase(a, b, t) { const d = frac(b - a + 0.5) - 0.5; return a + d * t; }
  function lerpAny(a, b, t, key) {
    if (typeof a === 'number' && typeof b === 'number') {
      return (key === 'sidePhase') ? lerpPhase(a, b, t) : lerp(a, b, t);
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.map((x, i) => key === 'pairPhi' ? lerpPhase(x, b[i], t) : lerpAny(x, b[i], t, key + '[]'));
    }
    return t < 0.5 ? a : b;
  }
  /** Blend two phenotypes: t=0 gives a, t=1 gives b. Every field is continuous, so the creature morphs smoothly. */
  function blend(a, b, t) {
    const o = {};
    for (const k of Object.keys(a)) o[k] = lerpAny(a[k], b[k], t, k);
    o.name = t < 0.5 ? a.name : b.name;
    return o;
  }

  /** Make a plausible random genome. */
  function random(rng) {
    if (typeof rng !== 'function') throw new Error('Genome.random: rng is required (SE upgrade U1)');
    const r = (a, b) => a + (b - a) * rng();
    const pick = a => a[Math.floor(rng() * a.length)];
    const plan = pick(['insect', 'myriapod', 'arachnid', 'quadruped', 'biped', 'humanoid', 'humanoid']);
    const hue = r(0, 360);
    const colors = {
      body: hslToHex(hue, r(0.35, 0.8), r(0.3, 0.6)),
      legs: hslToHex(hue + r(-40, 40), r(0.3, 0.7), r(0.15, 0.4)),
      accent: hslToHex(hue + 180 + r(-30, 30), r(0.5, 0.9), r(0.6, 0.8)),
      eyes: hslToHex(r(0, 360), 0.9, r(0.5, 0.7)),
      pupil: '#080808',
      stripe: r(0, 0.35)
    };
    const syll = ['zor', 'pli', 'ka', 'mun', 'dex', 'vo', 'skri', 'ba', 'tul', 'nix', 'ro', 'fen'];
    const name = (pick(syll) + pick(syll) + pick(syll)).replace(/^./, c => c.toUpperCase());
    const g = { name, colors };
    const maybe = (p, obj) => rng() < p ? obj : null;
    if (plan === 'insect' || plan === 'myriapod') {
      const many = plan === 'myriapod';
      const segs = many ? Math.round(r(6, 12)) : Math.round(r(2, 7));
      g.body = { segments: segs, length: many ? r(0.9, 1.6) : r(0.45, 0.9), width: r(0.12, 0.28), height: r(0.07, 0.16), taper: r(0.1, 0.5) };
      g.head = { size: r(0.08, 0.16), length: r(0.8, 1.3), eyes: pick([2, 2, 4]), eyeSize: r(0.02, 0.045), pupils: rng() < 0.6 };
      const L = r(0.18, 0.32);
      g.legs = { pairs: many ? Math.round(r(5, 12)) : 3, attach: [r(0.05, 0.2), r(0.7, 0.95)], femur: L * r(0.4, 0.5), tibia: L * r(0.5, 0.6),
        thickness: r(0.015, 0.04), stance: r(0.5, 0.85), fan: r(10, 40), knee: 'up' };
      g.gait = many ? { type: 'wave', pairPhase: r(0.08, 0.2), speed: r(0.3, 0.6), stepHeight: r(0.2, 0.4) }
                    : { type: 'tripod', speed: r(0.3, 0.55), stepHeight: r(0.25, 0.45) };
      g.antennae = maybe(0.8, { length: r(0.15, 0.45), curl: r(0, 0.6) });
      g.horns = maybe(0.3, { length: r(0.08, 0.25), curve: r(0.3, 1), spread: r(0.3, 0.9), thickness: r(0.015, 0.035) });
      g.tail = maybe(0.3, { length: r(0.08, 0.3), segments: 2, thickness: r(0.02, 0.05), curl: r(0, 0.6) });
      g.wings = maybe(0.25, { span: r(0.25, 0.6), chord: r(0.08, 0.16), angle: r(10, 40), flap: r(0.2, 0.7), rate: r(0.6, 3) });
    } else if (plan === 'arachnid') {
      g.body = { segments: 2, sizes: [r(0.6, 0.85), r(1.1, 1.6)], length: r(0.45, 0.75), width: r(0.15, 0.24), height: r(0.12, 0.18), taper: 0 };
      g.head = { size: r(0.06, 0.1), length: 0.9, eyes: pick([4, 6, 8]), eyeSize: r(0.015, 0.028), pupils: false };
      const L = r(0.55, 0.9);
      g.legs = { pairs: 4, attach: [0.07, 0.32], femur: L * 0.45, tibia: L * 0.55, lengths: [r(1, 1.2), 1, r(0.85, 1), r(0.95, 1.15)],
        thickness: r(0.018, 0.032), stance: r(0.75, 0.95), fan: r(40, 60), knee: 'up' };
      g.gait = { type: 'tetrapod', speed: r(0.35, 0.6), stepHeight: r(0.18, 0.3) };
      g.horns = maybe(0.3, { length: r(0.05, 0.12), curve: 1.2, spread: 0.3, thickness: 0.02 });
    } else if (plan === 'quadruped') {
      g.body = { segments: Math.round(r(2, 4)), length: r(0.6, 1.0), width: r(0.14, 0.24), height: r(0.15, 0.24), taper: r(0.05, 0.25) };
      g.head = { size: r(0.1, 0.16), length: r(1.0, 1.6), neck: r(0.08, 0.35), raise: r(15, 50), eyes: 2, eyeSize: r(0.022, 0.035) };
      const L = r(0.4, 0.7);
      g.legs = { pairs: 2, attach: [r(0.05, 0.15), r(0.82, 0.95)], femur: L * 0.48, tibia: L * 0.52, thickness: r(0.04, 0.07),
        stance: r(0.05, 0.3), fan: 0, reach: 0.8, inset: 0.6, knee: ['forward', 'back'] };
      g.gait = { type: pick(['trot', 'trot', 'walk', 'bound']), speed: r(0.4, 0.75), stepHeight: r(0.15, 0.3), stride: r(0.9, 1.3), bob: r(0.4, 1) };
      g.horns = maybe(0.5, { length: r(0.1, 0.3), curve: r(0.2, 0.9), spread: r(0.4, 0.9), thickness: r(0.025, 0.045) });
      g.tail = maybe(0.85, { length: r(0.2, 0.6), segments: Math.round(r(3, 6)), thickness: r(0.025, 0.06), curl: r(0, 0.8) });
      g.antennae = maybe(0.15, { length: r(0.1, 0.25), curl: r(0, 0.5) });
    } else if (plan === 'humanoid') {
      const kind = pick(['person', 'person', 'brute', 'small', 'tall', 'robot']);
      const skins = ['#f0c8a0', '#e0ac8a', '#c68a60', '#9a6840', '#6e4630', '#8fae4a', '#6a9a4a', '#a0b8d8', '#c8a0e0'];
      const hh = { person: [0.75, 1.0], brute: [0.95, 1.2], small: [0.4, 0.62], tall: [1.0, 1.15], robot: [0.8, 1.1] }[kind];
      const build = { person: [0.2, 0.8], brute: [0.8, 1], small: [0.1, 0.9], tall: [0, 0.25], robot: [0.3, 0.9] }[kind];
      const hum = {
        height: r(hh[0], hh[1]), build: r(build[0], build[1]),
        headRatio: kind === 'small' ? r(0.16, 0.24) : r(0.11, 0.15),
        legRatio: kind === 'small' ? r(0.38, 0.46) : kind === 'tall' ? r(0.52, 0.57) : r(0.44, 0.52),
        armRatio: kind === 'brute' ? r(0.38, 0.44) : kind === 'small' ? r(0.36, 0.44) : r(0.32, 0.37),
        shoulderWidth: kind === 'brute' ? r(0.32, 0.4) : kind === 'tall' ? r(0.19, 0.23) : r(0.22, 0.3),
        hipWidth: r(0.14, 0.21), neckRatio: r(0.02, 0.06), footScale: r(0.85, 1.25), handScale: r(0.9, 1.3),
        fingers: kind === 'robot' ? 0 : 4, fingerLength: r(0.8, 1.6), sleeve: pick([0, 0.5, 1]),
        hair: kind === 'robot' ? 0 : pick([0, 0.6, 1, 1.4]), beard: rng() < 0.2 ? 1 : 0,
        face: { eyes: r(0.8, 1.6), pupil: kind === 'robot' ? 0 : r(0.7, 1.2), nose: kind === 'robot' ? 0 : r(0.6, 2),
          ears: kind === 'robot' ? 0 : r(0.7, 2.2), earPoint: kind === 'tall' || kind === 'small' ? r(0.4, 1) : r(0, 0.3),
          brow: kind === 'brute' ? r(0.6, 1.1) : r(0, 0.5), jaw: kind === 'brute' ? r(0.8, 1.2) : r(0.2, 0.7),
          tusks: kind === 'brute' && rng() < 0.7 ? r(0.12, 0.3) : 0 }
      };
      g.humanoid = hum;
      const skin = kind === 'robot' ? hslToHex(hue, 0.1, 0.6) : pick(skins);
      g.colors.body = skin;
      g.colors.top = hslToHex(hue + r(-30, 30), r(0.3, 0.7), r(0.3, 0.55));
      g.colors.bottom = hslToHex(hue + r(120, 220), r(0.2, 0.5), r(0.2, 0.35));
      g.colors.hair = hslToHex(r(10, 50), r(0.3, 0.8), r(0.1, 0.55));
      g.colors.legs = hslToHex(hue, 0.3, r(0.1, 0.25));
      g.colors.eyes = kind === 'robot' ? hslToHex(r(150, 220), 1, 0.65) : '#f4f4ec';
      g.colors.pupil = kind === 'robot' ? g.colors.eyes : hslToHex(r(20, 220), 0.6, r(0.2, 0.4));
      g.gait = { type: (kind === 'small' || rng() < 0.2) ? 'run' : 'human', speed: 0, stride: r(0.95, 1.15), stepHeight: r(0.18, 0.3),
        sway: r(0.4, 1.4), twist: r(0.4, 1.3), armSwing: r(0.6, 1.2), lean: kind === 'brute' || kind === 'small' ? r(0.08, 0.22) : r(0, 0.05) };
      g.gait.speed = (g.gait.type === 'run' ? r(0.8, 1.3) : r(0.4, 0.6)) * Math.sqrt(hum.height / 0.9);
      if (kind === 'robot') g.antennae = { length: r(0.08, 0.16), curl: 0.2, thickness: 0.011 };
      if (kind === 'brute' && rng() < 0.3) g.horns = { length: r(0.05, 0.12), curve: 0.6, spread: 0.7, thickness: 0.016 };
      delete g.body; delete g.head; delete g.legs;
    } else {
      g.body = { segments: Math.round(r(1, 3)), length: r(0.35, 0.6), width: r(0.12, 0.2), height: r(0.14, 0.2), taper: r(0, 0.25) };
      g.head = { size: r(0.08, 0.13), length: r(1.1, 1.8), neck: r(0.15, 0.4), raise: r(35, 65), eyes: 2, eyeSize: r(0.022, 0.032) };
      const L = r(0.5, 0.8);
      g.legs = { pairs: 1, attach: [0.55, 0.55], femur: L * 0.47, tibia: L * 0.53, thickness: r(0.04, 0.065), stance: r(0.05, 0.25),
        fan: 0, reach: 0.78, inset: 0.6, knee: 'back' };
      g.gait = { type: 'biped', speed: r(0.45, 0.8), stepHeight: r(0.18, 0.3), bob: r(0.6, 1.4) };
      g.tail = maybe(0.85, { length: r(0.4, 0.8), segments: Math.round(r(4, 7)), thickness: r(0.05, 0.1), curl: r(-0.1, 0.4) });
      g.wings = maybe(0.5, { span: r(0.18, 0.5), chord: r(0.06, 0.14), angle: r(10, 35), flap: r(0.2, 0.6), rate: r(0.8, 2.5), attach: 0.25 });
      g.horns = maybe(0.25, { length: r(0.06, 0.15), curve: r(-0.3, 0.6), spread: 0.4, thickness: 0.02 });
    }
    // strip null extras for cleaner JSON
    for (const k of EXTRAS) if (!g[k]) delete g[k];
    return roundDeep(normalizeForExport(g));
  }

  function normalizeForExport(g) {
    const n = normalize(g);
    for (const k of EXTRAS) if (!n[k]) delete n[k];
    if (!n.humanoid) delete n.humanoid; else { delete n.body; delete n.head; delete n.legs; }
    for (const sec of ['body', 'legs']) if (n[sec]) for (const k of Object.keys(n[sec])) if (n[sec][k] === null) delete n[sec][k];
    for (const k of Object.keys(n.gait)) if (n.gait[k] === null) delete n.gait[k];
    return n;
  }
  function roundDeep(v) {
    if (typeof v === 'number') return Math.round(v * 1000) / 1000;
    if (Array.isArray(v)) return v.map(roundDeep);
    if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = roundDeep(v[k]); return o; }
    return v;
  }

  root.Genome = {
    MAX_SEG, MAX_PAIRS, MAX_EYES, GAITS, KNEES, DEFAULTS, EXTRA_DEFAULTS, MATS, DETAILS, PATTERNS, POSES,
    normalize, expand, blend, random, normalizeForExport, roundDeep, hslToHex
  };
})(typeof window !== 'undefined' ? window : globalThis);
