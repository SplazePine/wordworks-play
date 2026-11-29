/* Locomotion + procedural body: path following spine, planted feet, analytic 2-bone IK,
   and emission of SDF primitives (tapered capsules + oriented ellipsoids) for the shader. */
(function (root) {
  'use strict';
  const G = root.Genome;
  const MAXP = 192;           // primitives per creature (polished humanoid ~95, mid-morph pairs up to ~170)
  const TEX_PER_PRIM = 5;     // RGBA texels per primitive
  const CHUNK = 8;            // primitives per bounding chunk
  const MAXCH = MAXP / CHUNK;
  const DS = 0.02;            // spine trail sample spacing (world units)
  const TRAIL_N = 320;
  const MAT = { BODY: 0, LEGS: 1, ACCENT: 2, EYE: 3, PUPIL: 4, TOP: 5, BOTTOM: 6, HAIR: 7 };
  const UP = [0, 1, 0];

  // --- tiny vector helpers on [x,y,z] arrays ---
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = a => Math.sqrt(dot(a, a));
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const frac = x => x - Math.floor(x);
  const smooth = t => t * t * (3 - 2 * t);
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

  // --- v3 shared-core math (F1, F3, F5, soft-IK, sdRoundCone) ---
  const bugs = { sinLift: false, oldF3gains: false, noConeGuard: false };
  const stretchWatch = { maxPullOverL: 0, maxPull: 0, at: "" };
  function resetStretchWatch() { stretchWatch.maxPullOverL = 0; stretchWatch.maxPull = 0; stretchWatch.at = ""; }

  function liftCurve(sw, kind) {
    if (bugs.sinLift) return Math.sin(Math.PI * sw);
    // Default octic: C^3-flat at toe-off and touchdown (peak still 1 at mid-swing).
    // Flatter ends cut the one-frame landing residual vs sextic without changing mid-swing height.
    const k = kind || 'octic';
    if (k === 'sin') return Math.sin(Math.PI * sw);
    if (k === 'quartic') return 16 * sw * sw * (1 - sw) * (1 - sw);
    if (k === 'sextic') return 64 * sw * sw * sw * (1 - sw) * (1 - sw) * (1 - sw);
    return 256 * sw * sw * sw * sw * (1 - sw) * (1 - sw) * (1 - sw) * (1 - sw);
  }

  function sdEllSafe(p, r) {
    const k0 = Math.hypot(p[0] / r[0], p[1] / r[1], p[2] / r[2]);
    if (k0 < 1) return (k0 - 1) * Math.min(r[0], r[1], r[2]);
    const k1 = Math.hypot(p[0] / (r[0] * r[0]), p[1] / (r[1] * r[1]), p[2] / (r[2] * r[2]));
    return k0 * (k0 - 1) / Math.max(k1, 1e-6);
  }

  function sdRoundCone(p, a, b, r1, r2, guarded) {
    const ba = sub(b, a);
    const l2 = dot(ba, ba);
    if (l2 < 1e-12) return len(sub(p, a)) - Math.max(r1, r2);
    const rr = r1 - r2;
    const L = Math.sqrt(l2);
    const useGuard = guarded !== false && !bugs.noConeGuard;
    if (useGuard && Math.abs(rr) > 0.99 * L) {
      return r1 >= r2 ? len(sub(p, a)) - r1 : len(sub(p, b)) - r2;
    }
    const a2 = l2 - rr * rr;
    if (!useGuard && a2 <= 0) return Math.sqrt(a2); // undefined Quilez case: NaN (planted-bug observable)
    const il2 = 1 / l2;
    const pa = sub(p, a);
    const y = dot(pa, ba);
    const z = y - l2;
    const xv = sub(mul(pa, l2), mul(ba, y));
    const x2 = dot(xv, xv);
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  }

  function sdRoundBox(p, half, r) {
    const q = [Math.abs(p[0]) - half[0] + r, Math.abs(p[1]) - half[1] + r, Math.abs(p[2]) - half[2] + r];
    const mx = Math.max(q[0], Math.max(q[1], q[2]));
    const qp = [Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)];
    return len(qp) + Math.min(mx, 0) - r;
  }

  function sdTorus(p, R, r) {
    return Math.hypot(Math.hypot(p[0], p[2]) - R, p[1]) - r;
  }

  function softIkDist(dist, L1, L2) {
    const eps = 1e-4;
    const minR = Math.abs(L1 - L2) + eps;
    dist = Math.max(dist, minR);
    const L = L1 + L2;
    const D = 0.999 * L, s = 0.05 * L, Ds = D - s;
    if (dist <= Ds) return { dist, pull: 0, L };
    const dPrime = Ds + s * (1 - Math.exp(-(dist - Ds) / Math.max(s, 1e-12)));
    return { dist: dPrime, pull: dist - dPrime, L };
  }

  /** Analytic two-bone IK with soft outer roll-off and inner reach guard (v3). */
  function ik(hip, foot, L1, L2, pole) {
    let d = sub(foot, hip);
    let dist = len(d);
    if (dist < 1e-6) { d = [0, -1, 0]; dist = 1e-6; }
    const dir = mul(d, 1 / dist);
    const soft = softIkDist(dist, L1, L2);
    dist = soft.dist;
    const end = madd(hip, dir, dist);
    if (soft.pull > 0) {
      const ratio = soft.pull / soft.L;
      if (ratio > stretchWatch.maxPullOverL) {
        stretchWatch.maxPullOverL = ratio;
        stretchWatch.maxPull = soft.pull;
      }
    }
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
    let pp = sub(pole, mul(dir, dot(pole, dir)));
    if (len(pp) < 1e-5) pp = sub(UP, mul(dir, dir[1]));
    pp = norm(pp);
    return { knee: add(madd(hip, dir, a), mul(pp, h)), end, stretchPull: soft.pull, stretchPullOverL: soft.L ? soft.pull / soft.L : 0 };
  }

  /** Polished eye: socket carved into the head, an eyelid shell with a blinking opening, eyeball, iris and pupil.
      n = outward eye direction, lidMat = skin material. Emission order matters: carve first, then add. */
  function polishEye(B, ec, er, n, lidMat, blink, socket, lid, pupil, MATS) {
    let up = sub(UP, mul(n, dot(UP, n)));
    up = len(up) > 1e-4 ? norm(up) : [0, 0, 1];
    const right = cross(up, n);
    if (socket > 0.02) B.cone(madd(ec, n, er * 0.7), er * 1.3 * socket, madd(ec, n, er * 0.7), er * 1.3 * socket, lidMat, 0.3 * er, 1, true);
    if (lid > 0.02) {
      B.cone(ec, er * 1.15, ec, er * 1.15, lidMat, 0.25 * er, 0.9);   // v2: lids a touch darker than the face
      const open = Math.max(0, 1 - blink);
      B.ell(madd(add(ec, mul(up, -0.08 * er)), n, er * 1.05), [er * 1.1, er * (0.03 + 0.66 * open), er * 0.8], right, up, lidMat, 0.08 * er, 0.8, true);
    }
    B.cone(ec, er, ec, er, MATS.EYE, 0.0, 1);
    if (pupil > 0.02) {
      const ic = madd(ec, n, er * 0.66), ir = er * 0.52 * Math.min(pupil, 1.6);
      B.cone(ic, ir, ic, ir, MATS.PUPIL, 0.0, 1);
      const pc = madd(ec, n, er * 0.84);
      B.cone(pc, ir * 0.5, pc, ir * 0.5, MATS.PUPIL, 0.0, 0.08);
    }
  }

  /** Packed primitive list for one creature (layout matches the shader's texelFetch reads). */
  class PrimBuf {
    constructor() {
      this.data = new Float32Array(MAXP * TEX_PER_PRIM * 4);
      this.bnd = new Float32Array(MAXP * 4);
      this.chunks = new Float32Array(MAXCH * 4);
      this.bound = [0, 0, 0, 0];
      this.n = 0;
    }
    reset() { this.n = 0; }
    _put(i, vals) { this.data.set(vals, i * TEX_PER_PRIM * 4); }
    // Tapered capsule. sub = true carves it out (smooth subtraction) from everything emitted before it.
    // texel 3 carries a roll reference (the creature's right axis) so surface detail sticks to the limb.
    cone(a, ra, b, rb, mat, k, shade, carve) {
      if (this.n >= MAXP) return;
      ra = Math.max(ra, 0.002); rb = Math.max(rb, 0.002);
      const i = this.n++, rf = this.ref || [1, 0, 0];
      this._put(i, [a[0], a[1], a[2], ra, b[0], b[1], b[2], rb, carve ? 2 : 0, mat, k, shade, rf[0], rf[1], rf[2], 0, 0, 0, 0, 0]);
      const c = lerp3(a, b, 0.5);
      this.bnd.set([c[0], c[1], c[2], len(sub(b, a)) * 0.5 + Math.max(ra, rb)], i * 4);
    }
    // Ellipsoid with radii r along local axes row0, row1, cross(row0,row1).
    ell(c, r, row0, row1, mat, k, shade, carve) {
      if (this.n >= MAXP) return;
      r = r.map(x => Math.max(x, carve ? 0.00015 : 0.003));
      const i = this.n++;
      this._put(i, [c[0], c[1], c[2], 0, r[0], r[1], r[2], 0, carve ? 3 : 1, mat, k, shade,
        row0[0], row0[1], row0[2], 0, row1[0], row1[1], row1[2], 0]);
      this.bnd.set([c[0], c[1], c[2], Math.max(r[0], r[1], r[2])], i * 4);
    }
    // type 4/6 rounded box (union/subtract): centre, half, radius, axes
    box(c, half, rad, row0, row1, mat, k, shade, carve) {
      if (this.n >= MAXP) return;
      rad = Math.max(rad, 0.0005);
      const i = this.n++;
      this._put(i, [c[0], c[1], c[2], 0, half[0], half[1], half[2], rad, carve ? 6 : 4, mat, k, shade,
        row0[0], row0[1], row0[2], 0, row1[0], row1[1], row1[2], 0]);
      const ext = Math.hypot(half[0], half[1], half[2]) + rad;
      this.bnd.set([c[0], c[1], c[2], ext], i * 4);
    }
    // type 8/10 torus
    torus(c, R, r, row0, row1, mat, k, shade, carve) {
      if (this.n >= MAXP) return;
      const i = this.n++;
      this._put(i, [c[0], c[1], c[2], 0, R, r, 0, 0, carve ? 10 : 8, mat, k, shade,
        row0[0], row0[1], row0[2], 0, row1[0], row1[1], row1[2], 0]);
      this.bnd.set([c[0], c[1], c[2], R + r], i * 4);
    }
    // type 12/14 shell of an ellipsoid: |sdEllSafe| - t
    shellEll(c, r, row0, row1, t, mat, k, shade, carve) {
      if (this.n >= MAXP) return;
      r = r.map(x => Math.max(x, 0.003));
      const i = this.n++;
      this._put(i, [c[0], c[1], c[2], 0, r[0], r[1], r[2], t, carve ? 14 : 12, mat, k, shade,
        row0[0], row0[1], row0[2], 0, row1[0], row1[1], row1[2], 0]);
      this.bnd.set([c[0], c[1], c[2], Math.max(r[0], r[1], r[2]) + t], i * 4);
    }
    /** CPU copy of the shader's SDF
 (smooth union / subtraction over all primitives so far). Used by the
        polish layer to place features exactly on the blended surface (e.g. lips on the face). */
    dist(p) {
      let d = 1e5;
      const D = this.data;
      for (let i = 0; i < this.n; i++) {
        const o = i * TEX_PER_PRIM * 4, ty = D[o + 8], k = D[o + 10];
        let s;
        const typ = ty;
        if (typ < 0.5 || (typ > 1.5 && typ < 2.5)) {
          s = sdRoundCone(p, [D[o], D[o + 1], D[o + 2]], [D[o + 4], D[o + 5], D[o + 6]], D[o + 3], D[o + 7]);
        } else if ((typ > 3.5 && typ < 4.5) || (typ > 5.5 && typ < 6.5)) {
          const q0 = [p[0] - D[o], p[1] - D[o + 1], p[2] - D[o + 2]];
          const r0 = [D[o + 12], D[o + 13], D[o + 14]], r1 = [D[o + 16], D[o + 17], D[o + 18]];
          const r2 = cross(r0, r1);
          const lp = [dot(q0, r0), dot(q0, r1), dot(q0, r2)];
          const half = [D[o + 4], D[o + 5], D[o + 6]];
          const rad = D[o + 7];
          s = sdRoundBox(lp, half, rad);
        } else if ((typ > 7.5 && typ < 8.5) || (typ > 9.5 && typ < 10.5)) {
          const q0 = [p[0] - D[o], p[1] - D[o + 1], p[2] - D[o + 2]];
          const r0 = [D[o + 12], D[o + 13], D[o + 14]], r1 = [D[o + 16], D[o + 17], D[o + 18]];
          const r2 = cross(r0, r1);
          const lp = [dot(q0, r0), dot(q0, r1), dot(q0, r2)];
          s = sdTorus(lp, D[o + 4], D[o + 5]);
        } else if ((typ > 11.5 && typ < 12.5) || (typ > 13.5 && typ < 14.5)) {
          const q0 = [p[0] - D[o], p[1] - D[o + 1], p[2] - D[o + 2]];
          const r0 = [D[o + 12], D[o + 13], D[o + 14]], r1 = [D[o + 16], D[o + 17], D[o + 18]];
          const lq = [dot(q0, r0), dot(q0, r1), dot(q0, cross(r0, r1))], r = [D[o + 4], D[o + 5], D[o + 6]];
          s = Math.abs(sdEllSafe(lq, r)) - D[o + 7];
        } else {
          const q0 = [p[0] - D[o], p[1] - D[o + 1], p[2] - D[o + 2]], r0 = [D[o + 12], D[o + 13], D[o + 14]], r1 = [D[o + 16], D[o + 17], D[o + 18]];
          const lq = [dot(q0, r0), dot(q0, r1), dot(q0, cross(r0, r1))], r = [D[o + 4], D[o + 5], D[o + 6]];
          s = sdEllSafe(lq, r);
        }
        const kk = Math.max(k, 1e-5);
        const carve = (ty === 2 || ty === 3 || ty === 6 || ty === 10 || ty === 14);
        if (carve) { const sd = -s, w = clamp(0.5 + 0.5 * (sd - d) / kk, 0, 1); d = d + (sd - d) * w + kk * w * (1 - w); }
        else { const w = clamp(0.5 + 0.5 * (d - s) / kk, 0, 1); d = d + (s - d) * w - kk * w * (1 - w); }
      }
      return d;
    }
    /** sphere-trace from p along dir until the surface; returns the hit point (or null) */
    trace(p, dir, maxT) {
      let t = 0;
      for (let i = 0; i < 64 && t < maxT; i++) {
        const d = this.dist(madd(p, dir, t));
        if (d < 1e-4) return madd(p, dir, t);
        t += d * 0.9;
      }
      return null;
    }
    finalize() {
      const n = this.n, B = this.bnd;
      const sphereOf = (i0, i1) => {
        let cx = 0, cy = 0, cz = 0;
        for (let i = i0; i < i1; i++) { cx += B[i * 4]; cy += B[i * 4 + 1]; cz += B[i * 4 + 2]; }
        const m = i1 - i0; cx /= m; cy /= m; cz /= m;
        let r = 0;
        for (let i = i0; i < i1; i++) {
          const dx = B[i * 4] - cx, dy = B[i * 4 + 1] - cy, dz = B[i * 4 + 2] - cz;
          r = Math.max(r, Math.sqrt(dx * dx + dy * dy + dz * dz) + B[i * 4 + 3]);
        }
        return [cx, cy, cz, r + 0.01];
      };
      this.chunks.fill(0);
      for (let j = 0; j * CHUNK < n; j++) this.chunks.set(sphereOf(j * CHUNK, Math.min(n, (j + 1) * CHUNK)), j * 4);
      this.bound = n ? sphereOf(0, n) : [0, -100, 0, 0];
      this.bound[3] += 0.03;
    }
  }

  class Creature {
    constructor(pheno, opts) {
      opts = opts || {};
      this.P = pheno;
      this.x = opts.x || 0; this.z = opts.z || 0; this.yaw = opts.yaw || 0;
      this.seed = opts.seed !== undefined ? opts.seed : Math.random() * 100;
      this.behavior = opts.behavior || 'wander';
      this.time = 0; this.phase = 0; this.yawRate = 0; this.wingPhase = 0; this.dist = 0;
      this.buf = new PrimBuf();
      this.feet = [];
      for (let i = 0; i < G.MAX_PAIRS * 2; i++) this.feet.push({ planted: [0, 0, 0], lift: [0, 0, 0], pos: [0, 0, 0], swing: false });
      this.resetTrail();
      this.initFeet();
    }
    fwd() { return [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; }
    resetTrail() {
      const f = this.fwd();
      this.trail = [];
      for (let i = 0; i < TRAIL_N; i++) this.trail.push([this.x - f[0] * DS * i, this.z - f[2] * DS * i]);
      this.lead = 0;
    }
    teleport(x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw; this.resetTrail(); this.initFeet(); }

    /** Ground point on the spine trail, s units behind the body front (negative = ahead along heading). */
    sample(s) {
      if (s <= 0) { const f = this.fwd(); return [this.x - f[0] * s, this.z - f[2] * s]; }
      const T = this.trail;
      if (s <= this.lead && this.lead > 1e-6) {
        const t = s / this.lead;
        return [lerp(this.x, T[0][0], t), lerp(this.z, T[0][1], t)];
      }
      const k = (s - this.lead) / DS, i = Math.floor(k), fr = k - i;
      if (i >= T.length - 1) {
        const a = T[T.length - 2], b = T[T.length - 1];
        const ext = s - (this.lead + (T.length - 1) * DS);
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        return [b[0] + dx / l * ext, b[1] + dz / l * ext];
      }
      return [lerp(T[i][0], T[i + 1][0], fr), lerp(T[i][1], T[i + 1][1], fr)];
    }
    /** Position + forward/right axes of the spine at arc s. */
    frame(s) {
      const p = this.sample(s), a = this.sample(s - 0.04), b = this.sample(s + 0.04);
      let fx = a[0] - b[0], fz = a[1] - b[1];
      const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
      return { p, f: [fx, 0, fz], r: [fz, 0, -fx] };
    }
    footR(i) { return Math.max(this.P.legThick * 0.5 * this.P.pairP[i], 0.004); }
    restFoot(i, side, fr) {
      const P = this.P;
      const rh = P.pairRh[i], fan = P.pairFan[i];
      const out = P.pairLat[i] + rh * Math.cos(fan);
      const fw = rh * Math.sin(fan);
      return [fr.p[0] + fr.r[0] * side * out + fr.f[0] * fw, this.footR(i), fr.p[1] + fr.r[2] * side * out + fr.f[2] * fw];
    }
    legU(i, side) { return frac(this.phase + this.P.pairPhi[i] + (side > 0 ? this.P.sidePhase : 0)); }
    initFeet() {
      const P = this.P;
      for (let i = 0; i < G.MAX_PAIRS; i++) {
        const fr = this.frame(P.pairS[i]);
        for (const side of [-1, 1]) {
          const ft = this.feet[i * 2 + (side > 0 ? 1 : 0)];
          const u = this.legU(i, side);
          const rest = this.restFoot(i, side, fr);
          const off = u < P.duty ? P.stride * (P.duty / 2 - u) : P.stride * P.duty / 2;
          ft.planted = madd(rest, fr.f, off);
          ft.pos = ft.planted.slice();
          ft.swing = false;
        }
      }
      if (this.initHum) this.initHum();
    }

    steer(dt, world) {
      const P = this.P;
      const speed = P.speed * world.speedMul;
      const turnR = P.turnR;
      const maxRate = speed / turnR;
      const t = this.time, sd = this.seed;
      let desired = (Math.sin(t * 0.31 + sd * 7.1) * 0.65 + Math.sin(t * 0.83 + sd * 3.3) * 0.35) * maxRate;
      const r = Math.hypot(this.x, this.z);
      if (this.behavior === 'loop') {
        const R = world.loopRadius;
        const rr = Math.hypot(this.x, this.z);
        const theta = Math.atan2(this.x, this.z);
        // Tangent for +theta travel. fwd=(sin yaw, 0, cos yaw); +theta tangent=(cos theta, 0, -sin theta)
        // => yawTan = atan2(cos theta, -sin theta). Positive yaw is clockwise from +Y, matching +theta.
        const yawTan = Math.atan2(Math.cos(theta), -Math.sin(theta));
        const ePsi = wrapAngle(yawTan - this.yaw);
        let kPsi = 2.5, kR = 0.8;
        if (bugs.oldF3gains) { kPsi = 2; kR = 3; }
        // Gain-schedule when there is little yaw-rate headroom (Centipede / Isopod at tight R).
        // Scale by headroom/0.3 (floor 0.4) so low-headroom species keep useful PD, not ~13%.
        const headroom = 1 - (turnR / Math.max(R, 1e-6));
        if (!bugs.oldF3gains && headroom < 0.3) {
          const hs = Math.max(headroom / 0.3, 0.4);
          kPsi *= hs; kR *= hs;
        }
        // Feed-forward v/R plus PD on heading and radius. (r-R)>0 (outside) adds positive yaw (= toward centre on this loop).
        desired = clamp(speed / R + speed * (kPsi * ePsi + kR * (rr - R)), -maxRate, maxRate);
      } else if (r > world.radius * 0.6) {
        const err = wrapAngle(Math.atan2(-this.x, -this.z) - this.yaw);
        const w = smooth(clamp((r - world.radius * 0.6) / (world.radius * 0.4), 0, 1));
        desired = lerp(desired, clamp(err * 2, -1, 1) * maxRate, w);
      }
      for (const o of world.creatures) {          // simple separation from other creatures
        if (o === this) continue;
        const dx = o.x - this.x, dz = o.z - this.z, d = Math.hypot(dx, dz);
        const minD = (P.bodyLength + o.P.bodyLength) * 0.6 + 0.6;
        if (d < minD && d > 1e-4) {
          const err = wrapAngle(Math.atan2(-dx, -dz) - this.yaw);
          desired = lerp(desired, clamp(err * 2, -1, 1) * maxRate, (1 - d / minD) * 0.8);
        }
      }
      // Wander / separation keep the js-v2 lag pole p=2.5. On loop only, tighten to p=8
      // (still a first-order lag, not a bypass) so tracking can clear the 0.35 cm bar
      // and Routh-Hurwitz headroom at v=7 m/s improves. Planted old-gain runs keep p=2.5.
      const lagP = (this.behavior === 'loop' && !bugs.oldF3gains) ? 8 : 2.5;
      this.yawRate += (desired - this.yawRate) * Math.min(1, dt * lagP);
      this.yaw += this.yawRate * dt;
      return speed;
    }

    step(dt, world) {
      const P = this.P;
      this.time += dt;
      this.wingPhase += P.wingRate * dt * Math.PI * 2;
      const speed = this.steer(dt, world);
      const d = speed * dt;
      // Exact unicycle arc (or straight step if yawRate~0). The js-v2 rotate-then-chord
      // Euler step slowly spirals inward on a loop and was the leftover F3 bias.
      const w = this.yawRate, yaw1 = this.yaw, yaw0 = yaw1 - w * dt;
      if (Math.abs(w * dt) < 1e-8) {
        this.x += Math.sin(yaw0) * d;
        this.z += Math.cos(yaw0) * d;
      } else {
        const Ri = speed / w;
        this.x += Ri * (Math.cos(yaw0) - Math.cos(yaw1));
        this.z += Ri * (Math.sin(yaw1) - Math.sin(yaw0));
      }
      this.dist += d;
      // grow the spine trail
      let T = this.trail;
      this.lead = Math.hypot(this.x - T[0][0], this.z - T[0][1]);
      while (this.lead >= DS) {
        const k = DS / this.lead;
        T.unshift([T[0][0] + (this.x - T[0][0]) * k, T[0][1] + (this.z - T[0][1]) * k]);
        T.pop();
        this.lead = Math.hypot(this.x - T[0][0], this.z - T[0][1]);
      }
      // gait clock advances with distance travelled, so feet never slide at any speed
      this.phase += d / P.stride;
      const duty = P.duty;
      for (let i = 0; i < G.MAX_PAIRS; i++) {
        const fr = this.frame(P.pairS[i]);
        for (const side of [-1, 1]) {
          const ft = this.feet[i * 2 + (side > 0 ? 1 : 0)];
          const u = this.legU(i, side);
          const rest = this.restFoot(i, side, fr);
          if (u < duty) {                       // stance: foot locked to the ground
            if (ft.swing) { ft.swing = false; ft.planted = madd(rest, fr.f, duty * P.stride * 0.5); }
            ft.pos = ft.planted.slice();
          } else {                              // swing: arc toward a predicted landing spot
            if (!ft.swing) { ft.swing = true; ft.lift = ft.planted.slice(); }
            const sw = (u - duty) / (1 - duty);
            const tgt = madd(rest, fr.f, (1 - sw) * (1 - duty) * P.stride + duty * P.stride * 0.5);
            const e = smooth(sw);
            ft.pos = [lerp(ft.lift[0], tgt[0], e), this.footR(i) + P.stepH * liftCurve(sw, P.swingCurve), lerp(ft.lift[2], tgt[2], e)];
          }
        }
      }
      if (this.stepHum) this.stepHum(dt, d);
    }

    /** Build this frame's SDF primitive list: humanoid part (if any) + creature part, each fading with the blend. */
    emit() {
      const P = this.P, RB = this.buf;
      RB.reset();
      RB.ref = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
      const hum = P.hum, cre = 1 - hum;
      if (hum > 0.02 && this.emitHum) this.emitHum(RB, hum);
      if (cre > 0.04) {
        const B = {
          cone: (a, ra, b, rb, m, k, s, cv) => RB.cone(a, ra * cre, b, rb * cre, m, k, s, cv),
          ell: (c, r, r0, r1, m, k, s, cv) => RB.ell(c, [r[0] * cre, r[1] * cre, r[2] * cre], r0, r1, m, k, s, cv)
        };
        this.emitCre(B);
      }
      RB.finalize();
      return RB;
    }

    emitCre(B) {
      const P = this.P;
      const bobY = P.bob * P.stepH * 0.12 * Math.sin(this.phase * Math.PI * 4);
      const t = this.time;
      const nSegs = P.segP.reduce((a, b) => a + b, 0);
      // body segments: ellipsoids placed along the trail, oriented to the local spine direction
      let lastSeg = 0;
      for (let i = 0; i < G.MAX_SEG; i++) {
        const pr = P.segP[i];
        if (pr < 0.02) continue;
        lastSeg = i;
        const fr = this.frame(P.segS[i]);
        const wave = Math.sin(this.phase * Math.PI * 2 - i * 0.6) * 0.006 * P.bob;
        const c = [fr.p[0], P.bodyY + bobY + wave, fr.p[1]];
        const shade = (i % 2) ? 1 - P.stripe : 1;
        B.ell(c, [P.segW[i] * pr, P.segH[i] * pr, P.segL[i] * pr], fr.r, UP, MAT.BODY, Math.min(0.07, 0.02 + P.segH[i] * 0.35), shade);
      }
      // head (+ optional neck), with a gentle look-around
      const fr0 = this.frame(0);
      const front = [fr0.p[0], P.bodyY + bobY, fr0.p[1]];
      const hs = P.headSize;
      const look = Math.sin(t * 0.6 + this.seed) * 0.22;
      const cl = Math.cos(look), sl = Math.sin(look);
      const hf = [fr0.f[0] * cl + fr0.r[0] * sl, 0, fr0.f[2] * cl + fr0.r[2] * sl];
      const hr = [hf[2], 0, -hf[0]];
      const nod = Math.sin(t * 1.3 + this.seed * 2) * 0.012;
      const hc = add(madd(front, fr0.f, P.neck * Math.cos(P.raise) + hs * P.headLen * 0.55),
        [0, P.neck * Math.sin(P.raise) + nod + hs * 0.15 * (1 - Math.min(1, P.neck * 4)), 0]);
      const hrad = [hs, hs * 0.85, hs * P.headLen];
      if (P.neck > 0.01) {
        const fs0 = this.frame(P.segS[0]);
        const base = [fs0.p[0], P.bodyY + bobY + P.segH[0] * 0.25, fs0.p[1]];
        B.cone(base, hs * P.neckThick * 1.25, hc, hs * P.neckThick, MAT.BODY, 0.06, 1);
      }
      B.ell(hc, hrad, hr, UP, MAT.BODY, 0.05, 1);
      const L = v => [hc[0] + hr[0] * v[0] + hf[0] * v[2], hc[1] + v[1], hc[2] + hr[2] * v[0] + hf[2] * v[2]];
      const Ldir = v => [hr[0] * v[0] + hf[0] * v[2], v[1], hr[2] * v[0] + hf[2] * v[2]];
      const surf = dl => {           // point on the head ellipsoid surface in local direction dl
        const q = [dl[0] / hrad[0], dl[1] / hrad[1], dl[2] / hrad[2]];
        const k = 1 / (Math.sqrt(dot(q, q)) || 1);
        return [dl[0] * k, dl[1] * k, dl[2] * k];
      };
      // eyes (arranged in pairs, later pairs higher and further back)
      for (let e = 0; e < G.MAX_EYES; e++) {
        const pr = clamp(P.eyeN - e, 0, 1);
        if (pr < 0.02 || P.eyeSize < 0.003) continue;
        const k = Math.floor(e / 2), side = (e % 2) ? 1 : -1;
        const dl = [side * (0.5 - 0.1 * k), 0.35 + 0.25 * k, 0.8 - 0.18 * k];
        const sp = surf(dl);
        const er = P.eyeSize * pr * (k === 0 ? 1 : 0.75);
        const ec = L(mul(sp, 0.96));
        const n = norm(Ldir([sp[0] / (hrad[0] * hrad[0]), sp[1] / (hrad[1] * hrad[1]), sp[2] / (hrad[2] * hrad[2])]));
        if (root.Sim.polish > 0 && P.vert * P.fLid > 0.3 && k === 0) {
          polishEye(B, ec, er, n, MAT.BODY, this.blink(), P.fSocket, P.fLid, P.pupil, MAT);
          continue;
        }
        B.cone(ec, er, ec, er, MAT.EYE, 0.012, 1);
        if (P.pupil > 0.02) {
          const pc = madd(ec, n, er * 0.62);
          B.cone(pc, er * 0.5 * P.pupil, pc, er * 0.5 * P.pupil, MAT.PUPIL, 0, 1);
        }
      }
      // polish: vertebrate mouth line (smooth-subtracted slit with a lip ridge) and nostrils
      if (root.Sim.polish > 0 && P.vert > 0.3) {
        const v = P.vert;
        const mz = 0.62, my = -0.32;
        for (const side of [-1, 1]) {
          const a0 = L([side * 0.62 * hrad[0], my * hrad[1] + 0.05 * hs * P.fSmile, 0.05 * hrad[2]]);
          const a1 = L(mul(surf([side * 0.12, my, 1]), 0.99));
          B.cone(a0, 0.035 * hs * v, a1, 0.03 * hs * v, MAT.BODY, 0.004 * hs, 0.35, true);
          B.cone(madd(a0, UP, 0.045 * hs), 0.03 * hs * v, madd(a1, UP, 0.04 * hs), 0.028 * hs * v, MAT.BODY, 0.02 * hs, 0.92);
          if (P.fNostril > 0.05) {
            const nc = L(mul(surf([side * 0.16, 0.12, 1]), 1.0));
            B.cone(nc, 0.07 * hs * P.fNostril * v, nc, 0.07 * hs * P.fNostril * v, MAT.BODY, 0.01 * hs, 0.4, true);
          }
        }
      }
      // antennae: two-segment feelers that sway
      if (P.antLen > 0.01) {
        for (const side of [-1, 1]) {
          const base = L(mul(surf([side * 0.35, 0.65, 0.65]), 0.95));
          const sway = Math.sin(t * 2.3 + side * 1.7 + this.seed) * 0.25;
          const mid = madd(base, norm(Ldir([side * 0.35, 0.75, 0.5 + sway * 0.3])), P.antLen * 0.5);
          const tip = madd(mid, norm(Ldir([side * (0.3 + sway * 0.3), 0.3 - P.antCurl, 0.9])), P.antLen * 0.5);
          B.cone(base, P.antThick, mid, P.antThick * 0.8, MAT.LEGS, 0.02, 1);
          B.cone(mid, P.antThick * 0.8, tip, P.antThick * 0.55, MAT.LEGS, 0.01, 1);
        }
      }
      // horns / mandibles
      if (P.hornLen > 0.01) {
        for (const side of [-1, 1]) {
          const base = L(mul(surf([side * P.hornSpread * 0.8, 0.55, 0.45]), 0.92));
          const mid = madd(base, norm(Ldir([side * 0.55, 0.8, 0.25])), P.hornLen * 0.5);
          const tip = madd(mid, norm(Ldir([side * 0.25, 0.6 - P.hornCurve, 0.3 + P.hornCurve])), P.hornLen * 0.5);
          B.cone(base, P.hornThick, mid, P.hornThick * 0.7, MAT.ACCENT, 0.02, 1);
          B.cone(mid, P.hornThick * 0.7, tip, P.hornThick * 0.25, MAT.ACCENT, 0.0, 1);   // v2: hard joint (no bamboo ring)
        }
      }
      // tail: a chain that follows the same trail as the body, curling and swaying
      if (P.tailLen > 0.01) {
        const n = Math.max(1, Math.round(P.tailN));
        const start = P.segS[lastSeg] + P.segL[lastSeg] * 0.5;
        const y0 = P.bodyY + bobY;
        let prev = null, prevR = 0;
        for (let j = 0; j <= n; j++) {
          const u = j / n;
          const fr = this.frame(start + P.tailLen * u);
          const sway = Math.sin(t * 2.2 - j * 0.8 + this.seed) * P.tailSway * 0.06 * u * Math.min(1, P.tailLen * 2);
          const p = [fr.p[0] + fr.r[0] * sway, y0 + P.tailCurl * P.tailLen * u * u - P.segH[lastSeg] * 0.15 * (1 - u), fr.p[1] + fr.r[2] * sway];
          const r = P.tailThick * (1 - 0.72 * u);
          if (prev) B.cone(prev, prevR, p, r, j === n ? MAT.ACCENT : MAT.BODY, j === 1 ? 0.05 : 0.025, (j % 2) ? 1 : 1 - P.stripe * 0.5);
          prev = p; prevR = r;
        }
      }
      // wings: a fan of three tapered "vanes" (exact capsule SDFs) that flap about the spine axis.
      // (A single paper-thin ellipsoid looks nicer on paper but its approximate SDF causes shadow banding.)
      if (P.wingSpan > 0.01) {
        const fr = this.frame(P.bodyLength * P.wingAttach);
        const segH = P.segH[0];
        const vr = Math.max(0.008, Math.min(0.03, P.wingChord * 0.22));
        for (const side of [-1, 1]) {
          const ang = P.wingAngle + P.wingFlap * Math.sin(this.wingPhase);
          const o = norm([fr.r[0] * side * Math.cos(ang), Math.sin(ang), fr.r[2] * side * Math.cos(ang)]);
          const root0 = [fr.p[0] + fr.r[0] * side * P.segW[0] * 0.45, P.bodyY + bobY + segH * 0.45, fr.p[1] + fr.r[2] * side * P.segW[0] * 0.45];
          for (let v = 0; v < 3; v++) {
            const sweep = (v - 0.4) * 0.75 * Math.min(1, P.wingChord / Math.max(P.wingSpan, 0.01) * 3);
            const dirv = norm(madd(o, fr.f, -sweep));
            const lenv = P.wingSpan * (1 - 0.18 * v);
            B.cone(root0, vr * 1.3, madd(root0, dirv, lenv), vr * (0.9 - 0.2 * v), MAT.ACCENT, v === 0 ? 0.03 : 0.045, 1 - 0.08 * v);
          }
        }
      }
      // legs: hips ride the spine; feet come from the gait; knees come from IK
      for (const side of [-1, 1]) {
        for (let i = 0; i < G.MAX_PAIRS; i++) {
          const pr = P.pairP[i];
          if (pr < 0.02) continue;
          const fr = this.frame(P.pairS[i]);
          const hip = [fr.p[0] + fr.r[0] * side * P.pairLat[i], P.pairHipY[i] + bobY, fr.p[1] + fr.r[2] * side * P.pairLat[i]];
          const foot = this.feet[i * 2 + (side > 0 ? 1 : 0)].pos;
          const footV = lerp3(hip, foot, pr);
          const pl = P.pairPole[i];
          const pole = [fr.f[0] * pl[0] + fr.r[0] * side * pl[2], pl[1], fr.f[2] * pl[0] + fr.r[2] * side * pl[2]];
          const { knee, end } = ik(hip, footV, P.pairL1[i] * pr, P.pairL2[i] * pr, pole);
          const th = P.legThick * pr;
          if (root.Sim.polish > 0 && P.vert > 0.3 && P.sBulge > 0.02) {   // sculpt: muscular haunch where the leg meets the body
            const hc2 = lerp3(hip, knee, 0.3), bu = P.sBulge * P.vert;
            B.ell(hc2, [th * 1.9 * bu, th * 2.3 * bu, th * 2.0 * bu], fr.r, UP, MAT.BODY, 0.05, 1);
          }
          B.cone(hip, th, knee, th * 0.8, MAT.LEGS, 0.035, 1);
          B.cone(knee, th * 0.8, end, th * 0.5, MAT.LEGS, 0.015, 1);
        }
      }
    }

    /** 0 = open, 1 = closed. Periodic quick blinks plus the genome's held blink; an override is used by captures. */
    blink() {
      const P = this.P, o = root.Sim.exprOverride;
      if (o && typeof o.blink === 'number') return o.blink;
      const r = P.fBlinkRate || 0;
      let b = 0;
      if (r > 0.001) { const ph = frac(this.time * r + this.seed * 0.37), dur = 0.16 * r; if (ph < dur) b = Math.sin(Math.PI * ph / dur); }
      return Math.max(b, P.fBlink || 0);
    }

    center() {
      const fr = this.frame(this.P.centerS);
      return [fr.p[0], this.P.centerY, fr.p[1]];
    }
    /** Max foot slip of planted feet between two calls (for verification). */
    plantedSnapshot() { return this.feet.map(f => f.swing ? null : f.pos.slice()); }
  }

  class World {
    constructor() { this.creatures = []; this.speedMul = 1; this.radius = 3.2; this.loopRadius = 2.0; }
    step(dt) { for (const c of this.creatures) c.step(dt, this); }
  }

  root.Sim = { Creature, World, PrimBuf, ik, polishEye, polish: 0, exprOverride: null, MAXP, MAXCH, CHUNK, TEX_PER_PRIM, MAT,
    VERSION: 'v3-stage2', bugs, stretchWatch, resetStretchWatch, liftCurve, sdEllSafe, sdRoundCone, sdRoundBox, sdTorus, softIkDist,
    V: { add, sub, mul, madd, dot, len, norm, cross, lerp, lerp3, clamp, frac, smooth, wrapAngle } };
})(typeof window !== 'undefined' ? window : globalThis);
