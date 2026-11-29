/* SurfaceSpell module 2/4: lightShaft - soft-feathered volumetric ceiling beams + matching floor pools + deterministic dust motes.
   Shaft spec (screen space, same shape light2d / Spider Queen use): { x, lean, w, c:'#rrggbb', k, land, top? } with parallax opts.shaftParallax (default 1.03).
   Each beam sprite is baked once per density (wide smooth transverse falloff, length envelope, faint volumetric streaks); runtime = drawImage
   with 'screen'. Motes are a pure function of (seed, shaft, index, tick): no stored state, no Math.random. Pairs with light2d: the host stops
   handing light2d its hard shafts while SurfaceSpell is on and keeps light2d for darkness, torches and mist. */
(function (root) {
  'use strict';
  const SS = root.ST && root.ST.SURFACE; if (!SS) return;
  SS.register('lightShaft', function (S, U) {
    const { hash, vnoise, clamp, sstep, cnv, hex } = U;
    const M = {}; let items = [], DOT = null, d = 1;
    const env = (u) => sstep(0, 0.16, u) * (0.72 + 0.28 * u) * (1 - sstep(0.9, 1.0, u));
    M.bake = function () {
      d = S.density; const o = S.opts, H = o.view.h, seed = o.seed | 0; items = [];
      (o.shafts || []).forEach((s, si) => {
        const top = s.top == null ? -8 : s.top, dx = s.lean, dy = s.land - top, L = Math.hypot(dx, dy), wTop = s.w * 0.5, wb = s.w, PAD = 10;
        const CW = Math.ceil(wb * 2.0 * d), CH = Math.ceil((L + PAD * 2) * d), c = cnv(CW, CH), g = c.getContext('2d'), im = g.createImageData(CW, CH), D = im.data, col = hex(s.c);
        for (let y = 0; y < CH; y++) {
          const u = (y / d - PAD) / L; if (u < 0 || u > 1) continue; const hw = (wTop + (wb - wTop) * u) / 2, e = env(u);
          for (let x = 0; x < CW; x++) {
            const v = x / d - CW / d / 2, av = Math.abs(v), tr = 1 - sstep(hw * 0.15, hw * 1.45, av);
            if (tr <= 0) continue;
            const streak = 0.84 + 0.16 * vnoise(v * 0.09 + 3, u * 0.35, seed + si * 17), a = clamp(tr * e * streak, 0, 1), i = (y * CW + x) * 4;
            D[i] = col[0]; D[i + 1] = col[1]; D[i + 2] = col[2]; D[i + 3] = a * 255;
          }
        }
        g.putImageData(im, 0, 0);
        // floor pool: soft ellipse where the beam lands
        const PR = wb * 0.8, P = cnv(PR * 2.4 * d, PR * 0.9 * d), pg = P.getContext('2d');
        pg.translate(P.width / 2, P.height / 2); pg.scale(1, 0.3); const gr = pg.createRadialGradient(0, 0, 0, 0, 0, PR * 1.15 * d);
        gr.addColorStop(0, 'rgba(' + col.join(',') + ',0.85)'); gr.addColorStop(0.45, 'rgba(' + col.join(',') + ',0.42)'); gr.addColorStop(1, 'rgba(' + col.join(',') + ',0)'); pg.fillStyle = gr; pg.beginPath(); pg.arc(0, 0, PR * 1.15 * d, 0, 7); pg.fill();
        items.push({ s, si, img: c, pool: P, L, ang: Math.atan2(dx, dy), PAD, wTop, wb, top, col });
      });
      DOT = cnv(16 * d, 16 * d); { const g = DOT.getContext('2d'), r = 8 * d, gr = g.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 2 * r, 2 * r); }
    };
    M.geom = function (cam) {
      const o = S.opts, par = o.shaftParallax || 1.03, ox = Math.round(o.view.w / 2 - cam * par);
      return items.map(it => ({ ax: ox + it.s.x * par, ay: it.top, bx: ox + (it.s.x + it.s.lean) * par, by: it.s.land, w: it.s.w, it }));
    };
    M.draw = function (ctx, cam, t, strength, opt) {
      if (!items.length || strength <= 0.001) return; const W = S.opts.view.w, seed = S.opts.seed | 0, nm = S.opts.motes === false || opt.motes === false ? 0 : 28;
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (const gm of M.geom(cam)) {
        const it = gm.it, s = it.s, k = clamp(s.k * 0.2 * strength, 0, 1); if (Math.max(gm.ax, gm.bx) < -s.w * 1.5 || Math.min(gm.ax, gm.bx) > W + s.w * 1.5) continue;
        ctx.save(); ctx.translate(gm.ax, gm.ay); ctx.rotate(-it.ang); ctx.globalAlpha = k; ctx.drawImage(it.img, -it.img.width / d / 2, -it.PAD, it.img.width / d, it.img.height / d); ctx.restore();
        if (opt.pool !== false) { ctx.globalAlpha = clamp(s.k * 0.13 * strength, 0, 1); ctx.drawImage(it.pool, gm.bx - it.pool.width / d / 2, gm.by - it.pool.height / d / 2, it.pool.width / d, it.pool.height / d); }
        if (nm) {
          ctx.globalCompositeOperation = 'lighter'; const dx = gm.bx - gm.ax, dy = gm.by - gm.ay, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
          for (let i = 0; i < nm; i++) {
            const h1 = hash(seed, it.si * 97 + i, 1), h2 = hash(seed, it.si * 97 + i, 2), h3 = hash(seed, it.si * 97 + i, 3), h4 = hash(seed, it.si * 97 + i, 4);
            const u = (h1 + t * (0.0005 + h2 * 0.0011)) % 1, hw = (it.wTop + (it.wb - it.wTop) * u) / 2, v = (h3 - 0.5) * 0.85 + 0.05 * Math.sin(t * 0.011 + h4 * 6.283);
            const a = env(u) * Math.max(0, 1 - Math.pow(Math.abs(2 * v), 2)) * (0.55 + 0.45 * Math.sin(t * 0.05 + h4 * 20)) * 0.6 * strength; if (a <= 0.01) continue;
            const x = gm.ax + dx * u + nx * v * hw * 2, y = gm.ay + dy * u + ny * v * hw * 2, sz = (1.4 + h2 * 2.0) * (0.8 + 0.4 * u);
            ctx.globalAlpha = Math.min(0.85, a); ctx.drawImage(DOT, x - sz, y - sz, sz * 2, sz * 2);
          }
          ctx.globalCompositeOperation = 'screen';
        }
      }
      ctx.restore();
    };
    M.items = () => items;
    return M;
  });
})(typeof window !== 'undefined' ? window : globalThis);
