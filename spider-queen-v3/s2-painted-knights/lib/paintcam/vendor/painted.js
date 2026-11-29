// ===== addons/painted.js: PAINTED ART (v1.4). Turn on with game.json "addons": ["painted"]. =====
// WHY: painted WebP art per scene while keeping the first screen at or under 210 KB (lazy loading after the first tap).
// TALKS TO: loop.js (ST.draw, ST.time), frame.js (ST.ctx, ST.cw / ST.ch), tools/paint_kit.py + tools/paint.json (cutouts), game.json assets, the robot (__gs().art, __gs().anim, ?paint=0).
// BUG THAT CAUSED IT: v1.4: a 0x0 frame before the first layout broke the draw (now skipped); one painting per scene keeps the first screen small.
// One painting per scene (a room, a screen); everything that CHANGES (e.g. doors, items, enemies) is drawn in code on top, so a scene needs
// only one picture. Paintings are WebP files listed in game.json "assets" and given to ST.paint.setup().
//   ST.paint.setup({ title: "assets/title.webp", yard: "assets/yard.webp", actors: "assets/actors.webp" }, ["title"])
//     -> the FIRST list loads at once (keep the first screen <= 210 KB); the rest load after the first tap, 2 at a time.
//   ST.paint.scene(slot, key, fx, o)   draw painting `key` covering the screen (o.ay: 0 top .. 1 bottom anchor, default 0.5),
//     then fx(t) in PAINTING UNITS (160 x 100 by default, o.units = [w, h]). Returns false if it isn't loaded: draw your
//     pixel fallback then. `slot` is what the robot sees in art.drawn (e.g. "title", "yard", "over").
//   ST.paint.actor(id, x, y, h, o)    a magenta-keyed CUTOUT (tools/paint_kit.py -> assets/actors.webp + tools/paint.json),
//     FEET-anchored at (x, y), h tall, in the current transform; o = { rot, sx, sy, alpha, tint, sheet }. false = not loaded.
//   ST.paint.loop(id, n, fps, t, hold) a stepped Bard's-Tale loop frame 0..n-1 (hold = extra seconds on the last frame);
//     every call is logged for the robot (loops per scene check).
//   ST.paint.mark(slot, ok)           report a painted piece drawn some other way (e.g. a close-up or an ending).
//   ST.paint.alpha(key)               0..1 fade-in after it loaded (0.5 s); the card capture waits for 1.
// Robot hook: __gs().art = { state, drawn, cut, keys, first, lazyStarted, off, fading } and __gs().anim = [{ id, n, f }].
// Robot-only switch ?paint=0 = pretend nothing loaded (the pixel fallback check).
ST.paint = (() => {
  const P = { list: {}, first: [], state: {}, img: {}, at: {}, data: /*@PAINTJSON@*/null, off: false, lazyStarted: false,
    drawn: {}, cut: {}, anim: [], shown: { drawn: {}, cut: {}, anim: [] } };
  /*@TEST_ONLY@*/P.off = ST.Q.get("paint") === "0";/*@END_TEST_ONLY@*/
  const load = k => {
    if (P.state[k] || P.off || !P.list[k]) return;
    P.state[k] = "loading"; const im = new Image(); im.decoding = "async";
    im.onload = () => { P.img[k] = im; P.state[k] = "ok"; P.at[k] = ST.time; };
    im.onerror = () => { P.state[k] = "fail"; };
    im.src = P.list[k] + "?v=" + ST.cfg.v;
  };
  P.setup = (list, first = []) => { P.list = list; P.first = first; first.forEach(load); };
  P.lazy = () => {                                  // after the first tap: everything else, two downloads at a time
    if (P.lazyStarted) return; P.lazyStarted = true;
    const order = Object.keys(P.list).filter(k => !P.first.includes(k)); let i = 0;
    const next = () => { while (i < order.length && P.state[order[i]]) i++; if (i >= order.length) return; const k = order[i++]; load(k);
      const wait = () => P.state[k] === "loading" ? setTimeout(wait, 60) : next(); wait(); };
    next(); next();
  };
  for (const type of ["pointerup", "touchend", "keydown"]) addEventListener(type, () => P.lazy(), { capture: true, passive: true });
  P.ok = k => P.state[k] === "ok" && !!P.img[k];
  P.alpha = k => P.ok(k) ? Math.min(1, Math.max(0, (ST.time - P.at[k]) / 0.5)) : 0;
  P.loop = (id, n, fps, t, hold = 0) => {
    const per = n / fps + hold, u = ((t % per) + per) % per, f = Math.min(n - 1, Math.floor(u * fps));
    P.anim.push({ id, n, f }); return f;
  };
  P.mark = (slot, ok) => { P.drawn[slot] = ok ? "painted" : "pixel"; };
  P.scene = (slot, k, fx, o = {}) => {
    if (!P.ok(k)) { P.drawn[slot] = "pixel"; return false; }
    if (!(ST.cw > 0 && ST.ch > 0)) return false;     // a 0x0 frame (before the first layout): draw nothing painted this frame
    const c = ST.ctx, im = P.img[k], U = o.units || [160, 100], s = Math.max(ST.cw / im.width, ST.ch / im.height);
    const w = im.width * s, h = im.height * s, x = (ST.cw - w) / 2, y = (ST.ch - h) * (o.ay == null ? 0.5 : o.ay);
    c.save(); c.globalAlpha = o.alpha == null ? P.alpha(k) : o.alpha; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    c.drawImage(im, x, y, w, h); c.globalAlpha = 1;
    if (fx) { c.beginPath(); c.rect(0, 0, ST.cw, ST.ch); c.clip(); c.translate(x, y); c.scale(w / U[0], h / U[1]); fx(ST.time); }
    c.restore(); P.drawn[slot] = "painted"; return true;
  };
  P.actor = (id, x, y, h, o = {}) => {
    const sheet = o.sheet || "actors", r = P.data && P.data[sheet] && P.data[sheet][id];
    if (!r || !P.ok(sheet)) { P.cut[id] = "pixel"; return false; }
    const c = ST.ctx, w = h * r[2] / r[3];
    c.save(); c.translate(x, y); if (o.rot) c.rotate(o.rot); c.scale(o.sx || 1, o.sy || 1); if (o.alpha != null) c.globalAlpha = o.alpha;
    c.imageSmoothingEnabled = true; c.drawImage(P.img[sheet], r[0], r[1], r[2], r[3], -w / 2, -h, w, h);
    if (o.tint) { c.globalCompositeOperation = "source-atop"; c.fillStyle = o.tint; c.fillRect(-w / 2, -h, w, h); }
    c.restore(); P.cut[id] = "painted"; return true;
  };
  // per frame: what was ACTUALLY drawn last frame is what the robot reads
  const draw0 = ST.draw;
  ST.draw = () => { P.drawn = {}; P.cut = {}; P.anim = []; draw0(); P.shown = { drawn: P.drawn, cut: P.cut, anim: P.anim }; };
  const gs0 = window.__gs;
  window.__gs = () => Object.assign(gs0(), {
    art: { state: Object.assign({}, P.state), drawn: Object.assign({}, P.shown.drawn), cut: Object.assign({}, P.shown.cut), keys: Object.keys(P.list),
      first: P.first.slice(), lazyStarted: P.lazyStarted, off: P.off, fading: Object.keys(P.state).some(k => P.ok(k) && P.alpha(k) < 1) },
    anim: P.shown.anim.map(a => Object.assign({}, a)) });
  return P;
})();
