/* Headless capture harness. Works with v3 or js-v2 floor (feature-detects Spec / Sim.bugs). */
(function () {
  "use strict";
  const G = window.Genome, S = window.Sim;
  const canvas = document.getElementById("c");
  const transparentBg = new URLSearchParams(location.search).get("bg") === "transparent";
  let R;
  try { R = new window.Renderer(canvas, { transparent: transparentBg }); }
  catch (e) { window.CS_ERROR = String(e && e.message || e); throw e; }

  const species = window.SPECIES.map(g => G.normalizeForExport(g));
  const pheno = i => G.expand(species[i]);
  const world = new S.World();
  let current = pheno(0);
  let main = new S.Creature(current, { seed: 3.7, yaw: 0.6 });
  world.creatures.push(main);
  const state = { polish: 1, style: 1, speed: 1, behavior: "wander" };
  S.polish = 1;

  function setSpecies(i) {
    current = pheno(i);
    main.P = current;
    main.teleport(0, 0, 0.6);
    main.behavior = state.behavior;
  }
  function render() {
    const t = main.center ? main.center() : [main.x, 0.4, main.z];
    const cam = state.cam || { pos: [t[0] + 2.2, t[1] + 1.3, t[2] + 2.6], target: t, fov: 2.0 };
    const w = state.width || 384, h = state.height || 256;
    canvas.width = w; canvas.height = h;
    const list = world.creatures.map(c => ({ buf: c.emit(), P: c.P }));
    R.draw(list, cam, w, h, { polish: state.polish, style: state.style, transparent: transparentBg });
    return { w, h, prims: main.buf ? main.buf.n : 0, n: list.length };
  }

  window.CS = {
    ready: true,
    version: (S && S.VERSION) || "js-v2-floor",
    species: () => species.map(s => s.name),
    setSpecies: (i) => { setSpecies(i); },
    setSpeed: s => { state.speed = s; world.speedMul = s; },
    setBehavior: b => { state.behavior = b; world.creatures.forEach(c => { c.behavior = b; }); },
    setPolish: lv => { state.polish = lv | 0; S.polish = state.polish; },
    setStyle: st => { state.style = st | 0; },
    setSize: (w, h) => { state.width = w; state.height = h; },
    setCamera: o => { state.cam = Object.assign({}, state.cam || {}, o); },
    snapCamera: (dist, yaw, pitch) => {
      const t = main.center ? main.center() : [main.x, 0.4, main.z];
      dist = dist == null ? 3.2 : dist; yaw = yaw == null ? 0.9 : yaw; pitch = pitch == null ? 0.36 : pitch;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      state.cam = {
        pos: [t[0] + Math.sin(yaw) * cp * dist, t[1] + sp * dist, t[2] + Math.cos(yaw) * cp * dist],
        target: t.slice(), fov: 2.0
      };
    },
    teleport: (x, z, yaw) => { main.teleport(x, z, yaw); },
    step: (seconds) => { const n = Math.round(seconds * 60); for (let i = 0; i < n; i++) world.step(1 / 60); },
    render: () => render(),
    png: () => canvas.toDataURL("image/png"),
    primHash: () => {
      main.emit();
      const d = main.buf.data;
      let h = 2166136261;
      for (let i = 0; i < main.buf.n * 20; i++) {
        const x = d[i];
        const u = x === 0 && 1 / x < 0 ? 0x80000000 : (new Uint32Array(new Float32Array([x]).buffer)[0]);
        h ^= u + Math.imul(i + 1, 16777619);
        h = Math.imul(h, 16777619);
      }
      return { n: main.buf.n, stamp: (h >>> 0).toString(16), finite: Array.from(d.subarray(0, main.buf.n * 20)).every(Number.isFinite) };
    },
    loadSpec: (spec, opts) => {
      if (!window.Spec) throw new Error("Spec loader not present (floor build)");
      window.Spec.gateSpec(spec);
      main = window.Spec.create(spec, opts || { seed: 3.7, yaw: 0.6, x: 0, z: 0 });
      world.creatures = [main];
      current = main.P;
      main.behavior = state.behavior;
    },
    setBugs: (o) => { if (S.bugs) Object.assign(S.bugs, o || {}); },
    herd: (n) => {
      const extras = [];
      for (let i = 1; i < n; i++) {
        const c = new S.Creature(current, { seed: 3.7 + i * 1.7, yaw: 0.4 + i * 0.3, x: (i % 5) * 0.7 - 1.4, z: Math.floor(i / 5) * 0.8 - 0.8 });
        c.behavior = state.behavior;
        extras.push(c);
      }
      world.creatures = [main].concat(extras);
    },
    creatureCount: () => world.creatures.length,
    main: () => ({ x: main.x, z: main.z, yaw: main.yaw, name: current.name, prims: main.buf && main.buf.n, handR: main._handSockets && main._handSockets.R, handL: main._handSockets && main._handSockets.L }),
    glRenderer: () => {
      const gl = R.gl;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    },
    state
  };
  setSpecies(0);
  window.CS.snapCamera();
  render();
})();
