/* SurfaceSpell module 1/4: stoneFloor - seeded, startup-baked painterly stone floor + worn cobble paths.
   Bakes ONE flat top-down canvas of the whole stage (world units x density), then projects it row by row into the tilted 2.5D floor
   at the camera x every frame (drawImage only). Zones: 'flag' (warm flagstones + moss), 'slate' (cool angular slate), 'silk' (pale silk-dusted rock).
   Organic flagstone cells (jittered Voronoi), warm-lit / cool-shadowed bevels, mortar, cracks, moss/grime mottling, impasto brush dabs.
   holes: ellipses cut out (feathered) so a host chasm drawn underneath shows through. decorate(g, FX, FY, d): host paints its own vignettes into the bake. */
(function (root) {
  'use strict';
  const SS = root.ST && root.ST.SURFACE; if (!SS) return;
  const KIND = {
    flag: { base: [108, 90, 88], cell: 46, jit: 0.8, moss: [62, 92, 66], wash: [1.10, 0.97, 0.88] },
    slate: { base: [80, 85, 112], cell: 30, jit: 0.9, moss: [56, 74, 84], wash: [0.90, 0.96, 1.14] },
    silk: { base: [114, 108, 136], cell: 58, jit: 0.7, moss: [214, 208, 236], wash: [1.02, 1.0, 1.06] }
  };
  const TOL = [-0.5, -0.866];                                         // toward the key light (back-left wall torches)
  SS.register('stoneFloor', function (S, U) {
    const { hash, vnoise, fbm, clamp, sstep, lerp, cnv, mul32, dab } = U;
    const M = {}; let F = null, d = 1, ROWS = [];
    // jittered sites, cached per (cell size, seed) so the per-pixel search is array lookups instead of hashes
    let SITES = {};
    function sites(cs, jit, s) {
      const key = cs + ':' + s; if (SITES[key]) return SITES[key]; const o = S.opts, MG = o.world.margin == null ? 240 : o.world.margin;
      const g0x = Math.floor(-MG / cs) - 2, g0y = -2, gw = Math.ceil((o.world.w + 2 * MG) / cs) + 5, gh = Math.ceil(o.world.d / cs) + 5, PX = new Float32Array(gw * gh), PY = new Float32Array(gw * gh);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const cx = g0x + i, cy = g0y + j; PX[j * gw + i] = (cx + 0.5 + (hash(cx, cy, s) - 0.5) * jit) * cs; PY[j * gw + i] = (cy + 0.5 + (hash(cx, cy, s + 7) - 0.5) * jit) * cs; }
      return (SITES[key] = { g0x, g0y, gw, gh, PX, PY });
    }
    function vor(X, Y, cs, jit, s, out) {
      const T = sites(cs, jit, s), gx = Math.floor(X / cs), gy = Math.floor(Y / cs); let f1 = 1e9, f2 = 1e9, id = 0, sx = 0, sy = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = gx + i, cy = gy + j, ii = cx - T.g0x, jj = cy - T.g0y; if (ii < 0 || jj < 0 || ii >= T.gw || jj >= T.gh) continue; const px = T.PX[jj * T.gw + ii], py = T.PY[jj * T.gw + ii];
        const dx = X - px, dy = (Y - py) * 1.08, dd = dx * dx + dy * dy;
        if (dd < f1) { f2 = f1; f1 = dd; id = cx * 7919 + cy * 104729 + s; sx = px; sy = py; } else if (dd < f2) f2 = dd;
      }
      out.f1 = Math.sqrt(f1); out.f2 = Math.sqrt(f2); out.id = id; out.sx = sx; out.sy = sy; return out;
    }
    const VO = {}, VP = {};
    function stone(kind, X, Y, seed, c3, coarse) {
      const K = KIND[kind] || KIND.flag, v = vor(X, Y, K.cell, K.jit, seed, VO), t = hash(v.id, 3, seed), t2 = hash(v.id, 9, seed);
      const edge = v.f2 - v.f1, mortar = 1 - sstep(0.6, 2.8, edge), rim = 1 - sstep(1.2, 7.5, edge);
      const nl = v.f1 || 1, face = ((X - v.sx) * TOL[0] + (Y - v.sy) * TOL[1]) / nl;      // + = edge facing the light
      const dome = 1 - 0.16 * clamp(v.f1 / (K.cell * 0.6), 0, 1);
      const tone = (0.82 + 0.34 * t) * dome * (0.86 + 0.28 * coarse);
      let r = K.base[0] * tone + (t2 - 0.5) * 10, g = K.base[1] * tone + (t2 - 0.5) * 6, b = K.base[2] * tone - (t2 - 0.5) * 8;
      if (face > 0) { const w = rim * face; r += 46 * w; g += 30 * w; b += 10 * w; } else { const w = rim * -face; r -= 22 * w; g -= 16 * w; b += 4 * w; }
      r = lerp(r, 30, mortar * 0.8); g = lerp(g, 23, mortar * 0.8); b = lerp(b, 36, mortar * 0.8);
      c3[0] = r; c3[1] = g; c3[2] = b; return mortar;
    }
    function zoneW(X) {
      const z = S.opts.zones || [{ x0: 0, kind: 'flag' }], bl = (S.opts.blend || 200) * 0.5, w = new Array(z.length).fill(0);
      if (z.length === 1) { w[0] = 1; return w; }
      let rem = 1;
      for (let i = z.length - 1; i >= 1; i--) { const s = sstep(z[i].x0 - bl, z[i].x0 + bl, X) * rem; w[i] = s; rem -= s; }
      w[0] = rem; return w;
    }
    M.bake = function () {
      const o = S.opts, WW = o.world.w, WD = o.world.d, MG = o.world.margin == null ? 240 : o.world.margin, seed = o.seed | 0;
      d = Math.min(S.density, o.floorDensityCap || 1.5); SITES = {};
      const BW = Math.ceil((WW + 2 * MG) * d), BH = Math.ceil(WD * d);
      F = cnv(BW, BH); const g = F.getContext('2d');
      // path mask (worn lanes), rasterised once
      let PM = null;
      if (o.paths && o.paths.length) {
        const pc = cnv(BW, BH), pg = pc.getContext('2d'); pg.lineCap = 'round'; pg.lineJoin = 'round';
        for (const [wm, a] of [[1.35, 0.35], [1.0, 1]]) for (const p of o.paths) { pg.strokeStyle = 'rgba(255,255,255,' + a + ')'; pg.lineWidth = p.w * wm * d; pg.beginPath(); p.points.forEach((q, i) => { const x = (q[0] + MG) * d, y = q[1] * d; i ? pg.lineTo(x, y) : pg.moveTo(x, y); }); pg.stroke(); }
        const pd = pg.getImageData(0, 0, BW, BH).data; PM = new Float32Array(BW * BH); for (let i = 0; i < PM.length; i++) PM[i] = pd[i * 4 + 3] / 255;
      }
      // coarse noise grid (every 4 px), bilinear
      const CS = 4, CW = Math.ceil(BW / CS) + 2, CH = Math.ceil(BH / CS) + 2, N1 = new Float32Array(CW * CH), N2 = new Float32Array(CW * CH), N3 = new Float32Array(CW * CH);
      for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const X = i * CS / d, Y = j * CS / d; N1[j * CW + i] = fbm(X * 0.012, Y * 0.012, seed + 11, 4); N2[j * CW + i] = fbm(X * 0.03, Y * 0.03, seed + 23, 3); N3[j * CW + i] = fbm(X * 0.006, Y * 0.02, seed + 37, 3); }
      const bil = (A, px, py) => { const fx = px / CS, fy = py / CS, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * CW + i; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + CW] * (1 - u) + A[k + CW + 1] * u) * v; };
      const img = g.createImageData(BW, BH), D = img.data, c3 = [0, 0, 0], acc = [0, 0, 0], kinds = (o.zones || [{ kind: 'flag' }]).map(z => z.kind);
      const tA = U.now(); const MRT = new Float32Array(BW * BH), COLX = new Float32Array(BW), COLZ = new Array(BW);
      for (let px = 0; px < BW; px++) { COLX[px] = (px + 0.5) / d - MG; COLZ[px] = zoneW(COLX[px]); }
      for (let py = 0; py < BH; py++) {
        const Y = (py + 0.5) / d, ao = 0.5 + 0.5 * sstep(0, 160, Y);
        for (let px = 0; px < BW; px++) {
          const X = COLX[px], k = py * BW + px, n1 = bil(N1, px, py), n2 = bil(N2, px, py), n3 = bil(N3, px, py), zw = COLZ[px];
          acc[0] = acc[1] = acc[2] = 0; let mort = 0, wash0 = 0, wash1 = 0, wash2 = 0;
          for (let z = 0; z < zw.length; z++) { if (zw[z] < 0.002) continue; const m = stone(kinds[z], X, Y, seed + z * 131, c3, n1); acc[0] += c3[0] * zw[z]; acc[1] += c3[1] * zw[z]; acc[2] += c3[2] * zw[z]; mort += m * zw[z]; const K = KIND[kinds[z]] || KIND.flag; wash0 += K.wash[0] * zw[z]; wash1 += K.wash[1] * zw[z]; wash2 += K.wash[2] * zw[z]; }
          let r = acc[0], gg = acc[1], b = acc[2];
          // worn cobble lanes: small rounded cobbles, polished and lighter, edges ragged by noise
          const pm = PM ? PM[k] * sstep(0.25, 0.6, PM[k] + (n2 - 0.5) * 0.5) : 0;
          if (pm > 0.01) {
            const v = vor(X, Y, 15, 0.85, seed + 977, VP), e = v.f2 - v.f1, mo = 1 - sstep(0.4, 2.0, e), t = hash(v.id, 5, seed), face = ((X - v.sx) * TOL[0] + (Y - v.sy) * TOL[1]) / (v.f1 || 1), rim = 1 - sstep(0.8, 4.5, e);
            let cr = (r * 0.55 + 62) * (0.86 + 0.3 * t), cg = (gg * 0.55 + 52) * (0.86 + 0.3 * t), cb = (b * 0.55 + 56) * (0.86 + 0.3 * t);
            if (face > 0) { cr += 40 * rim * face; cg += 28 * rim * face; cb += 12 * rim * face; } else { cr -= 18 * rim * -face; cg -= 14 * rim * -face; }
            cr = lerp(cr, 30, mo * 0.75); cg = lerp(cg, 24, mo * 0.75); cb = lerp(cb, 34, mo * 0.75);
            r = lerp(r, cr, pm); gg = lerp(gg, cg, pm); b = lerp(b, cb, pm); mort = lerp(mort, mo, pm);
          }
          // moss/grime (west) and silk dust (east): mottled by noise, moss creeps along the mortar
          const mossK = (zw[0] || 0) * sstep(0.5, 0.72, n2) * (0.35 + 0.65 * mort) * (1 - pm * 0.7);
          if (mossK > 0) { const Mo = KIND[kinds[0]] ? KIND[kinds[0]].moss : KIND.flag.moss; r = lerp(r, Mo[0], mossK * 0.8); gg = lerp(gg, Mo[1], mossK * 0.8); b = lerp(b, Mo[2], mossK * 0.8); }
          const ei = zw.length - 1, silkK = ei > 0 && kinds[ei] === 'silk' ? zw[ei] * sstep(0.55, 0.85, n3) * 0.55 : 0;
          if (silkK > 0) { r = lerp(r, 214, silkK); gg = lerp(gg, 208, silkK); b = lerp(b, 236, silkK); }
          const grime = 0.84 + 0.32 * n1 * (0.6 + 0.4 * n3);
          r *= wash0 * grime * ao; gg *= wash1 * grime * ao; b *= wash2 * grime * ao;
          // beyond the world edge: dark rock
          const out = Math.max(sstep(0, -50, X), sstep(WW, WW + 50, X)); if (out > 0) { r = lerp(r, 16 + 10 * n2, out); gg = lerp(gg, 12 + 8 * n2, out); b = lerp(b, 22 + 12 * n2, out); }
          const gr = (hash(px, py, seed + 5) - 0.5) * 5 + (vnoise(X * 0.42, Y * 0.42, seed + 61) - 0.5) * 26 * (1 - mort * 0.6);      // stone tooth: pits and flecks
          D[k * 4] = r + gr; D[k * 4 + 1] = gg + gr; D[k * 4 + 2] = b + gr; D[k * 4 + 3] = 255; MRT[k] = mort;
        }
      }
      const tB = U.now();
      // impasto brush dabs: colour picked from the stone under the brush, flow-field strokes, a lit ridge on each dab
      const rnd = mul32(seed * 9 + 1), nd = Math.round((WW + 2 * MG) * WD / 20);
      for (let i = 0; i < nd; i++) {
        const X = rnd() * (WW + 2 * MG), Y = rnd() * WD, cx = X * d, cy = Y * d, k = (Math.min(BH - 1, cy | 0) * BW + Math.min(BW - 1, cx | 0)), m = MRT[k];
        const j = (rnd() - 0.5) * 30, col = [D[k * 4] + j, D[k * 4 + 1] + j * 0.9, D[k * 4 + 2] + j * 0.8], ang = (fbm(X * 0.008, Y * 0.008, seed + 51, 2) - 0.5) * 2.4;
        dab(D, BW, BH, cx, cy, (2.6 + rnd() * 3.4) * d, (1.1 + rnd() * 1.1) * d, ang, col, m > 0.5 ? 0.2 : 0.55, 26, null);
      }
      const tC = U.now(); g.putImageData(img, 0, 0);
      // organic cracks inside the stones (dark line + lit lip)
      g.lineCap = 'round'; g.lineJoin = 'round';
      const nc = Math.round((WW + 2 * MG) * WD / 5200);
      for (let i = 0; i < nc; i++) {
        let x = rnd() * (WW + 2 * MG), y = rnd() * WD, a = rnd() * 6.283; const pts = [[x, y]], n = 3 + (rnd() * 5 | 0);
        for (let q = 0; q < n; q++) { a += (rnd() - 0.5) * 1.3; const L = 4 + rnd() * 7; x += Math.cos(a) * L; y += Math.sin(a) * L; pts.push([x, y]); }
        for (const [col, w, off] of [['rgba(232,206,180,0.16)', 1.0, 0.9], ['rgba(12,8,16,0.62)', 1.3, 0]]) { g.strokeStyle = col; g.lineWidth = w * d; g.beginPath(); pts.forEach((p, q) => { const X = p[0] * d, Y = (p[1] + off) * d; q ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); }
      }
      // holes (a host chasm shows through) + a chunky painted lip
      for (const h of (o.holes || [])) {
        const cx = (h.x + MG) * d, cy = h.y * d;
        g.save(); g.globalCompositeOperation = 'destination-out'; g.translate(cx, cy); g.scale(1, h.ry / h.rx);
        const gr = g.createRadialGradient(0, 0, (h.rx - 4) * d, 0, 0, (h.rx + 6) * d); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, (h.rx + 6) * d, 0, 7); g.fill(); g.restore();
        const rr = mul32(seed + (h.x | 0));
        for (let i = 0; i < 110; i++) { const a = rr() * 6.283, m = 1.0 + (rr() - 0.35) * 0.06, x = cx + Math.cos(a) * (h.rx + 7) * m * d, y = cy + Math.sin(a) * (h.ry + 7) * m * d, w = (2.5 + rr() * rr() * 10) * d, sh = 0.6 + 0.4 * Math.max(0, -Math.sin(a));
          g.fillStyle = 'rgb(' + (54 * sh + 12 | 0) + ',' + (50 * sh + 10 | 0) + ',' + (66 * sh + 14 | 0) + ')'; g.beginPath(); g.ellipse(x, y, w, w * (0.45 + rr() * 0.3), a + 1.57 + (rr() - 0.5), 0, 7); g.fill();
          g.fillStyle = 'rgba(214,196,190,' + (0.12 + 0.2 * sh * rr()).toFixed(3) + ')'; g.beginPath(); g.ellipse(x - w * 0.2, y - w * 0.25, w * 0.6, w * 0.18, a + 1.57, 0, 7); g.fill(); }
      }
      if (typeof o.decorate === 'function') o.decorate(g, (x) => (x + MG) * d, (y) => y * d, d);
      M.rescale();
      S.stats.parts.floorPx = BW + 'x' + BH + '@' + d; S.stats.parts.floorSplit = 'pixels ' + (tB - tA).toFixed(0) + ' / dabs ' + (tC - tB).toFixed(0) + ' / strokes+holes ' + (U.now() - tC).toFixed(0) + ' ms';
    };
    // device-row table: one source row per DEVICE pixel row so the floor stays crisp at 1920x1080
    M.rescale = function () {
      const o = S.opts, V = o.view, WD = o.world.d, kF = V.kFar, G1 = kF + (1 - kF) / 2, gOf = (v) => kF * v + (1 - kF) * v * v / 2, s = S.scale || 1;
      ROWS = []; let vLo = 0; const n = Math.round(V.floorH * s);
      for (let j = 0; j < n; j++) {
        const sy = V.yTop + j / s, target = (j + 0.5) / s * G1 / V.floorH; let lo = 0, hi = 1;
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (gOf(m) < target) lo = m; else hi = m; }
        const v = (lo + hi) / 2, wy = v * WD, k = kF + (1 - kF) * v, step = Math.max(1, WD * d * (v - vLo) * 1.6); vLo = v;
        ROWS.push({ sy, k, sy0: clamp(wy * d - step / 2, 0, WD * d - step), step, h: 1.25 / s });
      }
    };
    M.draw = function (ctx, cam) {
      if (!F) return; const o = S.opts, W = o.view.w, MG = o.world.margin == null ? 240 : o.world.margin;
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      for (let i = 0; i < ROWS.length; i++) { const r = ROWS[i], sw = W / r.k; ctx.drawImage(F, (cam + MG - sw / 2) * d, r.sy0, sw * d, r.step, 0, r.sy, W, r.h); }
      ctx.restore();
    };
    M.canvas = () => F;
    return M;
  });
})(typeof window !== 'undefined' ? window : globalThis);
