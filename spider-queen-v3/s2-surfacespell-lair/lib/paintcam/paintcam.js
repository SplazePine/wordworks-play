// ST.PAINTCAM / PaintCamKit — Splazetown 2.5D Paint & Camera Kit v0.1.0-proposed
// Composes Camspell + Worldspell + Tilespell + light2d + Firespell.draw2d + painted +
// Lookspell + Depthspell (our 0.6.1-proposed umbra copy). Never clobbers ST.LOOK (Lookcheck).
// Three.js is not imported. The swamp3d preset is a numeric look-state contract only.
(function (root) {
  "use strict";
  const VERSION = "0.1.0-proposed";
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
      recipe: opt.recipe || null,
      errors: [],
      lastStats: null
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
    kit.step = function (dt) {
      if (!(dt > 0)) dt = 1 / 60;
      kit._t += dt; kit._frame += 1;
      if (kit.cam && typeof kit.cam.step === "function") kit.cam.step(dt);
      if (kit.fire && typeof kit.fire.step === "function") kit.fire.step(dt);
      return kit;
    };
    kit.parallax = function (name, view) {
      const pars = (kit._look && kit._look.parallax) || PRESETS.canvas25d.parallax;
      const par = (typeof name === "number") ? name : (pars[name] != null ? pars[name] : 1);
      view = view || (kit.cam && kit.cam.view && kit.cam.view());
      const ox = view && (view.ox != null ? view.ox : view.x) || 0;
      const oy = view && (view.oy != null ? view.oy : view.y) || 0;
      return { dx: ox * (1 - par), dy: oy * (1 - par), par: par };
    };
    kit.applyLook3d = function (rig) { return applyLook3d(kit._look, rig); };
    kit.validate = function () { return validateLookState(kit._look); };
    kit.swamp3dParity = function () { return swamp3dParity(kit._look.preset === "swamp3d" ? kit._look : PRESETS.swamp3d); };

    // Ordered 2.5D draw. hooks: { albedo(ctx, view, t), ysort(ctx, view, t), fore(ctx, view, t), emit }
    // Depth under, light, depth over, look — matching the frozen pipeline.
    kit.draw = function (ctx, t, bodies, hooks) {
      hooks = hooks || {};
      const view = (kit.cam && kit.cam.view) ? kit.cam.view() : (hooks.view || null);
      if (hooks.albedo) hooks.albedo(ctx, view, t, kit);
      if (kit.off) {
        if (hooks.ysort) hooks.ysort(ctx, view, t, kit);
        if (hooks.fore) hooks.fore(ctx, view, t, kit);
        kit.lastStats = { off: true };
        return kit.lastStats;
      }
      const depth = kit.depth, L2 = kit.light, look = kit.look;
      const underOpt = Object.assign({ phase: "under", actors: bodies || hooks.actors || [] }, hooks.underOpt || {});
      if (depth && typeof depth.apply === "function" && !depth.off) depth.apply(ctx, view, t, underOpt);
      if (hooks.ysort) hooks.ysort(ctx, view, t, kit);
      if (L2 && hooks.lightScene && typeof L2.apply === "function") {
        L2.apply(ctx, hooks.lightScene, t, hooks.lightOpt || { ox: 0, oy: ctx.canvas.height, px: 1 });
      }
      if (hooks.fore) hooks.fore(ctx, view, t, kit);
      if (depth && typeof depth.apply === "function" && !depth.off) depth.apply(ctx, view, t, { phase: "over" });
      let lookStats = null;
      const lookApi = (st.LOOKSPELL || (!st.LOOK || st.LOOK.parse && st.LOOK.version) ? st.LOOKSPELL : null) || kit.lookApi;
      if (!kit.off && kit.lookSpec && lookApi && lookApi.create) {
        lookStats = lookApi.create().apply(ctx, kit.lookSpec, { emit: hooks.emit || [] });
      } else if (!kit.off && kit.lookSpec && kit.lookInst && typeof kit.lookInst.apply === "function") {
        lookStats = kit.lookInst.apply(ctx, kit.lookSpec, { emit: hooks.emit || [] });
      }
      kit.lastStats = { look: lookStats, view: view, t: t, frame: kit._frame };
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
    if (kit.lookApi && opt.lookText != null) { kit.lookSpec = kit.lookApi.parse(opt.lookText); kit.lookInst = kit.lookApi.create(); }
    if (kit.fireApi && opt.fireKit) kit.fire = kit.fireApi.create(opt.fireKit, opt.fireOpt || { px: 20 });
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
