/* SurfaceSpell (ST.SURFACE / SurfaceSpell) v1 - painterly 2.5D stage kit for plain Canvas 2D. Status: PROPOSED.
   Facade + shared seeded helpers. Modules (load after this file): stonefloor.js, lightshaft.js, organicprop.js (+ paintGrade), platelayer.js.
   Rules: startup-cached bakes, runtime = drawImage only; seeded PRNG only (never Math.random); setOff(true) draws nothing at all
   (host frame stays byte-identical); hook() merges into window.__game and never replaces existing keys.
   Reference Fidelity Lock: SurfaceSpell paints ENVIRONMENT only. It never draws, replaces or restyles Painted Pixels characters. */
(function (root) {
  'use strict';
  const ST = root.ST = root.ST || {};
  const VERSION = '1.0.0-stage2';
  // ---------------------------------------------------------------- seeded helpers (shared by every module)
  function mul32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a, b, c) { let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  function vnoise(x, y, s) { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0, s), b = hash(x0 + 1, y0, s), c = hash(x0, y0 + 1, s), d = hash(x0 + 1, y0 + 1, s); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; }
  function fbm(x, y, s, oct) { let v = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < (oct || 4); i++) { v += a * vnoise(x * f, y * f, s + i * 101); n += a; a *= 0.5; f *= 2.03; } return v / n; }
  function fbm1(x, s, oct) { return fbm(x, 0.37, s, oct) * 2 - 1; }           // 1-D, -1..1
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const cnv = (w, h) => { const c = (typeof document !== 'undefined') ? document.createElement('canvas') : new root.OffscreenCanvas(1, 1); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const hex = (h) => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  const now = () => (root.performance ? root.performance.now() : Date.now());
  // splat one soft elliptical brush dab into an RGBA buffer (impasto: a lit ridge on the dab's light-facing edge). mask = optional alpha gate
  function dab(D, W, H, cx, cy, rx, ry, ang, col, a, ridge, mask) {
    const ca = Math.cos(ang), sa = Math.sin(ang), hx = Math.sqrt(rx * rx * ca * ca + ry * ry * sa * sa) + 1, hy = Math.sqrt(rx * rx * sa * sa + ry * ry * ca * ca) + 1, x0 = Math.max(0, cx - hx | 0), x1 = Math.min(W - 1, cx + hx | 0), y0 = Math.max(0, cy - hy | 0), y1 = Math.min(H - 1, cy + hy | 0);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry, r2 = u * u + v * v; if (r2 >= 1) continue;
      const i = (y * W + x) * 4; if (mask && D[i + 3] < 8) continue;
      const w = a * Math.sqrt(1 - r2), rg = ridge ? ridge * sstep(0.2, 0.9, -v) * (1 - r2) : 0;
      D[i] += (col[0] + rg - D[i]) * w; D[i + 1] += (col[1] + rg * 0.85 - D[i + 1]) * w; D[i + 2] += (col[2] + rg * 0.6 - D[i + 2]) * w;
    }
  }
  const U = { mul32, hash, vnoise, fbm, fbm1, clamp, sstep, lerp, cnv, hex, now, dab };
  const MODS = {};
  // ---------------------------------------------------------------- fullscreen fit (no distortion): contain = letterbox, cover = crop
  function fit(vw, vh, bw, bh, mode) { const s = mode === 'cover' ? Math.max(vw / bw, vh / bh) : Math.min(vw / bw, vh / bh), w = bw * s, h = bh * s; return { s, ox: (vw - w) / 2, oy: (vh - h) / 2, w, h, vw, vh, mode: mode === 'cover' ? 'cover' : 'contain' }; }
  // ---------------------------------------------------------------- the instance
  function create(o) {
    o = Object.assign({ seed: 1, density: 1, maxDensity: 2, floorDensityCap: 1.5, grade: true, motes: true }, o || {});
    if (!o.view || !o.world) throw new Error('SurfaceSpell.create: view and world are required');
    const S = { version: VERSION, opts: o, off: false, scale: 1, density: o.density, fitInfo: null, baked: false, stats: { bakeMs: 0, drawMs: 0, bakes: 0, parts: {} }, errors: [] };
    const mods = {};
    for (const k of Object.keys(MODS)) mods[k] = MODS[k](S, U);
    S.mods = mods;
    S.setOff = (b) => { S.off = !!b; return S; };
    S.bake = function () {
      const t0 = now(); S.errors.length = 0;
      for (const k of ['stoneFloor', 'lightShaft', 'organicProp', 'plateLayer', 'paintGrade']) if (mods[k] && mods[k].bake) { const t1 = now(); try { mods[k].bake(); } catch (e) { S.errors.push(k + ': ' + (e && e.message || e)); } S.stats.parts[k] = +(now() - t1).toFixed(2); }
      S.stats.bakeMs = +(now() - t0).toFixed(2); S.stats.bakes++; S.baked = true; return S.stats;
    };
    // responsive resize: fit the base view into the viewport; re-bake only when the pixel density actually changes (settle-rebake, never per frame)
    S.resize = function (vw, vh, mode) {
      const f = fit(vw, vh, o.view.w, o.view.h, mode); S.fitInfo = f; S.scale = f.s;
      const d = clamp(Math.round(f.s * 4) / 4, 1, o.maxDensity);
      const changed = d !== S.density || !S.baked; S.density = d; if (changed) S.bake(); else for (const k in mods) if (mods[k].rescale) mods[k].rescale();
      return f;
    };
    const timed = (fn) => function () { if (S.off) return; const t0 = now(); const r = fn.apply(null, arguments); S.stats.drawMs += now() - t0; return r; };
    S.drawFloor = timed((ctx, cam) => mods.stoneFloor && mods.stoneFloor.draw(ctx, cam));
    S.drawWallPlates = timed((ctx, cam) => mods.plateLayer && mods.plateLayer.drawWall(ctx, cam));
    S.floorPlates = timed((list, ctx, px, kOf) => mods.plateLayer && mods.plateLayer.pushFloor(list, ctx, px, kOf));
    S.drawShafts = timed((ctx, cam, t, strength, opt) => mods.lightShaft && mods.lightShaft.draw(ctx, cam, t, strength == null ? 1 : strength, opt || {}));
    S.drawGrade = timed((ctx, cam) => mods.paintGrade && mods.paintGrade.draw(ctx, cam));
    S.prop = (kind, w, h, seed, tone) => mods.organicProp.get(kind, w, h, seed, tone);
    S.resetDrawMs = () => { const v = S.stats.drawMs; S.stats.drawMs = 0; return v; };
    S.getState = () => ({ version: VERSION, off: S.off, seed: o.seed, scale: +S.scale.toFixed(4), density: S.density, baked: S.baked, bakeMs: S.stats.bakeMs, bakes: S.stats.bakes, parts: Object.assign({}, S.stats.parts), errors: S.errors.slice(), fit: S.fitInfo });
    return S;
  }
  // ---------------------------------------------------------------- test hook: MERGE into root.__game, never clobber (PaintCam P1 lesson)
  function hook(r, S, key) {
    r = r || root; key = key || 'surface';
    const ext = { version: VERSION, getState: () => S ? S.getState() : null, setOff: (b) => { if (S) S.setOff(b); return !!(S && S.off); } };
    const out = { added: [], kept: [] };
    if (!r.__game || typeof r.__game !== 'object') r.__game = {};
    if (Object.prototype.hasOwnProperty.call(r.__game, key)) out.kept.push(key); else { r.__game[key] = ext; out.added.push(key); }
    return out;
  }
  const API = { version: VERSION, U, fit, create, hook, register(name, factory) { MODS[name] = factory; }, modules: () => Object.keys(MODS) };
  if (ST.SURFACE && ST.SURFACE !== API && ST.SURFACE.version) { /* already loaded: keep the first copy */ return; }
  ST.SURFACE = API; root.SurfaceSpell = API;
})(typeof window !== 'undefined' ? window : globalThis);
