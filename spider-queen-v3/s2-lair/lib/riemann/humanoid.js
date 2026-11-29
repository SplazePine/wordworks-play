/* Humanoid body plan: upright biped with planted feet (heel/toe roll), pelvis that is solved from the feet,
   counter-swinging arms with 2-bone IK, torso twist, hip sway, idle breathing, a simple face, and hands.
   Extends Sim.Creature; everything is still emitted as SDF primitives for the one generic shader. */
(function (root) {
  'use strict';
  const S = root.Sim, V = S.V, M = S.MAT, ik = S.ik;
  const { add, mul, madd, norm, cross, lerp, lerp3, clamp, frac, smooth, dot } = V;
  const TAU = Math.PI * 2, UP = [0, 1, 0];
  const C = S.Creature.prototype;
  const axes = yaw => ({ f: [Math.sin(yaw), 0, Math.cos(yaw)], r: [Math.cos(yaw), 0, -Math.sin(yaw)] });
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
  const upLean = (ax, lean) => [ax.f[0] * Math.sin(lean), Math.cos(lean), ax.f[2] * Math.sin(lean)];

  /** Where a foot rests when the body is standing still (under the hip). */
  C.hNeutral = function (side) {
    const P = this.P, ax = axes(this.yaw);
    return [this.x + ax.r[0] * side * P.hHipHalf, P.hAnkle, this.z + ax.r[2] * side * P.hHipHalf];
  };
  C.initHum = function () {
    this.hphase = 0.62; this.hidle = true; this.hmove = 0; this.hfeet = [];
    for (const side of [-1, 1]) {
      const n = this.hNeutral(side);
      this.hfeet.push({ planted: n.slice(), pos: n.slice(), lift: n.slice(), swing: false, yaw: this.yaw, lyaw: this.yaw, pitch: 0, step: null });
    }
  };
  /** Ankle position when the foot is planted flat but its heel is rolling up around the ball of the foot. */
  function ankleFromPlanted(P, planted, yaw, th) {
    if (th <= 1e-4) return planted.slice();
    const fd = [Math.sin(yaw), 0, Math.cos(yaw)], bf = P.hToe, a = P.hAnkle - 0.8 * P.hFootR;   // pivot = toe tip
    const px = planted[0] + fd[0] * bf, pz = planted[2] + fd[2] * bf;
    const c = Math.cos(th), s = Math.sin(th);
    const x = -bf * c + a * s, y = bf * s + a * c;
    return [px + fd[0] * x, 0.8 * P.hFootR + y, pz + fd[2] * x];
  }
  /** Lowest ankle height at which no part of the foot (heel, ball, toe) goes below the floor, for a given foot pitch. */
  function minAnkleY(P, th) {
    const c = Math.cos(th), s = Math.sin(th), fr = P.hFootR, hr = fr * 1.05, ah = P.hAnkle;
    const oh = P.hHeel * s - (ah - hr) * c - hr, ob = -P.hBall * s - (ah - fr) * c - fr, ot = -P.hToe * s - (ah - 0.8 * fr) * c - 0.8 * fr;
    return -Math.min(oh, ob, ot);
  }

  C.stepHum = function (dt, d) {
    const P = this.P;
    if (P.hum < 0.02) { this.initHum(); return; }      // hidden: keep the feet parked under the body
    const moving = d / Math.max(dt, 1e-6) > 0.03;
    this.hmove += ((moving ? 1 : 0) - this.hmove) * Math.min(1, dt * 5);
    if (moving) {
      if (this.hidle) {                                  // starting to walk: restart the gait from standing
        this.hidle = false; this.hphase = 0.62;
        for (const ft of this.hfeet) { ft.step = null; ft.swing = false; ft.planted = [ft.pos[0], P.hAnkle, ft.pos[2]]; ft.yaw = this.yaw; ft.pitch = 0; }
      }
      this.hphase += d / P.hStride;                      // gait clock advances with distance => no foot sliding
    } else this.hidle = true;
    const duty = P.hDuty, ax = axes(this.yaw);
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1, ft = this.hfeet[k];
      if (moving) {
        const u = frac(this.hphase + (side > 0 ? P.sidePhase : 0)), rest = this.hNeutral(side);
        if (u < duty) {                                  // stance: foot locked to a world point, heel rolls up late
          if (ft.swing) { ft.swing = false; ft.planted = madd(rest, ax.f, P.hStride * (duty * 0.5 - u)); ft.planted[1] = P.hAnkle; ft.yaw = this.yaw; }   // SE upgrade U2h: honor the phase overshoot u (touchdown snap)
          ft.pitch = smooth(clamp((u - duty * 0.7) / (duty * 0.3), 0, 1)) * 0.6;
          ft.pos = ankleFromPlanted(P, ft.planted, ft.yaw, ft.pitch);
        } else {                                         // swing: arc to a predicted landing spot, heel-strike angle on arrival
          if (!ft.swing) { ft.swing = true; ft.lift = ft.pos.slice(); ft.lyaw = ft.yaw; }
          const sw = (u - duty) / (1 - duty), e = smooth(sw);
          const tgt = madd(rest, ax.f, (1 - sw) * (1 - duty) * P.hStride + duty * P.hStride * 0.5);
          ft.pos = [lerp(ft.lift[0], tgt[0], e), lerp(ft.lift[1], P.hAnkle, e) + P.hStepH * Math.sin(Math.PI * sw), lerp(ft.lift[2], tgt[2], e)];
          ft.yaw = ft.lyaw + wrap(this.yaw - ft.lyaw) * e;
          ft.pitch = 0.6 * (1 - smooth(clamp(sw / 0.5, 0, 1))) - 0.3 * Math.sin(Math.PI * clamp((sw - 0.55) / 0.45, 0, 1));
          ft.pos[1] = Math.max(ft.pos[1], minAnkleY(P, ft.pitch));
        }
      } else {                                           // standing: step feet back under the hips, one at a time
        const tgt = this.hNeutral(side), other = this.hfeet[1 - k];
        if (ft.swing) { ft.swing = false; ft.step = { t: 0, from: ft.pos.slice(), fromYaw: ft.yaw }; }
        if (!ft.step) {
          const dd = Math.hypot(ft.planted[0] - tgt[0], ft.planted[2] - tgt[2]);
          if (dd > 0.02 * P.hH && !other.step) ft.step = { t: 0, from: ft.pos.slice(), fromYaw: ft.yaw };
        }
        if (ft.step) {
          ft.step.t += dt / 0.35;
          const t = Math.min(1, ft.step.t), e = smooth(t), f = ft.step.from;
          ft.pos = [lerp(f[0], tgt[0], e), lerp(f[1], P.hAnkle, e) + 0.05 * P.hH * Math.sin(Math.PI * t), lerp(f[2], tgt[2], e)];
          ft.yaw = ft.step.fromYaw + wrap(this.yaw - ft.step.fromYaw) * e;
          ft.pitch *= 1 - e;
          ft.pos[1] = Math.max(ft.pos[1], minAnkleY(P, ft.pitch));
          if (t >= 1) { ft.planted = [tgt[0], P.hAnkle, tgt[2]]; ft.pos = ft.planted.slice(); ft.step = null; ft.yaw = this.yaw; ft.pitch = 0; }
        } else { ft.pos = ft.planted.slice(); ft.pitch = 0; }
      }
    }
  };

  C.emitHum = function (B0, hum) {
    const P = this.P, t = this.time, DR = this.drider, mv = DR ? 0 : this.hmove, H = P.hH, duty = P.hDuty;
    const B = {
      buf: B0,
      cone: (a, ra, b, rb, m, k, s, cv) => B0.cone(a, ra * hum, b, rb * hum, m, k, s, cv),
      ell: (c, r, r0, r1, m, k, s, cv) => B0.ell(c, [r[0] * hum, r[1] * hum, r[2] * hum], r0, r1, m, k, s, cv)
    };
    const POL = S.polish > 0;
    // ellipsoid aligned to an axis (radius ra along it, rp across it), for muscle bulges
    const axEll = (c, axis, ra, rp, m, k) => {
      const e = norm(axis);
      let u = cross(e, Math.abs(e[1]) < 0.9 ? UP : [1, 0, 0]); u = norm(u);
      B.ell(c, [rp, rp, ra], u, cross(e, u), m, k, 1);
    };
    const bu = POL ? P.sBulge * (0.35 + 0.9 * P.hBuild) : 0;
    // --- gait phases drive twist, sway and arm swing ---
    const u = [frac(this.hphase), frac(this.hphase + P.sidePhase)];          // index 0 = side -1, 1 = side +1
    const sn = [Math.sin(TAU * (u[0] - duty / 2)), Math.sin(TAU * (u[1] - duty / 2))];
    const aP = P.hTwist * sn[1] * mv, aC = -1.3 * aP;                         // pelvis and chest twist in opposite directions
    const sway = P.hSway * Math.cos(TAU * (u[1] - duty / 2)) * mv + (1 - mv) * 0.004 * H * Math.sin(t * 0.7);
    const axB = axes(this.yaw), axP = axes(this.yaw + aP), axC = axes(this.yaw + aC), axM = axes(this.yaw + 0.5 * (aP + aC));
    let Cx = this.x + axB.r[0] * sway, Cz = this.z + axB.r[2] * sway;
    if (DR) { Cx = DR.anchor[0]; Cz = DR.anchor[2]; }   // SQ drider: the torso is bolted to the spider's cephalothorax
    // --- pelvis height is solved so both legs can always reach their feet ---
    const hh = P.hHipHalf, Rmax = 0.985 * (P.hL1 + P.hL2);
    const hips = [-1, 1].map(s => [Cx + axP.r[0] * s * hh, Cz + axP.r[2] * s * hh]);
    let py = P.hBaseY;
    for (let k = 0; k < 2; k++) {
      const ft = this.hfeet[k], dx = ft.pos[0] - hips[k][0], dz = ft.pos[2] - hips[k][1];
      py = smin(py, ft.pos[1] + Math.sqrt(Math.max(Rmax * Rmax - dx * dx - dz * dz, 0)), 0.02 * H);
    }
    if (DR) py = DR.anchor[1];
    const breath = 0.5 + 0.5 * Math.sin(t * 1.9), bm = 1 + 0.03 * breath * (1 - 0.6 * mv);
    const lean = DR ? 0.42 + 0.02 * breath : P.hLeanIdle + P.hLeanMove * mv + 0.012 * breath;   // SQ drider: aggressive forward lean
    const upL = upLean(axB, lean), Tl = P.hTorso, base = [Cx, py, Cz];
    const pt = h => madd(base, upL, h);
    // --- legs: thigh + shin via IK, foot = heel + ball/toe capsules with roll ---
    for (let k = 0; k < (DR ? 0 : 2); k++) {     // SQ drider: no human legs
      const s = k ? 1 : -1, ft = this.hfeet[k];
      const hip = [hips[k][0], py, hips[k][1]];
      const pole = [axP.f[0] + axP.r[0] * s * 0.12, 0, axP.f[2] + axP.r[2] * s * 0.12];
      const { knee, end } = ik(hip, ft.pos, P.hL1, P.hL2, pole);
      B.cone(hip, P.hThigh0, knee, P.hThigh1, M.BOTTOM, 0.03, 1);
      B.cone(knee, P.hThigh1, end, P.hShin1, M.BOTTOM, 0.016, 1);
      if (bu > 0.02) {                                   // sculpt: quadriceps and calf
        const th = V.sub(knee, hip), sh = V.sub(end, knee);
        axEll(madd(lerp3(hip, knee, 0.42), axP.f, P.hThigh0 * 0.32), th, P.hL1 * 0.3, P.hThigh0 * 0.72 * Math.sqrt(bu), M.BOTTOM, 0.03 * H);
        axEll(madd(lerp3(knee, end, 0.3), axP.f, -P.hThigh1 * 0.38), sh, P.hL2 * 0.24, P.hThigh1 * 0.78 * Math.sqrt(bu), M.BOTTOM, 0.025 * H);
      }
      const fd = [Math.sin(ft.yaw), 0, Math.cos(ft.yaw)], c = Math.cos(ft.pitch), sp = Math.sin(ft.pitch);
      const pf = (x, y) => [end[0] + fd[0] * (x * c + y * sp), end[1] - x * sp + y * c, end[2] + fd[2] * (x * c + y * sp)];
      const fr = P.hFootR, hr = fr * 1.05, ah = P.hAnkle;
      const heelC = pf(-P.hHeel, -(ah - hr)), ballC = pf(P.hBall, -(ah - fr)), tipC = pf(P.hToe, -(ah - fr * 0.8));
      B.cone(heelC, hr, ballC, fr, M.LEGS, 0.015, 1);
      B.cone(ballC, fr, tipC, fr * 0.8, M.LEGS, 0.012, 1);
      // debug/verification numbers: leg stretch ratio and lowest foot point
      const dbg = this.hdbg || (this.hdbg = { stretch: 0, minY: 9, py: 0 });
      dbg.stretch = Math.max(dbg.stretch, Math.hypot(ft.pos[0] - hip[0], ft.pos[1] - hip[1], ft.pos[2] - hip[2]) / (P.hL1 + P.hL2));
      dbg.minY = Math.min(dbg.minY, heelC[1] - hr, ballC[1] - fr, tipC[1] - fr * 0.8); dbg.py = py;
    }
    // --- torso: hips, waist, chest (the chest breathes) ---
    B.ell(pt(0.03 * Tl), [P.hHipsX, P.hHipsY, P.hHipsZ], axP.r, UP, M.BOTTOM, 0.03, 1);
    B.ell(pt(0.40 * Tl), [P.hWaistX, P.hWaistY, P.hWaistZ], axM.r, upLean(axM, lean), M.TOP, 0.04, 1);
    B.ell(pt(0.72 * Tl), [P.hChestX * bm, P.hChestY, P.hChestZ * bm], axC.r, upLean(axC, lean), M.TOP, 0.035, 1);
    if (bu > 0.02) for (const s of [-1, 1])            // sculpt: pectorals
      B.ell(madd(madd(pt(0.76 * Tl), axC.f, P.hChestZ * 0.55), axC.r, s * P.hChestX * 0.42),
        [P.hChestX * 0.45, P.hChestY * 0.36, P.hChestZ * 0.42 * Math.sqrt(bu)], axC.r, upLean(axC, lean), M.TOP, 0.03 * H, 1);
    // shoulder line: bridges chest and both arm roots (keeps broad-chested bodies like the Orc connected)
    B.cone(add(pt(0.9 * Tl), mul(axC.r, -P.hShoHalf)), P.hUpArm0 * 1.1, add(pt(0.9 * Tl), mul(axC.r, P.hShoHalf)), P.hUpArm0 * 1.1, M.TOP, 0.04, 1);
    // --- arms: swing opposite to the same-side leg; elbows flex more when running ---
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      const S0 = add(add(pt(0.9 * Tl), mul(axC.r, s * P.hShoHalf)), [0, 0.004 * H * breath, 0]);
      const th = DR ? 2.35 + 0.25 * Math.sin(t * 1.5 + s * 1.9) : mv * P.hArmSwing * sn[k] + (1 - mv) * 0.04 * Math.sin(t * 1.1 + s);   // SQ drider: arms half raised, slowly gesturing
      const ab = DR ? 0.95 + 0.12 * Math.sin(t * 1.1 + s) : 0.1 + 0.08 * mv;
      const dir = norm([axC.f[0] * Math.sin(th) + axC.r[0] * s * ab, -Math.cos(th), axC.f[2] * Math.sin(th) + axC.r[2] * s * ab]);
      if (DR) {   // SQ drider: spiked chitin pauldron (dark TOP plate, gold-trimmed spikes)
        const pc = madd(S0, UP, P.hUpArm0 * 0.2);
        B.ell(pc, [P.hUpArm0 * 1.9, P.hUpArm0 * 1.1, P.hUpArm0 * 1.6], axC.r, UP, M.TOP, 0.02, 1);
        for (let j = 0; j < 3; j++) {
          const sd = norm([s * (0.9 - 0.3 * j), 0.5 + 0.35 * j, -0.1 - 0.25 * j]), bs = madd(pc, [axC.r[0] * sd[0] + axC.f[0] * sd[2], sd[1], axC.r[2] * sd[0] + axC.f[2] * sd[2]], P.hUpArm0 * 1.0);
          const dv = [axC.r[0] * sd[0] + axC.f[0] * sd[2], sd[1], axC.r[2] * sd[0] + axC.f[2] * sd[2]];
          B.cone(bs, P.hUpArm0 * 0.55, madd(bs, dv, P.hUpArm0 * (2.6 - 0.4 * j)), P.hUpArm0 * 0.06, M.ACCENT, 0.006, 1);
        }
      }
      const reach = P.hArmReach * (DR ? 0.85 : 1 - 0.18 * Math.max(0, sn[k]) * mv);
      const tgt = madd(S0, dir, reach * (P.hArmL1 + P.hArmL2));
      const pole = [-axC.f[0] + axC.r[0] * s * 0.5, 0, -axC.f[2] + axC.r[2] * s * 0.5];
      const { knee: E, end: W } = ik(S0, tgt, P.hArmL1, P.hArmL2, pole);
      B.cone(S0, P.hUpArm0, E, P.hUpArm1, P.hSleeve >= 0.5 ? M.TOP : M.BODY, 0.02, 1);
      B.cone(E, P.hUpArm1 * 0.95, W, P.hFore1, P.hSleeve >= 1 ? M.TOP : M.BODY, 0.015, 1);
      if (bu > 0.02) {                                   // sculpt: deltoid, biceps, forearm
        const ma = P.hSleeve >= 0.5 ? M.TOP : M.BODY, mf = P.hSleeve >= 1 ? M.TOP : M.BODY, ua = V.sub(E, S0), fa = V.sub(W, E);
        B.ell(madd(madd(S0, UP, -P.hUpArm0 * 0.35), axC.r, s * P.hUpArm0 * 0.1), [P.hUpArm0 * 0.95 * Math.sqrt(bu), P.hUpArm0 * 0.9, P.hUpArm0 * 0.95], axC.r, UP, ma, 0.02 * H, 1);
        axEll(madd(lerp3(S0, E, 0.5), axC.f, P.hUpArm0 * 0.3), ua, P.hArmL1 * 0.26, P.hUpArm1 * 0.82 * Math.sqrt(bu), ma, 0.02 * H);
        axEll(lerp3(E, W, 0.28), fa, P.hArmL2 * 0.26, P.hUpArm1 * 0.78 * Math.sqrt(bu), mf, 0.018 * H);
      }
      // hand: palm ellipsoid + thumb + up to four finger capsules curled toward the palm
      const dd = norm(V.sub(W, E));
      let nn = mul(axC.r, -s);
      nn = norm(V.sub(nn, mul(dd, dot(nn, dd))));
      const w = cross(dd, nn);
      const mit = 1 - P.hFingN / 4;
      const pl = P.hPalmL * (1 + 0.5 * mit);
      B.ell(madd(W, dd, pl * 0.5), [P.hPalmW * 0.5 * (1 + 0.1 * mit), P.hPalmT * 0.5 * (1 + 0.8 * mit), pl * 0.5], w, nn, M.BODY, 0.01, 1);
      const cu = P.hCurl, fl = P.hFingL, fr0 = P.hFingR;
      if (POL) {                                          // articulated hand: 3 phalanges per finger, curl from the pose
        const extra = Math.max(0, cu - 0.4);              // running clenches the hand a little
        for (let j = 0; j < 4; j++) {
          const pr = clamp(P.hFingN - j, 0, 1);
          if (pr < 0.02) continue;
          const fb = add(madd(W, dd, pl * 0.86), mul(w, (j - 1.5) * P.hPalmW * 0.27));
          const f1 = [1, 1.06, 0.98, 0.78][j] * fl * pr, c = P.hPose[j] + extra;
          const d0 = norm(add(dd, mul(w, (j - 1.5) * 0.11 * P.hSpread)));
          const dirA = a => norm(add(mul(d0, Math.cos(a)), mul(nn, Math.sin(a))));
          const a1 = c * 0.8, a2 = a1 + c * 1.05, a3 = a2 + c * 0.8;
          const p1 = madd(fb, dirA(a1), f1 * 0.45), p2 = madd(p1, dirA(a2), f1 * 0.31), p3 = madd(p2, dirA(a3), f1 * 0.24);
          B.cone(fb, fr0 * 1.05, p1, fr0 * 0.95, M.BODY, 0.004 * H, 1);
          B.cone(p1, fr0 * 0.95, p2, fr0 * 0.86, M.BODY, 0.003 * H, 1);
          B.cone(p2, fr0 * 0.86, p3, fr0 * 0.74, M.BODY, 0.003 * H, 1);
          if (DR) { const c1 = madd(p3, dirA(a3 + 0.15), f1 * 0.55), c2 = madd(c1, dirA(a3 + 0.9), f1 * 0.7); B.cone(p3, fr0 * 0.8, c1, fr0 * 0.5, M.LEGS, 0.002 * H, 1); B.cone(c1, fr0 * 0.5, c2, fr0 * 0.04, M.LEGS, 0.001 * H, 1); }   // SQ curved claw
        }
        const tsd = dot(w, axC.f) >= 0 ? 1 : -1, c4 = P.hPose[4] + extra * 0.6;
        const tb = madd(madd(W, dd, pl * 0.22), w, tsd * P.hPalmW * 0.4);
        const td0 = norm(add(add(mul(dd, 0.7), mul(w, tsd * 0.55)), mul(nn, 0.1)));
        const td1 = norm(add(mul(td0, Math.cos(c4)), mul(nn, Math.sin(c4))));
        const t1 = madd(tb, td0, fl * 0.42), t2 = madd(t1, td1, fl * 0.36);
        B.cone(tb, fr0 * 1.35, t1, fr0 * 1.05, M.BODY, 0.005 * H, 1);
        B.cone(t1, fr0 * 1.05, t2, fr0 * 0.85, M.BODY, 0.003 * H, 1);
        if (DR) B.cone(t2, fr0 * 0.85, madd(t2, td1, fl * 0.5), fr0 * 0.05, M.LEGS, 0.002 * H, 1);   // SQ thumb claw
        continue;
      }
      for (let j = 0; j < 4; j++) {
        const pr = clamp(P.hFingN - j, 0, 1);
        if (pr < 0.02) continue;
        const fb = add(madd(W, dd, pl * 0.88), mul(w, (j - 1.5) * P.hPalmW * 0.27));
        const f1 = [1, 0.95, 0.9, 0.7][j] * fl * pr;
        const fdv = norm(add(mul(dd, Math.cos(cu * 0.8)), mul(nn, Math.sin(cu * 0.8))));
        const mid = madd(fb, fdv, f1 * 0.55);
        const tipd = norm(add(mul(dd, Math.cos(cu * 1.6)), mul(nn, Math.sin(cu * 1.6))));
        B.cone(fb, fr0, mid, fr0 * 0.9, M.BODY, 0.006, 1);
        B.cone(mid, fr0 * 0.9, madd(mid, tipd, f1 * 0.45), fr0 * 0.75, M.BODY, 0.005, 1);
      }
      const tsd = dot(w, axC.f) >= 0 ? 1 : -1;
      const tb = madd(madd(W, dd, pl * 0.25), w, tsd * P.hPalmW * 0.42);
      const td = norm(add(add(mul(dd, 0.75), mul(w, tsd * 0.4)), mul(nn, 0.15 + 0.2 * cu)));
      B.cone(tb, fr0 * 1.25, madd(tb, td, fl * 0.75), fr0 * 0.95, M.BODY, 0.008, 1);
    }
    // --- neck + head ---
    const nb = pt(0.97 * Tl), neckTop = madd(nb, norm(upL), P.hNeck);
    B.cone(pt(0.85 * Tl), P.hNeckR * 1.3, neckTop, P.hNeckR, M.BODY, 0.015, 1);
    const ly = 0.35 * Math.sin(t * 0.5 + this.seed) * (1 - 0.7 * mv);
    const hA = axes(this.yaw + aC * 0.5 + ly);
    const HX = P.hHeadX, HY = P.hHeadY, HZ = P.hHeadZ, hH = P.hHeadH;
    const nod = 0.004 * H * Math.sin(t * 1.3 + this.seed);
    const hc = add(madd(neckTop, hA.f, HZ * 0.18), [0, HY * 0.8 + nod, 0]);
    this.headPos = hc;
    B.ell(hc, [HX, HY, HZ], hA.r, UP, M.BODY, 0.02, 1);
    const L = v => [hc[0] + hA.r[0] * v[0] + hA.f[0] * v[2], hc[1] + v[1], hc[2] + hA.r[2] * v[0] + hA.f[2] * v[2]];
    const Ld = v => [hA.r[0] * v[0] + hA.f[0] * v[2], v[1], hA.r[2] * v[0] + hA.f[2] * v[2]];
    const surf = dl => { const q = [dl[0] / HX, dl[1] / HY, dl[2] / HZ], k = 1 / (Math.sqrt(dot(q, q)) || 1); return [dl[0] * k, dl[1] * k, dl[2] * k]; };
    if (POL) this.emitFace(B, L, Ld, surf, hc, hA, HX, HY, HZ, hH);
    // eyes (white ball + coloured iris)
    if (!POL && P.hEye > 0.002) for (const s of [-1, 1]) {
      const sp = surf([s * 0.30, 0.14, 0.92]), er = P.hEye, ec = L(mul(sp, 0.9));
      B.cone(ec, er, ec, er, M.EYE, 0.006, 1);
      if (P.hPupil > 0.02) {
        const n = norm(Ld([sp[0] / (HX * HX), sp[1] / (HY * HY), sp[2] / (HZ * HZ)]));
        const pc = madd(ec, n, er * 0.62), pr = Math.min(er * 0.55 * P.hPupil, er * 0.95);
        B.cone(pc, pr, pc, pr, M.PUPIL, 0, 1);
      }
    }
    if (!POL && P.hNose > 0.02) {
      const p0 = L(mul(surf([0, -0.12, 1]), 0.93)), nr = 0.065 * hH * P.hNose;
      B.cone(p0, nr * 1.1, madd(p0, hA.f, 0.12 * hH * P.hNose), nr * 0.8, M.BODY, 0.012, 1);
    }
    if (P.hEar > 0.02) for (const s of [-1, 1]) {
      const base0 = L(mul(surf([s, 0.02, -0.05]), 0.94)), e0 = 0.1 * hH * P.hEar;
      const dirE = norm(Ld([s, 0.25 + 0.9 * P.hEarPt, -0.25 - 0.35 * P.hEarPt]));
      B.cone(base0, e0, madd(base0, dirE, 0.12 * hH * P.hEar * (1 + 3.5 * P.hEarPt)), e0 * (0.55 - 0.4 * P.hEarPt), M.BODY, 0.01, 1);
    }
    if (!POL && P.hBrow > 0.02) B.ell(L([0, 0.30 * HY, 0.74 * HZ]), [0.72 * HX, 0.07 * hH * (0.4 + P.hBrow), (0.2 + 0.18 * P.hBrow) * HZ], hA.r, UP, M.BODY, 0.014, 1);
    if (!POL) B.ell(L([0, -0.52 * HY, 0.45 * HZ]), [HX * (0.5 + 0.3 * P.hJaw), HY * (0.34 + 0.2 * P.hJaw), HZ * (0.48 + 0.14 * P.hJaw)], hA.r, UP, M.BODY, 0.02, 1);
    if (P.hTusk > 0.003) for (const s of [-1, 1]) {
      const tb2 = L([s * 0.32 * HX, -0.62 * HY, 0.78 * HZ]), tr = Math.max(0.006, P.hTusk * 0.16);
      B.cone(tb2, tr, madd(madd(tb2, UP, P.hTusk), hA.f, P.hTusk * 0.25 + (POL ? 0.12 * HZ : 0)), tr * 0.2, M.ACCENT, POL ? 0.004 : 0.01, 1);
    }
    if (P.hHair > 0.02) {
      const hs = clamp(P.hHair, 0, 1) * (1 + 0.18 * Math.max(0, P.hHair - 1));
      B.ell(L([0, 0.34 * HY, -0.2 * HZ]), [1.13 * HX * hs * (POL ? 1.02 : 1), 0.92 * HY * hs * (POL ? 1.03 : 1), 1.12 * HZ * hs * (POL ? 1.02 : 1)], hA.r, UP, M.HAIR, POL ? 0.006 : 0.012, 1);
    }
    if (DR) {   // SQ drider: long hair, gold belt
      B.ell(L([0, -0.55 * HY, -0.8 * HZ]), [0.95 * HX, 1.5 * HY, 0.5 * HZ], hA.r, UP, M.HAIR, 0.05, 1);
      for (let j = 0; j < 9; j++) {   // wild swept-back hair spikes, moving a little
        const a = (j / 8 - 0.5) * 3.6, w = Math.sin(t * 1.7 + j * 1.3) * 0.12, ln = hH * (0.9 + 0.5 * ((j * 5) % 3) / 2);
        const b0 = L([Math.sin(a) * 0.8 * HX, 0.45 * HY, -0.55 * HZ - 0.2 * Math.cos(a) * HZ]);
        const dv = norm(Ld([Math.sin(a) * 0.9, 0.35 + 0.5 * ((j * 3) % 4) / 3 + w, -1.0]));
        const m1 = madd(b0, dv, ln * 0.5), m2 = madd(m1, norm(add(dv, [0, -0.35 + w, 0])), ln * 0.5);
        B.cone(b0, 0.1 * hH, m1, 0.07 * hH, M.HAIR, 0.02, 1); B.cone(m1, 0.07 * hH, m2, 0.012 * hH, M.HAIR, 0.01, 1);
      }
      for (let j = 0; j < 7; j++) {   // gorget: spiked collar around the neck
        const a = TAU * j / 7 + 0.4, cb = madd(pt(0.93 * Tl), [Math.cos(a) * P.hNeckR * 2.4, 0, Math.sin(a) * P.hNeckR * 2.4], 1);
        B.cone(cb, P.hNeckR * 0.5, madd(cb, norm([Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5]), P.hNeckR * 3.2), P.hNeckR * 0.05, M.ACCENT, 0.004, 1);
      }
      for (let j = 0; j < 3; j++)    // plate ridges across the bodice
        B.ell(madd(pt((0.55 + 0.16 * j) * Tl), axC.f, P.hChestZ * 0.72), [P.hChestX * 0.92, P.hChestY * 0.12, P.hChestZ * 0.34], axC.r, upLean(axC, lean), M.ACCENT, 0.012, 1);
      B.cone(madd(pt(0.5 * Tl), axC.f, P.hChestZ * 0.7), P.hChestX * 0.1, madd(pt(0.95 * Tl), axC.f, P.hChestZ * 0.95), P.hChestX * 0.03, M.ACCENT, 0.01, 1);   // breastplate keel
      B.ell(pt(0.16 * Tl), [P.hWaistX * 1.04, P.hWaistY * 0.2, P.hWaistZ * 1.04], axM.r, upLean(axM, lean), M.ACCENT, 0.015, 1);
    }
    if (P.crownN > 0.5) {   // SQ crown: a dark-fantasy gold circlet: wavy band, uneven curved thorns, one tall central spike, a glowing gem
      const N = Math.round(P.crownN), hh = hH * P.crownH, th = hH * 0.026 * P.crownT;
      const HTS = [0.62, 1.0, 0.5, 1.75, 0.8, 1.15, 0.45, 0.9, 0.6, 1.3, 0.7, 0.95];   // uneven on purpose, tallest at the front
      const bp = [], tp = [], mp = [];
      for (let i = 0; i < N; i++) {
        const a = TAU * i / N + 0.18 * Math.sin(i * 2.1), ca = Math.cos(a), sa = Math.sin(a);   // sa>0 = front
        const dip = 0.12 * HY * (sa > 0 ? 0.6 * sa : 0) - 0.08 * HY * Math.max(0, -sa);       // band dips at the brow, rises at the back
        const b0 = L([ca * 1.0 * HX * P.crownR, 0.78 * HY - dip, sa * 1.0 * HZ * P.crownR - 0.12 * HZ]);
        const ht = hh * HTS[i % HTS.length] * (sa > 0.75 ? 1.25 : 1), lean = 0.28 + 0.2 * ((i * 7) % 3) / 2, sw = (i % 2 ? 1 : -1) * 0.1;
        const out = norm(Ld([ca * lean + sw * sa, 0, sa * lean - sw * ca]));
        const m = add(add(b0, mul(UP, ht * 0.55)), mul(out, ht * 0.14)), tp1 = add(add(m, mul(UP, ht * 0.5)), mul(out, ht * 0.2 * (1 + (i % 3))));
        bp.push(b0); mp.push(m); tp.push(tp1);
      }
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, mid = lerp3(bp[i], bp[j], 0.5);
        B.cone(bp[i], th * 1.25, mid, th * 1.25, M.ACCENT, 0.012, 1); B.cone(mid, th * 1.25, bp[j], th * 1.25, M.ACCENT, 0.012, 1);
        B.cone(bp[i], th * 1.7, mp[i], th * 0.9, M.ACCENT, 0.01, 1);
        B.cone(mp[i], th * 0.9, tp[i], th * 0.1, M.ACCENT, 0.006, 1);
        // a short thorn between each pair of spikes
        const tb = lerp3(bp[i], bp[j], 0.5), tl = hh * (0.22 + 0.16 * ((i * 5) % 3));
        B.cone(tb, th * 0.9, madd(tb, UP, tl), th * 0.12, M.ACCENT, 0.006, 1);
      }
      const gp = madd(L([0, 0.64 * HY, 0.97 * HZ * P.crownR]), hA.f, 0.015 * hH);   // brow gem: glows like her eyes
      B.cone(gp, th * 1.5, gp, th * 1.5, M.EYE, 0.004, 1);
    }
    if (P.hBeard > 0.02) {
      const bs = clamp(P.hBeard, 0, 1);
      B.ell(L([0, -0.66 * HY, 0.36 * HZ]), [0.62 * HX * (0.6 + 0.5 * bs), 0.5 * HY * (0.4 + 0.7 * bs), 0.62 * HZ], hA.r, UP, M.HAIR, 0.016, 1);
    }
    if (P.antLen > 0.01) for (const s of [-1, 1]) {
      const sw = Math.sin(t * 2.3 + s * 1.7 + this.seed) * 0.25;
      const b0 = L(mul(surf([s * 0.35, 0.8, 0.1]), 0.95));
      const mid = madd(b0, norm(Ld([s * 0.3, 1, 0.05 + sw * 0.2])), P.antLen * 0.5);
      const tip = madd(mid, norm(Ld([s * (0.3 + sw * 0.3), 1 - P.antCurl, 0.25])), P.antLen * 0.5);
      B.cone(b0, P.antThick, mid, P.antThick * 0.8, M.LEGS, 0.02, 1);
      B.cone(mid, P.antThick * 0.8, tip, P.antThick * 1.3, M.ACCENT, 0.01, 1);
    }
    if (P.hornLen > 0.01) for (const s of [-1, 1]) {
      const b0 = L(mul(surf([s * P.hornSpread * 0.8, 0.62, 0.2]), 0.92));
      const mid = madd(b0, norm(Ld([s * 0.6, 0.8, 0.0])), P.hornLen * 0.5);
      const tip = madd(mid, norm(Ld([s * 0.25, 0.7 - P.hornCurve * 0.5, 0.2 + P.hornCurve * 0.5])), P.hornLen * 0.5);
      B.cone(b0, P.hornThick, mid, P.hornThick * 0.7, M.ACCENT, 0.02, 1);
      B.cone(mid, P.hornThick * 0.7, tip, P.hornThick * 0.25, M.ACCENT, 0.01, 1);
    }
  };

  /** Polished face (polish level >= 1). Order matters: add the bony masses, carve sockets / mouth / nostrils,
      then add eyes, lids and lips back in. Expressions (blink, smile, mouth open, talk) are animation params. */
  C.emitFace = function (B, L, Ld, surf, hc, hA, HX, HY, HZ, hH) {
    const P = this.P, t = this.time, o = S.exprOverride || {};
    const k = 0.1 * hH, J = P.hJaw;
    const JX = HX * (0.5 + 0.3 * J), JY = HY * (0.34 + 0.2 * J), JZ = HZ * (0.48 + 0.14 * J);
    const front = y => Math.max(HZ * Math.sqrt(Math.max(0, 1 - (y / HY) * (y / HY))),
      0.45 * HZ + JZ * Math.sqrt(Math.max(0, 1 - ((y + 0.52 * HY) / JY) * ((y + 0.52 * HY) / JY))));
    const smile = typeof o.smile === 'number' ? o.smile : P.fSmile;
    let open = typeof o.open === 'number' ? o.open : P.fOpen;
    if (P.fTalk > 0.01) open = Math.max(open, P.fTalk * 0.45 * Math.max(0, Math.sin(t * 9.0) * Math.sin(t * 3.1 + this.seed)));
    // jaw + chin
    B.ell(L([0, -0.52 * HY, 0.45 * HZ + 0.04 * HZ * open]), [JX, JY * (1 + 0.15 * open), JZ], hA.r, UP, M.BODY, 0.02, 1);
    if (P.fChin > 0.02) {
      const cy = -0.8 * HY - 0.04 * hH * open, cs = P.fChin * (0.75 + 0.5 * J);
      B.ell(L([0, cy, front(cy) - 0.14 * HZ]), [0.24 * HX * cs, 0.16 * HY * cs, 0.17 * HZ * cs], hA.r, UP, M.BODY, k * 0.9, 1);
    }
    // brow ridge: a soft bar plus an arch over each eye
    if (P.fBrow > 0.02) {
      const bs = 0.4 + P.hBrow;
      B.ell(L([0, 0.28 * HY, 0.72 * HZ]), [0.55 * HX, 0.05 * hH * bs, (0.18 + 0.15 * P.hBrow) * HZ * P.fBrow], hA.r, UP, M.BODY, k * 1.1, 1);
      for (const s of [-1, 1]) B.ell(L(mul(surf([s * 0.36, 0.33, 0.9]), 0.95)), [0.27 * HX, 0.045 * hH * bs, 0.13 * HZ * P.fBrow], hA.r, UP, M.BODY, k, 1);
    }
    // cheekbones
    if (P.fCheek > 0.02) for (const s of [-1, 1])
      B.ell(L(mul(surf([s * 0.62, -0.1, 0.78]), 0.88)), [0.24 * HX * P.fCheek, (0.15 + 0.03 * smile) * HY * P.fCheek, 0.2 * HZ * P.fCheek], hA.r, UP, M.BODY, k, 1);
    // nose: bridge, tip, wings; nostrils carved below
    const nz = P.hNose;
    let tip = null;
    if (nz > 0.02) {
      const nr = 0.045 * hH * nz, top = L(mul(surf([0, 0.16, 1]), 0.97)), base = L(mul(surf([0, -0.14, 1]), 0.95));
      tip = madd(base, hA.f, 0.12 * hH * nz);
      B.cone(top, nr * 0.45, tip, nr * 0.85, M.BODY, k * 0.8, 1);
      B.cone(tip, nr * 1.05, tip, nr * 1.05, M.BODY, k * 0.5, 1);
      for (const s of [-1, 1]) {
        const al = add(madd(tip, hA.r, s * nr * 1.1), add(mul(UP, -nr * 0.45), mul(hA.f, -nr * 0.8)));
        B.cone(al, nr * 0.62, al, nr * 0.62, M.BODY, k * 0.4, 1);
      }
    }
    // mouth: a smooth-subtracted slit that curves up with the smile and opens with the jaw
    const my = -0.46 * HY, mz = front(my), mw = 0.42 * HX * (0.92 + 0.15 * smile);
    const mh = hH * (0.006 + 0.055 * open);
    const lift = 0.04 * hH * smile;
    // find the real (smooth-blended) face surface so the mouth and lips sit on it
    const onFace = (x, y, fb) => { const st = L([x, y, 2.2 * HZ]), h = B.buf.trace(st, mul(hA.f, -1), 3 * HZ); return h || L([x, y, fb]); };
    const lr = 0.029 * hH * P.fLips;
    // mouth curve sampled at 5 points across (u = -1..1): corners rise with the smile, the opening is widest in the middle
    const US = [-1, -0.5, 0, 0.5, 1];
    const MS = US.map(u => madd(onFace(u * mw * 0.98, my + lift * u * u, mz * 0.8), hA.f, -lr * (0.35 + 0.35 * u * u)));
    const opH = u => mh * Math.pow(Math.max(0, 1 - u * u), 0.7);
    // creases: nasolabial folds from the nose wings down past the mouth corners
    if (P.sCrease > 0.02 && nz > 0.02) for (const s of [-1, 1]) {
      const y0 = -0.2 * HY, y1 = my - 0.12 * HY;
      const a0 = L([s * 0.3 * HX, y0, front(y0) - 0.06 * HZ]), a1 = L([s * (mw + 0.08 * HX), y1, front(y1) - 0.25 * HZ]);
      B.cone(a0, 0.004 * hH * P.sCrease * (0.7 + 0.6 * Math.max(0, smile)), a1, 0.003 * hH * P.sCrease, M.BODY, 0.002 * hH, 0.8, true);
    }
    if (tip && P.fNostril > 0.02) for (const s of [-1, 1]) {
      const nr2 = 0.045 * hH * nz;
      const nc = add(madd(tip, hA.r, s * nr2 * 0.75), add(mul(UP, -nr2 * 0.95), mul(hA.f, -nr2 * 0.55)));
      B.cone(nc, nr2 * 0.3 * P.fNostril, nc, nr2 * 0.3 * P.fNostril, M.BODY, 0.002 * hH, 0.6, true);
    }
    if (P.fLips > 0.02) {
      for (let i = 0; i < 4; i++) B.cone(MS[i], 0.0022 * hH, MS[i + 1], 0.0022 * hH, M.BODY, 0.002 * hH, 0.3, true);   // closed-lip line
      if (open > 0.04) {
        const oc = madd(MS[2], hA.f, -0.22 * HZ);
        B.ell(oc, [mw * 0.8, mh * 1.1, 0.3 * HZ], hA.r, UP, M.BODY, 0.004 * hH, 0.18, true);                  // oral opening
        const tc = madd(MS[2], hA.f, -lr * 1.1 - mh * 0.4);
        B.cone(madd(add(tc, mul(UP, mh * 0.55)), hA.r, -mw * 0.55), mh * 0.45, madd(add(tc, mul(UP, mh * 0.55)), hA.r, mw * 0.55), mh * 0.45, M.ACCENT, 0.002 * hH, 1);   // upper teeth
      }
    }
    if (this.drider) {   // SQ: angry slanted brows (inner end low, outer end high), a snarl: bared fangs on the upper lip
      for (const s of [-1, 1]) {
        const fp = (x, y) => onFace(x * HX, y * HY, front(y * HY) * 0.9), inn = madd(fp(s * 0.14, 0.22), hA.f, 0.012 * hH), out = madd(fp(s * 0.56, 0.36), hA.f, 0.012 * hH);
        B.cone(inn, 0.042 * hH, out, 0.026 * hH, M.HAIR, 0.008 * hH, 1);
        const mid = lerp3(inn, out, 0.45);
        B.cone(madd(mid, UP, 0.014 * hH), 0.02 * hH, madd(out, UP, 0.03 * hH), 0.008 * hH, M.HAIR, 0.006 * hH, 1);   // peaked outer arch
        const fb = madd(MS[s < 0 ? 1 : 3], UP, 0.012 * hH);
        B.cone(fb, 0.012 * hH, madd(madd(fb, UP, -0.075 * hH), hA.f, 0.01 * hH), 0.002 * hH, M.EYE, 0.002 * hH, 1);      // fang
      }
    }
    // eyes: socket, blinking lids, eyeball, iris, pupil
    const blink = typeof o.blink === 'number' ? o.blink : (this.drider ? Math.max(this.blink(), 0.36) : this.blink());   // SQ: a permanent predator glare
    if (P.hEye > 0.002) for (const s of [-1, 1]) {
      const sp = surf([s * 0.30, 0.14, 0.92]), er = P.hEye, ec = L(mul(sp, 0.87));
      const n = norm(Ld([sp[0] / (HX * HX), sp[1] / (HY * HY), sp[2] / (HZ * HZ)]));
      S.polishEye(B, ec, er, n, M.BODY, blink, P.fSocket, P.fLid, P.hPupil, M);
    }
    // lips added back over the carved slit (tinted: negative shade)
    if (P.fLips > 0.02) {
      const up = (i, sg) => { const u = US[i], w = 1 - u * u; return madd(MS[i], UP, sg * (opH(u) + lr * (sg > 0 ? 0.55 : 0.7) * (0.35 + 0.65 * w))); };
      const rr = (i, sg) => lr * (sg > 0 ? 0.5 + 0.38 * (1 - US[i] * US[i]) : 0.55 + 0.5 * (1 - US[i] * US[i]));
      for (const sg of [1, -1]) for (let i = 0; i < 4; i++)
        B.cone(up(i, sg), rr(i, sg), up(i + 1, sg), rr(i + 1, sg), M.BODY, 0.004 * hH, sg > 0 ? -0.9 : -0.95);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
