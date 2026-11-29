/* v3 Creature Spec loader and body-plan engines (biped, quadruped, crawler, flyer, serpentine/slime, turret). */
(function (root) {
  'use strict';
  const G = root.Genome, S = root.Sim;
  const V = S.V, MAT = S.MAT;
  const { add, sub, mul, madd, norm, cross, len, lerp, lerp3, clamp, frac, smooth, wrapAngle } = V;
  const UP = [0, 1, 0];

  const IMPLEMENTED = { biped: true, quadruped: true, crawler: true, flyer: true, serpentine: true, slime: true, turret: true };
  const KNOWN_PLANS = { biped: 1, quadruped: 1, crawler: 1, flyer: 1, serpentine: 1, slime: 1, turret: 1 };
  const PRIMS = { tapered_capsule: 1, round_cone: 1, ellipsoid: 1, rounded_box: 1, bezier_tube: 1, shell: 1, torus: 1 };
  const BLENDS = { smooth_union: 1, smooth_subtract: 1, union: 1, chamfer: 1, smooth_intersect: 1 };

  function failClosed(msg) { const e = new Error('MALFORMED: ' + msg); e.code = 'MALFORMED'; throw e; }

  function bodyToWorld(c, p) {
    const f = c.fwd(), r = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    return [c.x + r[0] * p[0] + f[0] * p[2], p[1], c.z + r[2] * p[0] + f[2] * p[2]];
  }
  function dirToWorld(c, d) {
    const f = c.fwd(), r = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    return [r[0] * d[0] + f[0] * d[2], d[1], r[2] * d[0] + f[2] * d[2]];
  }
  function axesOf(c) {
    const f = c.fwd(), r = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    return { f, r, u: UP };
  }

  /** Body-posed world map: flyer bank/pitch + altitude, quadruped pitch/roll. Feet still use bodyToWorld. */
  function posedToWorld(c, p) {
    const plan = c.P && c.P.specPlan;
    const ax = axesOf(c);
    const pitch = c._pitch || 0, roll = c._roll || 0, bank = c._bank || 0;
    if (plan === 'flyer') {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cb = Math.cos(bank), sb = Math.sin(bank);
      const y1 = p[1] * cp - p[2] * sp, z1 = p[1] * sp + p[2] * cp;
      const x2 = p[0] * cb - y1 * sb, y2 = p[0] * sb + y1 * cb;
      const alt = (c._alt != null) ? c._alt : (c.P.bodyY || 0.8);
      return [c.x + ax.r[0] * x2 + ax.f[0] * z1, alt + y2, c.z + ax.r[2] * x2 + ax.f[2] * z1];
    }
    if (plan === 'quadruped' && (Math.abs(pitch) > 1e-5 || Math.abs(roll) > 1e-5)) {
      const cy = c.P.bodyY || 0.36;
      const dy = p[1] - cy;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const y1 = dy * cr - p[0] * sr, x1 = dy * sr + p[0] * cr;
      const y2 = y1 * cp - p[2] * sp, z1 = y1 * sp + p[2] * cp;
      return [c.x + ax.r[0] * x1 + ax.f[0] * z1, cy + y2, c.z + ax.r[2] * x1 + ax.f[2] * z1];
    }
    if (plan === 'turret') {
      const yaw = (c._baseYaw != null) ? c._baseYaw : c.yaw;
      const f = [Math.sin(yaw), 0, Math.cos(yaw)], r = [Math.cos(yaw), 0, -Math.sin(yaw)];
      return [c.x + r[0] * p[0] + f[0] * p[2], p[1], c.z + r[2] * p[0] + f[2] * p[2]];
    }
    return bodyToWorld(c, p);
  }

  function defaultPalette(plan) {
    if (plan === 'biped') {
      return {
        cBody: [0.55, 0.52, 0.48], cLegs: [0.35, 0.32, 0.28], cAccent: [0.62, 0.5, 0.28],
        cEyes: [0.15, 0.16, 0.18], cPupil: [0.05, 0.05, 0.05], cTop: [0.7, 0.7, 0.68],
        cBottom: [0.4, 0.38, 0.34], cHair: [0.2, 0.18, 0.16]
      };
    }
    if (plan === 'quadruped') {
      return {
        cBody: [0.42, 0.32, 0.22], cLegs: [0.32, 0.24, 0.16], cAccent: [0.55, 0.4, 0.22],
        cEyes: [0.12, 0.1, 0.08], cPupil: [0.04, 0.03, 0.02], cTop: [0.5, 0.4, 0.28],
        cBottom: [0.35, 0.28, 0.2], cHair: [0.25, 0.18, 0.12]
      };
    }
    if (plan === 'flyer') {
      return {
        cBody: [0.28, 0.42, 0.48], cLegs: [0.22, 0.3, 0.34], cAccent: [0.75, 0.45, 0.18],
        cEyes: [0.85, 0.75, 0.2], cPupil: [0.05, 0.05, 0.05], cTop: [0.35, 0.5, 0.55],
        cBottom: [0.2, 0.3, 0.34], cHair: [0.18, 0.22, 0.28]
      };
    }
    if (plan === 'serpentine') {
      return {
        cBody: [0.28, 0.46, 0.28], cLegs: [0.22, 0.36, 0.22], cAccent: [0.75, 0.62, 0.2],
        cEyes: [0.9, 0.2, 0.15], cPupil: [0.05, 0.02, 0.02], cTop: [0.32, 0.5, 0.3],
        cBottom: [0.2, 0.32, 0.2], cHair: [0.15, 0.25, 0.15]
      };
    }
    if (plan === 'slime') {
      return {
        cBody: [0.35, 0.72, 0.32], cLegs: [0.28, 0.6, 0.28], cAccent: [0.15, 0.45, 0.2],
        cEyes: [0.1, 0.25, 0.12], cPupil: [0.04, 0.08, 0.04], cTop: [0.45, 0.8, 0.4],
        cBottom: [0.22, 0.5, 0.22], cHair: [0.2, 0.4, 0.2]
      };
    }
    if (plan === 'turret') {
      return {
        cBody: [0.55, 0.42, 0.22], cLegs: [0.4, 0.32, 0.18], cAccent: [0.72, 0.58, 0.28],
        cEyes: [0.15, 0.12, 0.08], cPupil: [0.05, 0.05, 0.05], cTop: [0.62, 0.5, 0.28],
        cBottom: [0.35, 0.28, 0.16], cHair: [0.25, 0.2, 0.12]
      };
    }
    return {
      cBody: [0.45, 0.22, 0.16], cLegs: [0.35, 0.16, 0.12], cAccent: [0.55, 0.3, 0.18],
      cEyes: [0.85, 0.15, 0.1], cPupil: [0.05, 0.02, 0.02], cTop: [0.4, 0.2, 0.14],
      cBottom: [0.3, 0.14, 0.1], cHair: [0.2, 0.08, 0.06]
    };
  }

  function defaultMats() {
    const m0 = [], det = [], pat = [], detF = [], glow = [], patF = [], belly = [];
    for (let i = 0; i < 8; i++) {
      m0.push([0.45, 0.25, 0.05, i === 2 ? 0.6 : 0]);
      det.push([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      pat.push([0, 0, 0, 0, 0, 0, 0, 0]);
      detF.push(4); glow.push(0); patF.push(3); belly.push(0);
    }
    return { pM0: m0, pDet: det, pPat: pat, pDetF: detF, pGlow: glow, pPatF: patF, pBelly: belly, pRim: 0.15 };
  }

  function gateSpec(spec) {
    if (!spec || typeof spec !== 'object') failClosed('spec is not an object');
    const plan = spec.body_plan;
    if (!KNOWN_PLANS[plan]) failClosed('unknown body_plan ' + plan);
    if (!IMPLEMENTED[plan]) failClosed('body plan not in this Stage 2 slice: ' + plan + ' (fail closed)');
    const parts = spec.parts || [];
    for (const p of parts) {
      if (p.prim && !PRIMS[p.prim]) failClosed('unknown prim ' + p.prim);
      const bl = p.blend;
      if (bl && bl.mode && !BLENDS[bl.mode]) failClosed('unknown blend ' + bl.mode);
    }
    return spec;
  }

  function compilePheno(spec) {
    gateSpec(spec);
    const plan = spec.body_plan;
    const mo = spec.motion || {};
    const legs = spec.legs || [];
    const pal = Object.assign(defaultPalette(plan), defaultMats());
    const size = spec.unit_body_size || 1;
    const P = Object.assign({
      name: spec.name || 'unnamed',
      specPlan: plan,
      spec: spec,
      hum: 0,
      swingCurve: mo.swing_curve || 'sextic',
      speed: mo.speed != null ? mo.speed : 0.4,
      duty: mo.duty || 0.6,
      stride: mo.stride || 0.5,
      stepH: mo.step_height || 0.06,
      sidePhase: mo.side_phase != null ? mo.side_phase : 0.5,
      turnR: mo.min_turn_radius || 0.8,
      bob: 0.3,
      bodyLength: size,
      bodyY: plan === 'biped' ? 0.9 * size : 0.22,
      centerS: 0.3, centerY: plan === 'biped' ? 1.0 * size : 0.25,
      wingRate: 0, wingAngle: 0, wingFlap: 0, wingSpan: 0,
      tailLen: 0, tailSway: 0, raise: 0, neck: 0, vert: 0,
      rooted: false, waveAmp: 0, waveLen: 0.7 * size
    }, pal);

    if (plan === 'quadruped') {
      P.bodyY = (legs[0] && legs[0].hip[1]) || 0.36 * size;
      P.centerY = P.bodyY + 0.06;
      P.centerS = 0.2;
    } else if (plan === 'flyer') {
      const beat = mo.wing_beat_length || 0.45;
      P.wingBeatLen = beat;
      P.hoverFlapHz = mo.hover_flap_hz || 1.4;
      P.wingRate = (P.speed > 0.05) ? (P.speed / beat) : P.hoverFlapHz;
      P.wingAngle = mo.wing_angle != null ? mo.wing_angle : 0.12;
      P.wingFlap = mo.wing_flap != null ? mo.wing_flap : 0.55;
      P.wingSpan = mo.wing_span != null ? mo.wing_span : 0.62 * size;
      P.bodyY = 0.8 * size;
      P.centerY = 0.8 * size;
    } else if (plan === 'serpentine') {
      P.speed = mo.speed != null ? mo.speed : 0.35;
      P.turnR = mo.min_turn_radius || 0.7;
      P.waveAmp = mo.wave_amp != null ? mo.wave_amp : 0.14 * size;
      P.waveLen = mo.wave_length || 0.8 * size;
      P.bodyY = 0.12 * size;
      P.centerY = 0.16 * size;
    } else if (plan === 'slime') {
      P.speed = mo.speed != null ? mo.speed : 0.25;
      P.turnR = mo.min_turn_radius || 0.6;
      P.bodyY = 0.10 * size;
      P.centerY = 0.12 * size;
    } else if (plan === 'turret') {
      P.speed = 0;
      P.turnR = 1;
      P.rooted = true;
      P.bodyY = 0.4 * size;
      P.centerY = 0.55 * size;
    }

    const MAX = G.MAX_PAIRS;
    P.pairP = []; P.pairS = []; P.pairLat = []; P.pairHipY = []; P.pairL1 = []; P.pairL2 = [];
    P.pairRh = []; P.pairFan = []; P.pairPole = []; P.pairPhi = [];
    P.specRest = []; P.specHip = []; P.legThick = 0.04;
    for (let i = 0; i < MAX; i++) {
      const lg = legs[i];
      if (!lg) {
        P.pairP.push(0); P.pairS.push(0); P.pairLat.push(0); P.pairHipY.push(0.2);
        P.pairL1.push(0.3); P.pairL2.push(0.3); P.pairRh.push(0.2); P.pairFan.push(0);
        P.pairPole.push([0, 0, 1]); P.pairPhi.push(0); P.specRest.push(null); P.specHip.push(null);
        continue;
      }
      const hip = lg.hip, rest = lg.rest_foot;
      P.pairP.push(1);
      P.pairS.push(Math.abs(hip[2]));
      P.pairLat.push(Math.abs(hip[0]));
      P.pairHipY.push(hip[1]);
      P.pairL1.push(lg.L1); P.pairL2.push(lg.L2);
      P.pairRh.push(Math.hypot(rest[0] - hip[0], rest[2] - hip[2]));
      P.pairFan.push(0);
      P.pairPole.push(lg.pole ? lg.pole.slice() : [0, 0, 1]);
      P.pairPhi.push(lg.phase || 0);
      P.specRest.push(rest.slice());
      P.specHip.push(hip.slice());
      P.legThick = Math.max(P.legThick, (lg.radius_hip || 0.04) * 2);
    }
    const MAXS = G.MAX_SEG || 8;
    P.segP = []; P.segS = []; P.segW = []; P.segH = []; P.segL = [];
    for (let i = 0; i < MAXS; i++) {
      P.segP.push(i === 0 ? 1 : 0); P.segS.push(0.15); P.segW.push(0.18 * size);
      P.segH.push(0.14 * size); P.segL.push(0.2 * size);
    }
    return P;
  }

  const origRest = S.Creature.prototype.restFoot;
  S.Creature.prototype.restFoot = function (i, side, fr) {
    if (this.P && this.P.specRest && this.P.specRest[i]) {
      const rf = this.P.specRest[i];
      return bodyToWorld(this, [rf[0] * side, rf[1], rf[2]]);
    }
    return origRest.call(this, i, side, fr);
  };
  const origFootR = S.Creature.prototype.footR;
  S.Creature.prototype.footR = function (i) {
    if (this.P && this.P.spec && this.P.spec.legs && this.P.spec.legs[i]) {
      return this.P.spec.legs[i].radius_foot || 0.02;
    }
    return origFootR.call(this, i);
  };

  function restSocketLocal(spec, size, name) {
    const plan = spec && spec.body_plan;
    const hipY = (spec.legs && spec.legs[0] && spec.legs[0].hip[1]) || (plan === 'quadruped' ? 0.36 * size : 0.85 * size);
    const maps = {
      biped: {
        body: [0, 0, 0], pelvis: [0, hipY, 0], chest: [0, hipY + 0.32 * size, 0.02],
        head: [0, hipY + 0.62 * size, 0.02],
        'shoulder.R': [0.2 * size, hipY + 0.38 * size, 0], 'shoulder.L': [-0.2 * size, hipY + 0.38 * size, 0],
        'hand.R': [0.32 * size, hipY + 0.02 * size, 0.05], 'hand.L': [-0.32 * size, hipY + 0.02 * size, 0.05],
        'spine.2': [0, hipY + 0.28 * size, -0.06], 'spine.end': [0, hipY, -0.02]
      },
      quadruped: {
        body: [0, 0, 0], chest: [0, hipY + 0.04, 0.16], pelvis: [0, hipY, -0.16],
        head: [0, hipY + 0.12, 0.42], 'spine.2': [0, hipY + 0.04, 0], 'spine.end': [0, hipY, -0.32],
        'shoulder.R': [0.16 * size, hipY, 0.24], 'shoulder.L': [-0.16 * size, hipY, 0.24],
        'hip.R': [0.16 * size, hipY, -0.24], 'hip.L': [-0.16 * size, hipY, -0.24]
      },
      flyer: {
        body: [0, 0, 0], chest: [0, 0, 0], head: [0, 0.06, 0.28], tail: [0, 0, -0.35],
        crest: [0, 0.12, 0.22], 'wing.R': [0.12, 0.02, 0], 'wing.L': [-0.12, 0.02, 0]
      },
      serpentine: {
        body: [0, 0, 0], spine: [0, 0.12 * size, 0], head: [0, 0.15, 0.85],
        'spine.2': [0, 0.1, 0], 'spine.end': [0, 0.1, -0.8], tail: [0, 0.1, -0.8]
      },
      slime: {
        body: [0, 0, 0], core: [0, 0.1 * size, 0], front: [0, 0.1 * size, 0.16 * size], back: [0, 0.08 * size, -0.14 * size]
      },
      turret: {
        body: [0, 0, 0], root: [0, 0, 0], yaw: [0, 0.4, 0], pitch: [0, 0.55, 0], 'pitch.tip': [0, 0.6, 0.75]
      }
    };
    const map = maps[plan] || maps.biped;
    return map[name] || [0, 0, 0];
  }

  function resolveSocketName(part, sideSign) {
    const s = part.socket;
    if (!s) return 'body';
    if (s.endsWith('.R') || s.endsWith('.L')) return s;
    if (s === 'hand' || s === 'shoulder' || s === 'wing' || s === 'hip') return s + (sideSign < 0 ? '.L' : '.R');
    return s;
  }

  function frameAt(origin, r, u) {
    const rr = norm(r), uu = norm(u), ff = norm(cross(rr, uu));
    return { o: origin, r: rr, u: uu, f: ff };
  }
  function xformPoint(F, p) {
    return [
      F.o[0] + F.r[0] * p[0] + F.u[0] * p[1] + F.f[0] * p[2],
      F.o[1] + F.r[1] * p[0] + F.u[1] * p[1] + F.f[1] * p[2],
      F.o[2] + F.r[2] * p[0] + F.u[2] * p[1] + F.f[2] * p[2]
    ];
  }
  function makeBodyFrame(c) {
    const ax = axesOf(c);
    const o = (c.P && c.P.specPlan === 'flyer')
      ? [c.x, (c._alt != null ? c._alt : (c.P.bodyY || 0.8)), c.z]
      : [c.x, 0, c.z];
    return frameAt(o, ax.r, ax.u);
  }
  function getSocketFrame(c, name) {
    if (c._sockets && c._sockets[name]) return c._sockets[name];
    if (name === 'body' || !name) return makeBodyFrame(c);
    const spec = (c.P && c.P.spec) || {}, size = spec.unit_body_size || 1;
    return frameAt(posedToWorld(c, restSocketLocal(spec, size, name)), axesOf(c).r, UP);
  }

  function qbez(p0, p1, p2, t) {
    const o = 1 - t;
    return [
      o * o * p0[0] + 2 * o * t * p1[0] + t * t * p2[0],
      o * o * p0[1] + 2 * o * t * p1[1] + t * t * p2[1],
      o * o * p0[2] + 2 * o * t * p1[2] + t * t * p2[2]
    ];
  }

  function emitBezierTube(B, W, pa, mat, k, shade, carve, nSeg) {
    const p0 = pa.p0, p1 = pa.p1, p2 = pa.p2, ra = pa.ra, rb = pa.rb;
    const n = nSeg || 8;
    let prev = W(p0), prevR = ra;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const pw = W(qbez(p0, p1, p2, t));
      const r = ra + (rb - ra) * t;
      B.cone(prev, prevR, pw, r, mat, k, shade, carve);
      prev = pw; prevR = r;
    }
  }

  function isSpineBody(part) {
    return part && part.prim === 'bezier_tube' && (part.socket === 'spine' || part.name === 'body');
  }

  function emitPart(B, c, part, sideSign) {
    const pr = part.prim, pa = part.params || {}, bl = part.blend || {};
    const k = (bl.k != null) ? bl.k : 0.03;
    const carve = bl.mode === 'smooth_subtract';
    const mat = MAT.ACCENT;
    const shade = 1;
    const sockName = resolveSocketName(part, sideSign);
    const F = getSocketFrame(c, sockName);
    const flip = (p) => [p[0] * sideSign, p[1], p[2]];
    const W = (p) => part.socket ? xformPoint(F, flip(p)) : posedToWorld(c, flip(p));
    const row0 = sideSign < 0 ? [-F.r[0], F.r[1], -F.r[2]] : F.r;
    const row1 = F.u;
    if (pr === 'round_cone' || pr === 'tapered_capsule') {
      B.cone(W(pa.a), pa.ra, W(pa.b), pa.rb, mat, k, shade, carve);
    } else if (pr === 'ellipsoid') {
      B.ell(W(pa.c), pa.r, row0, row1, mat, k, shade, carve);
    } else if (pr === 'rounded_box') {
      B.box(W(pa.c), pa.half, pa.r || 0.008, row0, row1, mat, k, shade, carve);
    } else if (pr === 'shell') {
      const t = pa.t != null ? pa.t : 0.012;
      const cc = pa.c ? W(pa.c) : (part.socket ? xformPoint(F, [0, 0, 0]) : posedToWorld(c, flip([0, 1.15, -0.05])));
      const rr = pa.r || [0.22, 0.28, 0.08];
      B.shellEll(cc, rr, row0, row1, t, mat, k, shade, carve);
    } else if (pr === 'torus') {
      const cc = pa.c ? W(pa.c) : (part.socket ? xformPoint(F, [0, 0, 0]) : posedToWorld(c, flip([0, 1, 0])));
      B.torus(cc, pa.R || 0.12, pa.r || 0.02, row0, row1, mat, k, shade, carve);
    } else if (pr === 'bezier_tube') {
      emitBezierTube(B, W, pa, mat, k, shade, carve, 8);
    }
  }

  function emitSpecAttachments(c, B, skipFn) {
    const parts = (c.P.spec && c.P.spec.parts) || [];
    for (const part of parts) {
      if (skipFn && skipFn(part)) continue;
      const count = part.count || 1;
      for (let n = 0; n < count; n++) {
        emitPart(B, c, part, 1);
        if (part.mirror) emitPart(B, c, part, -1);
      }
    }
  }

  function emitLegs(c, B, poseFn) {
    const W = poseFn || bodyToWorld;
    const legs = (c.P.spec && c.P.spec.legs) || [];
    for (let i = 0; i < legs.length; i++) {
      const lg = legs[i];
      const sides = lg.mirror ? [-1, 1] : [1];
      for (const side of sides) {
        const ft = c.feet[i * 2 + (side > 0 ? 1 : 0)];
        const hipW = W.call ? W(c, [lg.hip[0] * side, lg.hip[1], lg.hip[2]]) : W([lg.hip[0] * side, lg.hip[1], lg.hip[2]]);
        const poleW = dirToWorld(c, lg.pole || [0, 0, 1]);
        const iks = S.ik(hipW, ft.pos, lg.L1, lg.L2, add(hipW, poleW));
        B.cone(hipW, lg.radius_hip, iks.knee, lg.radius_knee, MAT.LEGS, lg.k || 0.03, 1);
        B.cone(iks.knee, lg.radius_knee, iks.end, lg.radius_foot, MAT.LEGS, lg.k || 0.03, 1);
      }
    }
  }

  function emitBiped(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 1;
    B.reset();
    B.ref = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const ax = axesOf(c);
    const hipY = (spec.legs && spec.legs[0] && spec.legs[0].hip[1]) || 0.85 * size;
    const pelvis = bodyToWorld(c, [0, hipY, 0]);
    const chest = bodyToWorld(c, [0, hipY + 0.32 * size, 0.02]);
    const head = bodyToWorld(c, [0, hipY + 0.62 * size, 0.02]);
    B.ell(pelvis, [0.14 * size, 0.1 * size, 0.1 * size], ax.r, UP, MAT.BODY, 0.04, 1);
    B.ell(chest, [0.16 * size, 0.2 * size, 0.12 * size], ax.r, UP, MAT.BODY, 0.05, 1);
    B.ell(head, [0.1 * size, 0.11 * size, 0.1 * size], ax.r, UP, MAT.BODY, 0.03, 1);
    const distPhase = (c.time || 0) * (P.speed || 0) / Math.max(P.stride || 0.5, 1e-6);
    const armAmp = 0.12 * size;
    const zSwing = armAmp * Math.sin(Math.PI * 2 * distPhase);
    const shR = bodyToWorld(c, [0.2 * size, hipY + 0.38 * size, 0]);
    const shL = bodyToWorld(c, [-0.2 * size, hipY + 0.38 * size, 0]);
    const hdR = bodyToWorld(c, [0.32 * size, hipY + 0.02 * size, 0.05 + zSwing]);
    const hdL = bodyToWorld(c, [-0.32 * size, hipY + 0.02 * size, 0.05 - zSwing]);
    B.cone(shR, 0.045 * size, hdR, 0.03 * size, MAT.LEGS, 0.02, 1);
    B.cone(shL, 0.045 * size, hdL, 0.03 * size, MAT.LEGS, 0.02, 1);
    B.ell(hdR, [0.032 * size, 0.036 * size, 0.04 * size], ax.r, UP, MAT.LEGS, 0.012, 1);
    B.ell(hdL, [0.032 * size, 0.036 * size, 0.04 * size], ax.r, UP, MAT.LEGS, 0.012, 1);
    const axR = ax.r, axU = UP;
    c._sockets = {
      body: makeBodyFrame(c),
      pelvis: frameAt(pelvis, axR, axU),
      chest: frameAt(chest, axR, axU),
      head: frameAt(head, axR, axU),
      'shoulder.R': frameAt(shR, axR, axU),
      'shoulder.L': frameAt(shL, axR, axU),
      'hand.R': frameAt(hdR, axR, axU),
      'hand.L': frameAt(hdL, axR, axU),
      'spine.2': frameAt(bodyToWorld(c, [0, hipY + 0.28 * size, -0.06]), axR, axU),
      'spine.end': frameAt(pelvis, axR, axU)
    };
    c._handSockets = { R: hdR, L: hdL };
    emitLegs(c, B, bodyToWorld);
    emitSpecAttachments(c, B);
    B.finalize();
    return B;
  }

  function emitCrawler(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 1;
    B.reset();
    B.ref = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const ax = axesOf(c);
    const thorax = bodyToWorld(c, [0, 0.22 * size / 0.8, 0.05]);
    B.ell(thorax, [0.16 * size, 0.12 * size, 0.22 * size], ax.r, UP, MAT.BODY, 0.05, 1);
    const head = bodyToWorld(c, [0, 0.22 * size / 0.8, 0.28]);
    B.ell(head, [0.1 * size, 0.09 * size, 0.12 * size], ax.r, UP, MAT.BODY, 0.04, 1);
    const axR = ax.r;
    c._sockets = {
      body: makeBodyFrame(c),
      chest: frameAt(thorax, axR, UP),
      head: frameAt(head, axR, UP),
      thorax: frameAt(thorax, axR, UP)
    };
    emitLegs(c, B, bodyToWorld);
    emitSpecAttachments(c, B);
    B.finalize();
    return B;
  }

  function updateQuadPose(c) {
    const spec = c.P.spec, legs = spec.legs || [];
    if (legs.length < 2 || !c.feet) { c._pitch = 0; c._roll = 0; return; }
    const y = (i, side) => {
      const ft = c.feet[i * 2 + (side > 0 ? 1 : 0)];
      return ft ? ft.pos[1] : (c.P.bodyY || 0.36);
    };
    const yF = 0.5 * (y(0, -1) + y(0, 1));
    const yH = 0.5 * (y(1, -1) + y(1, 1));
    const yL = 0.5 * (y(0, -1) + y(1, -1));
    const yR = 0.5 * (y(0, 1) + y(1, 1));
    const wheelbase = Math.max(0.15, Math.abs((legs[0].hip[2] || 0) - (legs[1].hip[2] || 0)));
    const stance = Math.max(0.15, 2 * Math.abs(legs[0].hip[0] || 0.16));
    c._pitch = clamp(Math.atan2(yF - yH, wheelbase), -0.25, 0.25);
    c._roll = clamp(Math.atan2(yR - yL, stance), -0.25, 0.25);
  }

  function emitQuadruped(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 1;
    updateQuadPose(c);
    B.reset();
    B.ref = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const W = (p) => posedToWorld(c, p);
    const chestL = [0, P.bodyY + 0.04, 0.16];
    const pelvisL = [0, P.bodyY + 0.02, -0.16];
    const headL = [0, P.bodyY + 0.12, 0.42];
    const neckL = [0, P.bodyY + 0.08, 0.30];
    const chest = W(chestL), pelvis = W(pelvisL), head = W(headL), neck = W(neckL);
    // Body axes from posed chest→pelvis so a mild spine flex reads in the silhouette.
    let fB = norm(sub(chest, pelvis));
    if (len(fB) < 1e-6) fB = axesOf(c).f;
    let rB = norm(cross(UP, fB));
    if (len(rB) < 1e-6) rB = axesOf(c).r;
    const uB = norm(cross(fB, rB));
    B.ell(chest, [0.16 * size, 0.13 * size, 0.20 * size], rB, uB, MAT.BODY, 0.05, 1);
    B.ell(pelvis, [0.15 * size, 0.13 * size, 0.18 * size], rB, uB, MAT.BODY, 0.045, 1);
    B.cone(chest, 0.06 * size, neck, 0.045 * size, MAT.BODY, 0.03, 1);
    B.ell(head, [0.09 * size, 0.08 * size, 0.13 * size], rB, uB, MAT.BODY, 0.03, 1);
    const endL = [0, P.bodyY, -0.32];
    c._sockets = {
      body: makeBodyFrame(c),
      chest: frameAt(chest, rB, uB),
      pelvis: frameAt(pelvis, rB, uB),
      head: frameAt(head, rB, uB),
      'spine.2': frameAt(W([0, P.bodyY + 0.04, 0]), rB, uB),
      'spine.end': frameAt(W(endL), rB, uB),
      'shoulder.R': frameAt(W([0.16 * size, P.bodyY, 0.24]), rB, uB),
      'shoulder.L': frameAt(W([-0.16 * size, P.bodyY, 0.24]), rB, uB),
      'hip.R': frameAt(W([0.16 * size, P.bodyY, -0.24]), rB, uB),
      'hip.L': frameAt(W([-0.16 * size, P.bodyY, -0.24]), rB, uB)
    };
    emitLegs(c, B, posedToWorld);
    emitSpecAttachments(c, B);
    B.finalize();
    return B;
  }

  function updateFlight(c, dt, world) {
    const P = c.P, size = (P.spec && P.spec.unit_body_size) || 1;
    const v = P.speed * ((world && world.speedMul) != null ? world.speedMul : 1);
    const g = 9.81;
    const wr = c.yawRate || 0;
    const Rinst = Math.abs(wr) > 1e-4 ? Math.abs(v / wr) : 1e9;
    const bankMag = Math.atan((v * v) / (g * Math.max(Rinst, 0.25)));
    c._bank = clamp(-Math.sign(wr || 0) * bankMag, -0.7, 0.7);
    const hover = v < 0.08;
    const beat = P.wingBeatLen || 0.45;
    // Distance-driven when moving; fixed-dt hover flap when almost still.
    P.wingRate = hover ? (P.hoverFlapHz || 1.4) : (v / beat);
    const bob = hover ? 0.05 * size * Math.sin(c.time * 2.2) : 0.03 * size * Math.sin(c.wingPhase);
    const perch = hover ? 0.42 * size : 0.82 * size;
    c._alt = perch + bob;
    c._pitch = hover ? (0.18 + 0.06 * Math.sin(c.wingPhase)) : (0.06 * Math.sin(c.wingPhase) - 0.15 * Math.abs(c._bank));
  }

  function emitFlyer(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 1;
    if (c._alt == null) updateFlight(c, 0, { speedMul: 1 });
    B.reset();
    B.ref = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const W = (p) => posedToWorld(c, p);
    const chest = W([0, 0, 0]);
    const head = W([0, 0.06, 0.28]);
    const tail = W([0, 0.0, -0.35]);
    const ax = { r: [Math.cos(c.yaw), 0, -Math.sin(c.yaw)], f: c.fwd(), u: UP };
    // Reconstruct posed right/up from chest and a nearby point
    const rW = norm(sub(W([0.2, 0, 0]), chest));
    const uW = norm(sub(W([0, 0.2, 0]), chest));
    B.ell(chest, [0.12 * size, 0.09 * size, 0.22 * size], rW, uW, MAT.BODY, 0.05, 1);
    B.ell(head, [0.07 * size, 0.06 * size, 0.10 * size], rW, uW, MAT.BODY, 0.03, 1);
    B.cone(chest, 0.05 * size, tail, 0.02 * size, MAT.BODY, 0.03, 1);
    // Wings: three vanes per side, flap about the body forward axis. Phase is distance/airspeed driven.
    const ang = P.wingAngle + P.wingFlap * Math.sin(c.wingPhase);
    const span = P.wingSpan || 0.62 * size;
    for (const side of [-1, 1]) {
      const root = W([0.10 * size * side, 0.02, 0.02]);
      // Local flap: rotate "out + up" around forward
      const oLocal = [side * Math.cos(ang), Math.sin(ang), 0];
      const tipDir = norm(sub(W([oLocal[0], oLocal[1], oLocal[2]]), W([0, 0, 0])));
      for (let v = 0; v < 3; v++) {
        const sweep = (v - 0.4) * 0.22;
        const dirv = norm(add(tipDir, mul(c.fwd(), -sweep)));
        const lenv = span * (1 - 0.16 * v);
        const vr = Math.max(0.01, 0.022 * size);
        B.cone(root, vr * 1.3, madd(root, dirv, lenv), vr * (0.9 - 0.2 * v), MAT.ACCENT, v === 0 ? 0.03 : 0.04, 1 - 0.08 * v);
      }
    }
    const wR = W([0.12, 0.02, 0]), wL = W([-0.12, 0.02, 0]);
    c._sockets = {
      body: makeBodyFrame(c),
      chest: frameAt(chest, rW, uW),
      head: frameAt(head, rW, uW),
      tail: frameAt(tail, rW, uW),
      crest: frameAt(W([0, 0.12, 0.22]), rW, uW),
      'wing.R': frameAt(wR, rW, uW),
      'wing.L': frameAt(wL, rW, uW)
    };
    emitSpecAttachments(c, B);
    B.finalize();
    return B;
  }

  function buildSerpentCenterline(c) {
    const P = c.P, spec = P.spec, size = spec.unit_body_size || 1;
    const bodyPart = ((spec.parts || []).find(isSpineBody)) || null;
    const pa = (bodyPart && bodyPart.params) || { p0: [0, 0.12 * size, 0.5 * size], p1: [0, 0.12 * size, 0], p2: [0, 0.12 * size, -0.5 * size], ra: 0.08 * size, rb: 0.02 * size };
    const n = 10;
    const amp = P.waveAmp || 0.14 * size;
    const lam = Math.max(P.waveLen || 0.8 * size, 1e-3);
    const phase = (c.dist || 0) / lam;
    const pts = [];
    let length = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = qbez(pa.p0, pa.p1, pa.p2, t);
      // arc-length proxy along rest z-span
      const s = t * Math.max(Math.abs(pa.p0[2] - pa.p2[2]), 0.5);
      p[0] += amp * Math.sin(Math.PI * 2 * (s / lam - phase));
      p[1] += 0.25 * amp * Math.sin(Math.PI * 2 * (s / lam - phase) + 0.6);
      pts.push(p);
      if (i > 0) length += len(sub(p, pts[i - 1]));
    }
    const ra = pa.ra, rb = pa.rb;
    return { pts, ra, rb, bodyPart };
  }

  function emitSerpentine(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 1;
    B.reset();
    B.ref = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const { pts, ra, rb, bodyPart } = buildSerpentCenterline(c);
    const W = (p) => bodyToWorld(c, p);
    const world = pts.map(W);
    for (let i = 0; i < world.length - 1; i++) {
      const t0 = i / (world.length - 1), t1 = (i + 1) / (world.length - 1);
      B.cone(world[i], ra + (rb - ra) * t0, world[i + 1], ra + (rb - ra) * t1, MAT.BODY, 0.04, 1);
    }
    // RMF-ish frames along the live spine (double-reflection light: project previous right).
    const frames = [];
    let rPrev = axesOf(c).r;
    for (let i = 0; i < world.length; i++) {
      const f = (i < world.length - 1) ? norm(sub(world[i + 1], world[i])) : (i > 0 ? norm(sub(world[i], world[i - 1])) : c.fwd());
      let r = sub(rPrev, mul(f, (rPrev[0] * f[0] + rPrev[1] * f[1] + rPrev[2] * f[2])));
      if (len(r) < 1e-6) r = cross(UP, f);
      r = norm(r);
      const u = norm(cross(f, r));
      frames.push(frameAt(world[i], r, u));
      rPrev = r;
    }
    const headF = frames[0], midF = frames[Math.floor(frames.length / 2)], tailF = frames[frames.length - 1];
    B.ell(headF.o, [0.07 * size, 0.06 * size, 0.10 * size], headF.r, headF.u, MAT.BODY, 0.03, 1);
    c._sockets = {
      body: makeBodyFrame(c),
      head: headF,
      spine: midF,
      'spine.2': midF,
      'spine.end': tailF,
      tail: tailF
    };
    // Spine bezier is the rest centerline already emitted as the wavy body.
    emitSpecAttachments(c, B, isSpineBody);
    B.finalize();
    return B;
  }

  function updateSlime(c, dt, world) {
    const P = c.P, size = (P.spec && P.spec.unit_body_size) || 0.8;
    const v = P.speed * ((world && world.speedMul) != null ? world.speedMul : 1);
    const k = 1 + 0.45 * clamp(v / 0.5, 0, 1);
    c._squash = k; // along travel (z); across = 1/sqrt(k)
    const across = 1 / Math.sqrt(k);
    const targets = [
      [0, 0.10 * size, 0],
      [0, 0.09 * size * k, 0.16 * size * k],
      [0, 0.08 * size * k, -0.14 * size * k],
      [0.10 * size * across, 0.08 * size, 0.02],
      [-0.10 * size * across, 0.08 * size, 0.02]
    ];
    if (!c._blobs) {
      c._blobs = targets.map(t => ({ p: t.slice(), vel: [0, 0, 0] }));
    }
    const omega = 9, zeta = 0.55, a = omega * omega, b = 2 * zeta * omega;
    for (let i = 0; i < targets.length; i++) {
      const bl = c._blobs[i], tgt = targets[i];
      for (let j = 0; j < 3; j++) {
        const acc = -a * (bl.p[j] - tgt[j]) - b * bl.vel[j];
        bl.vel[j] += acc * dt;
        bl.p[j] += bl.vel[j] * dt;
      }
    }
  }

  function emitSlime(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 0.8;
    if (!c._blobs) updateSlime(c, 0, { speedMul: 1 });
    B.reset();
    B.ref = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const k = c._squash || 1, across = 1 / Math.sqrt(k);
    const ax = axesOf(c);
    const W = (p) => bodyToWorld(c, p);
    const radii = [
      [0.16 * size * across, 0.11 * size * k, 0.16 * size * k],
      [0.11 * size * across, 0.09 * size * k, 0.12 * size * k],
      [0.12 * size * across, 0.08 * size * k, 0.12 * size * k],
      [0.09 * size * across, 0.08 * size, 0.09 * size],
      [0.09 * size * across, 0.08 * size, 0.09 * size]
    ];
    const blobs = c._blobs || [];
    for (let i = 0; i < blobs.length; i++) {
      const cc = W(blobs[i].p);
      B.ell(cc, radii[i] || radii[0], ax.r, UP, MAT.BODY, 0.07, 1);
    }
    const core = W(blobs[0] ? blobs[0].p : [0, 0.1 * size, 0]);
    const front = W(blobs[1] ? blobs[1].p : [0, 0.1 * size, 0.16 * size]);
    const back = W(blobs[2] ? blobs[2].p : [0, 0.08 * size, -0.14 * size]);
    c._sockets = {
      body: makeBodyFrame(c),
      core: frameAt(core, ax.r, UP),
      front: frameAt(front, ax.r, UP),
      back: frameAt(back, ax.r, UP)
    };
    emitSpecAttachments(c, B);
    B.finalize();
    return B;
  }

  function updateTurret(c, dt) {
    if (c._baseYaw == null) c._baseYaw = c.yaw;
    if (c._aimYaw == null) c._aimYaw = c._baseYaw;
    if (c._aimPitch == null) c._aimPitch = 0.15;
    const t = c.time, sd = c.seed || 0;
    // Deterministic circling "threat" the turret tracks (fixed-dt, seed-locked).
    const ox = 2.6 * Math.cos(t * 0.7 + sd * 4.1);
    const oz = 2.6 * Math.sin(t * 0.7 + sd * 4.1);
    const oy = 0.55 + 0.35 * Math.sin(t * 0.9 + sd * 2.2);
    const tgt = [c.x + ox, oy, c.z + oz];
    const tgtV = [-2.6 * 0.7 * Math.sin(t * 0.7 + sd * 4.1), 0.35 * 0.9 * Math.cos(t * 0.9 + sd * 2.2), 2.6 * 0.7 * Math.cos(t * 0.7 + sd * 4.1)];
    const muzzle = [c.x, 0.6, c.z];
    const d = sub(tgt, muzzle);
    const s = 8; // projectile speed (world units / s)
    const vv = tgtV[0] * tgtV[0] + tgtV[1] * tgtV[1] + tgtV[2] * tgtV[2];
    const A = vv - s * s;
    const Bco = 2 * (d[0] * tgtV[0] + d[1] * tgtV[1] + d[2] * tgtV[2]);
    const Cco = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    let leadT = 0;
    const disc = Bco * Bco - 4 * A * Cco;
    if (A !== 0 && disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-Bco - sqrtD) / (2 * A), t2 = (-Bco + sqrtD) / (2 * A);
      const cand = [t1, t2].filter(x => x > 1e-4);
      leadT = cand.length ? Math.min.apply(null, cand) : 0;
    }
    const aimPt = leadT > 0 ? add(tgt, mul(tgtV, leadT)) : tgt;
    const dx = aimPt[0] - muzzle[0], dy = aimPt[1] - muzzle[1], dz = aimPt[2] - muzzle[2];
    const desYaw = Math.atan2(dx, dz);
    const desPitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.85);
    const maxRate = 2.5 * dt;
    const eY = wrapAngle(desYaw - c._aimYaw);
    const eP = desPitch - c._aimPitch;
    c._aimYaw += clamp(eY, -maxRate, maxRate);
    c._aimPitch += clamp(eP, -maxRate, maxRate);
  }

  function emitTurret(c) {
    const P = c.P, B = c.buf, spec = P.spec, size = spec.unit_body_size || 1;
    if (c._aimYaw == null) updateTurret(c, 0);
    B.reset();
    const baseYaw = (c._baseYaw != null) ? c._baseYaw : c.yaw;
    const fB = [Math.sin(baseYaw), 0, Math.cos(baseYaw)];
    const rB = [Math.cos(baseYaw), 0, -Math.sin(baseYaw)];
    B.ref = rB;
    const rootO = [c.x, 0, c.z];
    const yawO = [c.x, 0.4 * size, c.z];
    const fY = [Math.sin(c._aimYaw), 0, Math.cos(c._aimYaw)];
    const rY = [Math.cos(c._aimYaw), 0, -Math.sin(c._aimYaw)];
    const pitchO = [c.x, 0.55 * size, c.z];
    const cp = Math.cos(c._aimPitch), sp = Math.sin(c._aimPitch);
    // Pitch about right: fwd tilts up.
    const fP = [fY[0] * cp, sp, fY[2] * cp];
    const uP = norm(cross(fP, rY));
    const tipLocal = [0, 0, 0.75 * size];
    const tipO = [pitchO[0] + rY[0] * tipLocal[0] + uP[0] * tipLocal[1] + fP[0] * tipLocal[2],
      pitchO[1] + rY[1] * tipLocal[0] + uP[1] * tipLocal[1] + fP[1] * tipLocal[2],
      pitchO[2] + rY[2] * tipLocal[0] + uP[2] * tipLocal[1] + fP[2] * tipLocal[2]];
    c._sockets = {
      body: frameAt(rootO, rB, UP),
      root: frameAt(rootO, rB, UP),
      yaw: frameAt(yawO, rY, UP),
      pitch: frameAt(pitchO, rY, uP),
      'pitch.tip': frameAt(tipO, rY, uP)
    };
    emitSpecAttachments(c, B);
    B.finalize();
    return B;
  }

  const origEmit = S.Creature.prototype.emit;
  S.Creature.prototype.emit = function () {
    const plan = this.P && this.P.specPlan;
    if (plan === 'biped') return emitBiped(this);
    if (plan === 'crawler') return emitCrawler(this);
    if (plan === 'quadruped') return emitQuadruped(this);
    if (plan === 'flyer') return emitFlyer(this);
    if (plan === 'serpentine') return emitSerpentine(this);
    if (plan === 'slime') return emitSlime(this);
    if (plan === 'turret') return emitTurret(this);
    return origEmit.call(this);
  };

  const origStep = S.Creature.prototype.step;
  S.Creature.prototype.step = function (dt, world) {
    const plan = this.P && this.P.specPlan;
    if (this.P && this.P.rooted) {
      if (this._baseX == null) { this._baseX = this.x; this._baseZ = this.z; this._baseYaw = this.yaw; }
      this.time += dt;
      updateTurret(this, dt);
      this.x = this._baseX; this.z = this._baseZ;
      this.yaw = this._baseYaw; this.yawRate = 0;
      return 0;
    }
    const speed = origStep.call(this, dt, world);
    if (plan === 'flyer') updateFlight(this, dt, world);
    if (plan === 'slime') updateSlime(this, dt, world);
    return speed;
  };

  const origCenter = S.Creature.prototype.center;
  S.Creature.prototype.center = function () {
    if (this._sockets && this._sockets.chest) {
      const o = this._sockets.chest.o; return [o[0], o[1], o[2]];
    }
    if (this._sockets && this._sockets.core) {
      const o = this._sockets.core.o; return [o[0], o[1], o[2]];
    }
    if (this._sockets && this._sockets.head) {
      const o = this._sockets.head.o; return [o[0], o[1], o[2]];
    }
    if (this.P && this.P.specPlan === 'flyer') return [this.x, this._alt != null ? this._alt : this.P.bodyY, this.z];
    if (this.P && this.P.specPlan === 'turret') return [this.x, 0.5, this.z];
    if (this.P && this.P.specPlan) return [this.x, this.P.centerY || 0.4, this.z];
    return origCenter.call(this);
  };

  function create(spec, opts) {
    const P = compilePheno(spec);
    const c = new S.Creature(P, opts || { seed: 3.7, yaw: 0.6 });
    c.specName = P.name;
    return c;
  }

  root.Spec = { IMPLEMENTED, KNOWN_PLANS, gateSpec, compilePheno, create, bodyToWorld, posedToWorld, getSocketFrame, resolveSocketName, xformPoint };
})(typeof window !== 'undefined' ? window : globalThis);
