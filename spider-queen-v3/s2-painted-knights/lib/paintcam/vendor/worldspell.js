// ===== worldspell.js 0.1.5 (v1.3: night-scene words + light actors + pool remap, proposed) / 0.1.4 (Depthspell gap #4 hook) / 0.1.3: Worldspell, one world space for 2D Machine games =====
// RENAMED Fri Nov 20 2026 (Splaze t1972u/t1973u): Worldspace -> Worldspell. Same code and API (ST.WORLD).
//   Deprecated aliases: ST.Worldspace and the old path spells/worldspace/worldspace.js (a shim) still resolve here.
// WHY: every spell had its own idea of where things are (Gridspell cells, Tilespell pixels from the top,
//   Camspell views, light2d offsets). The world is the one owner of the conversion between them and of the
//   back-to-front draw order. It owns nothing else: Gridspell owns the map, Pathspell is derived from it,
//   Tilespell owns the ground look, Camspell owns the view, light2d owns the light.
// ONE COORDINATE SYSTEM: world units = Gridspell world units (cell size `cell`), y up, origin bottom-left.
//   cell (cx, cy) <-> world: Gridspell cellToWorld / worldToCell.
//   world -> screen px: x' = (x - ox) * k, y' = VH - (y - oy) * k, with the Camspell view (ox, oy, w, h)
//   and k = VW / w. Tilespell pixels: tx = x / cell * S, ty = (H - y / cell) * S (S = Tilespell size).
//   light2d: apply(..., { ox: -ox * k, oy: VH + oy * k, px: k }).
// ONE MAP: the world builds one Gridspell (from a .grid text, or from Levelspell accept()) and derives
//   Pathspell from G.pathText(); Tilespell reads that same Gridspell. W.place() keeps all three in step.
// DRAW STACK (.world data): `view W H`, then `layer NAME KIND` in back-to-front order, KIND one of
//   tiles (Tilespell ground), ysort (level props + bodies, back = higher y, ties left first), light (light2d),
//   fore (Tilespell over/fore layers), custom (a function the game hands to W.layer(NAME, fn)).
//   `look KIND #color R [ring #color]` draws a body of that kind as a disc of radius R world units.
//   `look KIND draw` (and W.look(kind, fn), or body.fig.draw2d) draws a sprite/figure instead. Opt-in.
// PLUGS IN: R.service("world", W) and R.add("world", W.system()) on the Runtime's draw phase.
// OPT-IN: nothing loads or changes unless a game creates a world. No random numbers, no clock reads.
// worldspell hook (lookgaps-20261116): ysort uses T.propParts when present so a split/mask
// set piece interleaves with bodies. Props without split stay one item at the same y. Opt-in.
(function (root) {
  "use strict";
  const KINDS = ["tiles", "ysort", "light", "fore", "custom"];

  function parse(text) {
    const S = { view: null, layers: [], looks: {}, errors: [] };
    String(text || "").split(/\r?\n/).forEach(function (raw, i) {
      const line = raw.trim(), n = i + 1;
      if (!line || line[0] === "#") return;
      const t = line.split(/\s+/);
      if (t[0] === "view") {
        const w = +t[1], h = +t[2];
        if (!(w > 0 && h > 0)) S.errors.push("line " + n + ": view needs W H > 0");
        else S.view = { w: w, h: h };
      } else if (t[0] === "layer") {
        if (!t[1] || KINDS.indexOf(t[2]) < 0) S.errors.push("line " + n + ": layer NAME KIND (" + KINDS.join("|") + ")");
        else if (S.layers.some(function (L) { return L.name === t[1]; })) S.errors.push("line " + n + ": layer " + t[1] + " twice");
        else if (t[2] !== "custom" && S.layers.some(function (L) { return L.kind === t[2]; })) S.errors.push("line " + n + ": second " + t[2] + " layer");
        else S.layers.push({ name: t[1], kind: t[2], line: n });
      } else if (t[0] === "look") {
        if (t[2] === "draw") {
          if (!t[1]) S.errors.push("line " + n + ": look KIND draw");
          else S.looks[t[1]] = { draw: true };
        } else {
          const r = +t[3], ri = t.indexOf("ring");
          if (!t[1] || !/^#[0-9a-fA-F]{6}$/.test(t[2] || "") || !(r > 0)) S.errors.push("line " + n + ": look KIND #rrggbb R");
          else S.looks[t[1]] = { color: t[2], r: r, ring: ri > 0 ? t[ri + 1] : null };
        }
      } else S.errors.push("line " + n + ": unknown word " + t[0]);
    });
    if (!S.view) S.errors.push("no view line");
    if (!S.layers.length) S.errors.push("no layer lines");
    return S;
  }


  function tileOpt(o, lib, grid, props) {
    const src = o.bind || {}, bind = {};
    for (const k in src) if (src[k] !== false && src[k] != null) bind[k] = src[k];
    const noImage = src.image === false || o.asset === false;
    if (bind.image == null && !noImage && lib.asset && typeof lib.asset.get === "function") {
      bind.image = function (n) { return lib.asset.get(n); };
    }
    const opt = { map: grid };
    if (Object.keys(bind).length) opt.bind = bind;
    if (props && props.length) opt.props = props;
    return opt;
  }

  // lib: an ST-like object with GRID, PATH and, when used, LEVEL, TILE, L2.
  // o: { grid: text } or { level: text }, plus optional tiles: text, light: text, off: bool,
  //   bind: { image, life, ... } forwarded to Tilespell, props: list (else level.props()).
  //   Auto-wires bind.image to lib.asset.get when present unless o.asset === false or bind.image === false.
  //   lights: { day, night, day-high, ... } named scenes; W.lightTier/lightBlend/lightAdd/lightScene choose the L2 scene.
  function create(lib, text, o) {
    o = o || {};
    const spec = parse(text);
    if (spec.errors.length) throw new Error("Worldspell: " + spec.errors.join("; "));
    const W = { spec: spec, off: !!o.off }, fns = {}, draws = {}, problems = [];
    let level = null, gridText = o.grid;
    if (o.level != null) {
      const reach = function (gt, a, b) {
        const P = lib.PATH.create(lib.GRID.create(gt).pathText());
        const p = P.findPathCell({ cell: true, x: a.x, y: a.y }, { cell: true, x: b.x, y: b.y });
        return !!(p && p.length);
      };
      level = lib.LEVEL.create(o.level, { bind: { reach: reach } });
      gridText = level.accept();
      if (!gridText) throw new Error("Worldspell: level not accepted: " + JSON.stringify(level.problems()));
    }
    if (gridText == null) throw new Error("Worldspell: needs a grid or a level");
    // Gridspell asks bind.reach before a `blocks nopath` placement; the world wires it to Pathspell (no own solver)
    const gridReach = function (pathText) {
      const P = lib.PATH.create(pathText), g = P.goalWorld();
      if (!g) return false;
      const cellOf = function (p) { return { cell: true, x: Math.floor(p.x / P.cell), y: Math.floor(p.y / P.cell) }; };
      return P.spawnsWorld().every(function (s) { const r = P.findPathCell(cellOf(s), cellOf(g)); return !!(r && r.length); });
    };
    const grid = lib.GRID.create(gridText, { bind: { reach: gridReach } }), path = lib.PATH.create(grid.pathText());
    const gc = grid.cell, WW = grid.w * gc, WH = grid.h * gc, VW = spec.view.w, VH = spec.view.h;
    const props = o.props ? o.props.slice() : (level ? level.props() : []);
    const tiles = o.tiles != null ? lib.TILE.create(o.tiles, tileOpt(o, lib, grid, props)) : null;
    const lightText = o.light != null ? String(o.light) + (level ? "\n" + level.lightLines() : "") : null;
    let cam = null, ground = null, l2 = null, scene = null, ctx0 = null, last = null;
    let lightTier = "high", lightBlend = 0, lightExtras = [], sceneFn = null;
    const named = {};
    if (grid.spec().originX || grid.spec().originY) problems.push("grid origin is not 0 0 (Pathspell ignores origin)");
    if (tiles && (tiles.w !== grid.w || tiles.h !== grid.h)) problems.push("tiles map size differs from the grid");
    if (level) {
      const a = level.entries().map(function (e) { return e.x + "," + e.y; }).sort().join(" ");
      const b = grid.spawns().map(function (e) { return e.x + "," + e.y; }).sort().join(" ");
      if (a !== b) problems.push("level entries " + a + " differ from grid spawns " + b);
    }

    W.grid = function () { return grid; };
    W.path = function () { return path; };
    W.level = function () { return level; };
    W.tiles = function () { return tiles; };
    W.props = function () { return props.slice(); };
    W.cell = gc; W.size = { w: WW, h: WH }; W.viewPx = { w: VW, h: VH };
    W.toCell = function (x, y) { return grid.worldToCell(x, y); };
    W.toWorld = function (cx, cy) { return grid.cellToWorld(cx, cy); };
    W.walkable = function (x, y) { const c = grid.worldToCell(x, y); return path.walkable(c.x, c.y); };
    W.place = function (kind, cx, cy) {
      const r = grid.place(kind, cx, cy);
      grid.applyPath(path);
      if (tiles) tiles.touch(cx, cy);
      return r;
    };
    W.useCam = function (C) {
      cam = C || null;
      if (cam) {
        const s = cam.spec ? (typeof cam.spec === "function" ? cam.spec() : cam.spec) : null;
        if (s && s.viewW != null && (s.viewW !== VW || s.viewH !== VH)) problems.push("camera view " + s.viewW + "x" + s.viewH + " differs from world view " + VW + "x" + VH);
        if (s && s.roomW != null && (s.roomW !== WW || s.roomH !== WH)) problems.push("camera room " + s.roomW + "x" + s.roomH + " differs from world size " + WW + "x" + WH);
      }
      return W;
    };
    // the view in world units; without a camera the whole world fits the screen
    W.view = function () {
      if (cam) { const v = cam.view(); return { ox: v.ox, oy: v.oy, w: v.w, h: v.h }; }
      const k = Math.min(VW / WW, VH / WH);
      return { ox: 0, oy: 0, w: VW / k, h: VH / k };
    };
    W.scale = function (v) { return VW / (v || W.view()).w; };
    W.toScreen = function (x, y, v) { v = v || W.view(); const k = VW / v.w; return { x: (x - v.ox) * k, y: VH - (y - v.oy) * k }; };
    W.fromScreen = function (sx, sy, v) { v = v || W.view(); const k = VW / v.w; return { x: v.ox + sx / k, y: v.oy + (VH - sy) / k }; };
    // Tilespell pixel rect for a view, and the screen scale to apply around Tilespell calls
    W.tileView = function (v) {
      v = v || W.view();
      const s = (tiles ? tiles.size : 1) / gc;
      return { x: v.ox * s, y: (WH - v.oy - v.h) * s, w: v.w * s, h: v.h * s, f: (VW / v.w) / s };
    };
    let lastBodies = [];
    function silFor(body, px) {
      if (typeof document === "undefined") return null;
      const fig = body.fig, F = fig && (fig.fig || fig);
      const hU = (F && F.h > 0) ? F.h : (body.h > 0 ? body.h : 6), wU = (F && F.w > 0) ? F.w : hU * 0.9;
      const foot = (F && F.foot && F.foot[1] != null) ? F.foot[1] : 0.9;
      const key = (body.kind || body.name || "body") + "@" + px.toFixed(2) + ":" + wU + "x" + hU;
      if (!W._sils) W._sils = {};
      if (W._sils[key]) return W._sils[key];
      const w = Math.max(1, Math.ceil(wU * px)), h = Math.max(1, Math.ceil(hU * px));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      fig.draw2d(c.getContext("2d"), w / 2, h * foot, { px: px });
      return (W._sils[key] = { img: c, w: w, h: h, foot: foot });
    }
    function actorsOf(bodies, v) {
      v = v || W.view(); const k = VW / v.w, out = [];
      (bodies || []).forEach(function (e) {
        if (!e) return;
        const p = W.toScreen(e.x, e.y, v);
        if (e.img && e.w && e.h) { out.push({ img: e.img, x: p.x, y: p.y, w: e.w, h: e.h, name: e.kind || e.name }); return; }
        if (e.fig && typeof e.fig.draw2d === "function") {
          const S = silFor(e, k); if (!S) return;
          out.push({ img: S.img, x: p.x, y: p.y + S.h * (1 - S.foot), w: S.w, h: S.h, name: e.kind || e.name });
        }
      });
      return out;
    }
    W.actorsOf = actorsOf;
    W.lightOpt = function (v, bodies) {
      v = v || W.view(); const k = VW / v.w;
      const list = bodies || lastBodies, opt = { ox: -v.ox * k, oy: VH + v.oy * k, px: k };
      if (list && list.length) opt.actors = actorsOf(list, v);
      return opt;
    };
    W.layer = function (name, fn) { fns[name] = fn; return W; };
    W.look = function (kind, fn) { draws[kind] = fn; return W; };
    W.problems = function () { return problems.slice(); };

    function parseLight(text) { return lib.L2.parse(typeof text === "string" ? text : ""); }
    function takeScene(src) { return !src ? null : (typeof src === "string" ? parseLight(src) : src); }
    if (o.lights) for (const n in o.lights) named[n] = takeScene(o.lights[n]);
    function lerp(a, b, k) { return a + (b - a) * k; }
    function lerpVec(a, b, k) { if (!a || !b) return a || b; const o = []; for (let i = 0; i < a.length; i++) o[i] = lerp(a[i], b[i], k); return o; }
    function copyLight(L, scale, srcIndex) {
      const o = {};
      for (const key in L) o[key] = Array.isArray(L[key]) ? L[key].slice() : L[key];
      if (scale != null && o.k != null) o.k = o.k * scale;
      if (o.fi == null && srcIndex != null) o.fi = srcIndex;
      return o;
    }
    function addLights(src, scale, lights) {
      const start = lights.length, map = {};
      (src || []).forEach(function (L, i) {
        const c = copyLight(L, scale, i);
        if (!c.k) return;
        map[i] = lights.length;
        lights.push(c);
      });
      for (let i = start; i < lights.length; i++) {
        const c = lights[i];
        if (c.poolOf != null && map[c.poolOf] != null) c.poolOf = map[c.poolOf];
      }
    }
    function pickSceneWord(day, night, k, key) {
      const d = day[key], n = night[key];
      if (k <= 0 || n == null) return d;
      if (k >= 1 || d == null) return n;
      if (typeof d === "number" && typeof n === "number") return lerp(d, n, k);
      return k >= 0.5 ? n : d;
    }
    function pickName(period) {
      const tagged = period + "-" + lightTier;
      if (named[tagged]) return tagged;
      if (named[period]) return period;
      return null;
    }
    function composeScene() {
      if (lightTier === "off") return null;
      const day = named[pickName("day")] || scene, night = named[pickName("night")] || day || scene;
      if (!day) return null;
      const k = lightBlend < 0 ? 0 : (lightBlend > 1 ? 1 : lightBlend);
      const S = {};
      for (const key in day) if (key !== "lights" && key !== "errors" && key !== "bytes") S[key] = Array.isArray(day[key]) ? day[key].slice() : day[key];
      if (night && night !== day && k > 0) {
        if (day.amb && night.amb) S.amb = lerpVec(day.amb, night.amb, k);
        if (day.sky && night.sky) S.sky = lerpVec(day.sky, night.sky, k);
        if (day.gain != null && night.gain != null) S.gain = lerp(day.gain, night.gain, k);
        if (day.ambK != null && night.ambK != null) S.ambK = lerp(day.ambK, night.ambK, k);
        const seen = {};
        for (const key in day) seen[key] = 1;
        for (const key in night) seen[key] = 1;
        for (const key in seen) {
          if (key === "lights" || key === "errors" || key === "bytes" || key === "amb" || key === "sky" || key === "gain" || key === "ambK") continue;
          const v = pickSceneWord(day, night, k, key);
          if (v == null) delete S[key];
          else if (v && typeof v === "object" && !Array.isArray(v)) S[key] = Object.assign({}, v);
          else S[key] = Array.isArray(v) ? v.slice() : v;
        }
      }
      const lights = [];
      if (k < 1) addLights(day.lights, 1 - k, lights);
      if (k > 0 && night && night.lights) addLights(night.lights, k, lights);
      for (let i = 0; i < lightExtras.length; i++) lights.push(lightExtras[i]);
      S.lights = lights;
      return S;
    }
    function useNamed() { return sceneFn || Object.keys(named).length || lightExtras.length || lightBlend !== 0 || lightTier === "off"; }
    W.lightTier = function (v) { if (v == null) return lightTier; lightTier = v; return W; };
    W.lightBlend = function (v) { if (v == null) return lightBlend; lightBlend = v; return W; };
    W.lightAdd = function (list) { lightExtras = list == null ? [] : (Array.isArray(list) ? list.slice() : [list]); return W; };
    W.lightScene = function (fn) { sceneFn = fn || null; return W; };
    W.lightSet = function (map) { if (map) for (const n in map) named[n] = takeScene(map[n]); return W; };


    // back-to-front list for the ysort layer: level props and bodies with a look
    W.sorted = function (bodies) {
      const items = [];
      props.forEach(function (p, i) {
        const parts = tiles && typeof tiles.propParts === "function" ? tiles.propParts(p) : [p];
        for (let k = 0; k < parts.length; k++) {
          const part = parts[k], sy = part.sortY != null ? part.sortY : part.y;
          items.push({ y: sy * gc, x: (p.x + (p.w || 1) / 2) * gc, prop: part, n: i * 8 + k });
        }
      });
      (bodies || []).forEach(function (e, i) {
        if (spec.looks[e.kind] || draws[e.kind] || draws["*"] || (e.fig && typeof e.fig.draw2d === "function")) {
          items.push({ y: e.y, x: e.x, body: e, n: props.length + i });
        }
      });
      items.sort(function (a, b) { return b.y - a.y || a.x - b.x || a.n - b.n; });
      return items;
    };
    function scaled(ctx, f, fn) {
      if (f === 1) return fn();
      ctx.save(); ctx.scale(f, f); const r = fn(); ctx.restore(); return r;
    }
    // draws the stack; o2.only = [layer names] draws a subset (checks). Returns a record of what was drawn.
    W.draw = function (ctx, t, bodies, o2) {
      const rec = { layers: [], ysort: [] };
      if (W.off) return rec;
      lastBodies = bodies || [];
      const v = W.view(), k = VW / v.w, tv = W.tileView(v), only = o2 && o2.only;
      for (let i = 0; i < spec.layers.length; i++) {
        const L = spec.layers[i];
        if (only && only.indexOf(L.name) < 0) continue;
        rec.layers.push(L.name);
        if (L.kind === "tiles" && tiles) {
          const fx = Math.floor(tv.x), fy = Math.floor(tv.y);
          if (tv.f === 1 && fx === tv.x && fy === tv.y) tiles.draw(ctx, { x: tv.x, y: tv.y, w: tv.w, h: tv.h }, t);
          else {
            // whole-pixel ground first, then one scaled blit: no seams between Tilespell chunks
            const gw = Math.ceil(tv.x + tv.w) - fx, gh = Math.ceil(tv.y + tv.h) - fy;
            if (!ground) ground = document.createElement("canvas");
            if (ground.width !== gw || ground.height !== gh) { ground.width = gw; ground.height = gh; }
            const gg = ground.getContext("2d"); gg.setTransform(1, 0, 0, 1, 0, 0); gg.clearRect(0, 0, gw, gh);
            tiles.draw(gg, { x: fx, y: fy, w: gw, h: gh }, t);
            ctx.drawImage(ground, (fx - tv.x) * tv.f, (fy - tv.y) * tv.f, gw * tv.f, gh * tv.f);
          }
        } else if (L.kind === "ysort") {
          const list = W.sorted(bodies);
          for (let j = 0; j < list.length; j++) {
            const it = list[j];
            rec.ysort.push([it.y, it.x, it.prop ? "prop:" + it.prop.kind : "body:" + it.body.kind]);
            if (it.prop) { if (tiles) scaled(ctx, tv.f, function () { tiles.drawProps(ctx, { x: tv.x, y: tv.y, w: tv.w, h: tv.h }, [it.prop], t); }); continue; }
            const body = it.body, lk = spec.looks[body.kind], p = W.toScreen(body.x, body.y, v);
            const hook = draws[body.kind] || draws["*"];
            if (hook) hook(ctx, body, p, v, t, k);
            else if (body.fig && typeof body.fig.draw2d === "function") body.fig.draw2d(ctx, p.x, p.y, { px: k });
            else if (lk && lk.color) {
              ctx.globalAlpha = 1; ctx.fillStyle = lk.color;
              ctx.beginPath(); ctx.arc(p.x, p.y, lk.r * k, 0, Math.PI * 2); ctx.fill();
              if (lk.ring) { ctx.strokeStyle = lk.ring; ctx.lineWidth = Math.max(1, k * 0.06); ctx.stroke(); }
            }
          }
        } else if (L.kind === "light" && lib.L2 && (lightText != null || Object.keys(named).length || sceneFn)) {
          if (!l2) { l2 = lib.L2.create(VW, VH); if (lightText != null) scene = lib.L2.parse(lightText); }
          const opt = W.lightOpt(v, bodies);
          if (!useNamed()) l2.apply(ctx, scene, t || 0, opt);
          else {
            const built = composeScene();
            const S = sceneFn ? sceneFn(built, t, v, W) : built;
            if (S) l2.apply(ctx, S, t || 0, opt);
          }
        } else if (L.kind === "fore" && tiles) {
          // gap #4 hook (Depthspell D.attach sets W._foreActors): bodies reach Tilespell's fore fade as actors in
          // Tilespell px. Unset (default) or returning null: the call is exactly the old three-argument call.
          const fa = typeof W._foreActors === "function" ? W._foreActors(bodies, function (x, y) { const s = tiles.size / gc; return { x: x * s, y: (WH - y) * s }; }) : null;
          scaled(ctx, tv.f, function () { if (fa) tiles.drawLayers(ctx, { x: tv.x, y: tv.y, w: tv.w, h: tv.h }, t, { actors: fa }); else tiles.drawLayers(ctx, { x: tv.x, y: tv.y, w: tv.w, h: tv.h }, t); });
        } else if (L.kind === "custom" && fns[L.name]) fns[L.name](ctx, W, v, t);
      }
      last = rec;
      return rec;
    };
    W.last = function () { return last; };
    W.attach = function (ctx) { ctx0 = ctx || null; return W; };
    // Runtime system: draws the live bodies every tick on the draw phase (records the plan without a canvas)
    W.system = function (so) {
      so = so || {};
      return { phase: so.phase || "draw", spell: W, step: function (dt, R) {
        const t = R.tick * dt, bodies = R.all();
        if (ctx0) W.draw(ctx0, t, bodies);
        else last = { layers: W.off ? [] : spec.layers.map(function (L) { return L.name; }), ysort: W.off ? [] : W.sorted(bodies).map(function (it) { return [it.y, it.x, it.prop ? "prop:" + it.prop.kind : "body:" + it.body.kind]; }) };
        if (so.record) so.record(last, R.tick);
      } };
    };
    return W;
  }

  const api = { parse: parse, create: create, KINDS: KINDS, version: "0.1.5-proposed", name: "Worldspell" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const ST = root.ST || (root.ST = {}); ST.WORLD = api; ST.Worldspell = api; ST.Worldspace = api; /* deprecated alias */ }
})(typeof globalThis !== "undefined" ? globalThis : this);
