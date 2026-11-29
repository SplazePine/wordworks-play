// ===== addons/firespell.js: FIRESPELL, particles + VFX from a tiny text file: fire, embers, smoke, sparks, magic bursts, hit flashes (v1.12, OPTIONAL, off by default) =====
// WHY: fire and smoke are where the field's wow shots are (FIRESTARTER, EMBERWAKE), and we only had Last Lit's hand-written CPU
//   sparks. Now an effect is one line of text (a "recipe"), so a bot writes, tweaks and diffs effects in a few hundred bytes, and
//   any other tool can trigger one BY NAME (ST.FS.cue("fire spell 0 .6 0")): Scenespell / Cinespell shot lists, game code, robots.
// TALKS TO: lightspell.js (F.layer() plugs into L.use(): particles draw INSIDE the HDR scene, depth-tested and fogged, so bloom
//   picks them up, and fire/flash lights join the scene's lights; "at fx lights" puts an emitter on every scene light, "at fx put
//   mesh" burns on a Spellshape / kit model), spellshape.js (ST3D.spell.gl meshes: emit from the model's vertices), webgl.js and
//   2D games (F.draw2d(ctx, ...): the same simulation drawn with the 2D canvas, also the no-WebGL2 fallback), build.py (fills
//   every tools/fire/*.fire at /*@FIRE@*/), Proof Lab and the robot ([firespell] check).
// BUG THAT CAUSED IT: none (first version, v1.12). Rules kept: effects are LOOKS ONLY. Firespell has its own seeded random numbers
//   (mulberry32, `seed n`) and never calls ST.rand or Math.random, so a Proof Lab gameplay hash cannot move (Last Lit's FX() vs
//   ST.rand split). A fixed 1/60 s step makes the same time give the same picture (fair before/after shots, Cinespell scrubbing).
//   A budget caps live particles (default 4000, `budget n`, max 65536): extra spawns are dropped and counted, never a slowdown spiral.
// Use (3D, with Lightspell):  const F = ST.FS.create(ST.FS.effects.crypt, { scene: S }); L.use(F.layer());
//        each frame: F.step(dt); L.draw(items, S, t)         (no WebGL2 / tier v1: F.draw2d(ctx, { scene: S, x, y, w, h }) after drawImage)
//     (2D, pixels, y down):    const F = ST.FS.create(ST.FS.effects.kit, { px: 20 }); F.fire("hit", x, y); each frame F.step(dt); F.draw2d(ST.g)
//     by name, from anywhere:  ST.FS.cue("fire spell 0 .6 -.2"), ST.FS.cue("at torch 1 0 2"), ST.FS.cue("stop torch")
// The language (one statement per line or per ";", "# " comments, colours #rgb #rgba #rrggbb #rrggbbaa, numbers plain):
//   fx name [rate n | burst n] [life a b] [size a b] [rise a b] [spread v] [shell] [area r] [grav g] [drag k] [turb k] [wind k]
//           [colors #a>#b>...] [glow k] [blend add|smoke] [light #hex k [r range]] [flash s]
//   at fx x y z | at fx lights [dy] | at fx put mesh      ring n cx cy cz radius fx      fire fx x y z      stop fx
//   budget n      wind x y z      seed n
(function (root) {
"use strict";
const MAXP = 65536, STEP = 1 / 60;
const col = h => { h = String(h).replace("#", ""); if (h.length === 3 || h.length === 4) h = h.split("").map(c => c + c).join("");
  if (!/^[0-9a-fA-F]+$/.test(h) || (h.length !== 6 && h.length !== 8)) return null;
  const c = [0, 2, 4].map(i => Math.pow(parseInt(h.substr(i, 2), 16) / 255, 2.2)); c.push(h.length === 8 ? parseInt(h.substr(6, 2), 16) / 255 : 1); return c; };   // sRGB -> linear + alpha
const isNum = w => w != null && w !== "" && !isNaN(+w);
const DEF = () => ({ rate: 0, burst: 0, life: [1, 1], size: [0.1, 0.1], rise: [0, 0], spread: 0, shell: false, area: 0, grav: 0, drag: 0, turb: 0, wind: 1,
  colors: [[1, 1, 1, 1], [0, 0, 0, 1]], glow: 1, blend: "add", light: null, flash: 0 });
// parse(text, partial): partial = a cue line (fx names are checked by the system, not here)
function parse(text, partial) {
  const F = { fx: {}, at: [], fire: [], stop: [], budget: 4000, wind: [0, 0, 0], seed: 1, errors: [], bytes: (text || "").length };
  String(text || "").split(/\n/).forEach((raw, li) => raw.replace(/(^|\s)#(\s.*)?$/, "").split(";").forEach(st => {   // v1.48: comments go first, so a ";" inside a comment is just text
    
    const t = st.replace(/(^|\s)#(\s.*)?$/, "").trim().split(/\s+/).filter(Boolean); if (!t.length) return;
    const err = m => F.errors.push(`line ${li + 1}: ${m} (${st.trim()})`), num = i => { if (!isNum(t[i])) { err(`"${t[0]}" needs a number at word ${i + 1}`); return 0; } return +t[i]; };
    const pair = (i, R, k) => { R[k] = [num(i), num(i)]; if (isNum(t[i + 1])) { R[k][1] = +t[i + 1]; return i + 1; } return i; };
    switch (t[0]) {
      case "budget": F.budget = Math.max(1, Math.min(MAXP, Math.round(num(1)))); if (+t[1] > MAXP) err(`budget above ${MAXP}`); break;
      case "wind": F.wind = [num(1), num(2), num(3)]; break;
      case "seed": F.seed = (num(1) >>> 0) || 1; break;
      case "fx": { const R = DEF(), name = t[1]; if (!name || isNum(name)) { err('"fx" needs a name'); break; } R.name = name;
        for (let i = 2; i < t.length; i++) { const w = t[i];
          if (w === "rate" || w === "burst" || w === "spread" || w === "area" || w === "grav" || w === "drag" || w === "turb" || w === "wind" || w === "glow" || w === "flash") R[w] = num(++i);
          else if (w === "life" || w === "size" || w === "rise") i = pair(i + 1, R, w);
          else if (w === "shell") R.shell = true;
          else if (w === "blend") { R.blend = t[++i]; if (R.blend !== "add" && R.blend !== "smoke") err(`blend is "add" or "smoke", not "${R.blend}"`); }
          else if (w === "colors") { const cs = String(t[++i] || "").split(">").map(col); if (cs.length < 1 || cs.some(c => !c)) err('"colors" needs #hex>#hex>...'); else R.colors = cs.length > 1 ? cs : [cs[0], cs[0]]; }
          else if (w === "light") { const c = col(t[++i] || ""); if (!c) err('"light" needs a colour'); const L = { c: c || [1, 1, 1, 1], k: num(++i), r: 6 }; if (t[i + 1] === "r") { i += 2; L.r = num(i); } R.light = L; }
          else err(`unknown fx option "${w}"`); }
        if (R.rate < 0 || R.burst < 0 || R.life[0] <= 0) err(`${name}: rate/burst >= 0 and life > 0`);
        if (!partial && F.fx[name]) err(`fx "${name}" defined twice`); F.fx[name] = R; break; }
      case "at": { const f = t[1];
        if (t[2] === "lights") F.at.push({ fx: f, lights: true, dy: isNum(t[3]) ? +t[3] : 0 });
        else if (t[2] === "put") { if (!t[3]) err('"at fx put" needs a mesh name'); F.at.push({ fx: f, put: t[3] }); }
        else F.at.push({ fx: f, p: [num(2), num(3), num(4)] }); break; }
      case "ring": { const n = Math.round(num(1)), cx = num(2), cy = num(3), cz = num(4), R = num(5), f = t[6]; if (!f) { err('ring needs an fx name at word 7'); break; }
        for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2; F.at.push({ fx: f, p: [cx + Math.cos(a) * R, cy, cz + Math.sin(a) * R] }); } break; }
      case "fire": F.fire.push({ fx: t[1], p: [num(2), num(3), num(4)] }); break;
      case "stop": F.stop.push(t[1]); break;
      default: err(`unknown word "${t[0]}"`);
    }
  }));
  if (!partial) for (const a of F.at.concat(F.fire)) if (!F.fx[a.fx]) F.errors.push(`unknown fx "${a.fx}" (define it with "fx ${a.fx} ...")`);
  return F;
}
// ---- the looks-only random numbers (mulberry32): never ST.rand, never Math.random
const rng = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const systems = [];
// create(spec | text, opt): opt.scene = a parsed Lightspell scene ("at fx lights" / "at fx put"), opt.meshes = { name: 12-float data },
//   opt.px = 2D mode: pixels per unit and y points DOWN (so the same recipes rise on screen), opt.seed = extra looks seed
function create(spec, opt = {}) {
  if (typeof spec === "string") spec = parse(spec);
  const cap = Math.min(MAXP, spec.budget), K = opt.px || 1, U = opt.px ? -1 : 1;
  const A = { x: new Float32Array(cap), y: new Float32Array(cap), z: new Float32Array(cap), vx: new Float32Array(cap), vy: new Float32Array(cap), vz: new Float32Array(cap),
              age: new Float32Array(cap), life: new Float32Array(cap), ph: new Float32Array(cap), r: new Uint16Array(cap) };
  const recs = Object.values(spec.fx), idx = {}; recs.forEach((R, i) => { idx[R.name] = i; });
  const F = { spec, cap, n: 0, t: 0, acc: 0, scale: 1, emitters: [], flashes: [], info: { alive: 0, cap, dropped: 0, spawned: 0, ms: 0, emitters: 0, unplaced: [] } };
  let rnd = rng(((spec.seed * 2654435761) ^ (opt.seed || 0)) >>> 0);
  const meshData = name => { if (opt.meshes && opt.meshes[name]) return opt.meshes[name]; const T = root.ST3D;
    try { if (T && T.spell && T.spell.spells && T.spell.spells[name]) return T.spell.gl(name, { fit: 0.9 }); } catch (e) { /* no mesh: emit from the point */ }
    return null; };
  function spawn(ri, x, y, z, src) {
    if (F.n >= cap) { F.info.dropped++; return; }
    const R = recs[ri], i = F.n++; let a = rnd() * 6.2832, u = rnd() * 2 - 1, q = Math.sqrt(1 - u * u);
    if (src && src.mesh) { const m = src.mesh, v = Math.floor(rnd() * (m.length / 12)) * 12, c = Math.cos(src.yaw || 0), s = Math.sin(src.yaw || 0), k = src.s || 1;
      x += (m[v] * c + m[v + 2] * s) * k; y += m[v + 1] * k; z += (-m[v] * s + m[v + 2] * c) * k; }
    if (R.area) { const rr = R.area * K * Math.cbrt(rnd()), b = rnd() * 6.2832, w = rnd() * 2 - 1, p = Math.sqrt(1 - w * w); x += Math.cos(b) * p * rr; y += w * rr * (opt.px ? 1 : 0.3); z += Math.sin(b) * p * rr; }
    const sp = R.spread * K * (R.shell ? 0.8 + 0.2 * rnd() : Math.cbrt(rnd())), up = (R.rise[0] + (R.rise[1] - R.rise[0]) * rnd()) * K;
    A.x[i] = x; A.y[i] = y; A.z[i] = z; A.vx[i] = Math.cos(a) * q * sp; A.vy[i] = u * sp + U * up; A.vz[i] = opt.px ? 0 : Math.sin(a) * q * sp;
    if (opt.px) { A.vx[i] = Math.cos(a) * sp; A.vy[i] = Math.sin(a) * sp + U * up; }   // 2D: a round spread in the screen plane
    A.age[i] = 0; A.life[i] = R.life[0] + (R.life[1] - R.life[0]) * rnd(); A.ph[i] = rnd() * 100; A.r[i] = ri; F.info.spawned++;
  }
  const burst = (ri, x, y, z, src, sc = 1) => { const R = recs[ri]; for (let j = 0, m = Math.round(R.burst * F.scale * sc); j < m; j++) spawn(ri, x, y, z, src);
    if (R.light && R.flash > 0) F.flashes.push({ ri, p: [x, y, z], age: 0 }); };
  // F.fire(name, x, y, z, { scale, mesh, yaw, s }): a burst recipe bursts now; a rate recipe starts an emitter (until stopped)
  //   -> a handle { stop(), move(x, y, z), follow(obj) } (follow: reads obj.x / obj.y / obj.z every step, e.g. a hero or a torch item)
  F.fire = (name, x = 0, y = 0, z = 0, o = {}) => {
    const ri = idx[name]; if (ri == null) { F.info.unknown = name; return null; }
    const R = recs[ri], src = o.mesh ? { mesh: o.mesh, yaw: o.yaw, s: o.s } : null;
    if (R.rate > 0) { const e = { ri, p: [x, y, z], acc: 0, src, scale: o.scale || 1, on: true, follow: null }; F.emitters.push(e);
      return { name, stop: () => { e.on = false; }, move: (a, b, c) => { e.p = [a, b, c]; }, follow: obj => { e.follow = obj; } }; }
    burst(ri, x, y, z, src, o.scale || 1); return { name, stop() {}, move() {}, follow() {} };
  };
  F.stop = name => { for (const e of F.emitters) if (!name || recs[e.ri].name === name) e.on = false; F.emitters = F.emitters.filter(e => e.on); };
  F.names = () => recs.map(R => R.name);
  F.has = name => idx[name] != null;
  // cue("fire spell 0 .6 0; at torch 1 0 2; stop torch"): the by-name door for other tools (Cinespell shot lists, game events)
  F.cue = text => { const c = parse(text, true); const bad = c.errors.slice();
    for (const s of c.stop) F.stop(s);
    for (const a of c.at.concat(c.fire)) { if (!F.has(a.fx)) { bad.push(`unknown fx "${a.fx}"`); continue; } if (c.fire.includes(a)) F.fire(a.fx, ...a.p); else place(a); }
    return bad; };
  function place(a) {                                                   // "at" lines: a point, every scene light, or every put of a mesh
    const ri = idx[a.fx]; if (ri == null) return;
    if (a.p) return F.fire(a.fx, a.p[0], a.p[1], a.p[2], {});
    const S = opt.scene; if (!S) { F.info.unplaced.push(a.fx + (a.lights ? " lights" : " put " + a.put) + " (no scene)"); return; }
    if (a.lights) for (const l of S.lights) F.fire(a.fx, l.p[0], l.p[1] + a.dy, l.p[2], {});
    if (a.put) { const m = meshData(a.put), ps = S.put.filter(p => p.mesh === a.put); if (!ps.length) F.info.unplaced.push(a.fx + " put " + a.put + " (not in the scene)");
      for (const p of ps) F.fire(a.fx, p.x, p.y, p.z, m ? { mesh: m, yaw: p.yaw } : {}); }
  }
  F.reset = () => { F.n = 0; F.t = 0; F.acc = 0; F.emitters = []; F.flashes = []; rnd = rng(((spec.seed * 2654435761) ^ (opt.seed || 0)) >>> 0);
    Object.assign(F.info, { dropped: 0, spawned: 0, unplaced: [] }); for (const a of spec.at) place(a); for (const f of spec.fire) F.fire(f.fx, ...f.p); return F; };
  function tick(h) {
    const W = spec.wind, T = F.t;
    for (const e of F.emitters) { if (!e.on) continue; if (e.follow) e.p = [e.follow.x || 0, e.follow.y || 0, e.follow.z || 0]; const R = recs[e.ri];
      e.acc += R.rate * F.scale * e.scale * h; while (e.acc >= 1) { e.acc--; spawn(e.ri, e.p[0], e.p[1], e.p[2], e.src); } }
    for (let i = 0; i < F.n; i++) {
      if ((A.age[i] += h) >= A.life[i]) { const j = --F.n; for (const k in A) A[k][i] = A[k][j]; i--; continue; }
      const R = recs[A.r[i]], ph = A.ph[i], dr = Math.max(0, 1 - R.drag * h);
      let ax = W[0] * R.wind * K, ay = W[1] * R.wind * K * U - U * R.grav * K, az = W[2] * R.wind * K;
      if (R.turb) { const x = A.x[i] / K, y = A.y[i] / K, z = A.z[i] / K; ax += R.turb * K * Math.sin(y * 2.1 + T * 1.3 + ph); az += R.turb * K * Math.cos(x * 1.7 + T * 1.1 + ph * 1.7);
        ay += R.turb * K * 0.4 * Math.sin(z * 1.9 + T * 0.9 + ph * 0.3); if (opt.px) ax += R.turb * K * Math.cos(y * 1.3 + T * 1.7 + ph); }
      A.vx[i] = (A.vx[i] + ax * h) * dr; A.vy[i] = (A.vy[i] + ay * h) * dr; A.vz[i] = (A.vz[i] + az * h) * dr;
      A.x[i] += A.vx[i] * h; A.y[i] += A.vy[i] * h; A.z[i] += A.vz[i] * h;
    }
    for (const f of F.flashes) f.age += h; F.flashes = F.flashes.filter(f => f.age < recs[f.ri].flash);
    F.t += h;
  }
  // step(dt): fixed 1/60 s ticks (at most 8 a call, so a slow frame never spirals); run(t): tick until time t (same t = same picture)
  F.step = dt => { const t0 = performance.now(); F.acc += Math.min(dt, 8 * STEP); while (F.acc >= STEP - 1e-9) { F.acc -= STEP; tick(STEP); }
    F.info.alive = F.n; F.info.emitters = F.emitters.filter(e => e.on).length; F.info.ms = +(performance.now() - t0).toFixed(2); return F; };
  F.run = t => { while (F.t + STEP / 2 < t) tick(STEP); F.info.alive = F.n; F.info.emitters = F.emitters.length; return F; };
  // lights for Lightspell (and the 2D glow): rate recipes with "light" follow their emitter (flicker = pure function of time),
  //   bursts with "light" + "flash s" flash and fade (a hit flash / spell flash)
  F.lights = () => { const out = [];
    for (const [j, e] of F.emitters.entries()) { const R = recs[e.ri]; if (!e.on || !R.light || R.flash) continue; const L = R.light, fl = 0.8 + 0.12 * Math.sin(F.t * 9 + j * 2.4) + 0.08 * Math.sin(F.t * 23 + j);
      out.push({ p: [e.p[0], e.p[1] + 0.15 * K * U, e.p[2]], c: L.c.slice(0, 3), k: L.k * fl * e.scale, r: L.r * K, fa: 0 }); }
    for (const f of F.flashes) { const R = recs[f.ri], L = R.light, a = 1 - f.age / R.flash; out.push({ p: f.p, c: L.c.slice(0, 3), k: L.k * a * a, r: L.r * K, fa: 0 }); }
    return out; };
  // colour + size of particle i (linear rgb * glow, alpha): fire is additive (alpha 0), smoke blends with its alpha
  const look = (i, o) => { const R = recs[A.r[i]], f = A.age[i] / A.life[i], C = R.colors, m = (C.length - 1) * f, k = Math.min(C.length - 2, Math.floor(m)), w = m - k, a = C[k], b = C[k + 1];
    const al = a[3] + (b[3] - a[3]) * w, g = R.blend === "add" ? R.glow * al : 1;
    o[0] = (a[0] + (b[0] - a[0]) * w) * g; o[1] = (a[1] + (b[1] - a[1]) * w) * g; o[2] = (a[2] + (b[2] - a[2]) * w) * g; o[3] = R.blend === "add" ? 0 : al;
    o[4] = R.size[0] + (R.size[1] - R.size[0]) * f; return o; };
  F.hash = () => { let h = 2166136261; for (let i = 0; i < F.n; i++) for (const v of [A.x[i], A.y[i], A.z[i]]) h = Math.imul(h ^ Math.round(v * 1000), 16777619); return (h >>> 0).toString(16) + ":" + F.n; };
  // ---- the GPU layer for Lightspell (WebGL2): L.use(F.layer())
  const VS = `#version 300 es
layout(location=0) in vec4 aP;layout(location=1) in vec4 aC;uniform mat4 uVP;uniform float uPS,uMax;uniform vec3 uEye;uniform vec4 uFog;out vec4 vC;
void main(){vec4 c=uVP*vec4(aP.xyz,1.);gl_Position=c;gl_PointSize=clamp(aP.w*uPS/max(c.w,.05),1.,uMax);
 float d=length(uEye-aP.xyz),hf=uFog.y>0.?exp(-max(aP.y-uFog.y,0.)*uFog.z):1.,fd=uFog.x*d,k=exp(-fd*fd*hf);vC=aC*k;}`;
  const FS = `#version 300 es
precision highp float;in vec4 vC;uniform float uOut;out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float f=(1.-r)*(1.-r);vec3 c=vC.rgb*f;o=vec4(uOut<1.?sqrt(c*uOut):c,vC.a*f);}`;
  let G = null; const buf = new Float32Array(cap * 8), tmp = [0, 0, 0, 0, 0];
  F.layer = () => ({ name: "firespell", lights: () => F.lights(), draw: c => {
    const gl = c.gl; if (gl.isContextLost()) return;
    if (!G || G.gl !== gl || !gl.isProgram(G.p)) { const sh = (ty, s) => { const o = gl.createShader(ty); gl.shaderSource(o, s); gl.compileShader(o); return o; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { F.info.glError = gl.getProgramInfoLog(p) || "link failed"; return; }
      G = { gl, p, vao: gl.createVertexArray(), b: gl.createBuffer(), max: gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] || 64, U: {} };
      for (const n of ["uVP", "uPS", "uMax", "uEye", "uFog", "uOut"]) G.U[n] = gl.getUniformLocation(p, n);
      gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.b); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16); gl.bindVertexArray(null); }
    if (!F.n) return; const t0 = performance.now();
    for (let i = 0; i < F.n; i++) { look(i, tmp); buf.set([A.x[i], A.y[i], A.z[i], tmp[4], tmp[0], tmp[1], tmp[2], tmp[3]], i * 8); }
    const S = c.S, fog = S && S.fog ? S.fog : { d: 0, h: 0, f: 0 };
    gl.useProgram(G.p); gl.uniformMatrix4fv(G.U.uVP, false, c.vp); gl.uniform1f(G.U.uPS, c.ps); gl.uniform1f(G.U.uMax, G.max); gl.uniform3fv(G.U.uEye, c.eye);
    gl.uniform4f(G.U.uFog, fog.d, fog.h, fog.f, 0); gl.uniform1f(G.U.uOut, c.out == null ? 1 : c.out);
    gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, F.n * 8);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.DEPTH_TEST);
    gl.drawArrays(gl.POINTS, 0, F.n); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null); F.info.drawMs = +(performance.now() - t0).toFixed(2); F.info.drawn = F.n; } });
  // ---- the 2D path: 2D games (px mode, positions in pixels) and the 3D fallback (o.scene / o.vp: projected like the 3D camera)
  //   draw2d(ctx, { scene: S | vp, ps,  x, y, w, h,  pixel: true (squares) / false (soft dots),  lights: true })
  F.draw2d = (g, o = {}) => {
    const t0 = performance.now(), cw = o.w || g.canvas.width, chh = o.h || g.canvas.height, ox = o.x || 0, oy = o.y || 0; let vp = o.vp, ps = o.ps || 1;
    if (!vp && o.scene && root.ST3D && root.ST3D.LS) { const c = root.ST3D.LS.camera(o.scene, cw / chh); vp = c.vp; ps = c.ps; }   // the Lightspell camera (or pass o.vp + o.ps)
    const pr = (x, y, z, sz, out) => { if (!vp) { out[0] = ox + x; out[1] = oy + y; out[2] = sz; return true; }
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (w < 0.05) return false;
      out[0] = ox + ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w * 0.5 + 0.5) * cw; out[1] = oy + (0.5 - (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w * 0.5) * chh; out[2] = sz * ps * chh / 2 / w; return true; };
    const s8 = v => Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2)), q = [0, 0, 0], pix = o.pixel !== false && !vp;
    g.save();
    if (o.lights !== false) { g.globalCompositeOperation = "lighter";
      for (const L of F.lights()) { if (!pr(L.p[0], L.p[1], L.p[2], L.r, q)) continue; const r = Math.max(2, q[2]), gr = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], r), a = Math.min(0.55, 0.06 * L.k);
        gr.addColorStop(0, `rgba(${s8(L.c[0])},${s8(L.c[1])},${s8(L.c[2])},${a})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r); } }
    for (let i = 0; i < F.n; i++) { look(i, tmp); if (!pr(A.x[i], A.y[i], A.z[i], tmp[4] * (vp ? 1 : K), q)) continue;  // 2D (no camera): size uses the same px as rise; 3D fallback already scales in pr(); F.lights() radii are already * K
      const add = tmp[3] === 0, m = Math.max(tmp[0], tmp[1], tmp[2], 1e-6), sc = add && m > 1 ? 1 / m : 1, s = Math.max(1, q[2]);   // 2D has no HDR: keep the hue
      g.globalCompositeOperation = add ? "lighter" : "source-over"; g.fillStyle = `rgb(${s8(tmp[0] * sc)},${s8(tmp[1] * sc)},${s8(tmp[2] * sc)})`;
      if (pix || s < 2.5) { g.globalAlpha = add ? 1 : Math.min(1, tmp[3]); g.fillRect(Math.round(q[0] - s / 2), Math.round(q[1] - s / 2), Math.max(1, Math.round(s)), Math.max(1, Math.round(s))); }
      else { g.globalAlpha = add ? 0.35 : Math.min(1, tmp[3]) * 0.3; g.beginPath(); g.arc(q[0], q[1], s / 2, 0, 6.2832); g.fill();      // soft dot: a faint disc + a solid core
        g.globalAlpha = add ? 1 : Math.min(1, tmp[3]) * 0.5; g.beginPath(); g.arc(q[0], q[1], s / 4, 0, 6.2832); g.fill(); }
    }
    g.globalAlpha = 1;
    g.restore(); F.info.draw2dMs = +(performance.now() - t0).toFixed(2); return F;
  };
  F.reset(); systems.push(F); if (systems.length > 8) systems.shift();
  return F;
}
const EFFECTS = /*@FIRE@*/null || {};
// api.cue(text): send a cue line to every live system that knows the fx name (other tools trigger effects with no handle)
const cue = text => { const out = [], c = parse(text, true), names = c.at.concat(c.fire).map(a => a.fx); for (const F of systems) { if (names.every(n => F.has(n))) out.push(F.cue(text)); } return out.length ? out[0] : [`no system knows: ${text}`]; };
const api = { parse, create, cue, systems, effects: EFFECTS, MAXP, STEP };
if (typeof module !== "undefined" && module.exports) module.exports = api; else { const host = root.ST || (root.ST = {}); host.FS = api;
  for (const h of host.__fsHooks || []) try { h(api); } catch (e) { /* a hook must not stop Firespell */ } }   // v1.49: add-ons loaded first (Soundspell) wrap a late Firespell
})(typeof self !== "undefined" ? self : globalThis);
