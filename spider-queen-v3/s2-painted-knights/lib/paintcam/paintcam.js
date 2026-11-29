// ST.PAINTCAM / PaintCamKit — Splazetown 2.5D Paint & Camera Kit v0.1.1-proposed
// Composes Camspell + Worldspell + Tilespell + light2d + Firespell.draw2d + painted +
// Lookspell + Depthspell (our 0.6.2-proposed copy). Never clobbers ST.LOOK (Lookcheck), ST.SURFACE or __game.
// Three.js is not imported. The swamp3d preset is a numeric look-state contract only.
// v1.1 (Spider Queen v3 gaps P2-P13): setOff keeps the game's light stage (P2); one cached Lookspell instance (P3);
// fast light-list default + no full-canvas cast unless opted in (P4); crisp 0 default (P6); haze knobs + zone moods (P7);
// standalone centered-camera parallax + game-owned view (P8-P9); parseLairQuery (P10); flameEmitter (P11);
// first-frame key/moon fallback (P13). Camspell / Worldspell are optional.
(function (root) {
  "use strict";
  const VERSION = "0.1.1-proposed";
  const CAMP3D = { x: 6.0, z: 2.5, yaw: 15, pitch: 40, fov: 38, zooms: [12, 17, 24, 34], zi: 2, yawStepDeg: 45 };
  const PRESETS = {
    canvas25d: {
      preset: "canvas25d",
      target: { x: 0, y: 0, z: 0 },
      yaw: 0, yawTarget: 0, pitch: 0,
      fov: 16,
      zooms: [8, 12, 16, 22], zi: 2, dist: 16,
      yawStepDeg: 45, follow: false, followId: null,
      parallax: { far: 0.35, mid: 0.65, ground: 1.0, fore: 1.15 }
    },
    swamp3d: {
      preset: "swamp3d",
      target: { x: CAMP3D.x, y: 0, z: CAMP3D.z },
      yaw: CAMP3D.yaw, yawTarget: CAMP3D.yaw, pitch: CAMP3D.pitch,
      fov: CAMP3D.fov,
      zooms: CAMP3D.zooms.slice(), zi: CAMP3D.zi, dist: CAMP3D.zooms[CAMP3D.zi],
      yawStepDeg: CAMP3D.yawStepDeg, follow: false, followId: null
    }
  };
  const LOOK_FIELDS = ["preset", "target", "yaw", "yawTarget", "pitch", "fov", "zooms", "zi", "dist", "yawStepDeg", "follow", "followId"];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function ST() { return (root.ST || (root.ST = {})); }

  function validateLookState(s) {
    const errors = [];
    if (!s || typeof s !== "object") return { ok: false, errors: ["look state is not an object"] };
    if (s.preset != null && s.preset !== "canvas25d" && s.preset !== "swamp3d") errors.push("preset must be canvas25d or swamp3d");
    if (s.target) {
      ["x", "y", "z"].forEach(k => { if (s.target[k] != null && !Number.isFinite(+s.target[k])) errors.push("target." + k + " not finite"); });
    }
    ["yaw", "yawTarget", "pitch", "fov", "dist", "yawStepDeg"].forEach(k => {
      if (s[k] != null && !Number.isFinite(+s[k])) errors.push(k + " not finite");
    });
    if (s.zooms != null) {
      if (!Array.isArray(s.zooms) || s.zooms.length < 1) errors.push("zooms must be a non-empty array");
      else s.zooms.forEach((z, i) => { if (!Number.isFinite(+z)) errors.push("zooms[" + i + "] not finite"); });
    }
    if (s.zi != null && (!Number.isInteger(+s.zi) || s.zi < 0 || (s.zooms && s.zi >= s.zooms.length))) errors.push("zi out of range");
    if (s.followId != null && s.followId !== null && typeof s.followId !== "string" && typeof s.followId !== "number") errors.push("followId type");
    const nan = JSON.stringify(s).includes("NaN") || JSON.stringify(s).includes("Infinity");
    if (nan) errors.push("NaN or Infinity in look state");
    return { ok: errors.length === 0, errors: errors };
  }

  function swamp3dParity(state) {
    const s = state || PRESETS.swamp3d;
    const checks = {
      fov: s.fov === CAMP3D.fov,
      pitch: s.pitch === CAMP3D.pitch,
      zooms: JSON.stringify(s.zooms) === JSON.stringify(CAMP3D.zooms),
      zi: s.zi === CAMP3D.zi,
      targetX: s.target && s.target.x === CAMP3D.x,
      targetZ: s.target && s.target.z === CAMP3D.z,
      yaw: s.yaw === CAMP3D.yaw,
      yawStepDeg: s.yawStepDeg === CAMP3D.yawStepDeg
    };
    return { ok: Object.keys(checks).every(k => checks[k]), checks: checks };
  }

  // Apply look state to a Three-less rig object (Swamp-shaped). Never requires three.js.
  function applyLook3d(state, rig) {
    const s = state || PRESETS.swamp3d;
    const r = rig || {};
    r.pitch = (s.pitch || 0) * Math.PI / 180;
    r.zooms = (s.zooms || CAMP3D.zooms).slice();
    r.zi = s.zi != null ? s.zi : 2;
    r.dist = s.dist != null ? s.dist : r.zooms[r.zi];
    r.yaw = (s.yaw || 0) * Math.PI / 180;
    r.yawTarget = (s.yawTarget != null ? s.yawTarget : s.yaw || 0) * Math.PI / 180;
    r.yawStep = ((s.yawStepDeg != null ? s.yawStepDeg : 45) * Math.PI) / 180;
    r.fov = s.fov;
    r.follow = !!s.follow;
    r.followId = s.followId != null ? s.followId : null;
    r.lookCam = true;
    r.is3d = s.preset === "swamp3d";
    r.target = r.target || { x: 0, y: 0, z: 0, set: function (x, y, z) { this.x = x; this.y = y; this.z = z; } };
    if (typeof r.target.set === "function") r.target.set(s.target ? s.target.x : 0, s.target ? s.target.y : 0, s.target ? s.target.z : 0);
    else { r.target.x = s.target ? s.target.x : 0; r.target.y = s.target ? s.target.y : 0; r.target.z = s.target ? s.target.z : 0; }
    return r;
  }

  // P7: per-zone mood knobs for the Depthspell over phase (haze). Fractions of the frame height, GUESSED looks.
  // Opt-in (kit.setMood); without a mood the haze is the 0.1.0 one (strength 0.72 down to far x height).
  const MOODS = {
    v1: {},
    westGate: { hazeStrength: 0.34, hazeStart: 0.20 },
    chasm: { hazeStrength: 0.46, hazeStart: 0.26 },
    nest: { hazeStrength: 0.30, hazeStart: 0.18 }
  };
  // P10: the portable subset of the Gametools lair query. Anything else is listed in `ignored`, never invented.
  const PORTABLE = ["look", "hglow", "moon", "umbra", "crisp", "cfade", "lfade", "gauto", "ka"];
  function parseLairQuery(q) {
    const out = { underOpt: {}, lookText: null, hglow: null, moon: null, ao: null, ignored: [], errors: [] };
    String(q || "").replace(/^\?/, "").split("&").forEach(function (kv) {
      if (!kv) return;
      const i = kv.indexOf("="), k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)), v = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
      const n = +v;
      switch (k) {
        case "look": out.lookText = v.split("|").join("\n"); break;
        case "hglow": if (isFinite(n)) out.hglow = n; else out.errors.push("hglow"); break;
        case "moon": { const p = v.split(","); const m = { dx: +p[0], dy: +p[1], k: p[2] != null ? +p[2] : 1 };
          if ([m.dx, m.dy, m.k].every(isFinite)) { out.moon = m; out.underOpt.moon = m; } else out.errors.push("moon"); break; }
        case "umbra": if (isFinite(n)) out.underOpt.umbra = n; else out.errors.push("umbra"); break;
        case "crisp": if (isFinite(n)) out.underOpt.crisp = n; else out.errors.push("crisp"); break;
        case "cfade": if (isFinite(n)) out.underOpt.crispFade = n; else out.errors.push("cfade"); break;
        case "lfade": if (isFinite(n)) out.underOpt.ledgeFade = n; else out.errors.push("lfade"); break;
        case "gauto": if (v === "1") out.underOpt.ground = "auto"; break;
        case "ka": if (isFinite(n)) out.ao = n; else out.errors.push("ka"); break;
        default: if (out.ignored.indexOf(k) < 0) out.ignored.push(k);
      }
    });
    return out;
  }
  // P11: a generated, deterministic flame-core sprite (no crop, no Firespell needed). Cached per size.
  const flameCache = {};
  function flameSprite(w, h) {
    w = Math.max(4, Math.round(w || 40)); h = Math.max(4, Math.round(h || 56));
    const key = w + "x" + h;
    if (flameCache[key]) return flameCache[key];
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), cx = w / 2, cy = h * 0.62, r = Math.max(w, h) * 0.5;
    g.save(); g.translate(cx, cy); g.scale(w / (2 * r) * 1.0, h / (2 * r) * 1.25);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, "rgba(255,250,225,1)"); gr.addColorStop(0.22, "rgba(255,214,120,0.95)");
    gr.addColorStop(0.5, "rgba(255,140,40,0.6)"); gr.addColorStop(1, "rgba(160,40,0,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.restore();
    flameCache[key] = c; return c;
  }
  // emitter in Lookspell's shape { img, x, y, w, h, k } (x, y = top-left, screen px). cx/cy (flame centre) also accepted.
  function flameEmitter(o) {
    o = o || {}; const w = o.w || 40, h = o.h || 56;
    const x = o.cx != null ? o.cx - w / 2 : (o.x || 0), y = o.cy != null ? o.cy - h * 0.62 : (o.y || 0);
    return { img: flameSprite(w, h), x: x, y: y, w: w, h: h, k: o.k != null ? o.k : 1, generated: true };
  }

  function create(opt) {
    opt = opt || {};
    const st = ST();
    const kit = {
      version: VERSION,
      off: !!opt.off,
      presetName: opt.preset || "canvas25d",
      _look: clone(PRESETS[opt.preset || "canvas25d"] || PRESETS.canvas25d),
      _t: 0,
      _frame: 0,
      _view: opt.view || null,
      _mood: null,
      viewW: opt.w || opt.lightW || 960,
      recipe: opt.recipe || null,
      errors: [],
      warnings: [],
      lastStats: null,
      counters: { lookCreates: 0, lookApplies: 0, lightRuns: 0, autoLights: 0, keyFallback: 0 }
    };
    kit.lookState = function () { return clone(kit._look); };
    kit.setLookState = function (s) {
      const v = validateLookState(s);
      if (!v.ok) { kit.errors = v.errors; return v; }
      Object.assign(kit._look, s);
      if (s.target) kit._look.target = Object.assign({}, kit._look.target, s.target);
      kit.errors = [];
      return v;
    };
    kit.setPreset = function (name) {
      if (!PRESETS[name]) { kit.errors = ["unknown preset " + name]; return kit; }
      kit.presetName = name;
      kit._look = clone(PRESETS[name]);
      return kit;
    };
    kit.setOff = function (on) { kit.off = !!on; return kit; };
    kit.setRecipe = function (r) { kit.recipe = r; return kit; };
    // P9: a game-owned camera. view = { ox, oy } (translation) and optionally { cam, cx } (centered mode).
    kit.setView = function (view) { kit._view = view || null; return kit; };
    kit.view = function (hooks) {
      if (kit.cam && typeof kit.cam.view === "function") return kit.cam.view();
      return (hooks && hooks.view) || kit._view || null;
    };
    // P7: zone mood (name in MOODS or an object of over-phase knobs). null = the 0.1.0 haze.
    kit.setMood = function (m) {
      if (m == null) { kit._mood = null; return kit; }
      if (typeof m === "string") { if (!MOODS[m]) { kit.errors = ["unknown mood " + m]; return kit; } kit._mood = Object.assign({}, MOODS[m]); }
      else kit._mood = Object.assign({}, m);
      return kit;
    };
    kit.setLook = function (text) {
      const api = kit.lookApi || st.LOOKSPELL || null;
      kit.lookSpec = (api && text != null) ? api.parse(text) : null;
      return kit;
    };
    kit.step = function (dt) {
      if (!(dt > 0)) dt = 1 / 60;
      kit._t += dt; kit._frame += 1;
      if (kit.cam && typeof kit.cam.step === "function") kit.cam.step(dt);
      if (kit.fire && typeof kit.fire.step === "function") kit.fire.step(dt);
      return kit;
    };
    // Parallax. Default (translation) mode is the proven 0.1.0 formula: dx = ox * (1 - par) (K-PARALLAX).
    // P8 centered mode (no Camspell): o = { mode: "center", cx, cam } -> screen x of world x on the band is
    // cx + (x - cam) * par; returned as { k: par, dx: cx - cam * par } so screenX = x * k + dx, plus toScreen(x, y).
    kit.parallax = function (name, view, o) {
      const pars = (kit._look && kit._look.parallax) || PRESETS.canvas25d.parallax;
      const par = (typeof name === "number") ? name : (pars[name] != null ? pars[name] : 1);
      view = view || kit.view(null);
      const ox = view && (view.ox != null ? view.ox : view.x) || 0;
      const oy = view && (view.oy != null ? view.oy : view.y) || 0;
      if (o && o.mode === "center") {
        const cx = o.cx != null ? o.cx : (view && view.cx != null ? view.cx : kit.viewW / 2);
        const cam = o.cam != null ? o.cam : (view && view.cam != null ? view.cam : ox + cx);
        const cy = o.cy != null ? o.cy : (view && view.cy != null ? view.cy : 0);
        const camY = o.camY != null ? o.camY : (view && view.camY != null ? view.camY : oy + cy);
        return { mode: "center", par: par, k: par, cx: cx, cam: cam, dx: cx - cam * par, dy: cy - camY * par,
          toScreen: function (x, y) { return { x: cx + (x - cam) * par, y: y == null ? null : cy + (y - camY) * par }; } };
      }
      return { dx: ox * (1 - par), dy: oy * (1 - par), par: par };
    };
    kit.applyLook3d = function (rig) { return applyLook3d(kit._look, rig); };
    kit.validate = function () { return validateLookState(kit._look); };
    kit.swamp3dParity = function () { return swamp3dParity(kit._look.preset === "swamp3d" ? kit._look : PRESETS.swamp3d); };

    // the light stage (light2d or a game stage with .apply), between ysort and fore. Runs ON and OFF (P2).
    function lightScene(hooks) {
      if (hooks.lightScene && typeof hooks.lightScene === "object") return hooks.lightScene;
      if (hooks.lightScene) return kit.lightSpec || hooks.lightScene;
      return kit.lightSpec || null;
    }
    function runLight(ctx, view, t, hooks) {
      if (typeof hooks.light === "function") { hooks.light(ctx, view, t, kit); kit.counters.lightRuns++; return "hooks.light"; }
      const L2 = kit.light, scene = lightScene(hooks);
      if (L2 && scene && typeof L2.apply === "function") {
        L2.apply(ctx, scene, t, hooks.lightOpt || { ox: 0, oy: ctx.canvas.height, px: 1 });
        kit.counters.lightRuns++; return "light";
      }
      return null;
    }
    // under-phase options: v1.1 safer defaults (crisp 0) + auto light list (P4) + first-frame key/moon (P13).
    function underOptOf(ctx, view, t, bodies, hooks) {
      const u = Object.assign({ phase: "under", actors: bodies || hooks.actors || [], crisp: 0 }, hooks.underOpt || {});
      if (u.crisp == null) u.crisp = 0;
      const depth = kit.depth;
      if (!(u.lights && u.lights.length)) {
        const scene = lightScene(hooks);
        if (scene && typeof scene === "object" && Array.isArray(scene.lights) && depth && typeof depth.lightsFromL2 === "function") {
          const lo = Object.assign({ ox: 0, oy: ctx.canvas.height, px: 1, floor: scene.floor, t: t }, hooks.lightOpt || {});
          const ls = depth.lightsFromL2(scene, lo);
          if (ls && ls.length) { u.lights = ls; kit.counters.autoLights++; }
          if (!u.moon && scene.moon) u.moon = scene.moon;
        }
        if (!(u.lights && u.lights.length)) {
          if (!u.moon && kit.recipe && kit.recipe.moon) u.moon = kit.recipe.moon;
          kit.counters.keyFallback++;
        }
      }
      return u;
    }

    // Ordered 2.5D draw. hooks: { albedo, ysort, fore (ctx, view, t, kit), light (ctx, view, t, kit) | lightScene,
    // lightOpt, underOpt, overOpt, emit, view }. Order: albedo, Depthspell under, ysort, light, fore, Depthspell over, look.
    // Off (setOff(true)) skips ONLY Depthspell + Lookspell; the light stage still runs (P2).
    kit.draw = function (ctx, t, bodies, hooks) {
      hooks = hooks || {};
      const view = kit.view(hooks);
      const depth = kit.depth;
      const depthOn = !kit.off && depth && typeof depth.apply === "function" && !depth.off;
      if (hooks.albedo) hooks.albedo(ctx, view, t, kit);
      let under = null, over = null;
      if (depthOn) under = depth.apply(ctx, view, t, underOptOf(ctx, view, t, bodies, hooks));
      if (hooks.ysort) hooks.ysort(ctx, view, t, kit);
      const lit = runLight(ctx, view, t, hooks);
      if (hooks.fore) hooks.fore(ctx, view, t, kit);
      if (kit.off) { kit.lastStats = { off: true, light: lit, view: view, t: t, frame: kit._frame }; return kit.lastStats; }
      if (depthOn) over = depth.apply(ctx, view, t, Object.assign({ phase: "over" }, kit._mood || {}, hooks.overOpt || {}));
      let lookStats = null;
      const lookApi = kit.lookApi || st.LOOKSPELL || null;   // never ST.LOOK (Lookcheck owns it)
      if (kit.lookSpec) {
        if (!kit.lookInst && lookApi && typeof lookApi.create === "function") { kit.lookInst = lookApi.create(); kit.counters.lookCreates++; }
        if (kit.lookInst && typeof kit.lookInst.apply === "function") { lookStats = kit.lookInst.apply(ctx, kit.lookSpec, { emit: hooks.emit || [] }); kit.counters.lookApplies++; }
      }
      kit.lastStats = { look: lookStats, light: lit, under: under, over: over, view: view, t: t, frame: kit._frame };
      return kit.lastStats;
    };

    // Bind live spells if already on ST (callers load vendor scripts first).
    kit.camApi = st.CAM || null;
    kit.worldApi = st.WORLD || null;
    kit.tileApi = st.TILE || null;
    kit.lightApi = st.L2 || null;
    kit.fireApi = st.FS || null;
    kit.depthApi = st.DEPTH || null;
    kit.lookApi = st.LOOKSPELL || null;
    if (kit.camApi && opt.camText != null) kit.cam = kit.camApi.create(opt.camText, opt.camOpt);
    if (kit.depthApi && opt.depthText != null) kit.depth = kit.depthApi.create(opt.depthText, Object.assign({ off: kit.off }, opt.depthOpt || {}));
    if (kit.lightApi && opt.lightText != null) { kit.lightSpec = kit.lightApi.parse(opt.lightText); kit.light = kit.lightApi.create(opt.lightW || 960, opt.lightH || 540); }
    if (kit.lookApi && opt.lookText != null) { kit.lookSpec = kit.lookApi.parse(opt.lookText); kit.lookInst = kit.lookApi.create(); kit.counters.lookCreates++; }
    if (kit.fireApi && opt.fireKit) kit.fire = kit.fireApi.create(opt.fireKit, opt.fireOpt || { px: 20 });
    if (opt.mood) kit.setMood(opt.mood);
    return kit;
  }

  const api = {
    version: VERSION,
    CAMP3D: CAMP3D,
    PRESETS: PRESETS,
    LOOK_FIELDS: LOOK_FIELDS,
    validateLookState: validateLookState,
    swamp3dParity: swamp3dParity,
    applyLook3d: applyLook3d,
    MOODS: MOODS,
    PORTABLE_LAIR_KEYS: PORTABLE,
    parseLairQuery: parseLairQuery,
    flameEmitter: flameEmitter,
    flameSprite: flameSprite,
    create: create,
    parse: function () { return { version: VERSION }; }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    const host = root.ST || (root.ST = {});
    host.PAINTCAM = api;
    root.PaintCamKit = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
