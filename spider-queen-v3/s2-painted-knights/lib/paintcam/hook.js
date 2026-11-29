// window.__game hook for Paint & Camera Kit v0.1.1-proposed (Game Test Kit contract).
// seed / pause / resume / step / input / getState / events / mark. Time is ticks only. No Math.random in the picture.
// v1.1 (P1): install({ merge, target }) MERGES into an existing hook by default. Keys a game already owns
// (seed / pause / step / input / getState / events / mark / anything else) are never overwritten; only missing
// keys are added, and the kit's own state is exposed under hook.paintcam. merge:false on a target that already
// has a hook is refused (returns the existing hook untouched) unless replace:true is passed explicitly.
(function (root) {
  "use strict";
  const CORE = ["seed", "pause", "resume", "step", "input", "getState", "events", "mark"];
  function build(opt) {
    let ready = false, paused = true, frame = 0, seedN = 1, events = [];
    const state = function () {
      const s = opt.getState ? opt.getState() : {};
      s.frame = frame; s.seed = seedN; s.paused = paused; s.ready = ready;
      return s;
    };
    return {
      version: opt.version || "paintcam-0.1.1-proposed",
      get ready() { return ready; },
      seed: function (n) {
        seedN = n == null ? 1 : n; frame = 0; paused = true; events = [];
        if (opt.init) opt.init(seedN);
        ready = true;
        if (opt.render) opt.render();
      },
      pause: function () { paused = true; },
      resume: function () { paused = false; },
      step: function (frames) {
        const n = frames == null ? 1 : frames;
        for (let i = 0; i < n; i++) { frame += 1; if (opt.update) opt.update(1 / 60, frame); }
        if (opt.render) opt.render();
      },
      input: function (action) { if (opt.onInput) opt.onInput(action, frame); },
      getState: function () { return state(); },
      events: function () { const e = events.slice(); events = []; return e; },
      mark: function (name) { events.push({ frame: frame, name: name }); }
    };
  }
  function install(opt) {
    opt = opt || {};
    const host = opt.target || root;
    const key = opt.key || "__game";
    const existing = host[key];
    const own = build(opt);
    if (!existing || typeof existing !== "object") {
      host[key] = own;
      return own;
    }
    // An existing hook: merge (default) or refuse. Never clobber.
    if (opt.merge === false && !opt.replace) return existing;
    if (opt.merge === false && opt.replace === true) { host[key] = own; return own; }
    const added = [];
    Object.keys(own).forEach(function (k) {
      if (k === "ready" || k === "version") return;
      if (!(k in existing)) { existing[k] = own[k]; added.push(k); }
    });
    if (!("paintcam" in existing)) {
      existing.paintcam = { version: own.version, getState: own.getState, added: added };
    }
    return existing;
  }
  root.PaintCamHook = { install: install, CORE: CORE, version: "0.1.1-proposed" };
})(typeof window !== "undefined" ? window : globalThis);
