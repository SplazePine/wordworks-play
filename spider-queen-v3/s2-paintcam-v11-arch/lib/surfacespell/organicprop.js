/* SurfaceSpell module 3/4: organicProp + paintGrade.
   organicProp.get(kind, w, h, seed, tone) -> a startup-cached canvas (baked at the current density) of a chipped, jagged ENVIRONMENT prop:
     'stalag' (perturbed cone, notches, ledges, bent/broken tip), 'pillar' (chipped drums, ragged broken top, worn plinth), 'rock'.
   Painterly shading: cylindrical form light, warm torch rim (left), cool bounce (right), strata, impasto dabs clipped to the silhouette, cracks.
   tone: 0 warm/moss (west), 1 cool slate (middle), 2 pale silk (east). Returned canvas carries .lw .lh (logical size) and .ay (logical anchor:
   ground point measured from the top) so a host draws it at sx - lw/2*k, sy - ay*k, lw*k, lh*k (same layout as the Spider Queen s2.9 sprites).
   paintGrade: a subtle unifying micro-grain + zone palette tie for the ENVIRONMENT pass only (host calls it before drawing any character). */
(function (root) {
  'use strict';
  const SS = root.ST && root.ST.SURFACE; if (!SS) return;
  const PAL = [{ base: [112, 94, 90], rim: [255, 176, 100], bounce: [90, 110, 190], moss: [64, 104, 70] },
               { base: [82, 90, 120], rim: [210, 190, 255], bounce: [70, 120, 220], moss: [60, 84, 96] },
               { base: [132, 126, 152], rim: [255, 214, 150], bounce: [150, 150, 230], moss: [232, 228, 248] }];
  SS.register('organicProp', function (S, U) {
    const { mul32, fbm1, fbm, clamp, sstep, lerp, cnv, dab } = U;
    const M = {}; let CACHE = {};
    M.bake = function () { CACHE = {}; for (const p of (S.opts.props || [])) M.get(p[0], p[1], p[2], p[3], p[4]); };
    M.rescale = function () {};
    // silhouette: left/right half-widths per logical row
    function stalagEdges(w, h, seed, r) {
      const top = 4, by = h + 6, lean = (r() < 0.5 ? -1 : 1) * (0.18 + r() * 0.18) * w, broken = r() < 0.5, tipY = top + (broken ? 4 + r() * 8 : 0), rows = [];
      const kinkA = 0.25 + r() * 0.2, kinkB = kinkA + 0.2 + r() * 0.2, kinkO = (r() < 0.5 ? -1 : 1) * (0.1 + r() * 0.08), rings = 2.5 + r() * 2, rph = r() * 6.28, chips = []; for (let i = 0; i < 10 + (r() * 5 | 0); i++) chips.push({ y: tipY + 4 + r() * (by - tipY - 8), dep: 0.35 + r() * 0.4, hh: 3 + r() * 6, side: r() < 0.5 ? -1 : 1 });
      const ledges = []; for (let i = 0; i < 2; i++) ledges.push({ y: tipY + (0.35 + r() * 0.5) * (by - tipY), amt: 0.14 + r() * 0.14, side: r() < 0.5 ? -1 : 1 });
      for (let y = Math.floor(tipY); y <= by; y++) {
        const t = clamp((y - tipY) / (by - tipY), 0, 1), cone = (w / 2) * Math.pow(t, 0.62) * (broken ? 0.35 + 0.65 * t + 0.0 : 1) + (broken ? w * 0.08 * (1 - t) : 0);
        const seg = kinkO * (1 - sstep(kinkA - 0.06, kinkA + 0.06, t)) - kinkO * 0.6 * sstep(kinkA - 0.06, kinkA + 0.06, t) * (1 - sstep(kinkB - 0.06, kinkB + 0.06, t)), cx = lean * (1 - t) * (1 - t) + Math.sin(t * 5 + seed) * w * 0.04 + seg * w * (1 - t * 0.5);
        const ring = Math.pow(0.5 + 0.5 * Math.sin(t * Math.PI * rings + rph), 2) * 0.5;                     // dripstone bulb rings
        const ringN = 0.6 + 0.8 * Math.abs(fbm1(t * 3, seed + 21, 2)), jag = 0.16;
        let L = cone * (1 + ring * ringN + 0.45 * fbm1(y * 0.1, seed * 3 + 1, 4) + jag * fbm1(y * 0.45, seed * 3 + 5, 2)), R = cone * (1 + ring * 0.85 * ringN + 0.45 * fbm1(y * 0.1, seed * 3 + 2, 4) + jag * fbm1(y * 0.45, seed * 3 + 6, 2));
        for (const c of chips) { const q = 1 - Math.abs(y - c.y) / c.hh; if (q > 0) { if (c.side < 0) L -= cone * c.dep * q; else R -= cone * c.dep * q; } }
        for (const l of ledges) { const q = sstep(l.y - 1, l.y + 1, y) * (1 - sstep(l.y + 3, l.y + 14, y)); if (l.side < 0) L += cone * l.amt * q; else R += cone * l.amt * q; }
        if (broken && y < tipY + 5) { const j = fbm1(y * 0.9, seed + 9, 2); L *= 0.7 + 0.3 * j; R *= 0.7 - 0.3 * j; }
        rows.push({ y, cx, L: Math.max(0.5, L), R: Math.max(0.5, R), t });
      }
      return { rows, by, ay: h + 4 };
    }
    function pillarEdges(w, h, seed, r) {
      const top = 18, by = h + 6, broken = seed % 2 === 1, rows = [], hw = w * 0.36;
      const brk = []; for (let i = 0; i <= 12; i++) brk.push(top + (broken ? 12 + r() * 30 : 0) + (broken ? (r() - 0.5) * 16 : 0));
      const brkAt = (u) => { const f = clamp(u, 0, 1) * 12, i = Math.min(11, f | 0), q = f - i; return lerp(brk[i], brk[i + 1], q); };
      const chips = []; for (let i = 0; i < 7; i++) chips.push({ y: top + 20 + r() * (by - top - 40), dep: 0.12 + r() * 0.2, hh: 3 + r() * 7, side: r() < 0.5 ? -1 : 1 });
      const drums = []; for (let y = by - 12; y > top - 12; y -= 26 + r() * 14) drums.push({ y, off: (r() - 0.5) * w * 0.2 });
      const drumOff = (y) => { for (const dm of drums) if (y >= dm.y - 30 && y < dm.y) return dm.off; return 0; };
      const spalls = []; for (let i = 0; i < 4; i++) spalls.push({ y: top + 24 + r() * (by - top - 50), dep: 0.35 + r() * 0.3, hh: 7 + r() * 12, side: r() < 0.5 ? -1 : 1 });
      const yMin = Math.floor(Math.min(...brk)) - (broken ? 0 : 10);
      for (let y = yMin; y <= by + 8; y++) {
        let L = hw * (1 + 0.12 * fbm1(y * 0.08, seed * 5 + 1, 4)), R = hw * (1 + 0.12 * fbm1(y * 0.08, seed * 5 + 2, 4));
        if (!broken && y < top + 12) { const cap = 1.32 + 0.1 * fbm1(y * 0.5, seed + 4, 2); L *= cap; R *= cap * (1 - 0.12 * sstep(top - 10, top - 4, y) * (1 - sstep(top - 4, top + 2, y))); }
        if (y > by - 14) { const pl = 1.32 + 0.22 * sstep(by - 3, by + 1, y) + 0.06 * fbm1(y * 0.6, seed + 6, 2); L *= pl; R *= pl; }
        for (const c of chips.concat(spalls)) { const q = 1 - Math.abs(y - c.y) / c.hh; if (q > 0) { const e = Math.sqrt(q); if (c.side < 0) L -= hw * c.dep * e; else R -= hw * c.dep * e; } }
        rows.push({ y, cx: y > by - 14 || (!broken && y < top + 12) ? 0 : drumOff(y), L, R, t: (y - yMin) / (by - yMin), clipTop: broken ? brkAt : null });
      }
      return { rows, by, ay: h + 6, broken, brkAt, hw };
    }
    function rockEdges(w, h, seed, r) {
      const by = h + 6, rows = [];
      for (let y = 4; y <= by; y++) { const t = (y - 4) / (by - 4), base = (w / 2) * Math.sqrt(Math.max(0, 1 - Math.pow(1 - t * 1.15, 2)));
        rows.push({ y, cx: 0, L: Math.max(0.5, base * (1 + 0.2 * fbm1(y * 0.15, seed * 7 + 1, 3))), R: Math.max(0.5, base * (1 + 0.2 * fbm1(y * 0.15, seed * 7 + 2, 3))), t }); }
      return { rows, by, ay: h + 2 };
    }
    M.get = function (kind, w, h, seed, tone) {
      tone = tone | 0; const d = S.density, key = kind + w + 'x' + h + ':' + seed + ':' + tone + '@' + d; if (CACHE[key]) return CACHE[key];
      const r = mul32((seed | 0) * 131 + (S.opts.seed | 0) * 7 + (kind === 'pillar' ? 5 : kind === 'rock' ? 9 : 1));
      const lw = kind === 'pillar' ? w * 1.7 : kind === 'rock' ? w * 1.4 : w * 2.2, lh = kind === 'pillar' ? h + 26 : h + 14;
      const E = kind === 'pillar' ? pillarEdges(w, h, seed, r) : kind === 'rock' ? rockEdges(w, h, seed, r) : stalagEdges(w, h, seed, r);
      const c = cnv(lw * d, lh * d), g = c.getContext('2d'), cx0 = lw / 2, P = PAL[clamp(tone, 0, 2)];
      // silhouette path (left edge down, right edge up), then clip ragged pillar break
      g.save(); g.scale(d, d); g.beginPath();
      E.rows.forEach((q, i) => { const x = cx0 + q.cx - q.L; i ? g.lineTo(x, q.y) : g.moveTo(x, q.y); });
      for (let i = E.rows.length - 1; i >= 0; i--) { const q = E.rows[i]; g.lineTo(cx0 + q.cx + q.R, q.y); }
      g.closePath(); g.fillStyle = '#fff'; g.fill();
      if (E.broken) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(0, 0); for (let i = 0; i <= 24; i++) { const u = i / 24; g.lineTo(cx0 - E.hw * 1.4 + u * E.hw * 2.8, E.brkAt(u)); } g.lineTo(lw, 0); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over'; }
      g.restore();
      // per-pixel painterly shading inside the alpha
      const CW = c.width, CH = c.height, im = g.getImageData(0, 0, CW, CH), D = im.data, rowAt = {}; for (const q of E.rows) rowAt[q.y] = q;
      const seedN = (seed | 0) * 13 + tone;
      for (let py = 0; py < CH; py++) {
        const y = py / d, q = rowAt[Math.round(y)] || null; if (!q) continue; const t = q.t, hwL = q.L, hwR = q.R, cx = cx0 + q.cx;
        for (let px = 0; px < CW; px++) {
          const i = (py * CW + px) * 4; if (D[i + 3] === 0) continue; const x = px / d, s = x < cx ? (x - cx) / hwL : (x - cx) / hwR, sc = clamp(s, -1, 1), nz = Math.sqrt(Math.max(0, 1 - sc * sc));
          const strata = 0.88 + 0.12 * Math.sin(y * (kind === 'pillar' ? 0.21 : 0.5) + fbm(x * 0.05, y * 0.05, seedN, 3) * 6);
          const grain = 0.9 + 0.2 * fbm(x * 0.25, y * 0.25, seedN + 3, 2);
          const diff = (0.42 + 0.58 * (nz * 0.75 - sc * 0.35 + 0.18)) * strata * grain * (0.62 + 0.38 * sstep(1.0, 0.0, Math.abs(t - 0.35)));
          const rim = sstep(0.5, 0.96, -sc) * (0.55 + 0.45 * (1 - t * 0.4)), bounce = sstep(0.45, 0.98, sc) * (0.35 + 0.65 * t), ao = kind === 'rock' ? 1 : 0.55 + 0.45 * sstep(1.0, 0.82, t);
          let R = P.base[0] * diff * ao + P.rim[0] * rim * 0.55 + P.bounce[0] * bounce * 0.22, G = P.base[1] * diff * ao + P.rim[1] * rim * 0.55 + P.bounce[1] * bounce * 0.22, B = P.base[2] * diff * ao + P.rim[2] * rim * 0.55 + P.bounce[2] * bounce * 0.22;
          const moss = tone === 0 ? sstep(0.78, 1.0, t) * sstep(0.45, 0.7, fbm(x * 0.12, y * 0.12, seedN + 8, 3)) : 0;
          if (moss > 0) { R = lerp(R, P.moss[0], moss); G = lerp(G, P.moss[1], moss); B = lerp(B, P.moss[2], moss); }
          D[i] = R; D[i + 1] = G; D[i + 2] = B;
        }
      }
      // impasto dabs that follow the form (mostly vertical), clipped to the silhouette
      const nd = Math.round(lw * lh / 9);
      for (let k = 0; k < nd; k++) {
        const x = r() * lw, y = r() * lh, px = x * d | 0, py = y * d | 0; if (px >= CW || py >= CH) continue; const i = (py * CW + px) * 4; if (D[i + 3] < 128) continue;
        const j = (r() - 0.5) * 34; dab(D, CW, CH, x * d, y * d, (2.2 + r() * 2.6) * d, (0.9 + r() * 0.8) * d, 1.57 + (r() - 0.5) * 0.7, [D[i] + j, D[i + 1] + j * 0.9, D[i + 2] + j * 0.8], 0.55, 18, true);
      }
      g.putImageData(im, 0, 0);
      // cracks + drum joints + silk wraps, painted on top of the stone only
      g.save(); g.scale(d, d); g.globalCompositeOperation = 'source-atop'; g.lineCap = 'round'; g.lineJoin = 'round';
      if (kind === 'pillar') for (let y = E.by - 30; y > 30; y -= 26 + r() * 14) { g.strokeStyle = 'rgba(10,8,16,0.6)'; g.lineWidth = 1.6; g.beginPath(); for (let x = 0; x <= lw; x += 4) g.lineTo(x, y + fbm1(x * 0.2 + y, seed + 2, 2) * 2.2); g.stroke(); g.strokeStyle = 'rgba(236,214,200,0.16)'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= lw; x += 4) g.lineTo(x, y + 2 + fbm1(x * 0.2 + y, seed + 2, 2) * 2.2); g.stroke(); }
      for (let k = 0; k < (kind === 'pillar' ? 6 : 3); k++) { let x = cx0 + (r() - 0.5) * w * 0.5, y = lh * (0.25 + r() * 0.5); g.strokeStyle = 'rgba(8,6,14,0.65)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 4; q++) { x += (r() - 0.5) * 7; y += 5 + r() * 8; g.lineTo(x, y); } g.stroke(); }
      if (tone === 2) { g.lineWidth = 0.9; for (let k = 0; k < 7; k++) { const y = lh * (0.35 + k * 0.08); g.strokeStyle = 'rgba(246,242,255,' + (0.28 + r() * 0.25).toFixed(3) + ')'; g.beginPath(); g.moveTo(0, y + r() * 4); g.quadraticCurveTo(cx0, y - 8 + r() * 6, lw, y + r() * 5); g.stroke(); } }
      g.restore();
      c.lw = lw; c.lh = lh; c.ay = E.ay; c.kind = kind; CACHE[key] = c; return c;
    };
    M.count = () => Object.keys(CACHE).length;
    return M;
  });
  SS.register('paintGrade', function (S, U) {
    const { hash, vnoise, cnv } = U;
    const M = {}; let TILE = null, PAT = null, patCtx = null, d = 1;
    M.bake = function () {
      d = S.density; const N = Math.round(192 * d), seed = S.opts.seed | 0; TILE = cnv(N, N); const g = TILE.getContext('2d'), im = g.createImageData(N, N), D = im.data;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x / d, Y = y / d, w = (Math.sin(X * 1.9) * Math.sin(Y * 1.9)) * 6, v = 128 + (hash(x, y, seed + 71) - 0.5) * 40 + (vnoise(X * 0.15, Y * 0.15, seed + 72) - 0.5) * 30 + w, i = (y * N + x) * 4; D[i] = D[i + 1] = D[i + 2] = v; D[i + 3] = 255; }
      g.putImageData(im, 0, 0); PAT = null; patCtx = null;
    };
    M.draw = function (ctx, cam) {
      const o = S.opts, gr = o.grade; if (!gr || !TILE) return; const W = o.view.w, H = o.view.h, a = gr.grain == null ? 0.16 : gr.grain;
      if (!PAT || patCtx !== ctx) { PAT = ctx.createPattern(TILE, 'repeat'); patCtx = ctx; }
      ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = a;
      if (PAT.setTransform && root.DOMMatrix) PAT.setTransform(new root.DOMMatrix([1 / d, 0, 0, 1 / d, -((cam * 0.5) % 192), 0]));
      ctx.fillStyle = PAT; ctx.fillRect(0, 0, W, H);
      if (gr.tint) { const t = typeof gr.tint === 'function' ? gr.tint(cam) : gr.tint; if (t) { ctx.globalAlpha = t[3] == null ? 0.1 : t[3]; ctx.fillStyle = 'rgb(' + (t[0] | 0) + ',' + (t[1] | 0) + ',' + (t[2] | 0) + ')'; ctx.fillRect(0, 0, W, H); } }
      ctx.restore();
    };
    return M;
  });
})(typeof window !== 'undefined' ? window : globalThis);
