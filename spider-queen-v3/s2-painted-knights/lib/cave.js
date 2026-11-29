/* Spider Queen v3: the 2.5D lair stack (floor, wall, chasm, light, fire). OUR game code driving three arsenal spells (copies in lib/arsenal/):
     Tilespell (ST.TILE)  -> the stone floor of the WHOLE wide lair (three zones, worn lanes, moss/slate/silk terrains, torch pools), baked once on
                             a flat top-down canvas, then projected row by row into the tilted floor every frame at the camera x (so the floor pans with true perspective)
     light2d  (ST.L2)     -> cave darkness, flickering torch pools, hero lanterns, Queen glow, drifting mist, ceiling light shafts (ox follows the camera at air parallax)
     Firespell (ST.FS)    -> wall torches, dropped torch, embers, motes, dust shaken loose, hit / web pops (two systems: wall space and floor space, both pan with the camera)
   Everything here is LOOK ONLY (own seeded RNG; never touches the game simulation). No red anywhere (red is reserved for egg-raid attack warnings). */
(function (root) {
  'use strict';
  const Cave = root.Cave = { ok: false, err: '', parts: {} };
  let E = null, LA = null, MARG = 240;
  const CELL = 24;
  function mul32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a, b, c) { let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  function vnoise(x, y, s) { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0, s), b = hash(x0 + 1, y0, s), c = hash(x0, y0 + 1, s), d = hash(x0 + 1, y0 + 1, s); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; }
  const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  // zone weights at world x: [west, middle, east], smooth across LA.blend
  function zoneW(x) { const b1 = LA.zones[1].x0, b2 = LA.zones[2].x0, bl = LA.blend * 0.5, s1 = sstep(b1 - bl, b1 + bl, x), s2 = sstep(b2 - bl, b2 + bl, x); return [1 - s1, s1 * (1 - s2), s2]; }
  Cave.zoneW = (x) => zoneW(x);

  // ------------------------------------------------------------------ Tilespell: the floor
  const TILES = [
    '# Spider Queen lair floor (Tilespell 1.3 text). Cells are 24 world units. West = warm flag, middle = cool slate, east = pale silk rock.',
    'size ' + CELL, 'seed 11', 'chunk 6', 'blend 9',
    'terrain flag glyphs . color #52484f #473e46 rank 0',
    'terrain slate glyphs s color #474a5d #3e4154 rank 0',
    'terrain silk glyphs w color #5b5972 #504e68 rank 2',
    'terrain moss glyphs m color #41584a #374a3f rank 3',
    'terrain rubble glyphs r color #484052 #3d3748 rank 1',
    'terrain wall glyphs # color #1c1824 #15121c rank 4 wall #0c0a12',
    'base #4d4560 #433b55 #372f48 scale 26 detail 5',
    'road path width 1.9 color #6e6172 #5f5465 edge 5 creep #36443b 4 stone 13 jitter 0.4 gaps 0.25 ragged 2',
    'ribbon path lanes',
    'decal pebble on flag,slate,rubble,moss,silk density 0.28 color #8d8298 size 1 3',
    'decal pit on flag,slate density 0.16 color #241e2e size 2 3',
    'decal crack on flag,slate,rubble density 0.10 color #1c1724 size 3 5',
    'decal tuft on moss density 0.40 color #5a7a5e size 2 4 sway 1.2 2.4',
    'decal glowcap on moss density 0.06 color #7fd6c0 size 2 3',
    'decal bone on flag,rubble density 0.02 color #cfc7b4 size 3 5',
    'shade wall wall 30 0.55',
    'shade far 150 0.45',
    'pool torch r 6 color #ffb05c a 0.30',
    'prop torch color #ffb05c size 4 4'
  ].join('\n');

  function floorGlyph(NY) {
    const P = LA.pit, b1 = LA.zones[1].x0, b2 = LA.zones[2].x0;
    return function (x, yUp) {
      const row = NY - 1 - yUp, wx = (x + 0.5) * CELL * (E.WW / (Math.ceil(E.WW / CELL) * CELL)), wy = (row + 0.5) * CELL;
      if (row === 0) return '#';
      const dxp = (wx - P.x) / (P.rx + 2), dyp = (wy - P.y) / (P.ry + 2);
      if (dxp * dxp + dyp * dyp < 1) return '#';
      const edge = Math.min(wx, E.WW - wx, E.WD - wy) < 70 || wy < 60;
      const n = vnoise(wx / 85, wy / 70, 3), n2 = vnoise(wx / 40 + 9, wy / 40, 4), nz = vnoise(wx / 70, wy / 70, 7);
      const xz = wx + (nz - 0.5) * 300, z = xz < b1 ? 0 : xz < b2 ? 1 : 2;
      const mossT = z === 0 ? (edge ? 0.52 : 0.68) : z === 1 ? (edge ? 0.76 : 0.95) : 1.2;
      if (n > mossT) return 'm';
      const rub = z === 1 ? (edge ? 0.55 : 0.70) : (edge ? 0.64 : 0.80);
      if (n2 > rub) return 'r';
      return z === 0 ? '.' : z === 1 ? 's' : 'w';
    };
  }

  let FLAT = null, FH = 528, WALL = null, ROWS = [], PITTEX = null, MIST = null;

  // top-down decals painted straight onto the flat floor (they project into the tilt for free)
  function kiteShield(g, x, y, rot, s, crack) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(2, 3, 13, 17, 0, 0, 7); g.fill();
    const path = () => { g.beginPath(); g.moveTo(-12, -14); g.lineTo(12, -14); g.quadraticCurveTo(14, 4, 0, 18); g.quadraticCurveTo(-14, 4, -12, -14); g.closePath(); };
    path(); g.fillStyle = '#3a5a8c'; g.fill(); g.lineWidth = 2.2; g.strokeStyle = '#c9a548'; g.stroke();
    g.fillStyle = '#d9b85a'; g.fillRect(-1.6, -11, 3.2, 24); g.fillRect(-7, -5, 14, 3.2);
    if (crack) { g.strokeStyle = '#0e0c14'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-11, -13); g.lineTo(-3, -4); g.lineTo(-6, 4); g.lineTo(4, 11); g.stroke();
      g.fillStyle = '#17131d'; g.beginPath(); g.moveTo(7, -14); g.lineTo(12, -14); g.lineTo(13, -6); g.lineTo(8, -8); g.closePath(); g.fill(); }
    g.restore();
  }
  function sword(g, x, y, rot, s, broken) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-1, 2, broken ? 18 : 34, 3);
    g.fillStyle = '#b9c1cf'; g.beginPath(); g.moveTo(-2, -1.5); g.lineTo(broken ? 16 : 32, -0.5); g.lineTo(broken ? 14 : 32, 1.5); g.lineTo(-2, 1.8); g.closePath(); g.fill();
    g.fillStyle = '#c9a548'; g.fillRect(-4, -5, 3.4, 10); g.fillStyle = '#5a4630'; g.fillRect(-12, -1.5, 8, 3);
    g.restore();
  }
  function bones(g, x, y, rot, s) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(3, 3, 22, 10, 0, 0, 7); g.fill();
    g.fillStyle = '#d9d1bd'; for (const [a, b, c, d] of [[-16, -3, 12, 2], [-12, 5, 14, -3], [-4, -9, 8, 9]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.lineWidth = 3.2; g.strokeStyle = '#d9d1bd'; g.lineCap = 'round'; g.stroke(); g.beginPath(); g.arc(a, b, 2.4, 0, 7); g.arc(c, d, 2.4, 0, 7); g.fill(); }
    g.beginPath(); g.ellipse(14, -4, 6.4, 5.4, 0.3, 0, 7); g.fill(); g.fillStyle = '#2a2430'; g.beginPath(); g.arc(12, -5, 1.5, 0, 7); g.arc(16, -5, 1.5, 0, 7); g.fill();
    g.restore();
  }
  function helm(g, x, y, rot, s) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(2, 3, 11, 9, 0, 0, 7); g.fill();
    g.fillStyle = '#8f98a8'; g.beginPath(); g.ellipse(0, 0, 10, 8.5, 0, 0, 7); g.fill(); g.fillStyle = '#c3cad6'; g.beginPath(); g.ellipse(-2, -2, 6, 4, 0, 0, 7); g.fill();
    g.fillStyle = '#1a1620'; g.fillRect(-1, -8, 2, 16);
    g.restore();
  }

  // Host floor vignettes (shields, swords, bones, helm, scorch/drag, dropped torch, wall-torch pools).
  // Used by buildFloor (d=1, FX/FY in FLAT pixels) and by SurfaceSpell.create({ decorate }) (FX/FY already include density).
  Cave.decorate = function (g, FX, FY, d) {
    d = d == null ? 1 : d;
    const gt = LA.gate;
    kiteShield(g, FX(gt.x + 82), FY(gt.y + 40), 0.5, 1.15 * d, true); kiteShield(g, FX(gt.x - 56), FY(gt.y + 62), -1.2, 1.05 * d, true); kiteShield(g, FX(gt.x + 150), FY(gt.y - 38), 2.2, 1.0 * d, true);
    sword(g, FX(gt.x + 22), FY(gt.y + 88), 0.25, 1.1 * d, true); sword(g, FX(gt.x + 190), FY(gt.y + 70), -0.6, 1.0 * d, false); helm(g, FX(gt.x + 112), FY(gt.y + 12), 0.4, 1.05 * d);
    bones(g, FX(gt.x + 200), FY(gt.y + 110), -0.2, 1.1 * d); bones(g, FX(gt.x - 30), FY(gt.y - 56), 1.4, 0.9 * d);
    const dt = LA.droppedTorch, sc = LA.scout;
    { const gr = g.createRadialGradient(FX(dt.x), FY(dt.y), 2 * d, FX(dt.x), FY(dt.y), 44 * d); gr.addColorStop(0, 'rgba(6,4,8,0.85)'); gr.addColorStop(0.6, 'rgba(10,6,12,0.55)'); gr.addColorStop(1, 'rgba(10,6,12,0)');
      g.save(); g.translate(FX(dt.x), FY(dt.y)); g.scale(1.5, 0.8); g.translate(-FX(dt.x), -FY(dt.y)); g.fillStyle = gr; g.fillRect(FX(dt.x) - 60 * d, FY(dt.y) - 60 * d, 120 * d, 120 * d); g.restore();
      g.strokeStyle = 'rgba(8,5,10,0.55)'; g.lineWidth = 2 * d; g.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; g.beginPath(); g.moveTo(FX(dt.x + Math.cos(a) * 14), FY(dt.y + Math.sin(a) * 8)); g.lineTo(FX(dt.x + Math.cos(a) * (28 + (i % 3) * 8)), FY(dt.y + Math.sin(a) * (16 + (i % 2) * 6))); g.stroke(); }
      g.strokeStyle = 'rgba(200,196,220,0.22)'; g.lineWidth = 3 * d; g.beginPath(); g.moveTo(FX(sc.x + 20), FY(sc.y + 10)); g.quadraticCurveTo(FX(sc.x + 60), FY(sc.y + 40), FX(dt.x - 16), FY(dt.y - 6)); g.stroke();
      g.save(); g.translate(FX(dt.x), FY(dt.y)); g.rotate(dt.ang); g.scale(d, d); g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-14, 2, 36, 5); g.fillStyle = '#4a3322'; g.fillRect(-16, -2.5, 34, 5); g.fillStyle = '#2b1d14'; g.fillRect(14, -4, 9, 8); g.restore(); }
    // Tilespell torch pools (warm puddles on the floor under each wall torch) so they survive a SurfaceSpell floor replace
    for (const T of (LA.torches || [])) {
      const x = FX(T.x), y = FY(36);
      const gr = g.createRadialGradient(x, y, 4 * d, x, y, 52 * d);
      gr.addColorStop(0, 'rgba(255,176,92,0.30)'); gr.addColorStop(0.45, 'rgba(255,160,80,0.14)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 52 * d, 22 * d, 0, 0, 7); g.fill();
    }
  };

  function buildFloor() {
    const ST = root.ST; if (!ST || !ST.TILE) throw new Error('Tilespell missing');
    const NX = Math.ceil(E.WW / CELL), NY = Math.ceil(E.WD / CELL), WW = E.WW, WD = E.WD;
    FH = NY * CELL;
    const ec = E.C.eggs.center, sX = NX * CELL / WW;
    const lanes = E.C.lanes.map(l => ({ points: l.concat([[ec.x, ec.y]]).map(p => [p[0] * sX / CELL, NY - p[1] / CELL]), w: 1.9 }));
    const map = { w: NX, h: NY, glyph: floorGlyph(NY), lanes: () => lanes };
    const props = LA.torches.map(t => ({ kind: 'torch', x: t.x * sX / CELL - 0.5, y: NY - 1.2, w: 1, h: 1 }));
    const tl = ST.TILE.create(TILES, { map, props });
    const tile = cnv(NX * CELL, FH); tl.draw(tile.getContext('2d'), { x: 0, y: 0, w: tile.width, h: tile.height }, 0);
    Cave.parts.tilespell = { cells: NX + 'x' + NY, bakes: tl.stats().bakes, errors: tl.problems ? Object.keys(tl.problems()) : [] };
    FLAT = cnv(WW + 2 * MARG, FH); const g = FLAT.getContext('2d'), r = mul32(901);
    const FX = (x) => x + MARG, FY = (y) => y * FH / WD;
    // dark rock beyond both world edges (only ever seen in the narrow far rows)
    g.fillStyle = '#0d0a13'; g.fillRect(0, 0, FLAT.width, FH);
    for (let i = 0; i < 160; i++) { const x = r() * FLAT.width, y = r() * FH, rad = 14 + r() * 40; g.fillStyle = 'rgba(' + (24 + r() * 16 | 0) + ',' + (18 + r() * 12 | 0) + ',' + (32 + r() * 18 | 0) + ',0.55)'; g.beginPath(); g.ellipse(x, y, rad, rad * 0.7, 0, 0, 7); g.fill(); }
    g.drawImage(tile, MARG, 0, WW, FH);
    // ragged edge where the floor meets the dark rock: a soft dark ramp on both sides
    for (const [x0, dir] of [[MARG, -1], [MARG + WW, 1]]) { const gr = g.createLinearGradient(x0, 0, x0 - dir * 46, 0); gr.addColorStop(0, 'rgba(10,7,16,0.85)'); gr.addColorStop(1, 'rgba(10,7,16,0)'); g.fillStyle = gr; g.fillRect(Math.min(x0, x0 - dir * 46), 0, 46, FH); }
    // colour script: warm west, cool middle, pale silk east
    { const gr = g.createLinearGradient(MARG, 0, MARG + WW, 0), z1 = LA.zones[1].x0 / WW, z2 = LA.zones[2].x0 / WW, bl = LA.blend * 0.5 / WW;
      gr.addColorStop(0, 'rgba(255,140,70,0.24)'); gr.addColorStop(Math.max(0, z1 - bl), 'rgba(255,140,70,0.20)');
      gr.addColorStop(z1 + bl, 'rgba(60,100,225,0.26)'); gr.addColorStop(z2 - bl, 'rgba(60,100,225,0.24)');
      gr.addColorStop(z2 + bl, 'rgba(236,226,255,0.12)'); gr.addColorStop(1, 'rgba(240,230,255,0.14)');
      g.fillStyle = gr; g.fillRect(MARG, 0, WW, FH); }
    // west: damp sheen patches
    for (let i = 0; i < 70; i++) { const x = r() * 900, y = 40 + r() * 450; g.fillStyle = 'rgba(120,170,150,' + (0.04 + r() * 0.05) + ')'; g.beginPath(); g.ellipse(FX(x), FY(y), 18 + r() * 40, 8 + r() * 16, 0, 0, 7); g.fill(); }
    // east: silk rock. pale blotches + floor webs + silk threads running to the nest
    for (let i = 0; i < 150; i++) { const x = 2000 + r() * 800, y = 20 + r() * 480, d = Math.hypot(x - ec.x, (y - ec.y) * 1.4), a = 0.04 + 0.13 * sstep(520, 40, d) * r() + 0.04 * r(); g.fillStyle = 'rgba(242,238,255,' + a + ')'; g.beginPath(); g.ellipse(FX(x), FY(y), 14 + r() * 40, 7 + r() * 18, r() * 3, 0, 7); g.fill(); }
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) { const x0 = 2060 + r() * 700, y0 = 30 + r() * 460, ang = r() * 6.28, len = 40 + r() * 110; g.strokeStyle = 'rgba(245,242,255,' + (0.10 + r() * 0.22) + ')'; g.lineWidth = 1; g.beginPath(); g.moveTo(FX(x0), FY(y0)); g.quadraticCurveTo(FX(x0 + Math.cos(ang) * len * 0.5 + (r() - 0.5) * 30), FY(y0 + Math.sin(ang) * len * 0.5 + (r() - 0.5) * 30), FX(x0 + Math.cos(ang) * len), FY(y0 + Math.sin(ang) * len)); g.stroke(); }
    for (let i = 0; i < 26; i++) { const x0 = 2050 + r() * 400, y0 = 20 + r() * 480; g.strokeStyle = 'rgba(245,242,255,' + (0.14 + r() * 0.18) + ')'; g.lineWidth = 1; g.beginPath(); g.moveTo(FX(x0), FY(y0)); g.lineTo(FX(ec.x - 30 + r() * 60), FY(ec.y + (r() - 0.5) * 30)); g.stroke(); }
    for (let i = 0; i < 12; i++) { const cx = 2080 + r() * 700, cy = 40 + r() * 440, rr = 14 + r() * 30; g.strokeStyle = 'rgba(245,242,255,0.28)'; g.lineWidth = 0.9;
      for (let k = 0; k < 7; k++) { const a = k * 0.9 + i; g.beginPath(); g.moveTo(FX(cx), FY(cy)); g.lineTo(FX(cx + Math.cos(a) * rr), FY(cy + Math.sin(a) * rr * 0.9)); g.stroke(); }
      for (let ring = 1; ring <= 3; ring++) { g.beginPath(); for (let k = 0; k <= 7; k++) { const a = k * 0.9 + i, m = ring / 3.2; const X = FX(cx + Math.cos(a) * rr * m), Y = FY(cy + Math.sin(a) * rr * m * 0.9); k ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke(); } }
    // the nest hollow: a pale, trodden silk bed under the eggs
    { const gr = g.createRadialGradient(FX(ec.x), FY(ec.y), 6, FX(ec.x), FY(ec.y), 130); gr.addColorStop(0, 'rgba(246,230,190,0.30)'); gr.addColorStop(1, 'rgba(246,230,190,0)'); g.save(); g.translate(FX(ec.x), FY(ec.y)); g.scale(1, 0.6); g.translate(-FX(ec.x), -FY(ec.y)); g.fillStyle = gr; g.fillRect(FX(ec.x) - 140, FY(ec.y) - 200, 280, 400); g.restore(); }
    // gatehouse + middle vignettes + torch pools (shared with SurfaceSpell via Cave.decorate)
    Cave.decorate(g, FX, FY, 1);
    // the chasm's lip: a broken rim of lit stone (projects with the floor)
    { const P = LA.pit; g.save(); g.translate(FX(P.x), FY(P.y)); g.scale(1, FH / WD);
      g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,4,10,0.30)'; g.lineWidth = 30; g.beginPath(); g.ellipse(0, 0, P.rx + 10, P.ry + 10, 0, 0, 7); g.stroke();      // soft shadow so the edge never cuts off
      g.strokeStyle = 'rgba(8,6,12,0.95)'; g.lineWidth = 8; g.beginPath(); g.ellipse(0, 0, P.rx + 3, P.ry + 3, 0, 0, 7); g.stroke();
      for (let i = 0; i < 90; i++) { const a = r() * 6.283, rr_ = 1 + (r() - 0.3) * 0.075, w = 2 + r() * r() * 12; g.fillStyle = r() < 0.5 ? '#403b50' : r() < 0.5 ? '#2f2b3c' : '#4c4660'; g.beginPath(); g.ellipse(Math.cos(a) * (P.rx + 6) * rr_, Math.sin(a) * (P.ry + 6) * rr_, w, w * (0.45 + r() * 0.3), a + r(), 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(160,150,190,0.22)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(0, 0, P.rx + 8, P.ry + 8, 0, 0.1, Math.PI - 0.1); g.stroke(); g.restore(); }
    // far rows: tiny contact darkness toward the wall (the wall base shadow)
    // row table for the per-frame projection (a small bisection of the far/near perspective, done once)
    { const { V, kOf, gOf, G1 } = E, y0 = V.yTop, y1 = Math.round(V.yTop + V.floorH * gOf(1) / G1); let vLo = 0; ROWS = [];
      for (let sy = y0; sy < y1; sy++) {
        const target = (sy + 0.5 - y0) * G1 / V.floorH; let lo = 0, hi = 1;
        for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (gOf(m) < target) lo = m; else hi = m; }
        const v = (lo + hi) / 2, wy = v * WD, k = kOf(wy), step = Math.max(1, (WD * (v - vLo)) * 1.6); vLo = v;
        ROWS.push({ sy, k, sy0: Math.max(0, Math.min(FH - step, wy * (FH / WD) - step / 2)), step });
      }
      Cave.floorBottom = y1; }
  }

  // ------------------------------------------------------------------ the back wall (code-first), zone by zone, baked once in wall pixels (x = (world + margin) * kFar)
  function buildWall() {
    const { V, WW } = E, kF = V.kFar, top = V.yTop, ww = Math.ceil((WW + 2 * MARG) * kF), r = mul32(4242);
    WALL = cnv(ww, top + 8); const b = WALL.getContext('2d'), WX = (x) => (x + MARG) * kF, XW = (px_) => px_ / kF - MARG;
    let gr = b.createLinearGradient(0, 0, 0, top + 6); gr.addColorStop(0, '#09070f'); gr.addColorStop(0.6, '#1c1626'); gr.addColorStop(1, '#2b2337'); b.fillStyle = gr; b.fillRect(0, 0, ww, top + 8);
    const PAL = [[66, 50, 48], [40, 49, 70], [86, 82, 106]];     // block base colour per zone: warm brown, cool slate, pale silk-grey
    for (let y = 4; y < top + 4;) {
      const h = 17 + r() * 9; let x = -r() * 40; const depth = Math.min(1, y / top);
      while (x < ww) {
        const w = 38 + r() * 58, cxw = XW(x + w / 2), zw = zoneW(cxw), sh = (r() - 0.5) * 0.14;
        const lum = (0.55 + depth * 0.5 + sh) * 0.62;
        const cr = (PAL[0][0] * zw[0] + PAL[1][0] * zw[1] + PAL[2][0] * zw[2]) * lum, cg = (PAL[0][1] * zw[0] + PAL[1][1] * zw[1] + PAL[2][1] * zw[2]) * lum, cb = (PAL[0][2] * zw[0] + PAL[1][2] * zw[1] + PAL[2][2] * zw[2]) * lum;
        b.fillStyle = 'rgb(' + (cr | 0) + ',' + (cg | 0) + ',' + (cb | 0) + ')'; b.beginPath(); b.roundRect(x + 1, y + 1, w - 2, h - 2, 4); b.fill();
        b.fillStyle = 'rgba(255,240,255,' + (0.05 + 0.04 * depth) + ')'; b.fillRect(x + 3, y + 1, w - 6, 1.5);
        b.fillStyle = 'rgba(0,0,0,0.35)'; b.fillRect(x + 3, y + h - 2.5, w - 6, 2);
        x += w;
      }
      y += h;
    }
    for (let i = 0; i < 120; i++) { const x = r() * ww, y = r() * top, rad = 20 + r() * 50; b.fillStyle = 'rgba(' + (12 + r() * 22 | 0) + ',8,' + (24 + r() * 26 | 0) + ',0.30)'; b.beginPath(); b.ellipse(x, y, rad, rad * 0.5, 0, 0, 7); b.fill(); }
    // west: moss and damp streaks running down from the top; middle: deep cracks; east: pale silk sheets and web curtains
    for (let i = 0; i < 70; i++) { const wx = r() * (LA.zones[1].x0 + 120), x = WX(wx), len = 20 + r() * 70, w = 3 + r() * 9; gr = b.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(70,112,70,0.55)'); gr.addColorStop(1, 'rgba(70,112,70,0)'); b.save(); b.translate(x, 0); b.fillStyle = gr; b.fillRect(-w / 2, 0, w, len); b.restore(); }
    b.strokeStyle = 'rgba(8,6,14,0.7)'; b.lineWidth = 1.6; b.lineCap = 'round';
    for (let i = 0; i < 46; i++) { let x = WX(900 + r() * 1150), y = 10 + r() * 40; b.beginPath(); b.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 18; y += 14 + r() * 16; b.lineTo(x, y); } b.stroke(); }
    for (let i = 0; i < 38; i++) { const wx = 1960 + r() * 840, x = WX(wx), len = 40 + r() * 80, w = 10 + r() * 26;
      gr = b.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(238,234,255,0.38)'); gr.addColorStop(1, 'rgba(238,234,255,0.04)'); b.fillStyle = gr;
      b.beginPath(); b.moveTo(x - w / 2, 0); b.quadraticCurveTo(x - w * 0.2, len * 0.6, x + (r() - 0.5) * 10, len); b.quadraticCurveTo(x + w * 0.3, len * 0.6, x + w / 2, 0); b.closePath(); b.fill();
      b.strokeStyle = 'rgba(245,242,255,0.34)'; b.lineWidth = 0.8; for (let s = 0; s < 4; s++) { b.beginPath(); b.moveTo(x - w / 2 + s * w / 3, 0); b.lineTo(x + (r() - 0.5) * 8, len * (0.7 + r() * 0.3)); b.stroke(); } }
    // stalactites along the top
    for (let x = -10; x < ww + 20; x += 26 + r() * 40) {
      const hh = 26 + r() * 62, wd = 10 + r() * 16, lx = x + (r() - 0.5) * 8;
      b.fillStyle = '#0c0912'; b.beginPath(); b.moveTo(x - wd, -2); b.lineTo(x + wd, -2); b.lineTo(lx, hh); b.closePath(); b.fill();
      b.fillStyle = 'rgba(150,130,190,0.16)'; b.beginPath(); b.moveTo(x + wd * 0.1, -2); b.lineTo(x + wd, -2); b.lineTo(lx + 1, hh - 3); b.closePath(); b.fill();
    }
    gr = b.createLinearGradient(0, top - 26, 0, top + 4); gr.addColorStop(0, 'rgba(8,5,14,0)'); gr.addColorStop(1, 'rgba(8,5,14,0.65)'); b.fillStyle = gr; b.fillRect(0, top - 26, ww, 30);
  }

  // ------------------------------------------------------------------ the chasm: under-floor layer (parallax ~0.8), dark rock strata + drifting mist, no hard black edge
  function buildPit() {
    const w = 900, h = 220; PITTEX = cnv(w, h); const g = PITTEX.getContext('2d'), r = mul32(55);
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3a3550'); gr.addColorStop(0.35, '#1f1b30'); gr.addColorStop(1, '#09080f'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { const y = r() * h; g.strokeStyle = 'rgba(' + (90 + r() * 40 | 0) + ',' + (84 + r() * 30 | 0) + ',' + (130 + r() * 40 | 0) + ',' + (0.07 + r() * 0.10) + ')'; g.lineWidth = 1 + r() * 2.2; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 60) g.lineTo(x, y + (r() - 0.5) * 12); g.stroke(); }
    for (let i = 0; i < 34; i++) { const x = r() * w, y0 = r() * 40, len = 20 + r() * 120; g.strokeStyle = 'rgba(6,5,12,0.6)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (r() - 0.5) * 14, y0 + len); g.stroke(); }
    for (let i = 0; i < 26; i++) { const x = r() * w, y = 70 + r() * 140; g.fillStyle = 'rgba(' + (120 + r() * 60 | 0) + ',' + (170 + r() * 50 | 0) + ',255,' + (0.18 + r() * 0.25) + ')'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y + 6 + r() * 5); g.lineTo(x - 2, y + 6 + r() * 5); g.closePath(); g.fill(); }   // faint crystal glints far below
    MIST = cnv(160, 160); const m = MIST.getContext('2d'); gr = m.createRadialGradient(80, 80, 4, 80, 80, 78); gr.addColorStop(0, 'rgba(150,164,226,0.55)'); gr.addColorStop(0.55, 'rgba(120,134,206,0.22)'); gr.addColorStop(1, 'rgba(110,124,196,0)'); m.fillStyle = gr; m.fillRect(0, 0, 160, 160);
  }
  function pitPts(n) { const P = LA.pit, out = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; out.push(E.px(P.x + Math.cos(a) * P.rx, P.y + Math.sin(a) * P.ry)); } return out; }
  function pitPath(ctx, pts, dy) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1] + dy) : ctx.moveTo(p[0], p[1] + dy)); ctx.closePath(); }
  function drawPit(ctx, cam, t) {
    const P = LA.pit, pts = pitPts(48), [cx, cy] = E.px(P.x, P.y), k = E.kOf(P.y), depth = P.depth * (0.8 + 0.2 * k);
    ctx.save(); pitPath(ctx, pts, 0); ctx.clip();
    // far inner wall: strata texture, scrolling slower than the floor (under-floor parallax)
    const par = 0.8, off = -((cam * par * k) % PITTEX.width), y0 = pts.reduce((m, p) => Math.min(m, p[1]), 1e9) - 4;
    for (let x = off - PITTEX.width; x < E.W + PITTEX.width; x += PITTEX.width) ctx.drawImage(PITTEX, x, y0, PITTEX.width, PITTEX.height * 0.9);
    // the bottom of the pit: the same outline dropped by the depth, dark and fading into mist
    ctx.save(); pitPath(ctx, pts, depth); ctx.clip();
    let gr = ctx.createLinearGradient(0, y0 + depth, 0, cy + P.ry * E.RATIO * k + depth); gr.addColorStop(0, '#0c0a16'); gr.addColorStop(1, '#14122a'); ctx.fillStyle = gr; ctx.fillRect(cx - P.rx * k - 10, y0 + depth - 6, P.rx * k * 2 + 20, P.ry * k * 2 + 60);
    ctx.restore();
    // shading: the far wall is lit at its lip and falls into dark; the near side stays dark
    gr = ctx.createLinearGradient(0, y0, 0, y0 + depth * 1.6); gr.addColorStop(0, 'rgba(10,8,18,0.0)'); gr.addColorStop(0.6, 'rgba(8,6,14,0.35)'); gr.addColorStop(1, 'rgba(6,4,12,0.6)'); ctx.fillStyle = gr; ctx.fillRect(cx - P.rx * k - 10, y0, P.rx * k * 2 + 20, depth * 1.7);
    ctx.restore();
  }
  // mist over the chasm (drawn AFTER the light, additive-ish, spills over the rim so the edge fades instead of cutting off)
  function drawPitMist(ctx, t, s) {
    if (s <= 0.02) return;
    const P = LA.pit, [cx, cy] = E.px(P.x, P.y), k = E.kOf(P.y), a = 0.55 * s;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const ph = i * 1.9, ux = Math.sin(t * 0.004 + ph) * 0.9 + Math.cos(t * 0.0026 + ph * 2) * 0.4, uy = Math.cos(t * 0.0032 + ph * 1.3) * 0.5;
      const x = cx + (i / 8 - 0.5) * P.rx * 2.0 * k + ux * 40 * k, y = cy + 10 * k + uy * P.ry * k * E.RATIO * 0.8, sz = (150 + (i % 3) * 36) * k;
      ctx.globalAlpha = Math.min(0.5, a * (0.34 + 0.12 * Math.sin(t * 0.01 + ph))); ctx.drawImage(MIST, x - sz / 2, y - sz * 0.32, sz, sz * 0.62);
    }
    ctx.globalAlpha = 0.34 * s; const gr = ctx.createRadialGradient(cx, cy + 10 * k, 4, cx, cy + 10 * k, P.rx * k * 1.15);
    gr.addColorStop(0, 'rgba(110,120,220,0.5)'); gr.addColorStop(1, 'rgba(110,120,220,0)'); ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 0.42); ctx.translate(-cx, -cy); ctx.fillStyle = gr; ctx.fillRect(cx - P.rx * k * 1.2, cy - P.rx * k * 1.2, P.rx * k * 2.4, P.rx * k * 2.4); ctx.restore();
    ctx.restore();
  }

  // the whole background for this frame: wall strip (kFar parallax), floor rows projected at the camera, the chasm
  Cave.drawBackground = function (ctx, cam, t) {
    const { W, H, V } = E, kF = V.kFar;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0b0810'; ctx.fillRect(0, 0, W, H);
    const wx0 = Math.round((cam + MARG) * kF - W / 2);
    ctx.drawImage(WALL, wx0, 0, W, WALL.height, 0, 0, W, WALL.height);
    for (let i = 0; i < ROWS.length; i++) { const r = ROWS[i], sw = W / r.k; ctx.drawImage(FLAT, cam + MARG - sw / 2, r.sy0, sw, r.step, 0, r.sy, W, 1.2); }
    drawPit(ctx, cam, t);
  };

  // sconces (bracket + dark bowl) at the wall plane: parallax kFar
  function sconceY() { return E.V.yTop - 36; }
  Cave.sconceY = sconceY;
  Cave.drawSconces = function (ctx) {
    for (const T of LA.torches) {
      const [sx] = E.px(T.x, 0); if (sx < -30 || sx > E.W + 30) continue; const y = sconceY();
      ctx.fillStyle = '#17121d'; ctx.fillRect(sx - 2.5, y + 8, 5, 26);
      ctx.fillStyle = '#2b2234'; ctx.beginPath(); ctx.moveTo(sx - 9, y + 4); ctx.lineTo(sx + 9, y + 4); ctx.lineTo(sx + 5, y + 14); ctx.lineTo(sx - 5, y + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,200,130,0.35)'; ctx.fillRect(sx - 9, y + 3, 18, 1.5);
    }
  };
  Cave.dbg = () => ({ L2, L2S, FS: FSL, FSW });
  // s2.9: the live light2d scene as Depthspell lights (screen px; the shadows then follow the torches / Queen glow / lanterns and flicker with them). Uses last frame's scene (Cave.light runs after the under phase).
  Cave.depthLights = function (D, t) { return L2S && L2S.lights && L2S.lights.length ? D.lightsFromL2(L2S, { ox: camOx(E.CAM.x), oy: E.H, px: 1, t: t }) : []; };
  Cave.moon = null;                                       // set by the Paint & Camera Kit wiring (index.html); null = the s2.8 look exactly
  // s2.9: torch / brazier emitters for Lookspell `glow` ({img, x, y, w, h, k} in screen px, top-left): the wall torches + the dropped torch. The image is the flame core at its own unlit colour.
  let FLAMEIMG = null;
  function flameImg() {
    if (FLAMEIMG) return FLAMEIMG; const c = cnv(40, 56), g = c.getContext('2d');
    let gr = g.createRadialGradient(20, 34, 1, 20, 34, 20); gr.addColorStop(0, 'rgba(255,238,184,1)'); gr.addColorStop(0.35, 'rgba(255,190,96,0.95)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
    g.save(); g.translate(20, 34); g.scale(0.62, 1); g.translate(-20, -34); g.fillStyle = gr; g.fillRect(0, 0, 40, 56); g.restore();
    return (FLAMEIMG = c);
  }
  Cave.emitters = function (t, k0) {
    const W = E.W, out = [], fe = (root.ST && ST.PAINTCAM && ST.PAINTCAM.flameEmitter) ? ST.PAINTCAM.flameEmitter : null, img = fe ? null : flameImg();
    LA.torches.forEach((T, i) => { const [sx] = E.px(T.x, 0); if (sx < -60 || sx > W + 60) return; const y = sceneTorchY(), f = 0.9 + 0.1 * Math.sin(t * 0.37 + i * 2.1);
      out.push(fe ? fe({ cx: sx, cy: y, w: 40, h: 56, k: k0 * f }) : { img, x: sx - 20, y: y - 30, w: 40, h: 56, k: k0 * f }); });
    { const d = LA.droppedTorch, [sx, sy] = E.px(d.x, d.y), k = E.kOf(d.y), gx = sx + 15 * k, gy = sy - 7 * k;
      if (gx > -40 && gx < W + 40) out.push(fe ? fe({ cx: gx, cy: gy, w: 28 * k + 12, h: 40 * k + 14, k: k0 * (0.85 + 0.15 * Math.sin(t * 0.5)) }) : { img, x: gx - 14 * k - 6, y: gy - 28 * k - 10, w: 28 * k + 12, h: 40 * k + 14, k: k0 * (0.85 + 0.15 * Math.sin(t * 0.5)) }); }
    return out;
  };

  // ------------------------------------------------------------------ light2d
  let L2 = null, L2S = null;
  const WARM = [1.0, 0.69, 0.36], WARM2 = [1.0, 0.76, 0.46], GOLD = [1.0, 0.80, 0.30], COOL = [0.80, 0.88, 1.0], VIO = [0.62, 0.50, 1.0], DAY = [0.62, 0.78, 0.95], NEST = [1.0, 0.78, 0.42], CHASM = [0.42, 0.52, 1.0];
  const TCOL = [WARM, WARM2, [1.0, 0.82, 0.44]];
  const SH_PAR = 1.03;                                   // the beams live in the air: they scroll a touch faster than the floor
  function initLight() {
    const ST = root.ST; if (!ST || !ST.L2) throw new Error('light2d missing');
    L2 = ST.L2.create(E.W, E.H);
    L2S = ST.L2.parse('amb #ffffff 1\nfloor 0.66\nframe 0.55 w 0.20\ncache\nmist #4a5488 0.14 drift 0.05 0.02 seed 3 scale 0.05\n');
    if (L2S.errors.length) throw new Error('light2d scene: ' + L2S.errors.join('; '));
    Cave.parts.light2d = { version: ST.L2.version, scene: 'amb(zone-blended) + mist + ceiling shafts + floor 0.66 + frame 0.55 + cache' };
  }
  const SHAFTS = {};                                     // quantised Lighting level -> shaft objects (light2d bakes each shaft's sprite once per object)
  function shaftSet(lv) {
    if (SHAFTS[lv]) return SHAFTS[lv];
    const H = E.H, f = lv / 4; return (SHAFTS[lv] = LA.shafts.map(s => ({ a: [s.x * SH_PAR, H + 8], b: [(s.x + s.lean) * SH_PAR, H - s.land], w: s.w, c: ST_col(s.c), k: s.k * f * 0.6, pool: s.w * 1.1, air: 0.05 * f })));
  }
  function ST_col(h) { return [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255); }
  // beam geometry in SCREEN px for this camera (the dust motes in lair.js use it)
  Cave.shaftGeom = function (cam) {
    const ox = camOx(cam), H = E.H;
    return LA.shafts.map(s => ({ ax: ox + s.x * SH_PAR, ay: -8, bx: ox + (s.x + s.lean) * SH_PAR, by: s.land, w: s.w, c: s.c, k: s.k }));
  };
  function camOx(cam) { return Math.round(E.W / 2 - cam * SH_PAR); }
  const lite = (ox, x, sy, c, k, r, fa, fs) => ({ p: [x - ox, E.H - sy], c, k, r, fa: fa || 0, fs: fs || 0 });
  Cave.dip = 0;                                          // 0..1: a heavy strike dims the lair for a few frames (set by lair.js)
  Cave.light = function (ctx, G, t, strength) {
    if (!L2 || strength <= 0.001) return false;
    const cam = E.CAM.x, ox = camOx(cam), W = E.W, ts = t / 60, lights = [], vis = (sx, r) => sx > -r - 40 && sx < W + r + 40;
    const add = (sx, sy, c, k, r, fa, fs) => { if (vis(sx, r)) lights.push(lite(ox, sx, sy, c, k, r, fa, fs)); };
    // wall torches: a warm pool on the wall and a long flickering pool on the floor below it (colour by zone)
    LA.torches.forEach((T, i) => { const [sx] = E.px(T.x, 0), c = TCOL[T.z], zk = T.z === 1 ? 0.88 : 1;
      add(sx, sceneTorchY(), c, 2.3 * zk, 140, 0.42, 7.5 + i * 0.7); add(sx, E.V.yTop + 46, c, 1.9 * zk, 270, 0.38, 6.3 + i * 0.9); });
    // gate daylight, the chasm's cold glow, the dropped torch, the scout, the egg nest
    { const g = LA.gate, [sx, sy] = E.px(g.x, g.y); add(sx + 4, sy - 70 * E.kOf(g.y), DAY, 2.1, 230, 0.08, 3); add(sx, sy - 8, DAY, 1.1, 190, 0.1, 2.2); }
    { const P = LA.pit, [sx, sy] = E.px(P.x, P.y); add(sx, sy - 6, CHASM, 1.25, 270, 0.12, 2.6); }
    { const d = LA.droppedTorch, [sx, sy] = E.px(d.x, d.y); add(sx + 6, sy - 10, WARM, 2.0, 160 * E.kOf(d.y), 0.5, 11); const s2 = E.px(LA.scout.x, LA.scout.y); add(s2[0], s2[1] - 26, [0.85, 0.88, 1.0], 0.8, 70, 0.1, 3.4); }
    { const ec = E.C.eggs.center, [ex, ey] = E.px(ec.x, ec.y), ef = 0.5 + 0.5 * G.eggs / E.C.eggs.start;
      add(ex, ey - 8, NEST, 2.5 * ef, 270 * (0.6 + 0.4 * ef), 0.18, 4.4); add(ex, ey - 4, [1.0, 0.70, 0.30], 0.8 * ef, 420, 0.1, 2.0); }
    // the Queen: eerie gold glow at her head, violet throne glow at her feet
    { const [qx, qy] = E.px(G.queen.x, G.queen.y), k = E.kOf(G.queen.y);
      add(qx, qy - 86 * k, GOLD, 2.0, 120 * k, 0.28, 5.1); add(qx, qy - 6, VIO, 1.5, 150 * k, 0.15, 2.3); }
    for (const h of G.heroes) { const [hx, hy] = E.px(h.x, h.y), k = E.kOf(h.y); add(hx, hy - 26 * k, COOL, h.stuck > 0 ? 1.5 : 2.3, 132 * k, 0.12, 9 + h.id); }
    for (const s of G.spiders) { const [sx, sy] = E.px(s.x, s.y); add(sx, sy - 6, [0.58, 0.62, 1.0], 0.85, 40 * E.kOf(s.y)); }
    for (const c of G.cocoons) { const [sx, sy] = E.px(c.x, c.y); add(sx, sy - 14, [1.0, 0.93, 0.78], 1.1, 70 * E.kOf(c.y), 0.2, 6); }
    for (const w of G.webs) { const [sx, sy] = E.px(w.x, w.y); add(sx, sy - 4, [0.82, 0.86, 1.0], 0.8, 62 * E.kOf(w.y)); }
    // the Lighting slider: 1 = full cave darkness + mist + shafts, lower = brighter ambient and weaker lights, 0 = off (handled above)
    const zw = zoneW(cam), zs = LA.zones, base = [0, 1, 2].map(c => zs[0].amb[c] * zw[0] + zs[1].amb[c] * zw[1] + zs[2].amb[c] * zw[2]);
    const amb = base.map(v => v * strength + 2.5 * (1 - strength) * 0.82);
    L2S.amb = amb; L2S.lights = lights; L2S.gain = (0.55 + 0.45 * strength) * (1 - 0.5 * Cave.dip);
    // s2.9 Paint & Camera Kit: the Lookspell cool-down's moon wash (light2d `moon DX DY K wash W #col`), only while the kit is ON (index.html sets Cave.moon); scaled by the Lighting slider
    L2S.moon = Cave.moon ? Object.assign({}, Cave.moon, { wash: Cave.moon.wash * strength }) : null;
    L2S.mist.on = strength > 0.12; L2S.mist.density = 0.12 * strength;
    const lv = Math.round(strength * 4); L2S.shafts = lv > 0 ? shaftSet(lv) : [];
    L2.apply(ctx, L2S, ts, { ox, oy: E.H, px: 1, webs: false });   // light2d's own `webs` option re-adds the whole light layer when there is no fog; we draw the web glow ourselves
    LASTG = G;
    return true;
  };
  function sceneTorchY() { return sconceY() - 2; }
  let LASTG = null;

  // ------------------------------------------------------------------ Firespell: two systems so every flame pans with the camera
  //   FSL: wall space (x = world x * kFar, drawn with the wall's parallax)      FSW: floor space (x offset from the camera at k = 1)
  let FSL = null, FSW = null; const hand = { torches: [], dropped: null, motes: null, droppedEmbers: null };
  const FIRE = [
    '# Spider Queen lair effects (Firespell). Units are screen px. No red anywhere: flames go amber > brown, pops go white > gold or lilac.',
    'budget 1800', 'seed 9',
    'fx torch rate 70 life .30 .70 size 10 3 rise 50 95 spread 3.5 area 2.5 drag 1.5 turb 22 colors #ffe9a8>#ffa83c>#c85e18>#3a1a0800 glow 2.2',
    'fx tflame rate 60 life .26 .60 size 8 2.4 rise 36 70 spread 3 area 2 drag 1.5 turb 20 colors #ffe9a8>#ff9a3a>#b8501a>#2a120600 glow 2.2',
    'fx ember rate 10 life 1.6 3.0 size 2.4 1 rise 28 58 spread 7 area 5 drag 0.3 turb 34 colors #ffe7a0>#ffa23e>#8a4a1c00 glow 3',
    'fx mote rate 5 life 3 6 size 1.8 1 rise 6 14 spread 6 area 430 turb 8 colors #cfc8ff66>#9a92ff00 glow 1',
    'fx pop burst 22 life .26 .6 size 5.5 1 spread 110 drag 5 colors #ffffff>#dcd8ff>#8f8bff00 glow 3.4',
    'fx snap burst 20 life .3 .7 size 4.5 1 spread 100 rise 18 drag 4 colors #ffffff>#d8d4ff>#9a96ff00 glow 3',
    'fx bite burst 24 life .16 .4 size 5 1 spread 150 drag 6 colors #ffffff>#ffe27a>#f2c14e00 glow 4.2',
    'fx hatch burst 40 life .4 .95 size 5 1 spread 130 rise 25 drag 3 colors #fff6c8>#f2c14e>#b8862a00 glow 3.2',
    'fx steal burst 18 life .3 .7 size 4.5 1 spread 90 rise 20 drag 3 colors #fff8e6>#efe6cf>#b8a98a00 glow 2.4',
    'fx dust burst 26 life 1.2 2.4 size 2.2 0.8 spread 22 rise -6 drag 1.4 turb 12 colors #d8d2f0aa>#a8a0c8>#8a84a800 glow 1.2'
  ].join('\n');
  function initFire() {
    const ST = root.ST; if (!ST || !ST.FS) throw new Error('Firespell missing');
    const spec = ST.FS.parse(FIRE); if (spec.errors.length) throw new Error('firespell: ' + spec.errors.join('; '));
    FSL = ST.FS.create(spec, { px: 1 }); FSW = ST.FS.create(spec, { px: 1 });
    const y = sceneTorchY(), kF = E.V.kFar;
    LA.torches.forEach(T => { hand.torches.push(FSL.fire('torch', T.x * kF, y, 0), FSL.fire('ember', T.x * kF, y - 6, 0)); });
    hand.dropped = FSW.fire('tflame', 0, 0, 0); hand.droppedEmbers = FSW.fire('ember', 0, 0, 0); hand.motes = FSW.fire('mote', 0, E.V.yTop + 150, 0);
    Cave.parts.firespell = { fx: FSW.names().join(','), budget: spec.budget, systems: 'wall + floor' };
  }
  const floorX = (wx, k) => E.CAM.x + (wx - E.CAM.x) * k;      // floor-space x of a world point at depth scale k
  Cave.step = function () {
    if (!FSL) return;
    const d = LA.droppedTorch, [dsx, dsy] = E.px(d.x, d.y), k = E.kOf(d.y), cam = E.CAM.x;
    hand.dropped.move(floorX(d.x, k) + 14 * Math.cos(d.ang) * k, dsy - 6 * k, 0); hand.droppedEmbers.move(floorX(d.x, k) + 14 * k, dsy - 10 * k, 0); hand.motes.move(cam, E.V.yTop + 150, 0);
    FSL.step(1 / 60); FSW.step(1 / 60);
  };
  // looks only; called from the simulation's puff(): world position + kind
  Cave.pop = function (kind, wx, wy) {
    if (!FSW) return;
    const [sx, sy] = E.px(wx, wy), k = E.kOf(wy), name = { silk: 'pop', bite: 'bite', hatch: 'hatch', steal: 'steal', snap: 'snap' }[kind];
    if (name) FSW.fire(name, floorX(wx, k), sy - (kind === 'bite' ? 18 : 6) * k, 0, { scale: kind === 'silk' ? 0.9 : 1 });
    if (root.Lair && root.Lair.react) root.Lair.react(kind, wx, wy);
  };
  Cave.dust = function (wx, n) {        // dust shaken loose from the ceiling near world x
    if (!FSW) return; const k = E.kOf(0) + 0.1; const x = floorX(wx, 0.9), y = E.V.yTop - 70;
    for (let i = 0; i < n; i++) FSW.fire('dust', x + (i - n / 2) * 24, y + (i % 2) * 14, 0, { scale: 0.8 });
  };
  // additive pass after the light: flame bodies, embers, sparks, torch glow cores, chasm mist, the player's web glow
  Cave.drawFire = function (ctx, t, strength) {
    if (!FSL) return;
    const cam = E.CAM.x, kF = E.V.kFar, W = E.W;
    ctx.save(); ctx.translate(W / 2 - cam * kF, 0); FSL.draw2d(ctx, { lights: false, pixel: false }); ctx.restore();
    ctx.save(); ctx.translate(W / 2 - cam, 0); FSW.draw2d(ctx, { lights: false, pixel: false }); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    LA.torches.forEach((T, i) => {
      const [sx] = E.px(T.x, 0); if (sx < -60 || sx > W + 60) return; const y = sceneTorchY(), f = 0.85 + 0.15 * Math.sin(t * 0.37 + i * 2.1) + 0.06 * Math.sin(t * 0.91 + i);
      const gr = ctx.createRadialGradient(sx, y, 1, sx, y, 34 * f); gr.addColorStop(0, 'rgba(255,214,140,0.60)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = gr; ctx.fillRect(sx - 40, y - 40, 80, 80);
    });
    { const d = LA.droppedTorch, [sx, sy] = E.px(d.x, d.y), k = E.kOf(d.y), f = 0.8 + 0.2 * Math.sin(t * 0.5) + 0.08 * Math.sin(t * 1.3), gx = sx + 15 * k, gy = sy - 7 * k;
      const gr = ctx.createRadialGradient(gx, gy, 1, gx, gy, 30 * k * f); gr.addColorStop(0, 'rgba(255,214,140,0.55)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = gr; ctx.fillRect(gx - 34, gy - 34, 68, 68); }
    ctx.restore();
    drawPitMist(ctx, t, strength);
    drawRingGlow(ctx, t);
  };
  function ringStrands(G) {
    const out = [];
    for (const w of G.webs) {
      const [sx, sy] = E.px(w.x, w.y), k = E.kOf(w.y), rx = E.C.silk.webRadius * k, ry = rx * E.RATIO, ring = [], spoke = [];
      for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 4; ring.push([sx + Math.cos(a) * rx * 0.9, sy + Math.sin(a) * ry * 0.9]); }
      for (let i = 0; i < 8; i += 2) { const a = i * Math.PI / 4; spoke.push([sx + Math.cos(a) * rx, sy + Math.sin(a) * ry], [sx, sy]); }
      out.push(ring, spoke);
    }
    return out;
  }
  function drawRingGlow(ctx, t) {
    if (!LASTG || !LASTG.webs.length) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ringStrands(LASTG).forEach((p, i) => { const sh = 1 + 0.12 * Math.sin(t / 60 * 3.4 + i * 2.3);
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let k = 1; k < p.length; k++) ctx.lineTo(p[k][0], p[k][1]);
      ctx.strokeStyle = 'rgba(190,200,255,' + (0.06 * sh).toFixed(3) + ')'; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = 'rgba(226,230,255,' + (0.30 * sh).toFixed(3) + ')'; ctx.lineWidth = 0.9; ctx.stroke(); });
    ctx.restore();
  }
  // gold eyes + throne glow on top of the lit Queen (screen space; the head sits about 0.5 sprite-heights above her feet)
  Cave.queenGlow = function (ctx, sx, sy, k, t) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const f = 0.8 + 0.2 * Math.sin(t * 0.09);
    let gr = ctx.createRadialGradient(sx, sy - 8, 2, sx, sy - 8, 70 * k); gr.addColorStop(0, 'rgba(150,110,255,' + 0.16 * f + ')'); gr.addColorStop(1, 'rgba(150,110,255,0)');
    ctx.save(); ctx.translate(sx, sy - 8); ctx.scale(1, 0.45); ctx.translate(-sx, -(sy - 8)); ctx.fillStyle = gr; ctx.fillRect(sx - 72 * k, sy - 8 - 72 * k, 144 * k, 144 * k); ctx.restore();
    ctx.restore();
  };

  Cave.init = function (env) {
    E = env; LA = env.LAIR; MARG = LA.margin || 240;
    try { buildFloor(); buildWall(); buildPit(); Cave.ok = true; } catch (e) { Cave.err = String(e && e.message || e); Cave.ok = false; }
    try { initLight(); } catch (e) { Cave.errLight = String(e && e.message || e); L2 = null; }
    try { initFire(); } catch (e) { Cave.errFire = String(e && e.message || e); FSL = FSW = null; }
    return Cave.ok;
  };
})(typeof window !== 'undefined' ? window : globalThis);
