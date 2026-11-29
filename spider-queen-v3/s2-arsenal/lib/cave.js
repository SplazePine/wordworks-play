/* Spider Queen v3: the 2.5D cave stack. OUR game code that drives three arsenal spells (copies in lib/arsenal/):
     Tilespell (ST.TILE)  -> the stone floor (terrain, blends, decals, worn lanes, wall face, shading, torch pools), baked once
                             on a flat top-down canvas and projected row by row into the tilted 2.5D floor
     light2d  (ST.L2)     -> real cave darkness, warm flickering torch pools, hero lanterns, the Queen's eerie gold glow, mist,
                             glowing web strands; strength follows the Esc "Lighting" slider
     Firespell (ST.FS)    -> wall-torch flames, rising embers, drifting motes, hit sparks, web / hatch / egg pops
   2.5D rules from the 2.5D report: y-sorted sprites, blob contact shadows, one shared light over a real lit floor, distance haze,
   dark foreground rim + vignette. Everything here is LOOK ONLY (own seeded RNG, never touches the game simulation).
   No red anywhere (red is reserved for the egg-raid attack warnings in index.html). */
(function (root) {
  'use strict';
  const Cave = root.Cave = { ok: false, err: '', parts: {} };
  let E = null;                       // env from the game: C, W, H, V, WW, WD, px, kOf, gOf, G1, RATIO, clamp
  const CELL = 24;
  function mul32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a, b, c) { let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  function vnoise(x, y, s) { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0, s), b = hash(x0 + 1, y0, s), c = hash(x0, y0 + 1, s), d = hash(x0 + 1, y0 + 1, s); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; }
  const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ------------------------------------------------------------------ torches (wall sconces): world x on the back wall
  const TORCH_X = [130, 360, 600, 830];

  // ------------------------------------------------------------------ Tilespell: the floor
  const TILES = [
    '# Spider Queen cave floor (Tilespell 1.3 text). Names are data; cells are 24 world units.',
    'size ' + CELL, 'seed 11', 'chunk 6', 'blend 5',
    'terrain flag glyphs . color #4b4358 #3f3850 rank 0',
    'terrain moss glyphs m color #39483f #2f3c37 rank 1',
    'terrain rubble glyphs r color #3a3445 #302b3a rank 1',
    'terrain wall glyphs # color #26212f #1e1a27 rank 3 wall #120f19',
    'base #4d4560 #433b55 #372f48 scale 26 detail 5',
    'road path width 1.9 color #6b6070 #5e5463 edge 5 creep #36443b 4 stone 13 jitter 0.4 gaps 0.25 ragged 2',
    'ribbon path lanes',
    'decal pebble on flag,rubble,moss density 0.30 color #8d8298 size 1 3',
    'decal pit on flag density 0.18 color #241e2e size 2 3',
    'decal crack on flag,rubble density 0.10 color #1c1724 size 3 5',
    'decal tuft on moss density 0.35 color #55715a size 2 4 sway 1.2 2.4',
    'decal glowcap on moss density 0.05 color #7fd6c0 size 2 3',
    'decal bone on flag,rubble density 0.025 color #cfc7b4 size 3 5',
    'shade wall wall 30 0.55',
    'shade far 150 0.45',
    'pool torch r 6 color #ffb05c a 0.34',
    'prop torch color #ffb05c size 4 4'
  ].join('\n');

  function floorGlyph(NX, NY, lanePts) {
    return function (x, yUp) {
      const row = NY - 1 - yUp, wx = (x + 0.5) * CELL, wy = (row + 0.5) * CELL;
      if (row === 0) return '#';
      const edge = Math.min(wx, E.WW - wx, E.WD - wy) < 70 || wy < 60;
      const n = vnoise(wx / 85, wy / 70, 3), n2 = vnoise(wx / 40 + 9, wy / 40, 4);
      if (n > (edge ? 0.58 : 0.74)) return 'm';
      if (n2 > (edge ? 0.64 : 0.8)) return 'r';
      return '.';
    };
  }

  function buildFloor() {
    const ST = root.ST; if (!ST || !ST.TILE) throw new Error('Tilespell missing');
    const NX = Math.round(E.WW / CELL), NY = Math.ceil(E.WD / CELL);
    // lanes in Tilespell cell units (y up): the same worn paths the heroes walk, ending at the egg nest
    const ec = E.C.eggs.center;
    const lanes = E.C.lanes.map(l => ({ points: l.concat([[ec.x, ec.y]]).map(p => [p[0] / CELL, NY - p[1] / CELL]), w: 1.9 }));
    const map = { w: NX, h: NY, glyph: floorGlyph(NX, NY), lanes: () => lanes };
    const props = TORCH_X.map(x => ({ kind: 'torch', x: x / CELL - 0.5, y: NY - 1.2, w: 1, h: 1 }));
    const tl = ST.TILE.create(TILES, { map, props });
    const flat = cnv(NX * CELL, NY * CELL), g = flat.getContext('2d');
    tl.draw(g, { x: 0, y: 0, w: flat.width, h: flat.height }, 0);
    Cave.parts.tilespell = { cells: NX + 'x' + NY, bakes: tl.stats().bakes, errors: tl.problems ? Object.keys(tl.problems()) : [] };
    Cave.flat = flat;
  }

  // paint the flat floor into the 2.5D floor trapezoid, row by row (far rows narrower and compressed)
  function paintFloor(b) {
    const { V, WW, WD, kOf, gOf, G1, W } = E, y0 = V.yTop, y1 = Math.round(V.yTop + V.floorH * gOf(1) / G1), fh = Cave.flat.height;
    b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high';
    let vLo = 0;
    for (let sy = y0; sy < y1; sy++) {            // invert sy -> world y with a small bisection
      const target = (sy + 0.5 - y0) * G1 / V.floorH; let lo = 0, hi = 1;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (gOf(m) < target) lo = m; else hi = m; }
      const v = (lo + hi) / 2, wy = v * WD, k = kOf(wy), step = Math.max(1, (WD * (v - vLo)) * 1.6); vLo = v;
      const sy0 = Math.max(0, Math.min(fh - step, wy * (fh / WD) - step / 2));
      b.drawImage(Cave.flat, 0, sy0, WW, step, E.W / 2 - WW * k / 2, sy, WW * k, 1.2);
    }
  }

  // ------------------------------------------------------------------ the back wall, pillars, stalactites (code-first)
  function paintWall(b) {
    const { W, V } = E, r = mul32(4242), top = V.yTop;
    let gr = b.createLinearGradient(0, 0, 0, top + 6); gr.addColorStop(0, '#0a0810'); gr.addColorStop(0.6, '#1d1727'); gr.addColorStop(1, '#2c2438');
    b.fillStyle = gr; b.fillRect(0, 0, W, top + 6);
    // stone courses: irregular blocks, a lit top edge and a dark bottom edge on each
    for (let row = 0, y = 4; y < top + 4; row++) {
      const h = 17 + r() * 9; let x = -r() * 40;
      while (x < W) {
        const w = 38 + r() * 58, sh = (r() - 0.5) * 0.12, depth = Math.min(1, y / top);
        const base = 26 + depth * 22 + sh * 100;
        b.fillStyle = 'rgb(' + (base * 0.95 | 0) + ',' + (base * 0.85 | 0) + ',' + (base * 1.2 | 0) + ')';
        b.beginPath(); b.roundRect(x + 1, y + 1, w - 2, h - 2, 4); b.fill();
        b.fillStyle = 'rgba(255,240,255,' + (0.05 + 0.04 * depth) + ')'; b.fillRect(x + 3, y + 1, w - 6, 1.5);
        b.fillStyle = 'rgba(0,0,0,0.35)'; b.fillRect(x + 3, y + h - 2.5, w - 6, 2);
        x += w;
      }
      y += h;
    }
    // soft rock mottling so the courses read as cave rock, not brick
    for (let i = 0; i < 40; i++) { const x = r() * W, y = r() * top, rad = 20 + r() * 50; b.fillStyle = 'rgba(' + (12 + r() * 22 | 0) + ',8,' + (24 + r() * 26 | 0) + ',0.30)'; b.beginPath(); b.ellipse(x, y, rad, rad * 0.5, 0, 0, 7); b.fill(); }
    // stalactites across the top
    for (let x = -10; x < W + 20; x += 26 + r() * 40) {
      const hh = 26 + r() * 62, ww = 10 + r() * 16, lx = x + (r() - 0.5) * 8;
      b.fillStyle = '#0c0912'; b.beginPath(); b.moveTo(x - ww, -2); b.lineTo(x + ww, -2); b.lineTo(lx, hh); b.closePath(); b.fill();
      b.fillStyle = 'rgba(150,130,190,0.16)'; b.beginPath(); b.moveTo(x + ww * 0.1, -2); b.lineTo(x + ww, -2); b.lineTo(lx + 1, hh - 3); b.closePath(); b.fill();
    }
    // wall base: contact shadow where the wall meets the floor + a lit lip
    gr = b.createLinearGradient(0, top - 26, 0, top + 4); gr.addColorStop(0, 'rgba(8,5,14,0)'); gr.addColorStop(1, 'rgba(8,5,14,0.65)'); b.fillStyle = gr; b.fillRect(0, top - 26, W, 30);
  }

  // sconces (bracket + dark bowl); the flames themselves are Firespell + additive cores
  function sconceY() { return E.V.yTop - 36; }
  function drawSconces(ctx) {
    for (const wx of TORCH_X) {
      const [sx] = E.px(wx, 0), y = sconceY();
      ctx.fillStyle = '#17121d'; ctx.fillRect(sx - 2.5, y + 8, 5, 26);
      ctx.fillStyle = '#2b2234'; ctx.beginPath(); ctx.moveTo(sx - 9, y + 4); ctx.lineTo(sx + 9, y + 4); ctx.lineTo(sx + 5, y + 14); ctx.lineTo(sx - 5, y + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,200,130,0.35)'; ctx.fillRect(sx - 9, y + 3, 18, 1.5);
    }
  }

  Cave.drawSconces = drawSconces;
  Cave.dbg = () => ({ L2, L2S });
  // ------------------------------------------------------------------ sprites: stalagmites + pillars (y-sorted with everything)
  const SPR = {};
  function stalagSprite(kind, w, h, seed) {
    const key = kind + w + 'x' + h + 's' + seed; if (SPR[key]) return SPR[key];
    const r = mul32(seed), c = cnv(Math.ceil(w * 1.4), Math.ceil(h + 14)), g = c.getContext('2d'), cx = c.width / 2, by = h + 6;
    const lean = (r() - 0.5) * w * 0.25, tip = [cx + lean, 4], L = [cx - w / 2, by], R = [cx + w / 2, by], M = [cx + (r() - 0.5) * w * 0.2, by - 2];
    const facet = (a, b2, c2, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.lineTo(c2[0], c2[1]); g.closePath(); g.fill(); };
    if (kind === 'pillar') {                 // a squat column with a cap and a base
      g.fillStyle = '#2a2336'; g.fillRect(cx - w * 0.34, 10, w * 0.68, h - 10);
      g.fillStyle = '#3a3150'; g.fillRect(cx - w * 0.34, 10, w * 0.2, h - 10);
      g.fillStyle = '#1b1624'; g.fillRect(cx + w * 0.1, 10, w * 0.24, h - 10);
      g.fillStyle = '#463c5e'; g.fillRect(cx - w * 0.5, 4, w, 10); g.fillRect(cx - w * 0.5, h - 4, w, 12);
      g.fillStyle = 'rgba(190,175,230,0.35)'; g.fillRect(cx - w * 0.5, 4, w, 2);
    } else {
      facet(L, tip, M, '#3a3150'); facet(M, tip, R, '#241e30');
      g.strokeStyle = 'rgba(190,175,230,0.45)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(L[0] + 1, L[1] - 1); g.lineTo(tip[0], tip[1]); g.stroke();
      g.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 4; i++) { const y = by - (i + 1) * h / 5; g.fillRect(cx - w * (0.4 - i * 0.08), y, w * (0.8 - i * 0.16), 1.6); }
    }
    SPR[key] = c; return c;
  }
  // [kind, world x, world y, width px at k=1, height px at k=1, seed]
  const PROPS = [
    ['pillar', 8, 62, 46, 170, 1], ['pillar', 952, 62, 46, 170, 2],
    ['stal', 30, 190, 30, 58, 3], ['stal', 938, 175, 34, 66, 4], ['stal', 14, 372, 40, 74, 5], ['stal', 950, 350, 36, 70, 6],
    ['stal', 70, 514, 46, 76, 7], ['stal', 150, 516, 28, 48, 8], ['stal', 806, 516, 30, 52, 9], ['stal', 892, 514, 48, 80, 10]
  ];
  Cave.sprites = function (list, ctx) {
    for (const [kind, wx, wy, w, h, seed] of PROPS) {
      list.push({ y: wy, draw() {
        const [sx, sy] = E.px(wx, wy), k = E.kOf(wy), s = stalagSprite(kind, w, h, seed), dw = s.width * k, dh = s.height * k;
        ctx.fillStyle = 'rgba(6,3,10,0.45)'; ctx.beginPath(); ctx.ellipse(sx + 3 * k, sy + 1, w * 0.62 * k, w * 0.2 * k, 0, 0, 7); ctx.fill();
        ctx.drawImage(s, sx - dw / 2, sy - dh + 8 * k, dw, dh);
      } });
    }
  };

  // ------------------------------------------------------------------ webs: static corner cobwebs painted into the background
  function cobweb(b, x, y, dirx, diry, size, alpha) {
    b.save(); b.translate(x, y); b.strokeStyle = 'rgba(232,230,250,' + alpha + ')'; b.lineWidth = 1;
    const n = 6, ang0 = Math.atan2(diry, dirx) - 0.9;
    for (let i = 0; i <= n; i++) { const a = ang0 + i * 1.8 / n; b.beginPath(); b.moveTo(0, 0); b.lineTo(Math.cos(a) * size, Math.sin(a) * size); b.stroke(); }
    for (let ring = 1; ring <= 5; ring++) {
      const rr = size * ring / 5.2; b.beginPath();
      for (let i = 0; i <= n; i++) { const a = ang0 + i * 1.8 / n, sag = i > 0 && i < n ? 0.88 : 1; const X = Math.cos(a) * rr * sag, Y = Math.sin(a) * rr * sag; i ? b.lineTo(X, Y) : b.moveTo(X, Y); }
      b.stroke();
    }
    b.restore();
  }

  Cave.paintBackground = function (b) {      // wall + projected floor + corner cobwebs; side rocks and the cave mouth stay in index.html
    paintWall(b);
    paintFloor(b);
    cobweb(b, 4, 0, 1, 1, 150, 0.30); cobweb(b, E.W - 4, 0, -1, 1, 150, 0.30);
    cobweb(b, 250, 0, 0.3, 1, 60, 0.18); cobweb(b, 712, 0, -0.3, 1, 70, 0.18);
  };

  // ------------------------------------------------------------------ light2d: the cave light
  let L2 = null, L2S = null;
  const AMB = [0.50, 0.47, 0.74];                 // dark violet cave ambient (multiplier = amb / 2.5, so ~0.2 .. 0.3 of albedo)
  const WARM = [1.0, 0.69, 0.36], GOLD = [1.0, 0.80, 0.30], COOL = [0.80, 0.88, 1.0], VIO = [0.62, 0.50, 1.0], DAY = [0.62, 0.78, 0.95];
  function initLight() {
    const ST = root.ST; if (!ST || !ST.L2) throw new Error('light2d missing');
    L2 = ST.L2.create(E.W, E.H);
    L2S = ST.L2.parse('amb #ffffff 1\nfloor 0.66\nframe 0.55 w 0.20\ncache\n');
    if (L2S.errors.length) throw new Error('light2d scene: ' + L2S.errors.join('; '));
    Cave.parts.light2d = { version: ST.L2.version, scene: 'amb + mist + floor 0.66 + frame 0.55 + cache' };
  }
  // webs for light2d's glowing strands (world y is UP in light2d: yUp = H - screenY)
  function strandList() {
    const H = E.H, list = [], arc = (x0, y0, x1, y1, drop) => { const p = []; for (let i = 0; i <= 10; i++) { const u = i / 10; p.push([x0 + (x1 - x0) * u, H - (y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * drop)]); } return { points: p, width: 0.6 }; };
    list.push(arc(120, 8, 330, 14, 34), arc(330, 14, 520, 6, 40), arc(520, 6, 700, 12, 30), arc(700, 12, 860, 4, 36));
    list.push(arc(8, 40, 140, 110, 22), arc(952, 40, 820, 108, 22), arc(250, 30, 300, 118, 6), arc(660, 20, 610, 116, 6));
    return list;
  }
  let STR = null, LASTG = null;
  function ringStrands(G) {
    const out = [], H = E.H, wr = E.C.silk.webRadius;
    for (const w of G.webs) {
      const [sx, sy] = E.px(w.x, w.y), k = E.kOf(w.y), rx = wr * k, ry = rx * E.RATIO, ring = [], spoke = [];
      for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 4; ring.push([sx + Math.cos(a) * rx * 0.9, H - (sy + Math.sin(a) * ry * 0.9)]); }
      for (let i = 0; i < 8; i += 2) { const a = i * Math.PI / 4; spoke.push([sx + Math.cos(a) * rx, H - (sy + Math.sin(a) * ry)], [sx, H - sy]); }
      out.push({ points: ring, width: 0.5 }, { points: spoke, width: 0.4 });
    }
    return out;
  }
  const lite = (x, sy, c, k, r, fa, fs) => ({ p: [x, E.H - sy], c, k, r, fa: fa || 0, fs: fs || 0 });
  // G = game state, t = game ticks, strength = the Esc menu Lighting value (0..1), env = { eggs frac, rigHead: [sx, sy] | null }
  Cave.light = function (ctx, G, t, strength, o) {
    if (!L2 || strength <= 0.001) return false;
    const E_ = E, ts = t / 60, lights = [];
    const ec = E_.C.eggs.center, [ex, ey] = E_.px(ec.x, ec.y), ef = 0.5 + 0.5 * G.eggs / E_.C.eggs.start;
    // wall torches: a warm pool on the wall and a long flickering pool on the floor below it
    TORCH_X.forEach((wx, i) => {
      const [sx] = E_.px(wx, 0);
      lights.push(lite(sx, sceneTorchY(), WARM, 2.3, 140, 0.42, 7.5 + i * 0.7));
      lights.push(lite(sx, E_.V.yTop + 46, WARM, 1.9, 270, 0.38, 6.3 + i * 0.9));
    });
    // cave mouth daylight, egg nest glow
    { const [mx, my] = E_.px(E_.C.mouth.x, E_.C.mouth.y); lights.push(lite(mx + 24, my - 22, DAY, 1.7, 190, 0.1, 3)); }
    lights.push(lite(ex, ey - 8, [1.0, 0.82, 0.55], 1.9 * ef, 210 * (0.6 + 0.4 * ef), 0.18, 4.4));
    // the Queen: eerie gold glow at her head, violet throne glow at her feet
    { const [qx, qy] = E_.px(G.queen.x, G.queen.y), k = E_.kOf(G.queen.y);
      lights.push(lite(qx, qy - 86 * k, GOLD, 2.0, 120 * k, 0.28, 5.1));
      lights.push(lite(qx, qy - 6, VIO, 1.5, 150 * k, 0.15, 2.3)); }
    for (const h of G.heroes) { const [hx, hy] = E_.px(h.x, h.y), k = E_.kOf(h.y);   // each knight carries a cool lantern: readable against the floor
      lights.push(lite(hx, hy - 26 * k, COOL, h.stuck > 0 ? 1.5 : 2.3, 132 * k, 0.12, 9 + h.id)); }
    for (const s of G.spiders) { const [sx, sy] = E_.px(s.x, s.y); lights.push(lite(sx, sy - 6, [0.58, 0.62, 1.0], 0.85, 40 * E_.kOf(s.y))); }
    for (const c of G.cocoons) { const [sx, sy] = E_.px(c.x, c.y); lights.push(lite(sx, sy - 14, [1.0, 0.93, 0.78], 1.1, 70 * E_.kOf(c.y), 0.2, 6)); }
    for (const w of G.webs) { const [sx, sy] = E_.px(w.x, w.y); lights.push(lite(sx, sy - 4, [0.82, 0.86, 1.0], 0.8, 62 * E_.kOf(w.y))); }
    // the Lighting slider: 1 = full cave darkness, lower = brighter ambient and weaker lights, 0 = off (handled above)
    const amb = AMB.map(v => v * strength + 2.5 * (1 - strength) * 0.82);
    L2S.amb = amb; L2S.lights = lights; L2S.gain = 0.55 + 0.45 * strength;
    if (!STR) STR = strandList();
    L2.apply(ctx, L2S, ts, { ox: 0, oy: E_.H, px: 1, webs: false });   // light2d's own webs pass additively re-adds the whole light layer when there is no fog, so strands are drawn in drawFire
    LASTG = G;
    return true;
  };
  function sceneTorchY() { return sconceY() - 2; }

  // ------------------------------------------------------------------ Firespell: torches, embers, motes, hit pops
  let FS = null; const hand = [];
  const FIRE = [
    '# Spider Queen effects (Firespell). Units are screen px. No red anywhere: flames go amber > brown, pops go white > gold or lilac.',
    'budget 1800', 'seed 9',
    'fx torch rate 70 life .30 .70 size 10 3 rise 50 95 spread 3.5 area 2.5 drag 1.5 turb 22 colors #ffe9a8>#ffa83c>#c85e18>#3a1a0800 glow 2.2',
    'fx ember rate 10 life 1.6 3.0 size 2.4 1 rise 28 58 spread 7 area 5 drag 0.3 turb 34 colors #ffe7a0>#ffa23e>#8a4a1c00 glow 3',
    'fx mote rate 6 life 3 6 size 1.8 1 rise 6 14 spread 6 area 380 turb 8 colors #cfc8ff66>#9a92ff00 glow 1',
    'fx pop burst 16 life .22 .5 size 4.5 1 spread 95 drag 5 colors #ffffff>#dcd8ff>#8f8bff00 glow 3',
    'fx bite burst 18 life .14 .34 size 4 1 spread 130 drag 6 colors #ffffff>#ffe27a>#f2c14e00 glow 4',
    'fx hatch burst 36 life .4 .95 size 4.5 1 spread 120 rise 25 drag 3 colors #fff6c8>#f2c14e>#b8862a00 glow 3',
    'fx steal burst 14 life .3 .7 size 4 1 spread 80 rise 20 drag 3 colors #fff8e6>#efe6cf>#b8a98a00 glow 2'
  ].join('\n');
  function initFire() {
    const ST = root.ST; if (!ST || !ST.FS) throw new Error('Firespell missing');
    const spec = ST.FS.parse(FIRE); if (spec.errors.length) throw new Error('firespell: ' + spec.errors.join('; '));
    FS = ST.FS.create(spec, { px: 1 });
    const y = sceneTorchY();
    TORCH_X.forEach(wx => { const [sx] = E.px(wx, 0); hand.push(FS.fire('torch', sx, y, 0), FS.fire('ember', sx, y - 6, 0)); });
    FS.fire('mote', E.W / 2, E.V.yTop + 150, 0);
    Cave.parts.firespell = { fx: FS.names().join(','), budget: spec.budget };
  }
  Cave.step = function () { if (FS) FS.step(1 / 60); };
  // looks only; called from the simulation's puff(): world position + kind
  Cave.pop = function (kind, wx, wy) {
    if (!FS) return;
    const [sx, sy] = E.px(wx, wy), k = E.kOf(wy), name = { silk: 'pop', bite: 'bite', hatch: 'hatch', steal: 'steal' }[kind];
    if (name) FS.fire(name, sx, sy - (kind === 'bite' ? 18 : 6) * k, 0, { scale: kind === 'silk' ? 0.8 : 1 });
  };
  // additive pass after the light: flame bodies, embers, sparks, plus the glow cores
  function drawStrands(ctx, t) {
    if (!STR || !LASTG) return;
    const H = E.H, all = STR.concat(ringStrands(LASTG));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    all.forEach((s, i) => {
      const sh = 1 + 0.12 * Math.sin(t / 60 * 3.4 + i * 2.3), p = s.points;
      ctx.beginPath(); ctx.moveTo(p[0][0], H - p[0][1]); for (let k = 1; k < p.length; k++) ctx.lineTo(p[k][0], H - p[k][1]);
      ctx.strokeStyle = 'rgba(190,200,255,' + (0.06 * sh).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = 'rgba(226,230,255,' + (0.30 * sh).toFixed(3) + ')'; ctx.lineWidth = 0.9; ctx.stroke();
    });
    ctx.restore();
  }
  Cave.drawFire = function (ctx, t) {
    if (!FS) return;
    drawStrands(ctx, t);
    FS.draw2d(ctx, { lights: false, pixel: false });
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    TORCH_X.forEach((wx, i) => {
      const [sx] = E.px(wx, 0), y = sceneTorchY(), f = 0.85 + 0.15 * Math.sin(t * 0.37 + i * 2.1) + 0.06 * Math.sin(t * 0.91 + i);
      const gr = ctx.createRadialGradient(sx, y, 1, sx, y, 34 * f); gr.addColorStop(0, 'rgba(255,214,140,0.60)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = gr; ctx.fillRect(sx - 40, y - 40, 80, 80);
    });
    ctx.restore();
  };
  // gold eyes + throne glow on top of the lit Queen (kept in screen space; the head sits at about 0.5 sprite-heights above her feet)
  Cave.queenGlow = function (ctx, sx, sy, k, t) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const f = 0.8 + 0.2 * Math.sin(t * 0.09);
    let gr = ctx.createRadialGradient(sx, sy - 8, 2, sx, sy - 8, 70 * k); gr.addColorStop(0, 'rgba(150,110,255,' + 0.16 * f + ')'); gr.addColorStop(1, 'rgba(150,110,255,0)');
    ctx.save(); ctx.translate(sx, sy - 8); ctx.scale(1, 0.45); ctx.translate(-sx, -(sy - 8)); ctx.fillStyle = gr; ctx.fillRect(sx - 72 * k, sy - 8 - 72 * k, 144 * k, 144 * k); ctx.restore();
    ctx.restore();
  };

  Cave.init = function (env) {
    E = env;
    try { buildFloor(); Cave.ok = true; } catch (e) { Cave.err = String(e && e.message || e); Cave.ok = false; }
    try { initLight(); } catch (e) { Cave.errLight = String(e && e.message || e); L2 = null; }
    try { initFire(); } catch (e) { Cave.errFire = String(e && e.message || e); FS = null; }
    return Cave.ok;
  };
})(typeof window !== 'undefined' ? window : globalThis);
