// ===== depthspell.js 0.6.2-proposed (Paint & Camera Kit v0.1.1-proposed copy). Without the new options byte-identical
//   to 0.6.1 on the lit (o.lights) path and the off path:
//   P4/P13: no o.lights + img casters -> boxed key/moon casts + contact pads (castBox), never the 0.2 full-canvas castOne
//           path unless o.fullCanvasCast === true. rec.path = "lit" | "key-fallback" | "full-canvas". D.warnings lists it once.
//   P5: a.padW / a.padH (px) size the contact pad independently of a.w / a.h (the silhouette image size).
//   P7: `haze ... strength S start Y` and per-call o.hazeStrength / o.hazeStartY (px) / o.hazeStart (fraction) / o.hazeDesat.
// ===== depthspell.js 0.5-proposed (lookspell-20261120), opt-in; without them byte-identical to 0.4:
//   o.crispFade F (0..1): with o.crisp, the dominant cast from a far light (low att) gets shorter (len x (1 - 0.6 F (1-att)))
//   and fades toward its tip (no hard black stripe).   o.ledgeFade F (0..1): a ledge/wall band fades from its edge to (1-F).
// ===== depthspell.js 0.4-proposed (light-polish-20261120), all opt-in; without them byte-identical to 0.3:
//   D.lightsFromL2(S, { ..., t })  live lights' strength follows light2d's flicker at t (shadows flicker); k0 keeps the base.
//   light2d `moon DX DY [K]` -> list.key (or o.moon {dx, dy, k}): the key direction/strength for the ledge, contacts and
//   every caster no light reaches.   o.ground "auto": a light inside a caster's box is carried (ground = its feet, no
//   self-cast).   o.crisp C: each caster's dominant cast keeps the base softness and at least C of the shadow strength.
// ===== depthspell.js 0.3-proposed (light-shadows-20261120): light-aware casts, opt-in =====
//   D.shadows(ctx, view, { actors, casters, lights: [{x, y, gx, gy, k, r, floor, static}], bake, castGain })
//   Each light that reaches a caster lays its silhouette AWAY from the light's ground point (gx, gy), strength
//   k*att(d/r)*castGain/kref, softer and longer with distance, up to 3 casts per caster. A caster no light reaches
//   keeps the key-light (o.light) cast. Static casters (a.static) and the height casts go through one static
//   layer; with o.bake that layer is kept until a static light, caster or height item changes.
//   D.lightsFromL2(S, { ox, oy, px, floor, lift }) turns a light2d scene into this list (a foot pool = ground point).
//   No o.lights (or no light reaching anything) = the 0.2 path, byte-identical.
// ===== depthspell.js: DEPTHSPELL 0.1 (proposed, Game Wizard, test 1) =====
// WHY: Spider Queen and Graveyard Survivors read as a flat board from above.
//   Depth that is too small to matter is a fail. Depthspell owns the depth plan
//   and the depth score, and conducts the existing owners (it does not draw
//   light, fog, tiles or the camera).
// TALKS TO: Worldspell (D.attach(W) passes actors into the fore layer — gap #4),
//   Tilespell (fore fade, layer parallax), Lightspell/L2 (fog / mist), Camspell
//   (view / parallax motion), Levelspell (layout data).
// Rules: opt-in, deterministic, no Math.random, fixed arithmetic. Off or
//   unattached = the rest of the library is unchanged. Thresholds marked
//   GUESSED in PREREG-1 unless measured.
// Use: D = ST.DEPTH.parse/create(text, { world, tiles, cam, L2, off });
//   D.score(img, { actors? }); D.attach(W); D.plan(); D.scaleCheck(actors, landmarks);
//   D.setOff(true);
(function (root) {
  "use strict";
  const EDGE_DELTA = 0.12, SHADOW_DELTA = 0.12, BLUR_SIGMA = 8; // GUESSED
  const BARS = { // GUESSED real-impact minima, set above measured flats (PREREG-1)
    bandRange: 0.14, edgeOcc: 0.40, shadow: 0.10, satFall: 0.08, score: 0.55
  };
  const NORMS = { bandRange: 0.20, satFall: 0.15, edgeOcc: 0.50, shadow: 0.15 }; // GUESSED
  const SCALE = { actor: 0.18, warn: 0.10 }; // GUESSED
  const clamp = function (v, a, b) { if (a == null) { a = 0; b = 1; } return v < a ? a : v > b ? b : v; };

  function lumOf(d, i) { return (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; }
  function satOf(d, i) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    return mx < 1e-6 ? 0 : (mx - mn) / mx;
  }
  function gaussKernel(sigma) {
    const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float64Array(2 * r + 1), s2 = 2 * sigma * sigma;
    let sum = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / s2); k[i + r] = v; sum += v; }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    return { k: k, r: r };
  }
  function blurL(L, w, h, sigma) {
    const G = gaussKernel(sigma), k = G.k, r = G.r, tmp = new Float64Array(w * h), out = new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) {
          let xx = x + i; if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1;
          s += L[row + xx] * k[i + r];
        }
        tmp[row + x] = s;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) {
          let yy = y + i; if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1;
          s += tmp[yy * w + x] * k[i + r];
        }
        out[y * w + x] = s;
      }
    }
    return out;
  }

  function score(img, opt) {
    opt = opt || {};
    const w = img.w, h = img.h, d = img.data;
    const L = new Float64Array(w * h), S = new Float64Array(w * h);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) { L[i] = lumOf(d, p); S[i] = satOf(d, p); }
    const yA = Math.floor(h * 0.08), yB = Math.floor(h * 0.98);
    const xA = Math.floor(w * 0.06), xB = Math.floor(w * 0.94);
    const midspan = yB - yA;
    const far0 = yA, far1 = yA + Math.floor(midspan * 0.33);
    const mid0 = far1, mid1 = yA + Math.floor(midspan * 0.66);
    const near0 = mid1, near1 = yB;
    function mean(arr, ya, yb) {
      let s = 0, n = 0;
      for (let y = ya; y < yb; y++) { const row = y * w; for (let x = xA; x < xB; x++) { s += arr[row + x]; n++; } }
      return n ? s / n : 0;
    }
    const farL = mean(L, far0, far1), midL = mean(L, mid0, mid1), nearL = mean(L, near0, near1);
    const farS = mean(S, far0, far1), nearS = mean(S, near0, near1);
    const bandRange = Math.max(farL, midL, nearL) - Math.min(farL, midL, nearL);
    const satFall = nearS - farS;
    const cx0 = Math.floor(w * 0.20), cx1 = Math.floor(w * 0.80);
    const rowMean = new Float64Array(h);
    for (let y = yA; y < yB; y++) {
      let s = 0, n = cx1 - cx0, row = y * w;
      for (let x = cx0; x < cx1; x++) s += L[row + x];
      rowMean[y] = n ? s / n : 0;
    }
    const ew = Math.max(1, Math.floor(w * 0.12));
    let dark = 0, etot = 0;
    for (let y = yA; y < yB; y++) {
      const thresh = rowMean[y] - EDGE_DELTA, row = y * w;
      for (let x = 0; x < ew; x++, etot++) if (L[row + x] < thresh) dark++;
      for (let x = w - ew; x < w; x++, etot++) if (L[row + x] < thresh) dark++;
    }
    const edgeOcc = etot ? dark / etot : 0;
    const B = blurL(L, w, h, BLUR_SIGMA);
    let sh = 0, stot = 0;
    for (let y = yA; y < yB; y++) {
      const row = y * w;
      for (let x = xA; x < xB; x++, stot++) if (B[row + x] - L[row + x] >= SHADOW_DELTA) sh++;
    }
    const shadow = stot ? sh / stot : 0;
    const terms = {
      bandRange: clamp(bandRange / NORMS.bandRange),
      satFall: clamp(Math.max(0, satFall) / NORMS.satFall),
      edgeOcc: clamp(edgeOcc / NORMS.edgeOcc),
      shadow: clamp(shadow / NORMS.shadow)
    };
    const total = 0.30 * terms.bandRange + 0.25 * terms.satFall + 0.25 * terms.edgeOcc + 0.20 * terms.shadow;
    const pass = {
      bandRange: bandRange >= BARS.bandRange,
      edgeOcc: edgeOcc >= BARS.edgeOcc,
      shadow: shadow >= BARS.shadow,
      satFall: satFall >= BARS.satFall,
      score: total >= BARS.score
    };
    const impact = pass.bandRange && pass.edgeOcc && pass.shadow && pass.satFall && pass.score;
    const out = {
      w: w, h: h,
      farL: farL, midL: midL, nearL: nearL, bandRange: bandRange,
      farS: farS, nearS: nearS, satFall: satFall,
      edgeOcc: edgeOcc, shadow: shadow,
      score: total, pass: pass, impact: impact,
      bars: BARS, guessed: { edgeDelta: EDGE_DELTA, shadowDelta: SHADOW_DELTA, blurSigma: BLUR_SIGMA, norms: NORMS, bars: BARS, scale: SCALE }
    };
    if (opt.actors) out.scale = scaleCheck(opt.actors, null, { w: w, h: h });
    return out;
  }

  function hexRgb(h) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(h || "")); if (!m) return [0.06, 0.09, 0.13];
    const v = parseInt(m[1], 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
  }
  function scaleCheck(actors, landmarks, frame) {
    const warnings = [];
    const H = frame && frame.h ? frame.h : 1;
    const hs = (actors || []).map(function (a) { return (a.h != null ? a.h : (a.height || 0)) / H; }).filter(function (v) { return v > 0; });
    hs.sort(function (a, b) { return a - b; });
    const median = hs.length ? hs[Math.floor(hs.length / 2)] : null;
    if (median != null && median < SCALE.warn) warnings.push("actors-too-small: median height " + median.toFixed(3) + " of frame (warn " + SCALE.warn + ", recommended " + SCALE.actor + ")");
    return { median: median, recommended: SCALE.actor, warn: SCALE.warn, warnings: warnings, guessed: true };
  }

  function parse(text) {
    const P = { height: { shadow: 0.55, ao: 0.35, items: [] }, fore: { fade: null, pieces: [] }, haze: null, scale: { actor: SCALE.actor, landmark: 0.40, warn: SCALE.warn }, parallax: [], errors: [], bytes: (text || "").length, off: false };
    String(text || "").split(/\n/).forEach(function (raw, li) {
      const line = raw.replace(/(^|\s)#(\s.*)?$/, "").trim(); if (!line) return;
      const t = line.split(/\s+/), w = t[0], err = function (m) { P.errors.push("line " + (li + 1) + ": " + m); };
      const num = function (i) { const v = +t[i]; if (t[i] == null || isNaN(v)) { err("expected a number at word " + (i + 1)); return 0; } return v; };
      if (w === "height") {
        for (let i = 1; i < t.length; i++) { if (t[i] === "shadow") P.height.shadow = num(++i); else if (t[i] === "ao") P.height.ao = num(++i); else err("unknown height option " + t[i]); }
      } else if (w === "ledge" || w === "wall" || w === "pit" || w === "stair") {
        P.height.items.push({ kind: w, name: t[1], x: num(2), y: num(3), w: num(4), h: num(5), rise: num(6) });
      } else if (w === "fore") {
        for (let i = 1; i < t.length; i++) { if (t[i] === "fade") { P.fore.fade = { r: num(i + 1), min: t[i + 3] === "min" ? num(i + 4) : 0.15 }; i += t[i + 3] === "min" ? 4 : 1; } else err("unknown fore option " + t[i]); }
      } else if (w === "piece") {
        const o = { name: t[1], edge: null, x: 0, y: 0, sprite: null };
        for (let i = 2; i < t.length; i++) { if (t[i] === "edge") o.edge = t[++i]; else if (t[i] === "sprite") o.sprite = t[++i]; else if (t[i] === "x") o.x = num(++i); else if (t[i] === "y") o.y = num(++i); else err("unknown piece option " + t[i]); }
        P.fore.pieces.push(o);
      } else if (w === "haze") {
        const H = { far: 0.55, color: "#101820", desat: 0.45 };
        for (let i = 1; i < t.length; i++) { if (t[i] === "far") H.far = num(++i); else if (t[i] === "color") H.color = t[++i]; else if (t[i] === "desat") H.desat = num(++i); else if (t[i] === "strength") H.strength = num(++i); else if (t[i] === "start") H.startY = num(++i); else err("unknown haze option " + t[i]); }
        P.haze = H;
      } else if (w === "scale") {
        for (let i = 1; i < t.length; i++) { if (t[i] === "actor") P.scale.actor = num(++i); else if (t[i] === "landmark") P.scale.landmark = num(++i); else if (t[i] === "warn") P.scale.warn = num(++i); else err("unknown scale option " + t[i]); }
      } else if (w === "parallax") {
        if (t[1] !== "band") { err("parallax needs band NAME par N"); return; }
        P.parallax.push({ name: t[2], par: num(t.indexOf("par") >= 0 ? t.indexOf("par") + 1 : 3) });
      } else err("unknown word " + w);
    });
    return P;
  }

  function create(spec, opt) {
    if (typeof spec === "string") spec = parse(spec);
    opt = opt || {};
    const D = { spec: spec, off: !!opt.off, version: "0.6-proposed" };
    D.score = score;
    D.bars = BARS;
    D.plan = function () { return { height: spec.height, fore: spec.fore, haze: spec.haze, scale: spec.scale, parallax: spec.parallax.slice(), off: D.off }; };
    D.scaleCheck = function (actors, landmarks, frame) { return scaleCheck(actors, landmarks, frame || {}); };
    D.setOff = function (on) { D.off = !!on; return D; };
    D.warnings = [];
    D.problems = function () { return (spec.errors || []).slice(); };
    // Gap #4: when on, ask Worldspell to pass bodies into Tilespell's fore fade.
    // The Worldspell hook itself is a proposed small change (W._foreActors, worldspell 0.1.4).
    // Unattached or off: Worldspell is unchanged.
    D.attach = function (W) {
      if (!W) return D;
      if (D.off) { W._foreActors = null; return D; }
      // Worldspell calls this on its fore layer with the live bodies and a world -> Tilespell px converter.
      W._foreActors = function (bodies, toTile) {
        if (D.off || !bodies || !bodies.length || typeof toTile !== "function") return null;
        return bodies.map(function (b) { const p = toTile(b.x, b.y); return { x: p.x, y: p.y, body: b }; });
      };
      D.world = W;
      return D;
    };
    D.detach = function (W) { W = W || D.world; if (W) W._foreActors = null; return D; };

    // ---- drawing (0.2): only what no owner already draws ----
    // Light direction for casts: opt.light {dx, dy, len, soft} (screen px direction the shadow falls,
    // len = shadow length per px of caster height). Default: a key light behind and to the upper left
    // (shadows fall toward the viewer and to the right). Strength = `height shadow K`, AO = `height ao K`.
    const LIGHT = { dx: 0.62, dy: 0.42, len: 1.0, soft: 7 }; // GUESSED look defaults
    function lightOf(o) {
      const L = Object.assign({}, LIGHT, (o && o.light) || {});
      const n = Math.hypot(L.dx, L.dy) || 1; L.ux = L.dx / n; L.uy = L.dy / n; return L;
    }
    let scratch = null, scratch2 = null;
    function canvasOf(w, h, which) {
      if (typeof document === "undefined") return null;
      let c = which === 2 ? scratch2 : scratch;
      if (!c) { c = document.createElement("canvas"); if (which === 2) scratch2 = c; else scratch = c; }
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.filter = "none"; g.clearRect(0, 0, w, h);
      return { c: c, g: g };
    }
    function vx(view, x) { return view ? (x - (view.x || 0)) * (view.k || 1) : x; }
    function vy(view, y) { return view ? (y - (view.y || 0)) * (view.k || 1) : y; }
    // One caster's cast shadow: its own silhouette laid on the ground from the feet along the light,
    // sharp at the feet and softer / fainter toward the tip (penumbra grows with distance).
    function castOne(ctx, a, L, k, W0, H0) {
      if (!a.img) return 0;
      const sil = canvasOf(W0, H0, 1), shd = canvasOf(W0, H0, 2); if (!sil) return 0;
      const ax = a.x, ay = a.y, w = a.w, h = a.h, sx = L.ux * L.len * (a.len || 1), sy = L.uy * L.len * (a.len || 1);
      // silhouette, laid down: x' = x + (ay - y) * sx, y' = ay + (ay - y) * sy
      sil.g.setTransform(1, 0, -sx, -sy, sx * ay, ay + sy * ay);
      sil.g.drawImage(a.img, ax - w / 2, ay - h, w, h);
      sil.g.setTransform(1, 0, 0, 1, 0, 0);
      sil.g.globalCompositeOperation = "source-in"; sil.g.fillStyle = "#000"; sil.g.fillRect(0, 0, W0, H0);
      // penumbra: sharp copy near the feet, blurred copy toward the tip
      const tipX = ax + h * sx, tipY = ay + h * sy;
      shd.g.filter = "blur(" + (L.soft * (a.soft || 1)).toFixed(2) + "px)"; shd.g.drawImage(sil.c, 0, 0); shd.g.filter = "none";
      let gr = shd.g.createLinearGradient(ax, ay, tipX, tipY);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.35, "rgba(0,0,0,0.6)"); gr.addColorStop(1, "rgba(0,0,0,1)");
      shd.g.globalCompositeOperation = "destination-in"; shd.g.fillStyle = gr; shd.g.fillRect(0, 0, W0, H0);
      gr = sil.g.createLinearGradient(ax, ay, tipX, tipY);
      gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(0.35, "rgba(0,0,0,0.4)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      sil.g.globalCompositeOperation = "destination-in"; sil.g.fillStyle = gr; sil.g.fillRect(0, 0, W0, H0);
      shd.g.globalCompositeOperation = "source-over"; shd.g.drawImage(sil.c, 0, 0);
      // fade with distance from the feet (light wraps the far end)
      gr = shd.g.createLinearGradient(ax, ay, tipX, tipY);
      gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0," + (a.tip != null ? a.tip : 0.45) + ")");
      shd.g.globalCompositeOperation = "destination-in"; shd.g.fillStyle = gr; shd.g.fillRect(0, 0, W0, H0);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(k); ctx.drawImage(shd.c, 0, 0); ctx.restore();
      return 1;
    }
    // Canopy shadow: an overhead caster's silhouette laid flat on the ground (a gobo), offset along the light by
    // its height above the ground (a.lift px), softened by that same height.
    function canopyOne(ctx, a, L, k, W0, H0) {
      if (!a.img) return 0;
      const sh = canvasOf(W0, H0, 2); if (!sh) return 0;
      const lift = a.lift || 0;
      sh.g.drawImage(a.img, a.x + L.ux * lift, a.y + L.uy * lift, a.w, a.h);
      sh.g.globalCompositeOperation = "source-in"; sh.g.fillStyle = "#000"; sh.g.fillRect(0, 0, W0, H0);
      if (a.clip) { sh.g.globalCompositeOperation = "destination-in"; sh.g.fillRect(a.clip[0], a.clip[1], a.clip[2], a.clip[3]); }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(k);
      ctx.filter = "blur(" + Math.max(0.5, Math.min(L.soft, lift * 0.02)).toFixed(2) + "px)"; ctx.drawImage(sh.c, 0, 0); ctx.restore();
      return 1;
    }
    // Contact shadow: a tight, nearly sharp dark pad where the feet touch the ground.
    // kit 0.6.2 (P5): a.padW / a.padH (px, full width / height) size the contact pad on their own; a.w / a.h stay
    // the silhouette image size. Without padW the pad is the 0.6.1 one (byte-identical).
    function padOf(a) {
      if (!(a.padW > 0)) return { rx: a.w * (a.contact || 0.30), ry: Math.max(2, a.w * 0.07) };
      const rx = a.padW / 2; return { rx: rx, ry: a.padH > 0 ? a.padH / 2 : Math.max(2, rx * 0.07 / 0.30) };
    }
    function contactOne(ctx, a, L, k) {
      const pd = padOf(a), rx = pd.rx, ry = pd.ry;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = clamp(k); ctx.filter = "blur(1.5px)"; ctx.fillStyle = "#000";
      ctx.beginPath(); ctx.ellipse(a.x + L.ux * ry * 0.6, a.y - ry * 0.25, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore(); return 1;
    }
    // Height change (ledge / wall / stair / pit): the step casts a band of shadow `rise` long along the light
    // onto the lower ground, plus a short AO ramp tight under the edge. Pass o.edges = { NAME: sprite } to cast
    // the item's own ragged silhouette instead of a straight band.
    function heightOne(ctx, it, view, L, kS, kA, o, W0, H0) {
      const x = vx(view, it.x), y = vy(view, it.y), w = it.w * (view && view.k || 1), h = it.h * (view && view.k || 1);
      const rise = (it.kind === "pit" ? 0 : it.rise) * (view && view.k || 1), yb = y + h;
      const spr = o.edges && o.edges[it.name];
      if (rise > 0) {
        const ox = L.ux * rise * L.len, oy = L.uy * rise * L.len;
        const sh = canvasOf(W0, H0, 2); if (!sh) return 0;
        if (spr) sh.g.drawImage(spr, x + ox, y + oy, w, h);
        else { sh.g.beginPath(); sh.g.moveTo(x, yb); sh.g.lineTo(x + w, yb); sh.g.lineTo(x + w + ox, yb + oy); sh.g.lineTo(x + ox, yb + oy); sh.g.closePath(); sh.g.fill(); }
        sh.g.globalCompositeOperation = "source-in"; sh.g.fillStyle = "#000"; sh.g.fillRect(0, 0, W0, H0);
        if (o.ledgeFade > 0 && it.kind !== "pit") {   // 0.5 ledgeFade: the band fades from the edge to its far end
          const fd = Math.min(1, o.ledgeFade), gr = sh.g.createLinearGradient(x, yb, x + ox, yb + oy);
          gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0," + (1 - fd).toFixed(3) + ")");
          sh.g.globalCompositeOperation = "destination-in"; sh.g.fillStyle = gr; sh.g.fillRect(0, 0, W0, H0);
        }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(kS); ctx.filter = "blur(" + (L.soft * 0.35).toFixed(2) + "px)"; ctx.drawImage(sh.c, 0, 0); ctx.restore();
      }
      if (kA > 0) {
        const d = Math.max(4, (rise || h * 0.2) * 0.45);
        const gr = ctx.createLinearGradient(0, it.kind === "pit" ? y : yb, 0, it.kind === "pit" ? y + d : yb + d);
        gr.addColorStop(0, "rgba(0,0,0," + clamp(kA).toFixed(3) + ")"); gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = gr; ctx.fillRect(x, it.kind === "pit" ? y : yb, w, d); ctx.restore();
      }
      if (o.umbra > 0) umbraLedge(ctx, it, view, L, kS, o.umbra);
      return 1;
    }
    // ---- 0.3: light-aware casts (opt-in: o.lights). Each light that reaches a caster lays its silhouette AWAY
    // from the light's ground point; strength k * att(d / r) (att = (1 - (d/r)^2)^2, floor-squashed when the
    // light has `floor`), softer and longer with distance. Up to 3 casts per caster, strongest first. A caster no
    // light reaches keeps the 0.2 key-light cast. Drawn in a bounded box (not a full-screen canvas).
    let boxA = null, boxB = null;
    function boxOf(w, h, which) {
      if (typeof document === "undefined") return null;
      w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
      let c = which === 2 ? boxB : boxA;
      if (!c) { c = document.createElement("canvas"); if (which === 2) boxB = c; else boxA = c; }
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }   // sized to the current rect, reused
      const g = c.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.filter = "none"; g.clearRect(0, 0, w, h);
      return { c: c, g: g };
    }
    // contact pad in a small box (ctx.filter on the main canvas costs a full-canvas pass, ~4 ms here)
    function contactBox(ctx, a, L, k) {
      const pd = padOf(a), rx = pd.rx, ry = pd.ry, pad = 6;
      const ex = a.x + L.ux * ry * 0.6, ey = a.y - ry * 0.25;
      const x0 = Math.floor(ex - rx) - pad, y0 = Math.floor(ey - ry) - pad, bw = Math.ceil(2 * rx) + 2 * pad + 2, bh = Math.ceil(2 * ry) + 2 * pad + 2;
      const b = boxOf(bw, bh, 1); if (!b) return 0;
      b.g.filter = "blur(1.5px)"; b.g.fillStyle = "#000"; b.g.beginPath(); b.g.ellipse(ex - x0, ey - y0, rx, ry, 0, 0, Math.PI * 2); b.g.fill(); b.g.filter = "none";
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(k); ctx.drawImage(b.c, 0, 0, bw, bh, x0, y0, bw, bh); ctx.restore();
      return 1;
    }
    // Kit 0.6.1 (opt-in o.umbra 0..1, default 0): mid-frequency structure inside
    // already-drawn soft shadows so the official 8px / 0.12 ruler can see local
    // darkening, plus a tight foot disc (not the rejected v5f long hard skirt,
    // and not a hard black ledge band). Off / umbra 0 is byte-identical to 0.6.
    function umbraContact(ctx, a, L, k, u) {
      if (!(u > 0) || !(k > 0)) return 0;
      const rx = Math.min(5.4, Math.max(3.0, a.w * 0.07)), ry = Math.min(3.1, Math.max(1.8, a.w * 0.035)), pad = 4;
      const ex = a.x + L.ux * ry * 0.4, ey = a.y - ry * 0.15;
      const x0 = Math.floor(ex - rx) - pad, y0 = Math.floor(ey - ry) - pad, bw = Math.ceil(2 * rx) + 2 * pad + 2, bh = Math.ceil(2 * ry) + 2 * pad + 2;
      const b = boxOf(bw, bh, 1); if (!b) return 0;
      b.g.filter = "blur(0.5px)"; b.g.fillStyle = "#000"; b.g.beginPath(); b.g.ellipse(ex - x0, ey - y0, rx, ry, 0, 0, Math.PI * 2); b.g.fill(); b.g.filter = "none";
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(k * 0.80 * u); ctx.drawImage(b.c, 0, 0, bw, bh, x0, y0, bw, bh); ctx.restore();
      return 1;
    }
    function umbraLedge(ctx, it, view, L, kS, u) {
      // Intentionally no hard ledge band (rejected by eye on the official v5 path).
      return 0;
    }
    // Amplify existing umbra cores (S > blur) and add a deterministic ~16–33 px
    // dapple only inside already-drawn shadow alpha — interiors can then score
    // against the 8 px Gaussian. No Math.random.
    function umbraTexture(c, u) {
      if (!(u > 0) || !c || !c.getContext) return;
      const g = c.getContext("2d"), w = c.width, h = c.height;
      if (!(w > 0) || !(h > 0)) return;
      const img = g.getImageData(0, 0, w, h), d = img.data, S = new Float64Array(w * h);
      for (let i = 0, p = 0; i < w * h; i++, p += 4) S[i] = (d[p + 3] / 255) * (1 - (d[p] + d[p + 1] + d[p + 2]) / (3 * 255));
      const B = blurL(S, w, h, BLUR_SIGMA), amp = 0.48 * u, core = 1.25 * u;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x, p = i * 4;
          let s = S[i];
          if (s > B[i]) s += core * (S[i] - B[i]);
          if (S[i] > 0.02) {
            const gr = Math.sin(x * 0.41 + y * 0.23) * 0.55 + Math.sin(x * 0.19 - y * 0.37) * 0.45;
            s += amp * S[i] * gr;
          }
          s = clamp(s);
          d[p] = 0; d[p + 1] = 0; d[p + 2] = 0; d[p + 3] = Math.round(s * 255);
        }
      }
      g.putImageData(img, 0, 0);
    }
    function castBox(ctx, a, ux, uy, len, soft, k, tip, fl, across, core, fade) {
      if (!a.img || !(k > 0)) return 0;
      // ground basis: the sprite's height runs along u (len per px), its width runs across u, the across
      // direction's screen-y part squashed by the floor factor (a sideways cast is thin on a 3/4 floor)
      const ax = a.x, ay = a.y, w = a.w, h = a.h, Lx = ux * len, Ly = uy * len, f0 = fl > 0 ? fl : 1;
      let cx = uy, cy = -ux * f0; if (cx < 0 || (cx === 0 && cy > 0)) { cx = -cx; cy = -cy; }   // keep the sprite unmirrored
      if (across) { cx = across[0]; cy = across[1]; }   // the key-light cast keeps the 0.2 basis (width along screen x)
      const pt = function (x, y) { return [ax + cx * (x - ax) + Lx * (ay - y), ay + cy * (x - ax) + Ly * (ay - y)]; };
      const cs = [pt(ax - w / 2, ay), pt(ax + w / 2, ay), pt(ax - w / 2, ay - h), pt(ax + w / 2, ay - h)];
      const pad = Math.ceil(soft * 3 + 3);
      const x0 = Math.floor(Math.min(cs[0][0], cs[1][0], cs[2][0], cs[3][0])) - pad, x1 = Math.ceil(Math.max(cs[0][0], cs[1][0], cs[2][0], cs[3][0])) + pad;
      const y0 = Math.floor(Math.min(cs[0][1], cs[1][1], cs[2][1], cs[3][1])) - pad, y1 = Math.ceil(Math.max(cs[0][1], cs[1][1], cs[2][1], cs[3][1])) + pad;
      const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
      const sil = boxOf(bw, bh, 1), shd = boxOf(bw, bh, 2); if (!sil) return 0;
      sil.g.setTransform(cx, cy, -Lx, -Ly, ax - cx * ax + Lx * ay - x0, ay - cy * ax + Ly * ay - y0);
      sil.g.drawImage(a.img, ax - w / 2, ay - h, w, h);
      sil.g.setTransform(1, 0, 0, 1, 0, 0);
      sil.g.globalCompositeOperation = "source-in"; sil.g.fillStyle = "#000"; sil.g.fillRect(0, 0, bw, bh);
      const fx = ax - x0, fy = ay - y0, tx = fx + h * Lx, ty = fy + h * Ly;
      shd.g.filter = "blur(" + soft.toFixed(2) + "px)"; shd.g.drawImage(sil.c, 0, 0, bw, bh, 0, 0, bw, bh); shd.g.filter = "none";
      let gr = shd.g.createLinearGradient(fx, fy, tx, ty);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.35, "rgba(0,0,0,0.6)"); gr.addColorStop(1, "rgba(0,0,0,1)");
      shd.g.globalCompositeOperation = "destination-in"; shd.g.fillStyle = gr; shd.g.fillRect(0, 0, bw, bh);
      gr = sil.g.createLinearGradient(fx, fy, tx, ty);
      const cm = core > 0 ? Math.min(1, core) : 0;   // 0.4 crisp: the sharp copy holds longer from the feet
      gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(0.35, "rgba(0,0,0," + (0.4 + 0.5 * cm).toFixed(3) + ")"); gr.addColorStop(1, "rgba(0,0,0," + (0.3 * cm).toFixed(3) + ")");
      sil.g.globalCompositeOperation = "destination-in"; sil.g.fillStyle = gr; sil.g.fillRect(0, 0, bw, bh);
      shd.g.globalCompositeOperation = "source-over"; shd.g.drawImage(sil.c, 0, 0);
      gr = shd.g.createLinearGradient(fx, fy, tx, ty);
      gr.addColorStop(0, "rgba(0,0,0,1)");
      if (fade > 0) { const fd = Math.min(1, fade); gr.addColorStop(0.3, "rgba(0,0,0," + (1 - 0.35 * fd).toFixed(3) + ")"); gr.addColorStop(1, "rgba(0,0,0," + (tip * (1 - fd)).toFixed(3) + ")"); }   // 0.5 crispFade
      else gr.addColorStop(1, "rgba(0,0,0," + tip + ")");
      shd.g.globalCompositeOperation = "destination-in"; shd.g.fillStyle = gr; shd.g.fillRect(0, 0, bw, bh);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(k); ctx.drawImage(shd.c, 0, 0, bw, bh, x0, y0, bw, bh); ctx.restore();
      return 1;
    }
    // the casts one caster gets from a light list: [{ux, uy, len, soft, k}] strongest first (max 3)
    function castsFor(a, lights, L, kS, kref, gain, crisp, cfade) {
      gain = gain > 0 ? gain : 1.6;
      const out = [];
      for (let i = 0; i < lights.length; i++) {
        if (lights[i].carrier === a) continue;   // a carrier casts nothing from its own light
        const l = lights[i], gx = l.gx != null ? l.gx : l.x, gy = l.gy != null ? l.gy : l.y, fl = l.floor > 0 ? l.floor : 1;
        const dx = a.x - gx, dy = a.y - gy, d = Math.hypot(dx, dy / fl), r = l.r || 0;
        if (!(r > 0) || d >= r || d < 1) continue;
        const kLive = l.k || 1, kBase = l.k0 != null ? l.k0 : kLive, flick = kBase > 0 ? kLive / kBase : 1;
        const q = 1 - (d / r) * (d / r), att = q * q, wgt = kBase * att / kref;
        if (wgt * flick < 0.02) continue;
        const n = Math.hypot(dx, dy);
        out.push({ ux: dx / n, uy: dy / n, len: L.len * (a.len || 1) * clamp(0.35 + 0.9 * d / r, 0.35, 1.4), soft: L.soft * (a.soft || 1) * (1 + 2 * (1 - att)), k: kS * clamp(gain * wgt) * flick, w: wgt * flick, att: att, li: i, fl: l.floor > 0 ? l.floor : 0, flick: flick });
      }
      out.sort(function (p, q2) { return q2.w - p.w || p.li - q2.li; });
      if (crisp > 0 && out.length) { const c0 = out[0], fl = c0.flick != null ? c0.flick : 1; c0.soft = L.soft * (a.soft || 1) * (1 - 0.5 * Math.min(1, crisp)); c0.k = Math.max(c0.k, Math.min(1, kS * crisp) * fl); c0.core = crisp;
        if (cfade > 0) { const fd = Math.min(1, cfade) * (1 - c0.att); c0.len *= 1 - 0.6 * fd; c0.fade = fd; } }   // 0.4 crisp dominant cast; 0.5 crispFade: a far light's crisp cast is shorter and fades out
      return out.slice(0, 3);
    }
    let bakeC = null, bakeKey = "";
    function lightSig(l) { return [l.x, l.y, l.gx, l.gy, l.k, l.r, l.floor || 1].map(function (v) { return v == null ? "" : (+v).toFixed(2); }).join(","); }
    function actorSig(a) { return [a.name || "", a.x, a.y, a.w, a.h, a.len || 1, a.soft || 1, a.tip != null ? a.tip : 0.45].join(","); }
    // D.lightsFromL2(S, view): the light2d scene's lights as Depthspell lights (screen px). A light's ground point is its
    // foot pool when it has one, else straight below by view.lift px (default 0). Pools themselves do not cast.
    // 0.4 o.ground "auto": a light (not grounded by a pool) inside a caster's sprite box is carried by it: its ground
    // point is (light x, the carrier's feet y), and the carrier does not cast from its own light.
    function groundAuto(lights, casters) {
      const out = lights.map(function (l) {
        if (l.pooled) return l;
        let best = null;
        casters.forEach(function (a) { if (l.x >= a.x - a.w / 2 && l.x <= a.x + a.w / 2 && l.y >= a.y - a.h && l.y <= a.y && (!best || a.h * a.w < best.h * best.w)) best = a; });
        return best ? Object.assign({}, l, { gx: l.x, gy: best.y, carrier: best }) : l;
      });
      if (lights.key) out.key = lights.key;
      return out;
    }
    D.groundAuto = groundAuto;
    function lightsFromL2(S, view) {
      view = view || {}; const ox = view.ox || 0, oy = view.oy || 0, px = view.px || 1, out = [];
      const all = (S && S.lights) || [], fl = view.floor || (S && S.floor) || 0;
      all.forEach(function (l, i) {
        if (l.poolOf != null) return;
        const x = ox + l.p[0] * px, y = oy - l.p[1] * px;
        let gx = x, gy = y + (view.lift || 0);
        for (let j = 0; j < all.length; j++) if (all[j].poolOf === i) { gx = ox + all[j].p[0] * px; gy = oy - all[j].p[1] * px; break; }
        const st = !!(l.static || (S.bakeAuto && !l.fa && !l.live));
        const item = { x: x, y: y, gx: gx, gy: gy, k: l.k, r: l.r * px, floor: fl, static: st };
        if (view.t != null) {
          // 0.4: shadows flicker with their light (same flicker as light2d draws); k0 = the unflickered strength
          const F = root && root.ST && root.ST.L2 && root.ST.L2.flick;
          item.k0 = l.k; if (F && !st) item.k = l.k * F(l, l.fi != null ? l.fi : i, view.t);
        }
        if (gx !== x || gy !== y + (view.lift || 0)) item.pooled = true;
        out.push(item);
      });
      if (S && S.moon) out.key = { dx: S.moon.dx, dy: S.moon.dy, k: S.moon.k };   // 0.4: light2d `moon`
      return out;
    }
    D.lightsFromL2 = lightsFromL2;
    function camOf(view, o) { return (o && o.cam) || view || null; }
    function toWorld(x, y, cam) {
      if (!cam) return { x: x, y: y };
      if (cam.px) return { x: (x - (cam.ox || 0)) / cam.px, y: ((cam.oy || 0) - y) / cam.px };
      const k = cam.k || 1; return { x: x / k + (cam.x || 0), y: y / k + (cam.y || 0) };
    }
    function toScreen(wx, wy, cam) {
      if (!cam) return { x: wx, y: wy };
      if (cam.px) return { x: (cam.ox || 0) + wx * cam.px, y: (cam.oy || 0) - wy * cam.px };
      const k = cam.k || 1; return { x: (wx - (cam.x || 0)) * k, y: (wy - (cam.y || 0)) * k };
    }
    function worldSig(a, cam) {
      const w = toWorld(a.x, a.y, cam);
      return [a.name || "", w.x.toFixed(3), w.y.toFixed(3), a.w, a.h, a.len || 1, a.soft || 1, a.tip != null ? a.tip : 0.45].join(",");
    }
    function lightWorldSig(l, cam) {
      const p = toWorld(l.x, l.y, cam), g = toWorld(l.gx != null ? l.gx : l.x, l.gy != null ? l.gy : l.y, cam);
      return [p.x.toFixed(3), p.y.toFixed(3), g.x.toFixed(3), g.y.toFixed(3), l.k0 != null ? l.k0 : l.k, l.r, l.floor || 1].join(",");
    }
    function remapXY(o0, cam, WOx, WOy, px) {
      const w = toWorld(o0.x, o0.y, cam), out = Object.assign({}, o0);
      out.x = (w.x - WOx) * px; out.y = (WOy - w.y) * px;
      if (o0.gx != null) { const g = toWorld(o0.gx, o0.gy, cam); out.gx = (g.x - WOx) * px; out.gy = (WOy - g.y) * px; }
      return out;
    }
    function shadowsLit(ctx, view, o, rec, L, kS, W0, H0, kA, kK) {
      if (kK == null) kK = kS;
      let lights = o.lights; const kref = o.lightRef || Math.max.apply(null, lights.map(function (l) { return (l.k0 != null ? l.k0 : l.k) || 1; }).concat([1e-6]));
      if (o.ground === "auto") lights = groundAuto(lights, (o.actors || []).concat(o.casters || []));
      const statics = lights.filter(function (l) { return l.static; });
      const padOn = function (a) { return (a.h || 0) * 2.2 + (a.w || 0) + 16; };
      const vis = function (a) { const p = padOn(a); return a.x + a.w / 2 + p > -8 && a.x - a.w / 2 - p < W0 + 8 && a.y + p > -8 && a.y - a.h - p < H0 + 8; };
      const all = (o.actors || []).filter(vis).map(function (a) { return { a: a, contact: true }; }).concat((o.casters || []).filter(vis).map(function (a) { return { a: a, contact: false, k: a.k != null ? a.k : 1 }; }));
      all.forEach(function (e) { e.cs = castsFor(e.a, lights, L, kS * (e.k || 1), kref, o.castGain, o.crisp, o.crispFade); });
      // v1.3: never return null (that used to take the 0.2 full-canvas castOne path, ~21 ms/actor).
      // Unreached figures still get a boxed key-light cast, not a full-canvas blur.
      const heights = function (g) { (spec.height.items || []).forEach(function (it) { rec.heights += heightOne(g, it, view, L, kK, kA, o, W0, H0); }); };
      const tipOf = function (a) { return a.tip != null ? a.tip : 0.45; };
      const keyCast = function (g, e) { const a = e.a, cr = o.crisp > 0 ? Math.min(1, o.crisp) : 0; return castBox(g, a, L.ux, L.uy, L.len * (a.len || 1), L.soft * (a.soft || 1) * (1 - 0.5 * cr), kK * (e.k || 1), tipOf(a), 1, [1, 0], cr); };
      const bake = !!(o.bake && typeof document !== "undefined");
      const cam = camOf(view, o), px = (cam && cam.px) || (cam && cam.k) || 1;
      // static casters (a.static) always go through one static layer: with o.bake it is kept until something in it
      // changes; without, it is rebuilt every frame (same picture, so bake on/off cannot drift apart)
      const layered = typeof document !== "undefined" && all.some(function (e) { return e.a.static; });
      if (layered) {
        // world-space bake when a cam/view is given: key ignores camera, rebuild only on light/geometry change
        const sc = all.filter(function (e) { return e.a.static; });
        const stReach = function (e) { return castsFor(e.a, statics, L, 1, kref, o.castGain, o.crisp, o.crispFade).length ? 1 : 0; };
        const key = kS + "|" + kK + "|" + kA + "|" + (o.castGain || "") + "|" + (o.crisp || "") + "|" + (o.crispFade || "") + "|" + (o.ledgeFade || "") + "|" + (o.umbra || "") + "|" + (o.ground || "") + "|" + L.len + "|" + L.soft + "|" + L.ux + "|" + L.uy + "|" + kref + "|" + statics.map(function (l) { return cam ? lightWorldSig(l, cam) : lightSig(l); }).join(";") + "|" +
          sc.map(function (e) { return (cam ? worldSig(e.a, cam) : actorSig(e.a)) + ":" + (e.k || 1) + ":" + stReach(e); }).join(";") + "|" + JSON.stringify(spec.height.items || []) + "|" + Object.keys(o.edges || {}).join(",") + (cam ? "|world" : ("|" + W0 + "x" + H0));
        rec.bakeKey = key;
        if (!bake || !bakeC || bakeKey !== key) {
          if (!bakeC) bakeC = document.createElement("canvas");
          let bg, blitX = 0, blitY = 0;
          if (cam) {
            let x0 = Infinity, y0 = -Infinity, x1 = -Infinity, y1 = Infinity;
            sc.forEach(function (e) { const w = toWorld(e.a.x, e.a.y, cam), pad = ((e.a.h || 0) * 2.2 + (e.a.w || 0) + 24) / px; x0 = Math.min(x0, w.x - pad); x1 = Math.max(x1, w.x + pad); y0 = Math.max(y0, w.y + pad); y1 = Math.min(y1, w.y - pad); });
            if (!isFinite(x0)) { x0 = 0; x1 = 1; y0 = 1; y1 = 0; }
            const WOx = x0, WOy = y0, bw = Math.max(1, Math.min(2048, Math.ceil((x1 - x0) * px))), bh = Math.max(1, Math.min(2048, Math.ceil((y0 - y1) * px)));
            if (bakeC.width !== bw || bakeC.height !== bh) { bakeC.width = bw; bakeC.height = bh; }
            bg = bakeC.getContext("2d"); bg.setTransform(1, 0, 0, 1, 0, 0); bg.globalAlpha = 1; bg.globalCompositeOperation = "source-over"; bg.filter = "none"; bg.clearRect(0, 0, bw, bh);
            const viewB = { ox: -WOx * px, oy: WOy * px, px: px };
            const heightsB = function (g) { (spec.height.items || []).forEach(function (it) { rec.heights += heightOne(g, it, viewB, L, kK, kA, o, bw, bh); }); };
            heightsB(bg);
            sc.forEach(function (e) {
              const aB = remapXY(e.a, cam, WOx, WOy, px);
              const stL = statics.map(function (l) { return remapXY(l, cam, WOx, WOy, px); });
              if (!e.cs.length) keyCast(bg, { a: aB, k: e.k });
              else { const csB = castsFor(aB, stL, L, kS * (e.k || 1), kref, o.castGain, o.crisp, o.crispFade); csB.forEach(function (c) { castBox(bg, aB, c.ux, c.uy, c.len, c.soft, c.k, tipOf(e.a), c.fl, null, c.core, c.fade); });  }
              if (e.contact) { contactBox(bg, aB, L, kS * 0.85); if (o.umbra > 0) umbraContact(bg, aB, L, kS * 0.85, o.umbra); }
            });
            const origin = toScreen(WOx, WOy, cam); blitX = origin.x; blitY = origin.y;
            bakeC._blitX = blitX; bakeC._blitY = blitY; bakeC._WOx = WOx; bakeC._WOy = WOy;
          } else {
            bakeC.width = W0; bakeC.height = H0; bg = bakeC.getContext("2d");
            heights(bg);
            sc.forEach(function (e) {
              if (!e.cs.length) keyCast(bg, e);
              else { const csS = castsFor(e.a, statics, L, kS * (e.k || 1), kref, o.castGain, o.crisp, o.crispFade); csS.forEach(function (c) { castBox(bg, e.a, c.ux, c.uy, c.len, c.soft, c.k, tipOf(e.a), c.fl, null, c.core, c.fade); });  }
              if (e.contact) { contactBox(bg, e.a, L, kS * 0.85); if (o.umbra > 0) umbraContact(bg, e.a, L, kS * 0.85, o.umbra); }
            });
            bakeC._blitX = 0; bakeC._blitY = 0;
          }
          if (o.umbra > 0) umbraTexture(bakeC, o.umbra);
          bakeKey = bake ? key : ""; if (bake) rec.baked = (rec.baked || 0) + 1; if (bakeC) { bakeC._key = key; rec.bakeSize = bakeC.width + "x" + bakeC.height; }
        } else { rec.heights += (spec.height.items || []).length; if (bakeC) rec.bakeSize = bakeC.width + "x" + bakeC.height; }
        if (cam && bakeC && bakeC._WOx != null) { const origin = toScreen(bakeC._WOx, bakeC._WOy, cam); bakeC._blitX = origin.x; bakeC._blitY = origin.y; }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(bakeC, bakeC._blitX || 0, bakeC._blitY || 0); ctx.restore();
      } else heights(ctx);
      all.forEach(function (e) {
        const a = e.a;
        if (layered && a.static) {
          // only its casts from live lights are drawn per frame
          e.cs.forEach(function (c) { rec.casts++; if (!lights[c.li].static) { castBox(ctx, a, c.ux, c.uy, c.len, c.soft, c.k, tipOf(a), c.fl, null, c.core, c.fade); rec.lit = (rec.lit || 0) + 1; } }); 
          if (!e.cs.length) rec.casts++;
          if (e.contact) rec.contacts++;
          return;
        }
        if (!e.cs.length) rec.casts += keyCast(ctx, e);   // boxed key-light, never the full-canvas path
        else e.cs.forEach(function (c) { rec.casts += castBox(ctx, a, c.ux, c.uy, c.len, c.soft, c.k, tipOf(a), c.fl, null, c.core, c.fade); rec.lit = (rec.lit || 0) + 1; });
        if (e.contact && e.cs.length) { rec.contacts += contactBox(ctx, a, L, kS * 0.85); if (o.umbra > 0) umbraContact(ctx, a, L, kS * 0.85, o.umbra); }
        
      });
      return rec;
    }
    // D.shadows(ctx, view, o): call after the ground and before the ysort/actors. o.actors = [{x, y (feet,
    // screen px), w, h, img?}], o.light, o.edges. Returns a count record. Off = draws nothing.
    D.shadows = function (ctx, view, o) {
      o = o || {}; const rec = { casts: 0, contacts: 0, heights: 0 };
      if (view && !o.cam) o.cam = view;
      if (D.off || !ctx) return rec;
      const key = (o.lights && o.lights.key) || o.moon || null;   // 0.4 moon: the scene's key direction + strength
      const L = key ? lightOf({ light: Object.assign({}, o.light || {}, { dx: key.dx, dy: key.dy }) }) : lightOf(o);
      const kS0 = spec.height.shadow, kS = kS0 * (key && key.k != null ? key.k : 1), kA = spec.height.ao;   // kS: key-light strength
      const W0 = ctx.canvas ? ctx.canvas.width : 0, H0 = ctx.canvas ? ctx.canvas.height : 0;
      if (o.lights && o.lights.length && shadowsLit(ctx, view, o, rec, L, kS0, W0, H0, kA, kS)) {
        rec.path = "lit";
        (o.canopy || []).forEach(function (a) { rec.canopy = (rec.canopy || 0) + canopyOne(ctx, a, L, kS * (a.k != null ? a.k : 0.8), W0, H0); });
        return rec;
      }
      (spec.height.items || []).forEach(function (it) { rec.heights += heightOne(ctx, it, view, L, kS, kA, o, W0, H0); });
      // kit 0.6.2 (P4 / P13): no light list. The 0.2 full-canvas castOne path (~21 ms per img caster on a software
      // canvas) only runs when the caller opts in with o.fullCanvasCast === true. Otherwise every caster gets the
      // boxed key/moon cast (same castBox as the lit path) + its contact pad: same direction, no stall, no frame lag.
      const hasImg = (o.actors || []).some(function (a) { return a && a.img; }) || (o.casters || []).some(function (a) { return a && a.img; });
      if (hasImg && o.fullCanvasCast !== true) {
        rec.path = "key-fallback"; rec.guard = "no o.lights: boxed key/moon casts (set o.fullCanvasCast:true for the 0.2 full-canvas path)";
        if (D.warnings.indexOf(rec.guard) < 0) D.warnings.push(rec.guard);
        const cr = o.crisp > 0 ? Math.min(1, o.crisp) : 0;
        (o.actors || []).forEach(function (a) {
          if (a.img) rec.casts += castBox(ctx, a, L.ux, L.uy, L.len * (a.len || 1), L.soft * (a.soft || 1) * (1 - 0.5 * cr), kS, a.tip != null ? a.tip : 0.45, 1, [1, 0], cr);
          rec.contacts += contactBox(ctx, a, L, kS * 0.85);
        });
        (o.casters || []).forEach(function (a) { if (a.img) rec.casts += castBox(ctx, a, L.ux, L.uy, L.len * (a.len || 1), L.soft * (a.soft || 1) * (1 - 0.5 * cr), kS * (a.k != null ? a.k : 1), a.tip != null ? a.tip : 0.45, 1, [1, 0], cr); });
        (o.canopy || []).forEach(function (a) { rec.canopy = (rec.canopy || 0) + canopyOne(ctx, a, L, kS * (a.k != null ? a.k : 0.8), W0, H0); });
        return rec;
      }
      if (hasImg) rec.path = "full-canvas";
      (o.actors || []).forEach(function (a) {
        rec.casts += castOne(ctx, a, L, kS, W0, H0);
        rec.contacts += contactOne(ctx, a, L, kS * 0.85);
      });
      // other standing casters (fore pieces, props a game hands in): cast only, no contact pad
      (o.casters || []).forEach(function (a) { rec.casts += castOne(ctx, a, L, kS * (a.k != null ? a.k : 1), W0, H0); });
      // canopy: something overhead (a web, branches) whose shadow lands flat on the ground, shifted along the light
      (o.canopy || []).forEach(function (a) { rec.canopy = (rec.canopy || 0) + canopyOne(ctx, a, L, kS * (a.k != null ? a.k : 0.8), W0, H0); });
      return rec;
    };
    // D.haze(ctx, view, o): distance haze. Lightspell's fog owns fog: when an L2 instance is present
    // (create opt.L2 or o.L2) Depthspell only *asks* it (L2.setFog) and draws nothing itself. Otherwise the
    // documented fallback: a cool value/desaturation ramp from the top (far) to `far` of the height.
    D.haze = function (ctx, view, o) {
      o = o || {}; const H = spec.haze, L2 = o.L2 || opt.L2;
      if (D.off || !H || !ctx) return { by: "none" };
      if (L2 && typeof L2.setFog === "function") {
        L2.setFog({ color: hexRgb(H.color), density: clamp(H.far * 0.6), on: true, from: "depthspell" });
        return { by: "L2" };
      }
      // kit 0.6.2 (P7): haze strength (peak alpha at the top, default 0.72 = 0.6.1) and start (screen y where the
      // haze begins: 0 there, rising to full strength at the top edge; default far x height = 0.6.1). Per call:
      // o.hazeStrength, o.hazeStartY (px) or o.hazeStart (fraction of height), o.hazeDesat override the spec.
      const W0 = ctx.canvas.width, H0 = ctx.canvas.height;
      const hS = o.hazeStrength != null ? clamp(+o.hazeStrength) : (H.strength != null ? clamp(H.strength) : null);
      const hY = o.hazeStartY != null ? +o.hazeStartY : (o.hazeStart != null ? H0 * clamp(+o.hazeStart) : (H.startY != null ? +H.startY : null));
      const hD = o.hazeDesat != null ? clamp(+o.hazeDesat) : clamp(H.desat);
      const y1 = hY != null ? Math.max(0, Math.min(H0, hY)) : H0 * clamp(H.far);
      if (!(y1 > 0) || hS === 0) return { by: "fallback", y1: y1, strength: hS == null ? 0.72 : hS };
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      let gr = ctx.createLinearGradient(0, 0, 0, y1);
      gr.addColorStop(0, "rgba(128,128,128," + hD.toFixed(3) + ")"); gr.addColorStop(1, "rgba(128,128,128,0)");
      ctx.globalCompositeOperation = "saturation"; ctx.fillStyle = gr; ctx.fillRect(0, 0, W0, y1);
      const c = hexRgb(H.color).map(function (v) { return Math.round(v * 255); });
      gr = ctx.createLinearGradient(0, 0, 0, y1);
      gr.addColorStop(0, "rgba(" + c.join(",") + "," + (hS == null ? "0.72" : hS.toFixed(3)) + ")"); gr.addColorStop(1, "rgba(" + c.join(",") + ",0)");
      ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = gr; ctx.fillRect(0, 0, W0, y1);
      ctx.restore();
      return { by: "fallback", y1: y1, strength: hS == null ? 0.72 : hS };
    };
    // D.apply(ctx, view, t, o): o.phase "under" (shadows: after ground, before actors), "over" (haze: after
    // actors, before fore) or both when no phase is given. Worldspell can host each phase as a custom layer.
    D.apply = function (ctx, view, t, o) {
      o = o || {}; const out = {};
      if (D.off) return out;
      if (o.phase !== "over") out.shadows = D.shadows(ctx, view, o);
      if (o.phase !== "under") out.haze = D.haze(ctx, view, o);
      return out;
    };
    // Camspell parallax hook: Camspell owns the camera; Depthspell only reads its view. A `parallax band
    // NAME par P` band is drawn shifted by the camera offset times (1 - P) (P < 1 = moves slower = farther).
    D.parallax = function (name, view) {
      const b = (spec.parallax || []).filter(function (p) { return p.name === name; })[0];
      if (D.off || !b || !view) return { dx: 0, dy: 0, par: b ? b.par : 1 };
      return { dx: (view.ox || 0) * (1 - b.par), dy: (view.oy || 0) * (1 - b.par), par: b.par };
    };
    return D;
  }

  const api = { parse: parse, create: create, score: score, scaleCheck: scaleCheck, BARS: BARS, version: "0.6.2-proposed" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) (root.ST || (root.ST = {})).DEPTH = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
