/* SurfaceSpell module 4/4: plateLayer - feathered painted-plate / prop-cutout composer with parallax depth.
   plate: { id, paint: 'vista' | 'haze' | function(g, w, h, rnd, U) | an image/canvas, w, h (logical px),
            mask?: function(g, w, h) that builds a path (filled = kept), feather?: px of soft edge, alpha?,
            anchor: { kind: 'wall', x (world), y (screen top), par (parallax, e.g. 0.72) }
                  | { kind: 'floor', x, y (world ground point), ax, ay (anchor inside the plate, logical px), sortAfter? (y-sort nudge) } }
   Painted Pixels art may be passed in as `paint: image` and is drawn as-is (scaled only, never re-painted); the built-in painters are for
   ENVIRONMENT plates (misty vista, wall haze). Fullscreen: plates bake at the instance density (see SurfaceSpell.fit / resize). */
(function (root) {
  'use strict';
  const SS = root.ST && root.ST.SURFACE; if (!SS) return;
  SS.register('plateLayer', function (S, U) {
    const { mul32, fbm1, fbm, clamp, sstep, lerp, cnv, dab } = U;
    const M = {}; let items = [];
    // ---- built-in painters
    const PAINT = {
      // misty painterly mountain vista behind an opening: warm haze sky, layered ridges with atmospheric perspective, mist bands, brush texture
      vista(g, w, h, r, o) {
        const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, o.skyTop || '#9a98ac'); sky.addColorStop(0.5, o.skyMid || '#ddd2c6'); sky.addColorStop(1, o.skyLow || '#f4e4cc'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const sun = g.createRadialGradient(w * 0.58, h * 0.55, 2, w * 0.58, h * 0.55, w * 0.42); sun.addColorStop(0, 'rgba(255,246,224,0.95)'); sun.addColorStop(1, 'rgba(255,240,215,0)'); g.fillStyle = sun; g.fillRect(0, 0, w, h);
        const layers = o.ridges || [['#b3aab4', 0.50, 0.10], ['#948a9c', 0.60, 0.13], ['#6c6478', 0.71, 0.15], ['#423c50', 0.83, 0.12]];
        layers.forEach(([col, base, amp], li) => {
          g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
          for (let x = 0; x <= w; x += 2) { const n = fbm1(x * 0.018 + li * 13, 300 + li, 5), ridge = 1 - Math.abs(fbm1(x * 0.009 + li * 7, 400 + li, 3)); g.lineTo(x, h * base - (n * 0.5 + ridge * 0.9) * amp * h); }
          g.lineTo(w, h); g.closePath(); g.fill();
          const mist = g.createLinearGradient(0, h * (base - amp * 0.2), 0, h * (base + 0.12)); mist.addColorStop(0, 'rgba(236,228,222,0)'); mist.addColorStop(1, 'rgba(236,228,222,' + (0.5 - li * 0.08) + ')'); g.fillStyle = mist; g.fillRect(0, h * (base - amp), w, h * (amp + 0.2));
        });
        const im = g.getImageData(0, 0, g.canvas.width, g.canvas.height), D = im.data, CW = g.canvas.width, CH = g.canvas.height, sx = CW / w;
        for (let i = 0; i < w * h / 6; i++) { const x = r() * w, y = r() * h, k = ((y * sx | 0) * CW + (x * sx | 0)) * 4, j = (r() - 0.5) * 18; dab(D, CW, CH, x * sx, y * sx, (2 + r() * 3) * sx, (0.8 + r()) * sx, (r() - 0.5) * 0.5, [D[k] + j, D[k + 1] + j, D[k + 2] + j], 0.5, 10, null); }
        g.putImageData(im, 0, 0);
      },
      // soft painterly haze plate for wall depth (dab-textured, transparent edges)
      haze(g, w, h, r, o) {
        const col = o.color || [120, 130, 170];
        for (let i = 0; i < w * h / 30; i++) { const x = r() * w, y = h * (0.2 + 0.8 * Math.pow(r(), 0.7)), a = (o.alpha || 0.05) * (0.4 + 0.6 * fbm(x * 0.01, y * 0.02, 5, 3));
          g.fillStyle = 'rgba(' + col.join(',') + ',' + a.toFixed(3) + ')'; g.beginPath(); g.ellipse(x, y, 10 + r() * 30, 3 + r() * 8, (r() - 0.5) * 0.3, 0, 7); g.fill(); }
      }
    };
    M.bake = function () {
      const d = S.density, seed = S.opts.seed | 0; items = [];
      (S.opts.plates || []).forEach((p, pi) => {
        const w = p.w, h = p.h, c = cnv(w * d, h * d), g = c.getContext('2d'), r = mul32(seed * 31 + pi * 7 + 3);
        g.save(); g.scale(d, d);
        if (typeof p.paint === 'string' && PAINT[p.paint]) PAINT[p.paint](g, w, h, r, p.opts || {});
        else if (typeof p.paint === 'function') p.paint(g, w, h, r, U);
        else if (p.paint) g.drawImage(p.paint, 0, 0, w, h);
        g.restore();
        if (p.mask || p.feather) {                         // feathered mask: blur the mask by stacking expanded/shrunk passes (deterministic, no filter dependence)
          const m = cnv(c.width, c.height), mg = m.getContext('2d'), f = (p.feather || 0) * d, steps = f > 0 ? 6 : 1;
          for (let i = 0; i < steps; i++) { const q = steps > 1 ? i / (steps - 1) : 1; mg.save(); mg.globalAlpha = 1 / steps; mg.translate(c.width / 2, c.height / 2); const sc = 1 - (q - 0.5) * 2 * f / Math.max(c.width, c.height); mg.scale(sc, sc); mg.translate(-c.width / 2, -c.height / 2); mg.scale(d, d); mg.beginPath(); if (p.mask) p.mask(mg, w, h); else mg.rect(0, 0, w, h); mg.fillStyle = '#fff'; mg.fill(); mg.restore(); }
          g.save(); g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); g.restore();
        }
        if (p.inner) { g.save(); g.scale(d, d); g.globalCompositeOperation = 'source-atop'; p.inner(g, w, h); g.restore(); }
        items.push({ p, img: c, w, h });
      });
    };
    M.drawWall = function (ctx, cam) {
      const W = S.opts.view.w;
      for (const it of items) { const a = it.p.anchor || {}; if (a.kind !== 'wall') continue; const sx = W / 2 + (a.x - cam) * (a.par == null ? 0.72 : a.par) - it.w / 2; if (sx > W || sx + it.w < 0) continue;
        ctx.save(); ctx.globalAlpha = it.p.alpha == null ? 1 : it.p.alpha; ctx.drawImage(it.img, sx, a.y, it.w, it.h); ctx.restore(); }
    };
    M.pushFloor = function (list, ctx, px, kOf) {
      for (const it of items) { const a = it.p.anchor || {}; if (a.kind !== 'floor') continue;
        list.push({ y: a.y + (a.sortAfter || 0), surface: it.p.id || 'plate', draw() { const [sx, sy] = px(a.x, a.y), k = kOf(a.y); ctx.save(); ctx.globalAlpha = it.p.alpha == null ? 1 : it.p.alpha; ctx.drawImage(it.img, sx - a.ax * k, sy - a.ay * k, it.w * k, it.h * k); ctx.restore(); } }); }
    };
    M.items = () => items;
    return M;
  });
})(typeof window !== 'undefined' ? window : globalThis);
