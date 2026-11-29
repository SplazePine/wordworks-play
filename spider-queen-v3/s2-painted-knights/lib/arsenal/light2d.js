// ===== light2d.js 1.7-proposed + sky tint (limiter-audit-20261120): a `sky #hex [K]` line adds to the
//   light-buffer clear (the same unlit/background tint that was amb-only). fill = (amb + sky) * sc.
//   Without a sky line, or with sky at 0, output is byte-identical to 1.7. Moon/upper/over-rim stay amb.
// ===== light2d.js 1.6-proposed (lookspell-20261120), opt-in; without it byte-identical to 1.5:
//   moon DX DY [K] wash W [#col]   (#col: the wash colour instead of amb)
//   moon DX DY [K] wash W   the moon also lights the layer: amb x W at the moon-side screen edge (against DX DY) fading
//                           to 0 at the far edge (the side the moon comes from reads brighter). Without wash: as 1.5.
//   over H [K]              overbright: the light layer keeps headroom H (integer 2..4: light up to H x WHITE); the part
//                           above WHITE is added back as albedo x excess x K, so lit areas can pass the art's own colour.
//                           Light <= WHITE draws as before (8-bit precision: within 2 levels). The excess is worked out
//                           in the actors' box only (with `stand`); fog/webs then read the normal (capped) layer.
//   over H [K] stand        the excess lands only on opt.actors ({img, x, y, w, h} screen px, feet at y): figures standing
//                           in strong light pass their art's colour, the floor keeps the 1.5 cap (no wash-out).
//   over H [K] [stand] cap C   the added excess is at most C x albedo (a figure next to its own torch is not blown out,
//                           a dimly lit one keeps its full gain). Without cap: as above.
//   over ... stand rim F [#col]   standing figures also catch amb (or #col) x F (moon / floor bounce on what stands up),
//                           added like the excess.
//   over ... soft           the excess is added with 'screen' (rolls off toward white, never clips) instead of 'lighter'.
// ===== light2d.js 1.5-proposed (light-polish-20261120), all opt-in; without them byte-identical to 1.4:
//   floor SY [up U] [fog]   up U: the falloff's upper half is U tall (lights what stands on the floor); fog: the mist carve
//                           and veil are squashed too.   L2.attXY(dx, dy, r, sy): att with the floor squash.
//   moon DX DY [K]          the scene's key light direction (screen px, the way shadows fall) for Depthspell (data only)
//   upper Y0 Y1 [#col K]    above world y Y0 the light layer is that amb only (lights stay on the lower floor), feathered to Y1
// ===== light2d.js 1.4-proposed (light-shadows-20261120): `floor SY` (0 < SY <= 1) squashes every light's falloff
//   to SY of its width (the 3/4 floor), on the exact, cache, static/bake and pool paths. Bad values record an error
//   and are ignored. Without `floor`, output is byte-identical to 1.3. (Fog carve and L2.att stay round.)
// ===== light2d.js 1.3 (lights-20261120, PROPOSED): Garrett emissive-lights queue. All opt-in; a scene that uses
//   none of these draws exactly as 1.2.
//   bake auto                         lights with no flicker (and not `live`) bake with the base like `static` (#3)
//   light … live                      keep this steady light live under `bake auto`
//   light … pool K R [DY]             a foot pool in the light's own colour: k*K, radius R, at (x, y+DY) (#4)
//   cap N                             over N live lights: draw the N most important (on screen, k*r^2 / (1+d^2/r^2),
//                                     d = distance to the view centre); at or under N the frame is the 1.2 frame (#2)
//   cache                             tint each live light once; flicker scales it with alpha (no per-frame retint) (#2)
//   L2.glowColor(img) / L2.glowLights(items)   a glowing sprite's own colour, and light lines for glowing items:
//                                     `static` unless they flicker, one light per item (#1). Worldspell: W.lightAdd.
// ===== light2d.js 1.2 (lookgaps-20261116): 1.1 plus static light pools baked with the amb+frame base.
//   pool X Y R #col K                 a static pool (no flicker), baked with the base
//   light … static                    same as a live light but baked with the base (fa is ignored)
//   Scenes without pool/static draw exactly as 1.1.
// ===== light2d.js 1.1 (envfix-20261116): adds `frame` (screen-edge darkening in the light layer) and
//   `shaft` (a light beam with a landing pool and a faint glow in the air), plus L2.shafts(scene) so the game
//   can fire motes (Firespell data) inside the beams. Scenes without frame/shaft draw exactly as 1.0.
//   gain K                             multiply every light's strength (a lighting tier's torch level)
//   frame K [w F]                      darken the light layer toward the screen edge (K 0..1, band F of the size)
//   shaft X0 Y0 X1 Y1 W [#col] [K] [pool R] [air A]   beam from (X0,Y0) to the landing (X1,Y1), width W at the landing
// ===== light2d.js: opt-in 2D lighting layer for Lightspell + fog/webs add-on (test 1, 2026-11-15) =====
// WHY: Test 2's multiply+fillRect tint clobbered the falloff alpha and stamped a
//   hard square; it also retinted a 1024² sprite every torch every frame (28 ms).
//   This revision keeps the same formula, tints with source-in so alpha (att)
//   is preserved, and reuses one 256 px glow sprite. Off path unchanged.
//   Fog + glowing webs are an opt-in add-on inside light2d (not a new spell).
// TALKS TO: the game (draw albedo, then L2.apply(ctx, scene, t, { ox, oy, px, fog, webs })).
//   Same .light subset, plus optional `mist` for 2D dungeon fog. The 3D `fog`
//   keyword stays ignored. Does not edit lightspell.js, Movespell, or canvas prototypes.
// LOOKS ONLY: flicker is a pure function of time and light index (same formula as
//   Lightspell). Fog drift and web shimmer are seeded functions of spell time.
//   This file never calls ST.rand or Math.random.
// DISPLAY: out = albedo * (amb + sum(color * k * flick * att)) / WHITE, WHITE = 2.5
//   att = max(0, 1 - (d/r)^2)^2 in the (x, y) plane, y up.
//   Then, if mist/fog is on: a low-res drifting haze is upscaled, carved by
//   the light pools, and a faint warm veil sits in the pools. If webs are on:
//   strands get a faint self-glow and a brighter multiply-by-light pass.
// COMPOSITE: a lighting canvas is filled with amb, torches are drawn with 'lighter',
//   then that canvas is blended onto the destination with 'multiply'. apply() does
//   not call getImageData or putImageData. (create() may build the falloff and the
//   noise tile once with putImageData.)
(function (root) {
  "use strict";
  const WHITE = 2.5;
  const FALLOFF = 256; // built once in create(); apply() tints this small sprite
  const NOISE = 256;
  const col = h => {
    h = String(h || "").replace("#", "");
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    const n = parseInt(h, 16);
    if (isNaN(n) || h.length !== 6) return null;
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  };
  const flick = (L, i, t) => L.fa
    ? Math.max(0, 1 - L.fa * (0.5 + 0.3 * Math.sin(t * L.fs + i * 2.399) + 0.2 * Math.sin(t * L.fs * 2.31 + i * 5.1)))
    : 1;
  const att = (d, r) => { if (!(r > 0) || d >= r) return 0; const u = 1 - (d / r) * (d / r); return u * u; };
  const attXY = (dx, dy, r, sy) => att(Math.hypot(dx, dy / (sy > 0 ? sy : 1)), r);   // 1.5: floor-flattened att

  function hash2(ix, iy, seed) {
    let n = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function wrapInt(i, period) {
    const p = period || 1;
    return ((i % p) + p) % p;
  }
  function vnoisePeriod(x, y, seed, period) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(wrapInt(x0, period), wrapInt(y0, period), seed);
    const b = hash2(wrapInt(x0 + 1, period), wrapInt(y0, period), seed);
    const c = hash2(wrapInt(x0, period), wrapInt(y0 + 1, period), seed);
    const d = hash2(wrapInt(x0 + 1, period), wrapInt(y0 + 1, period), seed);
    return a + (b - a) * sx + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  }
  function fbmPeriodic(x, y, seed, period) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let o = 0; o < 3; o++) {
      s += a * vnoisePeriod(x * f, y * f, seed + o * 101, period * f);
      n += a;
      a *= 0.5;
      f *= 2;
    }
    return n ? s / n : 0;
  }
  function makeNoiseTile(size, seed) {
    const c = document.createElement("canvas"); c.width = size; c.height = size;
    const g = c.getContext("2d"), im = g.createImageData(size, size), d = im.data;
    const period = 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = fbmPeriodic(x / size * period, y / size * period, seed, period);
      const u = Math.round(90 + v * 165);
      const o = (y * size + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = u;
    }
    g.putImageData(im, 0, 0);
    return c;
  }

  function parse(text) {
    const S = { amb: [0, 0, 0], sky: [0, 0, 0], lights: [], errors: [], bytes: (text || "").length };
    String(text || "").split(/\n/).forEach((raw, li) => {
      raw.replace(/#(?![0-9a-fA-F]{3}\b|[0-9a-fA-F]{6}\b).*$/, "").split(";").forEach(st => {
        const t = st.replace(/#(?![0-9a-fA-F]{3}\b|[0-9a-fA-F]{6}\b).*$/, "").trim().split(/\s+/).filter(Boolean);
        if (!t.length) return;
        const err = m => S.errors.push("line " + (li + 1) + ": " + m);
        const num = i => { const v = +t[i]; if (t[i] == null || isNaN(v)) { err("need a number at word " + (i + 1)); return 0; } return v; };
        const C = i => { const c = t[i] && col(t[i]); if (!c) { err("need a colour at word " + (i + 1)); return [1, 1, 1]; } return c; };
        const light = (k, x, y, i0) => {
          const torch = k === "torch";
          const L = { p: [x, y], c: torch ? col("#ff9a3c") : [1, 1, 1], k: torch ? 2.5 : 1, r: torch ? 6 : 8, fa: torch ? 0.35 : 0, fs: torch ? 7 : 0 };
          let i = i0;
          if (!torch) { L.c = C(i++); L.k = num(i++); }
          else if (t[i] && t[i][0] === "#") { L.c = C(i++); if (t[i] != null && !isNaN(+t[i])) L.k = num(i++); }
          for (; i < t.length; i++) {
            const w = t[i];
            if (w === "r") L.r = num(++i);
            else if (w === "flick") { L.fa = num(++i); L.fs = num(++i); }
            else if (w === "shadow") { /* 2D: ignored */ }
            else if (w === "static") { L.static = true; L.fa = 0; L.fs = 0; }
            else if (w === "live") L.live = true;
            else if (w === "pool") { L.pool = [num(++i), num(++i), (t[i + 1] != null && !isNaN(+t[i + 1])) ? num(++i) : 0]; }
            else err('unknown light option "' + w + '"');
          }
          S.lights.push(L);
          if (L.pool && L.pool[0] > 0 && L.pool[1] > 0) {
            const P = { p: [L.p[0], L.p[1] + L.pool[2]], c: L.c.slice(), k: L.k * L.pool[0], r: L.pool[1], fa: L.fa, fs: L.fs, fi: S.lights.length - 1, poolOf: S.lights.length - 1 };
            if (L.static) P.static = true; if (L.live) P.live = true;
            S.lights.push(P);
          }
        };
        switch (t[0]) {
          case "gain": S.gain = Math.max(0, num(1)); break;
          case "bake": if (t[1] === "auto") S.bakeAuto = true; else err('bake needs "auto"'); break;
          case "cap": S.cap = Math.max(0, Math.round(num(1))); break;
          case "cache": S.cache = true; break;
          case "floor": {
            const v = +t[1]; if (t[1] == null || !(v > 0 && v <= 1)) { err("floor wants 0 < SY <= 1 (ignored)"); break; }
            S.floor = v;
            for (let i = 2; i < t.length; i++) {   // 1.5 options
              if (t[i] === "up") { const u = +t[++i]; if (u > 0 && u <= 2) S.floorUp = u; else err("floor up wants 0 < U <= 2 (ignored)"); }
              else if (t[i] === "fog") S.floorFog = true;
              else err('unknown floor option "' + t[i] + '"');
            }
            break;
          }
          case "over": { const hh = +t[1], kk = t[2] != null && t[2] !== "stand" ? +t[2] : 1; if (!(hh === 2 || hh === 3 || hh === 4) || !(kk > 0 && kk <= 4)) err("over wants H (2..4) [K (0..4]]"); else { S.over = { h: hh, k: kk, stand: t.indexOf("stand") > 0, soft: t.indexOf("soft") > 0 }; const ri = t.indexOf("rim"); if (ri > 0) { const rv = +t[ri + 1]; if (!(rv > 0 && rv <= 2)) err("over rim wants F (0..2]"); else { S.over.rim = rv; const rc = t[ri + 2] && /^#/.test(t[ri + 2]) ? col(t[ri + 2]) : null; if (rc) S.over.rimCol = rc; } }
            const ci = t.indexOf("cap"); if (ci > 0) { const cv = +t[ci + 1]; if (!(cv > 0 && cv <= 4)) err("over cap wants C (0..4]"); else S.over.cap = cv; } } break; }
          case "moon": { const dx = +t[1], dy = +t[2]; if (!(isFinite(dx) && isFinite(dy)) || (dx === 0 && dy === 0)) err("moon wants DX DY [K]"); else { S.moon = { dx: dx, dy: dy, k: t[3] != null && t[3] !== "wash" ? Math.max(0, +t[3] || 0) : 1 }; const wi = t.indexOf("wash"); if (wi > 0) { const wv = +t[wi + 1]; if (!(wv > 0 && wv <= 2)) err("moon wash wants W (0..2]"); else { S.moon.wash = wv; const wc = t[wi + 2] && /^#/.test(t[wi + 2]) ? col(t[wi + 2]) : null; if (wc) S.moon.washCol = wc; } } } break; }
          case "upper": {
            const y0 = +t[1], y1 = +t[2];
            if (!(isFinite(y0) && isFinite(y1)) || y0 <= y1) { err("upper wants Y0 Y1 with Y0 > Y1 (world y up)"); break; }
            S.upper = { y0: y0, y1: y1, amb: t[3] ? C(3).map(v => v * (t[4] == null ? 1 : num(4))) : null };
            break;
          }
          case "frame": S.frame = { k: Math.max(0, Math.min(1, num(1))), w: t[2] === "w" ? num(3) : 0.2 }; break;
          case "shaft": {
            const sh = { a: [num(1), num(2)], b: [num(3), num(4)], w: num(5), c: col("#fff0cc"), k: 1.2, pool: 0, air: 0.1 };
            let i = 6;
            if (t[i] && t[i][0] === "#") sh.c = C(i++);
            if (t[i] != null && !isNaN(+t[i])) sh.k = num(i++);
            for (; i < t.length; i++) {
              if (t[i] === "pool") sh.pool = num(++i);
              else if (t[i] === "air") sh.air = num(++i);
              else err('unknown shaft option "' + t[i] + '"');
            }
            if (!(sh.pool > 0)) sh.pool = sh.w * 0.9;
            (S.shafts = S.shafts || []).push(sh);
            break;
          }
          case "amb": S.amb = C(1).map(v => v * (t[2] == null ? 1 : num(2))); break;
          case "sky": S.sky = C(1).map(v => v * (t[2] == null ? 1 : num(2))); break;
          case "fog": case "bloom": case "exp": case "pixel": case "view": case "cam":
          case "mat": case "put": case "rim": case "fill": case "rig": break; // 3D-only, ignored
          case "mist": {
            const M = { on: true, color: C(1), density: t[2] != null ? num(2) : 0.34, drift: [0.09, 0.035], seed: 1, scale: 0.085 };
            for (let i = 3; i < t.length; i++) {
              const w = t[i];
              if (w === "drift") { M.drift = [num(++i), num(++i)]; }
              else if (w === "seed") M.seed = num(++i);
              else if (w === "scale") M.scale = num(++i);
              else err('unknown mist option "' + w + '"');
            }
            S.mist = M;
            break;
          }
          case "pool": {
            // pool X Y R #col K  — static, baked with the base
            const P = { p: [num(1), num(2)], r: num(3), c: C(4), k: num(5), fa: 0, fs: 0, static: true };
            S.lights.push(P);
            break;
          }
          case "light": case "torch": {
            const x = num(1), y = num(2);
            let i0 = 3;
            if (t[3] != null && t[3][0] !== "#" && !isNaN(+t[3]) && t[4] && t[4][0] === "#") i0 = 4;
            light(t[0], x, y, i0);
            break;
          }
          case "ring": {
            const n = Math.round(num(1)), cx = num(2), cy = num(3);
            let i = 4, R, k;
            if (t[5] === "light" || t[5] === "torch") {
              if (t[4] != null && !isNaN(+t[4]) && (t[6] === "light" || t[6] === "torch")) { R = num(5); k = t[6]; i = 7; }
              else { R = num(4); k = t[5]; i = 6; }
            } else { R = num(4); k = t[5]; i = 6; }
            if (k !== "light" && k !== "torch") { err('ring needs "light" or "torch"'); break; }
            for (let j = 0; j < n; j++) {
              const a = j / n * Math.PI * 2;
              const words = [k, String(cx + Math.cos(a) * R), String(cy + Math.sin(a) * R)].concat(t.slice(i));
              const save = t.slice(); t.length = 0; Array.prototype.push.apply(t, words);
              light(k, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 3);
              t.length = 0; Array.prototype.push.apply(t, save);
            }
            break;
          }
          default: err('unknown word "' + t[0] + '"');
        }
      });
    });
    return S;
  }

  function makeFalloff(size) {
    const c = document.createElement("canvas"); c.width = size; c.height = size;
    const g = c.getContext("2d"), im = g.createImageData(size, size), d = im.data, h = (size - 1) / 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const a = att(Math.hypot((x - h) / h, (y - h) / h), 1), o = (y * size + x) * 4;
      const v = Math.round(a * 255); d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = v;
    }
    g.putImageData(im, 0, 0); return c;
  }

  function resolveFog(S, opt, inst) {
    if (opt && Object.prototype.hasOwnProperty.call(opt, "fog") && opt.fog == null) return null;
    const o = (opt && opt.fog) || inst._fog || (S && S.mist) || null;
    if (!o || o.on === false) return null;
    return {
      color: o.color || [0.54, 0.58, 0.66],
      density: o.density != null ? +o.density : 0.34,
      drift: o.drift || [0.09, 0.035],
      seed: o.seed != null ? +o.seed : 1,
      scale: o.scale > 0 ? +o.scale : 0.085
    };
  }
  function resolveWebs(opt, inst) {
    if (opt && Object.prototype.hasOwnProperty.call(opt, "webs") && (opt.webs == null || opt.webs === false)) return [];
    const w = (opt && opt.webs) || inst._webs || [];
    return w || [];
  }

  // 1.1: beam outline (narrow at the source, W wide where it lands) in screen px; returns the axis for gradients
  function beamPath(g, sh, ox, oy, px) {
    const ax = ox + sh.a[0] * px, ay = oy - sh.a[1] * px, bx = ox + sh.b[0] * px, by = oy - sh.b[1] * px;
    const L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L, wa = sh.w * px * 0.275, wb = sh.w * px * 0.5;
    g.beginPath(); g.moveTo(ax + nx * wa, ay + ny * wa); g.lineTo(bx + nx * wb, by + ny * wb); g.lineTo(bx - nx * wb, by - ny * wb); g.lineTo(ax - nx * wa, ay - ny * wa); g.closePath();
    return [ax, ay, bx, by];
  }
  // 1.1: darken the light layer toward the screen edge (four linear ramps; corners get both)
  function frameDark(g, w0, h0, F) {
    const band = Math.max(1, Math.min(w0, h0) * F.w * 2.2), a = "rgba(0,0,0," + F.k.toFixed(4) + ")", z = "rgba(0,0,0,0)";
    g.globalCompositeOperation = "source-over";
    const ramp = (x0, y0, x1, y1, rx, ry, rw, rh) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, a); gr.addColorStop(1, z); g.fillStyle = gr; g.fillRect(rx, ry, rw, rh); };
    ramp(0, 0, band, 0, 0, 0, band, h0); ramp(w0, 0, w0 - band, 0, w0 - band, 0, band, h0);
    ramp(0, 0, 0, band * 0.8, 0, 0, w0, band * 0.8); ramp(0, h0, 0, h0 - band * 0.8, 0, h0 - band * 0.8, w0, band * 0.8);
  }
  function shafts(S) { return ((S && S.shafts) || []).map(s => ({ a: s.a.slice(), b: s.b.slice(), w: s.w, c: s.c.slice(), k: s.k, pool: s.pool, air: s.air })); }

  function create(w, h) {
    const L = { w, h, WHITE, canvas: document.createElement("canvas") };
    L.canvas.width = w || 1; L.canvas.height = h || 1;
    const light = L.canvas;
    const lg = light.getContext("2d");
    const fall = makeFalloff(FALLOFF);
    const tint = document.createElement("canvas"); tint.width = FALLOFF; tint.height = FALLOFF;
    const tg = tint.getContext("2d");
    const noiseTiles = {};
    function noiseTile(seed) {
      const k = String(seed | 0);
      if (!noiseTiles[k]) noiseTiles[k] = makeNoiseTile(NOISE, seed | 0);
      return noiseTiles[k];
    }
    // 1.1 perf: ambient+frame base and per-shaft sprites (beam + landing pool in the light layer; air glow for the scene)
    let fallF = null, tintF = null, tgF = null; // 1.4 floor
    let fallU = null, tintU = null, tgU = null; // 1.5 floor up
    let baseC = null, baseKey = "";
    let halfC = null;
    const tintCache = {}, stats = { cached: 0, live: 0, drawn: 0, picked: [] }; // 1.3 cache / cap bookkeeping
    const shaftC = new Map();
    function shaftSprites(sh, px, sc) {
      const key = px + "|" + sc;
      let byPx = shaftC.get(sh); if (!byPx) { byPx = {}; shaftC.set(sh, byPx); }
      if (byPx[key]) return byPx[key];
      const xs = [sh.a[0] * px, sh.b[0] * px], ys = [-sh.a[1] * px, -sh.b[1] * px], pr = Math.max(2, 2 * sh.pool * px) / 2 + 2, wb = sh.w * px * 0.5 + 2;
      const x0 = Math.floor(Math.min(xs[0] - wb, xs[1] - Math.max(wb, pr))), x1 = Math.ceil(Math.max(xs[0] + wb, xs[1] + Math.max(wb, pr)));
      const y0 = Math.floor(Math.min(ys[0] - wb, ys[1] - Math.max(wb, pr))), y1 = Math.ceil(Math.max(ys[0] + wb, ys[1] + Math.max(wb, pr)));
      const mkC = () => { const c = document.createElement("canvas"); c.width = Math.max(1, x1 - x0); c.height = Math.max(1, y1 - y0); return c; };
      const light = mkC(), g = light.getContext("2d"), ox = -x0, oy = -y0;
      g.globalCompositeOperation = "lighter";
      const pth = beamPath(g, sh, ox, oy, px);
      const r = Math.min(255, Math.round(sh.c[0] * sh.k * sc)), gg = Math.min(255, Math.round(sh.c[1] * sh.k * sc)), b = Math.min(255, Math.round(sh.c[2] * sh.k * sc));
      const gr = g.createLinearGradient(pth[0], pth[1], pth[2], pth[3]);
      gr.addColorStop(0, "rgba(" + r + "," + gg + "," + b + ",0.2)"); gr.addColorStop(1, "rgba(" + r + "," + gg + "," + b + ",0.55)");
      g.fillStyle = gr; g.fill();
      const rad = sh.pool * px, dw = Math.max(2, 2 * rad), t = document.createElement("canvas"); t.width = FALLOFF; t.height = FALLOFF;
      const tg2 = t.getContext("2d"); tg2.drawImage(fall, 0, 0); tg2.globalCompositeOperation = "source-in"; tg2.fillStyle = "rgb(" + r + "," + gg + "," + b + ")"; tg2.fillRect(0, 0, FALLOFF, FALLOFF);
      g.drawImage(t, ox + sh.b[0] * px - dw / 2, oy - sh.b[1] * px - dw / 2, dw, dw);
      const air = mkC();
      if (sh.air > 0) {
        const ag = air.getContext("2d"), p2 = beamPath(ag, sh, ox, oy, px), cc = sh.c.map(v => Math.round(v * 255)).join(",");
        const g2 = ag.createLinearGradient(p2[0], p2[1], p2[2], p2[3]);
        g2.addColorStop(0, "rgba(" + cc + "," + Math.min(1, sh.air).toFixed(4) + ")"); g2.addColorStop(1, "rgba(" + cc + "," + Math.min(1, sh.air * 0.35).toFixed(4) + ")");
        ag.fillStyle = g2; ag.fill();
      }
      return (byPx[key] = { light, air, x0, y0 });
    }
    let fogLo = null, fogLoG = null, fogHi = null, fogHiG = null, webC = null, webG = null, litC = null, litG = null;
    function ensureAddons(w0, h0) {
      const fw = Math.max(1, Math.ceil(w0 / 4)), fh = Math.max(1, Math.ceil(h0 / 4));
      if (!fogLo || fogLo.width !== fw || fogLo.height !== fh) {
        fogLo = document.createElement("canvas"); fogLo.width = fw; fogLo.height = fh;
        fogLoG = fogLo.getContext("2d");
      }
      if (!fogHi || fogHi.width !== w0 || fogHi.height !== h0) {
        fogHi = document.createElement("canvas"); fogHi.width = w0; fogHi.height = h0;
        fogHiG = fogHi.getContext("2d");
      }
      const ww = Math.max(1, Math.ceil(w0 / 2)), wh = Math.max(1, Math.ceil(h0 / 2));
      if (!webC || webC.width !== ww || webC.height !== wh) {
        webC = document.createElement("canvas"); webC.width = ww; webC.height = wh;
        webG = webC.getContext("2d");
        litC = document.createElement("canvas"); litC.width = ww; litC.height = wh;
        litG = litC.getContext("2d");
      }
    }

    L._fog = null;
    L._webs = [];
    L.setFog = function (spec) { L._fog = spec || null; return L; };
    L.setWebs = function (list) { L._webs = list || []; return L; };

    // 1.6 over: layer = light / (H*WHITE). normal = min(1, H*layer) (multiply, as before); excess e = layer - min(layer, 1/H)
    // (darken + difference, no pixel reads); albedo snapshot x e is added H*K times ('lighter').
    let ovA = null, ovN = null, ovE = null, ovM = null, ovR = null;
    function overComposite(ctx, w0, h0, opt) {
      const H = S_over.h, K = S_over.k;
      const mk = (c, w, h) => { if (!c) c = document.createElement("canvas"); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };
      const acts = (opt && opt.actors) || [];
      // fold the H*K gain into ovA so the dest gets one blit (was up to 6 lighter copies)
      function foldGain(ga, ge, bw, bh) {
        const n = H * K; if (n === 1) return;
        ge.globalCompositeOperation = "copy"; ge.globalAlpha = 1; ge.drawImage(ovA, 0, 0, bw, bh, 0, 0, bw, bh);
        ga.globalCompositeOperation = "lighter";
        let left = n - 1;
        while (left > 1e-6) { ga.globalAlpha = Math.min(1, left); ga.drawImage(ovE, 0, 0, bw, bh, 0, 0, bw, bh); left -= 1; }
        ga.globalAlpha = 1;
      }
      function excessBox(x0, y0, bw, bh, maskActor) {
        if (!(bw > 0 && bh > 0)) return 0;
        ovA = mk(ovA, bw, bh); ovE = mk(ovE, bw, bh);
        const ga = ovA.getContext("2d"), ge = ovE.getContext("2d");
        ga.setTransform(1, 0, 0, 1, 0, 0); ge.setTransform(1, 0, 0, 1, 0, 0);
        ga.globalCompositeOperation = "copy"; ga.globalAlpha = 1; ga.drawImage(ctx.canvas, x0, y0, bw, bh, 0, 0, bw, bh);
        const v = Math.round(255 / H);
        ge.globalCompositeOperation = "copy"; ge.globalAlpha = 1; ge.drawImage(light, x0, y0, bw, bh, 0, 0, bw, bh);
        ge.globalCompositeOperation = "darken"; ge.fillStyle = "rgb(" + v + "," + v + "," + v + ")"; ge.fillRect(0, 0, bw, bh);
        ge.globalCompositeOperation = "difference"; ge.drawImage(light, x0, y0, bw, bh, 0, 0, bw, bh);
        if (S_over.cap > 0) { const cv = Math.min(255, Math.round(255 * S_over.cap / (H * K))); ge.globalCompositeOperation = "darken"; ge.fillStyle = "rgb(" + cv + "," + cv + "," + cv + ")"; ge.fillRect(0, 0, bw, bh); }
        ga.globalCompositeOperation = "multiply"; ga.drawImage(ovE, 0, 0, bw, bh, 0, 0, bw, bh);
        if (S_over.rim > 0) {
          ovR = mk(ovR, bw, bh); const gr2 = ovR.getContext("2d"), am = S_over.rimCol || S_amb || [0, 0, 0], f = 255 * S_over.rim / WHITE / (H * K);
          gr2.setTransform(1, 0, 0, 1, 0, 0); gr2.globalCompositeOperation = "copy"; gr2.globalAlpha = 1; gr2.drawImage(ctx.canvas, x0, y0, bw, bh, 0, 0, bw, bh);
          gr2.globalCompositeOperation = "multiply"; gr2.fillStyle = "rgb(" + Math.min(255, Math.round(am[0] * f)) + "," + Math.min(255, Math.round(am[1] * f)) + "," + Math.min(255, Math.round(am[2] * f)) + ")"; gr2.fillRect(0, 0, bw, bh);
          ga.globalCompositeOperation = "lighter"; ga.drawImage(ovR, 0, 0, bw, bh, 0, 0, bw, bh);
        }
        if (maskActor && maskActor.img) {
          ovM = mk(ovM, bw, bh); const gm = ovM.getContext("2d");
          gm.setTransform(1, 0, 0, 1, 0, 0); gm.globalCompositeOperation = "copy"; gm.globalAlpha = 1; gm.clearRect(0, 0, bw, bh);
          gm.globalCompositeOperation = "source-over"; gm.drawImage(maskActor.img, maskActor.x - maskActor.w / 2 - x0, maskActor.y - maskActor.h - y0, maskActor.w, maskActor.h);
          ga.globalCompositeOperation = "destination-in"; ga.drawImage(ovM, 0, 0, bw, bh, 0, 0, bw, bh);
        }
        foldGain(ga, ge, bw, bh);
        ctx.save(); ctx.globalCompositeOperation = S_over.soft ? "screen" : "lighter"; ctx.globalAlpha = 1; ctx.drawImage(ovA, 0, 0, bw, bh, x0, y0, bw, bh); ctx.restore();
        return 1;
      }
      // normal part: min(1, H x layer), made in place, then the 1.5 multiply
      lg.save(); lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalAlpha = 1; lg.globalCompositeOperation = "lighter";
      if (H === 2) lg.drawImage(light, 0, 0); else { ovN = mk(ovN, w0, h0); const gn = ovN.getContext("2d"); gn.globalCompositeOperation = "copy"; gn.drawImage(light, 0, 0); for (let i = 1; i < H; i++) lg.drawImage(ovN, 0, 0); }
      lg.restore();
      ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "multiply"; ctx.imageSmoothingEnabled = true; ctx.drawImage(light, 0, 0); ctx.restore();
      if (S_over.stand) {
        for (let i = 0; i < acts.length; i++) {
          const a = acts[i]; if (!a || !a.img) continue;
          if (S_lights && S_view) {
            let lit = false; const ox = S_view.ox, oy = S_view.oy, px = S_view.px;
            for (let j = 0; j < S_lights.length && !lit; j++) {
              const L = S_lights[j]; if (!L || L.poolOf != null) continue;
              const lx = ox + L.p[0] * px, ly = oy - L.p[1] * px, rr = (L.r || 0) * px;
              if (rr > 0 && Math.hypot(a.x - lx, a.y - ly) < rr) lit = true;
            }
            if (!lit) continue;
          }
          let x0 = Math.floor(a.x - a.w / 2), y0 = Math.floor(a.y - a.h), x1 = Math.ceil(a.x + a.w / 2), y1 = Math.ceil(a.y);
          x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w0, x1); y1 = Math.min(h0, y1);
          excessBox(x0, y0, x1 - x0, y1 - y0, a);
        }
        return;
      }
      excessBox(0, 0, w0, h0, null);
    }
    let S_over = null, S_amb = null, S_lights = null, S_view = null;
    L.resize = (w2, h2) => { L.w = w2; L.h = h2; light.width = w2; light.height = h2; };
    L.apply = (ctx, S, t, opt) => {
      const w0 = ctx.canvas.width, h0 = ctx.canvas.height;
      const ox = opt && opt.ox != null ? opt.ox : w0 / 2, oy = opt && opt.oy != null ? opt.oy : h0 / 2;
      const px = opt && opt.px != null ? opt.px : 72;
      if (light.width !== w0 || light.height !== h0) { light.width = w0; light.height = h0; }
      const sc = 255 / WHITE / (S.over ? S.over.h : 1); S_over = S.over || null; S_amb = S.amb; S_lights = S.lights || []; S_view = { ox: ox, oy: oy, px: px };
      lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = "source-over"; lg.globalAlpha = 1;
      lg.imageSmoothingEnabled = true;
      if (lg.imageSmoothingQuality) lg.imageSmoothingQuality = "high";
      const sk = S.sky || [0, 0, 0];
      const fillCss = "rgb(" + Math.round((S.amb[0] + sk[0]) * sc) + "," + Math.round((S.amb[1] + sk[1]) * sc) + "," + Math.round((S.amb[2] + sk[2]) * sc) + ")";
      const isStatic = S.bakeAuto ? (lightI => lightI.static || (!lightI.fa && !lightI.live)) : (lightI => lightI.static);
      const statics = (S.lights || []).filter(isStatic);
      const blitLight = (g, lightI, i, tt, ox0, oy0) => { if (S.floor) return blitFloor(g, lightI, i, tt, ox0, oy0);
        const fi = lightI.fi != null ? lightI.fi : i;
        if (S.cache && !lightI.static && !(S.bakeAuto && isStatic(lightI))) { if (blitCached(g, lightI, i, fi, tt, ox0, oy0)) return; }
        let k = lightI.k * flick(lightI, fi, tt);
        if (S.gain != null) k *= S.gain;
        if (k <= 0 || lightI.r <= 0) return;
        const rad = lightI.r * px, dw = Math.max(2, 2 * rad);
        const cx = ox0 + lightI.p[0] * px, cy = oy0 - lightI.p[1] * px;
        const cr = Math.min(255, Math.round(lightI.c[0] * k * sc));
        const cg = Math.min(255, Math.round(lightI.c[1] * k * sc));
        const cb = Math.min(255, Math.round(lightI.c[2] * k * sc));
        // source-in: keep the falloff's alpha (att) and replace RGB with the torch colour.
        // (Test 2 used multiply+opaque fillRect, which set alpha to 255 and stamped a square.)
        tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1;
        tg.globalCompositeOperation = "source-over";
        tg.clearRect(0, 0, FALLOFF, FALLOFF);
        tg.drawImage(fall, 0, 0);
        tg.globalCompositeOperation = "source-in";
        tg.fillStyle = "rgb(" + cr + "," + cg + "," + cb + ")";
        tg.fillRect(0, 0, FALLOFF, FALLOFF);
        g.drawImage(tint, cx - dw / 2, cy - dw / 2, dw, dw);
      };
      // 1.4 floor squash (exact path): a falloff pre-squashed once to 256 x 256*SY, tinted at that size (fewer pixels)
      const blitFloor = (g, lightI, i, tt, ox0, oy0) => {
        const fi = lightI.fi != null ? lightI.fi : i;
        if (S.cache && !lightI.static && !(S.bakeAuto && isStatic(lightI))) { if (blitCached(g, lightI, i, fi, tt, ox0, oy0)) return; }
        let k = lightI.k * flick(lightI, fi, tt);
        if (S.gain != null) k *= S.gain;
        if (k <= 0 || lightI.r <= 0) return;
        if (S.floorUp) {
          // 1.5 floor up (exact path): the two halves pre-squashed once into one FALLOFF x (hu+hd) sprite, tinted at that size
          const hu = Math.max(1, Math.round(FALLOFF / 2 * S.floorUp)), hd = Math.max(1, Math.round(FALLOFF / 2 * S.floor));
          if (!fallU || fallU.height !== hu + hd || fallU._hu !== hu) {
            fallU = document.createElement("canvas"); fallU.width = FALLOFF; fallU.height = hu + hd; fallU._hu = hu;
            const q = fallU.getContext("2d"); q.imageSmoothingEnabled = true; if (q.imageSmoothingQuality) q.imageSmoothingQuality = "high";
            q.drawImage(fall, 0, 0, FALLOFF, FALLOFF / 2, 0, 0, FALLOFF, hu); q.drawImage(fall, 0, FALLOFF / 2, FALLOFF, FALLOFF / 2, 0, hu, FALLOFF, hd);
            tintU = document.createElement("canvas"); tintU.width = FALLOFF; tintU.height = hu + hd; tgU = tintU.getContext("2d");
          }
          const rad = lightI.r * px, dw = Math.max(2, 2 * rad), cx = ox0 + lightI.p[0] * px, cy = oy0 - lightI.p[1] * px, r0 = dw / 2;
          const cr = Math.min(255, Math.round(lightI.c[0] * k * sc)), cg = Math.min(255, Math.round(lightI.c[1] * k * sc)), cb = Math.min(255, Math.round(lightI.c[2] * k * sc));
          tgU.globalCompositeOperation = "copy"; tgU.drawImage(fallU, 0, 0);
          tgU.globalCompositeOperation = "source-in"; tgU.fillStyle = "rgb(" + cr + "," + cg + "," + cb + ")"; tgU.fillRect(0, 0, FALLOFF, hu + hd);
          g.drawImage(tintU, cx - r0, cy - r0 * S.floorUp, dw, r0 * (S.floorUp + S.floor)); return;
        }
        const fh = Math.max(2, Math.round(FALLOFF * S.floor));
        if (!fallF || fallF.height !== fh) {
          fallF = document.createElement("canvas"); fallF.width = FALLOFF; fallF.height = fh;
          const q = fallF.getContext("2d"); q.imageSmoothingEnabled = true; if (q.imageSmoothingQuality) q.imageSmoothingQuality = "high"; q.drawImage(fall, 0, 0, FALLOFF, fh);
          tintF = document.createElement("canvas"); tintF.width = FALLOFF; tintF.height = fh; tgF = tintF.getContext("2d");
        }
        const rad = lightI.r * px, dw = Math.max(2, 2 * rad), dh = dw * S.floor;
        const cx = ox0 + lightI.p[0] * px, cy = oy0 - lightI.p[1] * px;
        const cr = Math.min(255, Math.round(lightI.c[0] * k * sc)), cg = Math.min(255, Math.round(lightI.c[1] * k * sc)), cb = Math.min(255, Math.round(lightI.c[2] * k * sc));
        tgF.globalCompositeOperation = "copy"; tgF.drawImage(fallF, 0, 0);
        tgF.globalCompositeOperation = "source-in"; tgF.fillStyle = "rgb(" + cr + "," + cg + "," + cb + ")"; tgF.fillRect(0, 0, FALLOFF, fh);
        g.drawImage(tintF, cx - dw / 2, cy - dh / 2, dw, dh);
      };
      // 1.5 floor up: the falloff's lower half squashed by SY (the floor), its upper half by U (what stands on it)
      const halves = (g, img, sw, sh, cx, cy, dw) => {
        const r0 = dw / 2;
        g.drawImage(img, 0, 0, sw, sh / 2, cx - r0, cy - r0 * S.floorUp, dw, r0 * S.floorUp);
        g.drawImage(img, 0, sh / 2, sw, sh / 2, cx - r0, cy, dw, r0 * S.floor);
      };
      // 1.3 cache: one tint per live light at its base strength; flicker scales it with globalAlpha
      function blitCached(g, lightI, i, fi, tt, ox0, oy0, sc2) {
        sc2 = sc2 || 1;
        let kb = lightI.k; if (S.gain != null) kb *= S.gain;
        const f = flick(lightI, fi, tt);
        if (kb <= 0 || lightI.r <= 0) return true;
        const raw = [lightI.c[0] * kb * sc, lightI.c[1] * kb * sc, lightI.c[2] * kb * sc];
        if (raw[0] > 255 || raw[1] > 255 || raw[2] > 255) return false; // would clamp: use the exact path
        const rad = lightI.r * px, dw = Math.max(2, 2 * rad) * sc2, n = Math.max(2, Math.ceil(dw));
        const key = i + "|" + raw.map(Math.round).join(",") + "|" + n;
        let spr = tintCache[key];
        if (!spr) {
          // tinted once at the drawn size (no per-frame retint or rescale)
          spr = document.createElement("canvas"); spr.width = n; spr.height = n;
          const q = spr.getContext("2d"); q.imageSmoothingEnabled = true; if (q.imageSmoothingQuality) q.imageSmoothingQuality = "high";
          q.drawImage(fall, 0, 0, n, n); q.globalCompositeOperation = "source-in";
          q.fillStyle = "rgb(" + raw.map(Math.round).join(",") + ")"; q.fillRect(0, 0, n, n);
          tintCache[key] = spr; stats.cached++;
        }
        if (f <= 0) return true;
        const cx = (ox0 + lightI.p[0] * px) * sc2, cy = (oy0 - lightI.p[1] * px) * sc2;
        const a0 = g.globalAlpha; g.globalAlpha = Math.min(1, f);
        if (S.floor && S.floorUp) halves(g, spr, spr.width, spr.height, cx, cy, dw);
        else if (S.floor) { const dh = dw * S.floor; g.drawImage(spr, cx - dw / 2, cy - dh / 2, dw, dh); } else g.drawImage(spr, cx - dw / 2, cy - dw / 2, dw, dw);
        g.globalAlpha = a0;
        return true;
      }
      const liveIdx = [], folded = [];
      (S.lights || []).forEach((lightI, i) => { if (!isStatic(lightI)) liveIdx.push(i); });
      let drawIdx = liveIdx;
      if (S.cap > 0 && liveIdx.length > S.cap) {
        // 1.3 importance pick: on screen, power * r^2 falling off with distance to the view centre
        const cxw = (w0 / 2 - ox) / px, cyw = (oy - h0 / 2) / px, hw = w0 / 2 / px, hh = h0 / 2 / px;
        const imp = liveIdx.map(i => {
          const L0 = S.lights[i], dx = L0.p[0] - cxw, dy = L0.p[1] - cyw;
          const ex = Math.max(0, Math.abs(dx) - hw), ey = Math.max(0, Math.abs(dy) - hh);
          const vis = ex * ex + ey * ey < L0.r * L0.r ? 1 : 0;
          const r2 = L0.r * L0.r;
          return { i: i, v: vis * L0.k * r2 / (1 + (dx * dx + dy * dy) / r2) };
        });
        imp.sort((a, b) => b.v - a.v || a.i - b.i);
        drawIdx = imp.slice(0, S.cap).filter(o => o.v > 0).map(o => o.i).sort((a, b) => a - b);
        // the rest that are on screen are baked with the base at their mean flicker (they stop flickering)
        for (let j = S.cap; j < imp.length; j++) if (imp[j].v > 0) { const L0 = S.lights[imp[j].i]; folded.push({ p: L0.p, c: L0.c, k: L0.k * (1 - 0.5 * (L0.fa || 0)), r: L0.r, fa: 0, fs: 0, static: true }); }
      }
      stats.live = liveIdx.length; stats.drawn = drawIdx.length; stats.picked = drawIdx.slice();
      const nStatic = statics.length + folded.length;
      if (S.frame && S.frame.k > 0 && !nStatic) {
        // ambient + frame darkening are baked once per (size, amb, frame) and copied in one blit (1.1 path, unchanged)
        const key = w0 + "x" + h0 + "|" + fillCss + "|" + S.frame.k + "|" + S.frame.w;
        if (!baseC || baseKey !== key) {
          baseC = document.createElement("canvas"); baseC.width = w0; baseC.height = h0;
          const bg = baseC.getContext("2d"); bg.fillStyle = fillCss; bg.fillRect(0, 0, w0, h0); frameDark(bg, w0, h0, S.frame); baseKey = key;
        }
        lg.globalCompositeOperation = "copy"; lg.drawImage(baseC, 0, 0); lg.globalCompositeOperation = "source-over";
      } else if (nStatic) {
        // 1.2: bake amb (+ frame) and static pools once per (size, camera, lights)
        let sig = "";
        for (let i = 0; i < statics.length; i++) {
          const L0 = statics[i];
          sig += "|" + L0.p[0] + "," + L0.p[1] + "," + L0.r + "," + L0.c[0] + "," + L0.c[1] + "," + L0.c[2] + "," + L0.k;
        }
        for (let i = 0; i < folded.length; i++) { const L0 = folded[i]; sig += "|f" + L0.p[0] + "," + L0.p[1] + "," + L0.r + "," + L0.k; }
        const key = w0 + "x" + h0 + "|" + fillCss + "|" + (S.frame && S.frame.k > 0 ? S.frame.k + "|" + S.frame.w : "noframe") + "|" + ox + "|" + oy + "|" + px + "|" + (S.gain == null ? 1 : S.gain) + sig + (S.floor ? "|floor" + S.floor : "");
        if (!baseC || baseKey !== key) {
          baseC = document.createElement("canvas"); baseC.width = w0; baseC.height = h0;
          const bg = baseC.getContext("2d");
          bg.fillStyle = fillCss; bg.fillRect(0, 0, w0, h0);
          if (S.frame && S.frame.k > 0) frameDark(bg, w0, h0, S.frame);
          bg.globalCompositeOperation = "lighter";
          const all = S.lights || [];
          for (let i = 0; i < all.length; i++) if (isStatic(all[i])) blitLight(bg, all[i], i, 0, ox, oy);
          for (let i = 0; i < folded.length; i++) blitLight(bg, folded[i], -1 - i, 0, ox, oy);
          bg.globalCompositeOperation = "source-over";
          baseKey = key;
        }
        lg.globalCompositeOperation = "copy"; lg.drawImage(baseC, 0, 0); lg.globalCompositeOperation = "source-over";
      } else {
        lg.fillStyle = fillCss;
        lg.fillRect(0, 0, w0, h0);
      }
      lg.globalCompositeOperation = "lighter";
      if (S.cache && drawIdx.length) {
        // 1.3 cache: live lights accumulate in a half-res buffer (light is smooth), then one scaled additive blit
        const hw = Math.max(1, Math.ceil(w0 / 2)), hh = Math.max(1, Math.ceil(h0 / 2));
        if (!halfC) halfC = document.createElement("canvas");
        if (halfC.width !== hw || halfC.height !== hh) { halfC.width = hw; halfC.height = hh; }
        const hg = halfC.getContext("2d");
        hg.setTransform(1, 0, 0, 1, 0, 0); hg.globalCompositeOperation = "source-over"; hg.globalAlpha = 1; hg.clearRect(0, 0, hw, hh);
        hg.globalCompositeOperation = "lighter"; hg.imageSmoothingEnabled = true;
        for (let j = 0; j < drawIdx.length; j++) { const Lj = S.lights[drawIdx[j]]; if (!blitCached(hg, Lj, drawIdx[j], Lj.fi != null ? Lj.fi : drawIdx[j], t, ox, oy, 0.5)) blitLight(lg, Lj, drawIdx[j], t, ox, oy); }
        const q0 = lg.imageSmoothingQuality; if (q0) lg.imageSmoothingQuality = "low"; // bilinear is enough for a smooth light field
        lg.drawImage(halfC, 0, 0, hw, hh, 0, 0, hw * 2, hh * 2);
        if (q0) lg.imageSmoothingQuality = q0;
      } else for (let j = 0; j < drawIdx.length; j++) blitLight(lg, S.lights[drawIdx[j]], drawIdx[j], t, ox, oy);
      const shafts = S.shafts || [];
      for (let i = 0; i < shafts.length; i++) {
        const B = shaftSprites(shafts[i], px, sc);
        lg.drawImage(B.light, Math.round(ox + B.x0), Math.round(oy + B.y0));
      }
      if (S.moon && S.moon.wash > 0) {
        // 1.6 moon wash: amb x W along -moon (the side the moon shines from), 0 at the far side ('lighter')
        const mn = Math.hypot(S.moon.dx, S.moon.dy), mx = S.moon.dx / mn, my = S.moon.dy / mn, hw2 = w0 / 2, hh2 = h0 / 2, ext = Math.abs(mx) * hw2 + Math.abs(my) * hh2;
        const ca = S.moon.washCol || S.amb, W = S.moon.wash, css = Math.min(255, Math.round(ca[0] * W * sc)) + "," + Math.min(255, Math.round(ca[1] * W * sc)) + "," + Math.min(255, Math.round(ca[2] * W * sc));
        const gr = lg.createLinearGradient(hw2 - mx * ext, hh2 - my * ext, hw2 + mx * ext, hh2 + my * ext); gr.addColorStop(0, "rgb(" + css + ")"); gr.addColorStop(1, "rgb(0,0,0)");
        lg.globalCompositeOperation = "lighter"; lg.fillStyle = gr; lg.fillRect(0, 0, w0, h0);
      }
      if (S.upper) {
        // 1.5 upper band: above world y0 the light layer is the band's amb only (the lights stand on the lower floor),
        // feathered to the full light layer at y1
        const ua = S.upper.amb || S.amb, sy0 = oy - S.upper.y0 * px, sy1 = oy - S.upper.y1 * px;
        const css = Math.round(ua[0] * sc) + "," + Math.round(ua[1] * sc) + "," + Math.round(ua[2] * sc);
        const gr = lg.createLinearGradient(0, sy0, 0, sy1); gr.addColorStop(0, "rgba(" + css + ",1)"); gr.addColorStop(1, "rgba(" + css + ",0)");
        lg.globalCompositeOperation = "source-over"; lg.fillStyle = gr; lg.fillRect(0, 0, w0, Math.ceil(sy1));
      }
      if (S.over) overComposite(ctx, w0, h0, opt); else {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "multiply";
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(light, 0, 0);
      ctx.restore();
      }
      if (shafts.length) {
        // the beam seen in the air: a faint additive glow, brightest at the top (pre-baked sprite, one blit)
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < shafts.length; i++) {
          if (!(shafts[i].air > 0)) continue;
          const B = shaftSprites(shafts[i], px, sc);
          ctx.drawImage(B.air, Math.round(ox + B.x0), Math.round(oy + B.y0));
        }
        ctx.restore();
      }

      const fog = resolveFog(S, opt, L);
      const webs = resolveWebs(opt, L);
      if (!fog && (!webs || !webs.length)) return L;

      ensureAddons(w0, h0);
      const fw = fogLo.width, fh = fogLo.height;

      if (fog) {
        const fg = fogLoG;
        fg.setTransform(1, 0, 0, 1, 0, 0);
        fg.globalCompositeOperation = "source-over";
        fg.globalAlpha = 1;
        fg.imageSmoothingEnabled = true;
        if (fg.imageSmoothingQuality) fg.imageSmoothingQuality = "high";
        const cr = Math.round(fog.color[0] * 255), cg = Math.round(fog.color[1] * 255), cb = Math.round(fog.color[2] * 255);
        const den = Math.max(0, Math.min(1, fog.density));
        const tile = noiseTile(fog.seed);
        const tw = 1 / fog.scale;
        const loPx = px * fw / w0;
        const tilePx = tw * loPx;
        const wxA = (0 - ox) / px, wxB = (w0 - ox) / px;
        const wyA = (oy - h0) / px, wyB = (oy - 0) / px;
        const u0 = Math.floor(Math.min(wxA, wxB) * fog.scale + t * fog.drift[0]) - 1;
        const u1 = Math.ceil(Math.max(wxA, wxB) * fog.scale + t * fog.drift[0]) + 1;
        const v0 = Math.floor(Math.min(wyA, wyB) * fog.scale + t * fog.drift[1]) - 1;
        const v1 = Math.ceil(Math.max(wyA, wyB) * fog.scale + t * fog.drift[1]) + 1;
        // Build the alpha mask first (source-over tiles). dest-in of each tile
        // would clear everything outside that one tile.
        fg.clearRect(0, 0, fw, fh);
        fg.globalCompositeOperation = "source-over";
        fg.globalAlpha = 1;
        for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) {
          const wx = (u - t * fog.drift[0]) / fog.scale;
          const wy = (v - t * fog.drift[1]) / fog.scale;
          const lx = (ox + wx * px) * fw / w0;
          const lyTop = (oy - (wy + tw) * px) * fh / h0;
          fg.drawImage(tile, lx, lyTop, tilePx, tilePx);
        }
        fg.globalCompositeOperation = "source-in";
        fg.globalAlpha = den;
        fg.fillStyle = "rgb(" + cr + "," + cg + "," + cb + ")";
        fg.fillRect(0, 0, fw, fh);
        fg.globalAlpha = 1;
        // Carve: destination-out the light pools (same falloff, scaled to low-res).
        fg.globalCompositeOperation = "destination-out";
        (S.lights || []).forEach((lightI, i) => {
          const k = lightI.k * flick(lightI, i, t);
          if (k <= 0 || lightI.r <= 0) return;
          const rad = lightI.r * loPx;
          const dw = Math.max(2, 2 * rad);
          const cx = (ox + lightI.p[0] * px) * fw / w0;
          const cy = (oy - lightI.p[1] * px) * fh / h0;
          fg.globalAlpha = Math.max(0.15, Math.min(0.92, 0.55 + 0.2 * k));
          if (S.floorFog && S.floor) fg.drawImage(fall, cx - dw / 2, cy - dw * S.floor / 2, dw, dw * S.floor); else fg.drawImage(fall, cx - dw / 2, cy - dw / 2, dw, dw);
        });
        fg.globalAlpha = 1;
        fogHiG.setTransform(1, 0, 0, 1, 0, 0);
        fogHiG.globalCompositeOperation = "source-over";
        fogHiG.globalAlpha = 1;
        fogHiG.imageSmoothingEnabled = true;
        if (fogHiG.imageSmoothingQuality) fogHiG.imageSmoothingQuality = "high";
        // Warm veil at low-res (same falloff sprites, no full-res retint) so torches glow through the haze.
        fg.globalCompositeOperation = "lighter";
        (S.lights || []).forEach((lightI, i) => {
          const k = lightI.k * flick(lightI, i, t);
          if (k <= 0 || lightI.r <= 0) return;
          const rad = lightI.r * loPx;
          const dw = Math.max(2, 2 * rad);
          const cx = (ox + lightI.p[0] * px) * fw / w0;
          const cy = (oy - lightI.p[1] * px) * fh / h0;
          fg.globalAlpha = Math.max(0.02, Math.min(0.09, 0.048 * den * k));
          if (S.floorFog && S.floor) fg.drawImage(fall, cx - dw / 2, cy - dw * S.floor / 2, dw, dw * S.floor); else fg.drawImage(fall, cx - dw / 2, cy - dw / 2, dw, dw);
        });
        fg.globalAlpha = 1;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(fogLo, 0, 0, w0, h0);
        ctx.restore();
      }

      if (webs && webs.length) {
        const sx = webC.width / w0, sy = webC.height / h0;
        const wg = webG;
        wg.setTransform(1, 0, 0, 1, 0, 0);
        wg.globalCompositeOperation = "source-over";
        wg.globalAlpha = 1;
        wg.clearRect(0, 0, webC.width, webC.height);
        wg.lineCap = "round";
        wg.lineJoin = "round";
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.globalAlpha = 1;
        for (let i = 0; i < webs.length; i++) {
          const web = webs[i];
          const pts = web && web.points;
          if (!pts || pts.length < 2) continue;
          const phase = hash2(i + 1, 7, 3) * Math.PI * 2;
          const sh = 1 + 0.12 * Math.sin(2 * Math.PI * 0.55 * t + phase);
          const width = (web.width != null ? web.width : 0.08) * px;
          ctx.beginPath();
          ctx.moveTo(ox + pts[0][0] * px, oy - pts[0][1] * px);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(ox + pts[k][0] * px, oy - pts[k][1] * px);
          ctx.strokeStyle = "rgba(210,220,235," + (0.20 * sh).toFixed(4) + ")";
          ctx.lineWidth = Math.max(2, width * 4);
          ctx.stroke();
          ctx.strokeStyle = "rgba(236,240,248," + (0.62 * sh).toFixed(4) + ")";
          ctx.lineWidth = Math.max(1, width * 1.35);
          ctx.stroke();
          wg.beginPath();
          wg.moveTo((ox + pts[0][0] * px) * sx, (oy - pts[0][1] * px) * sy);
          for (let k = 1; k < pts.length; k++) wg.lineTo((ox + pts[k][0] * px) * sx, (oy - pts[k][1] * px) * sy);
          wg.strokeStyle = "rgba(255,240,210," + (0.85 * sh).toFixed(4) + ")";
          wg.lineWidth = Math.max(1, width * 2 * sx);
          wg.stroke();
        }
        const lig = litG;
        lig.setTransform(1, 0, 0, 1, 0, 0);
        lig.globalAlpha = 1;
        lig.globalCompositeOperation = "source-over";
        lig.clearRect(0, 0, litC.width, litC.height);
        lig.drawImage(webC, 0, 0);
        lig.globalCompositeOperation = "multiply";
        lig.imageSmoothingEnabled = true;
        lig.drawImage(light, 0, 0, litC.width, litC.height);
        ctx.globalAlpha = 0.95;
        ctx.drawImage(litC, 0, 0, w0, h0);
        ctx.restore();
      }
      return L;
    };
    L.flick = flick; L.att = att; L.WHITE = WHITE;
    L.stats = () => ({ cached: stats.cached, live: stats.live, drawn: stats.drawn, picked: stats.picked.slice() });
    return L;
  }

  // 1.3 (#1): a glowing sprite's own colour. Reads the sprite once (call at load time, never per frame): pixels
  // that are opaque, bright (max >= 0.6) and saturated (>= 0.35), weighted by value^2 * saturation. Brightest
  // channel normalised to 1. Returns null when fewer than 6 such pixels exist (a grey sprite makes no light).
  function glowColor(img, o) {
    o = o || {};
    if (!img || typeof document === "undefined") return null;
    const w = Math.max(1, Math.min(256, img.width || img.naturalWidth || 0)), h = Math.max(1, Math.min(256, img.height || img.naturalHeight || 0));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, vMin = o.v != null ? o.v : 0.6, sMin = o.s != null ? o.s : 0.35;
    let R = 0, G = 0, B = 0, W = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      const sat = mx > 0 ? (mx - mn) / mx : 0;
      if (mx < vMin || sat < sMin) continue;
      const wt = mx * mx * sat; R += r * wt; G += gg * wt; B += b * wt; W += wt; n++;
    }
    if (n < 6 || !(W > 0)) return null;
    const m = Math.max(R, G, B) / W;
    return [R / W / m, G / W / m, B / W / m];
  }
  const hexOf = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0")).join("");
  // 1.3 (#1): light lines for glowing items. item { x, y (world, y up), img | color, k = 2, r = 2,
  //   flick: [a, s] (live) | none (static), pool: [K, R, DY] }. One light per item that has a colour.
  function glowLights(items) {
    const out = [];
    (items || []).forEach(it => {
      const c = Array.isArray(it.color) ? it.color : (typeof it.color === "string" ? col(it.color) : glowColor(it.img));
      if (!c) return;
      const w = ["light", +(+it.x).toFixed(4), +(+it.y).toFixed(4), hexOf(c), it.k != null ? it.k : 2, "r", it.r != null ? it.r : 2];
      if (it.flick && it.flick[0] > 0) w.push("flick", it.flick[0], it.flick[1]); else w.push("static");
      if (it.pool) w.push("pool", it.pool[0], it.pool[1], it.pool[2] || 0);
      out.push(w.join(" "));
    });
    return out.join("\n") + (out.length ? "\n" : "");
  }

  const api = { parse, create, flick, att, attXY, WHITE, col, shafts, glowColor, glowLights, version: "1.7-proposed" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else {
    root.ST3D = root.ST3D || {};
    root.ST3D.L2 = api;
    root.ST = root.ST || {};
    root.ST.L2 = api;
  }
})(typeof self !== "undefined" ? self : globalThis);
