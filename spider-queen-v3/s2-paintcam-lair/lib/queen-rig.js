// Painted Queen rig (sq-v3-s2.7; s2.8 adds the two character performances at the bottom: 'rear' = Sovereign Rear-Up, 'preen' = Claw-Sharpen): builds frontgait (ST.FG / window.FG) figures from the hand-cut painted parts in assets/queen/parts/.
// Look Mode: Painted Pixels. Visual Floor: refs/spider-queen-v3-ref.jpg (assets/queen/spider-queen-painted.png = ?queen=static).
// Every pixel drawn comes from the approved painting; frontgait only rotates/translates the parts (body + abdomen stay locked).
(function () {
  const P = window.SQ_QUEEN_PARTS;
  const R = { ok: false, err: '', imgs: {}, spec: null, loaded: 0, total: 0 };
  window.QRIG = R;
  // gait tuned for the lair: the Queen scuttles fast (about 190 px/s on screen), so the half-cycle is short and the steps are small.
  R.TUNE = { period: 0.10, stride: 56, bob: 7, idleSway: 3 };   // tuned with the lab foot-slip sweep (period 0.10 s half-cycle, stride 56 body px)
  // arm poses (radians) deliberately smaller than the frontgait defaults: the arms are painted pieces that sit ON the torso, so a modest swing reads as
  // a strike without opening the shoulder socket. L+ raises out-and-up, R- raises out-and-up.
  R.POSES = {
    bite: { Lu: 0.42, Ll: 0.55, Ru: -0.22, Rl: 0.16 },
    web:  { Lu: 0.62, Ll: 0.14, Ru: -0.62, Rl: -0.14 },
    venom: { Lu: 0.12, Ll: 0.14, Ru: -0.85, Rl: 0.3 },
    storm: { Lu: 0.9, Ll: 0.16, Ru: -0.9, Rl: -0.16 }
  };
  R.load = function (base) {
    if (!P || !window.FG) { R.err = 'missing parts spec or frontgait'; return; }
    base = base || 'assets/queen/parts/';
    const names = ['body', 'head'].concat(Object.keys(P.legs), ['armL_upper', 'armL_lower', 'armR_upper', 'armR_lower']);
    R.total = names.length;
    names.forEach(n => { const im = new Image(); im.onload = () => { if (++R.loaded === R.total) build(); }; im.onerror = () => { R.err = 'failed ' + n; }; im.src = base + n + '.png'; R.imgs[n] = im; });
  };
  function build() {
    const I = R.imgs, legs = {};
    for (const n of Object.keys(P.legs)) { const l = P.legs[n]; legs[n] = { img: I[n], crop: l.crop, hip: l.hip, tip: l.tip, hipLocal: l.hipLocal, layer: l.layer, side: l.side }; }
    const arm = (s, k) => { const a = P.arms[s][k]; return { img: I['arm' + s + '_' + k], crop: a.crop, pivot: a.pivot, pivotLocal: a.pivotLocal, tip: a.tip }; };
    R.spec = {
      body: I.body, size: P.size, origin: P.origin, legs, groups: P.groups,
      head: { img: I.head, crop: P.head.crop, pivot: P.head.pivot, pivotLocal: P.head.pivotLocal },
      arms: { L: { upper: arm('L', 'upper'), lower: arm('L', 'lower') }, R: { upper: arm('R', 'upper'), lower: arm('R', 'lower') } },
      trail: false, period: R.TUNE.period, stride: R.TUNE.stride, bob: R.TUNE.bob, idleSway: R.TUNE.idleSway, poses: R.POSES
    };
    R.ok = true;
  }
  // claw tips as frontgait draws them (same maths as frontgait drawLeg): used for the planted-claw shadow ticks and the foot-slip check.
  // returns { leg: { wx, wy (rendered claw tip, world), px, py (the plant it should sit on), err (px), planted } }
  R.tips = function (F, s) {
    const o = R.spec.origin, out = {}, face = F.face >= 0 ? 1 : -1, bobY = F._bob * s;
    for (const n in F._legs) {
      const L = F._legs[n]; if (!L.plant) continue;
      const hx = (L.hip[0] - o[0]) * s, hy = (L.hip[1] - o[1]) * s + bobY, tx = face * (L.plant[0] - F.x), ty = L.plant[1] - F.y;
      const ang = Math.atan2(ty - hy, tx - hx), len = Math.hypot(tx - hx, ty - hy) || 1, rest = L.restLen * s;
      const st = Math.max(0.84, Math.min(1.16, len / rest)), rx = hx + Math.cos(ang) * st * rest, ry = hy + Math.sin(ang) * st * rest;
      const wx = F.x + face * rx, wy = F.y + ry;
      out[n] = { wx, wy, px: L.plant[0], py: L.plant[1], err: Math.hypot(wx - L.plant[0], wy - L.plant[1]), planted: !L.swinging && !(L._lift > 0.02) };
    }
    return out;
  };
  R.create = function () { const F = window.FG.create(R.spec); return F; };
  // ======================================================================= s2.8 performances (Look Mode: Painted Pixels, same painted parts, no new art)
  // Two authored moves layered on top of frontgait AFTER F.step(): they only drive frontgait's own state (arm angles, head look, bob, leg plants) and a tiny
  // whole-sprite transform (scale about the ground point, small lean, small jolt). Order per tick:  R.perfPre(P,F) -> F.step(dt) -> R.perfPost(P,F,s,dt).
  //   'rear'  Sovereign Rear-Up: coil, rise on the back legs, outer front legs fan up, both arms flare, crown tilt + eye glint, hold with a tremble, SLAM.
  //   'preen' Claw-Sharpen: she settles back, front legs lift a little, forearms cross and the claws rub, abdomen pulses, then a proud chin-lift.
  const sm = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const seg = (t, a, b) => sm((t - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  R.EYES = [[341, 122], [375, 119]];           // eye centres in body px (from head.png)
  // legs lifted for the rear-up / preen: [leg, direction angle (rad, local y down), reach (x rest length)]
  const FANS = [['L1', -2.58, 1.0], ['L2', -2.25, 1.0], ['R5', -0.55, 1.0], ['R4', -0.88, 1.0]];
  R.DUR = { rear: 1.65, preen: 3.3 };
  R.newPerf = function () { return { kind: null, t: 0, fade: 1, saved: null, lifted: {}, fx: { sy: 1, rot: 0, dy: 0, glint: 0, shadowK: 1, thump: 0, pulse: 0 }, slam: false, thumpT: 0, count: { rear: 0, preen: 0 } }; };
  R.perfStart = function (P, kind) { if (!R.DUR[kind]) return false; P.kind = kind; P.t = 0; P.fade = 1; P.aborting = false; P.slamDone = false; P.count[kind]++; return true; };
  R.perfAbort = function (P) { if (P.kind === 'preen') P.aborting = true; };   // preen snaps back fast the instant the player moves; the rear-up always finishes (it is short)
  R.perfPre = function (P, F) {     // put the legs back to what frontgait computed (the raised plants are draw-only, so the walk cycle never inherits them)
    if (P.saved) { for (const n in P.saved) { const L = F._legs[n]; if (L) L.plant = P.saved[n]; } P.saved = null; }
    P.lifted = {}; for (const n in F._legs) F._legs[n]._lift = 0;
  };
  function liftLeg(P, F, n, ang, reach, amt, s, face) {
    const L = F._legs[n]; if (!L || amt <= 0.001) return;
    if (!P.saved) P.saved = {};
    const nat = L.plant ? L.plant.slice() : [F.x + face * (L.tip[0] - R.spec.origin[0]) * s, F.y + (L.tip[1] - R.spec.origin[1]) * s];
    P.saved[n] = L.plant;
    const o = R.spec.origin, hx = (L.hip[0] - o[0]) * s, hy = (L.hip[1] - o[1]) * s + F._bob * s, len = L.restLen * s * reach;
    const tx = F.x + face * (hx + Math.cos(ang) * len), ty = F.y + hy + Math.sin(ang) * len;
    L.plant = [lerp(nat[0], tx, amt), lerp(nat[1], ty, amt)];
    P.lifted[n] = amt; L._lift = amt;
  }
  R.perfPost = function (P, F, s, dt) {
    const fx = P.fx; fx.sy = 1; fx.rot = 0; fx.dy = 0; fx.glint = 0; fx.shadowK = 1; fx.pulse = 0; P.slam = false;
    if (P.thumpT > 0) { P.thumpT = Math.max(0, P.thumpT - dt / 0.22); }
    fx.thump = P.thumpT;
    if (!P.kind) return;
    const face = F.face >= 0 ? 1 : -1, T = R.DUR[P.kind];
    P.t += dt; const t = P.t;
    if (P.aborting) { P.fade = Math.max(0, P.fade - dt / 0.14); }
    if (t >= T || P.fade <= 0) { P.kind = null; P.aborting = false; return; }
    const f = P.fade;
    if (P.kind === 'rear') {
      const coil = seg(t, 0, .16) - seg(t, .16, .30), rise = seg(t, .14, .44), fall = seg(t, 1.06, 1.14);
      const r = rise * (1 - fall), hold = seg(t, .46, .56) * (1 - seg(t, 1.0, 1.06)), dip = seg(t, 1.14, 1.20) - seg(t, 1.20, 1.55);
      const tr = Math.sin(t * 41) * 0.035 * hold;
      const bw = seg(t, 0, .08) * (1 - seg(t, 1.45, 1.65));   // arm blend weight
      const Lu = 0.95 * r - 0.16 * coil + tr, Ll = 0.22 * r + tr * 0.6;
      F._uL = lerp(F._uL, Lu, bw); F._lL = lerp(F._lL, Ll, bw); F._uR = lerp(F._uR, -Lu, bw); F._lR = lerp(F._lR, -Ll, bw);
      // head: dips in the coil, then the crown tilts back proudly and sweeps slowly in the hold
      const look = 0.07 * coil - 0.17 * r + 0.07 * Math.sin((t - .45) * 3.3) * hold;
      F._look = lerp(F._look, look, 0.55 * bw);
      const mv = 1 - 0.35 * F._moving;   // caught mid-stride she rears a little less (the walking legs are busy), same read
      F._bob += (-22 * r * mv + 6 * coil + 6 * dip) * f;
      for (const [n, ang, reach] of FANS) liftLeg(P, F, n, ang, reach, r * mv * (n === 'L2' || n === 'R4' ? 0.96 : 1), s, face);
      fx.sy = 1 + 0.075 * r * mv - 0.03 * coil - 0.02 * dip; fx.glint = seg(t, .30, .46) * (1 - seg(t, 1.12, 1.45)) * (0.82 + 0.18 * Math.sin(t * 31));
      if (!P.slamDone && t >= 1.10) { P.slamDone = true; P.slam = true; P.thumpT = 1; fx.thump = 1; }
      fx.shadowK = 1 - 0.12 * r + 0.3 * P.thumpT; fx.dy = 3.2 * P.thumpT;
    } else {   // preen: Inspect-Claws & Crown-Toss. She settles back on her rear legs, drums the left front claws, lifts one hand then the other to inspect the claws (head follows,
      // fingers flex), her abdomen swells with a slow pulse, then a proud crown toss with a glint. Arms stay inside their safe range (the painted forearm pieces have flat cut
      // ends, so no deep elbow folds).
      const inn = seg(t, 0, .45), out = 1 - seg(t, 2.95, 3.3), w = inn * out * f;
      const rub = seg(t, .25, .7) * (1 - seg(t, 2.5, 2.95)) * f, osc = Math.sin(Math.PI * 2 * 2.8 * (t - .25)), flex = Math.sin(Math.PI * 2 * 1.6 * (t - .3));
      const wL = seg(t, .28, .65) * (1 - seg(t, 1.35, 1.75)) * f, wR = seg(t, 1.3, 1.7) * (1 - seg(t, 2.45, 2.85)) * f, k = 0.5 * Math.min(1, (wL + wR) * 3 + .05);
      F._uL = lerp(F._uL, 0.72 * wL + 0.05 * flex * wL, k); F._lL = lerp(F._lL, 0.50 * wL + 0.2 * flex * wL, k);
      F._uR = lerp(F._uR, -0.72 * wR - 0.05 * flex * wR, k); F._lR = lerp(F._lR, -0.50 * wR - 0.2 * flex * wR, k);
      const toss = seg(t, 2.1, 2.3) - seg(t, 2.3, 2.55) * 1.35 + seg(t, 2.55, 2.95) * 0.35;   // chin up, quick toss past, settle
      const look = 0.12 * wL - 0.12 * wR + 0.07 * (1 - wL - wR) * rub * Math.sin(t * 2.2) - 0.18 * Math.max(0, toss) + 0.1 * Math.min(0, toss);
      F._look = lerp(F._look, look, 0.14 * Math.min(1, w * 4));
      F._bob += (5 * inn + 2 * Math.sin(Math.PI * 2 * 1.5 * t) * rub) * out * f;
      const lw = 0.55 * rub;                                    // front claws drum (alternating taps)
      liftLeg(P, F, 'L1', -2.4 + 0.12 * osc, 1.0, lw, s, face); liftLeg(P, F, 'L2', -2.0 - 0.12 * osc, 1.0, lw, s, face);
      fx.rot = 0.03 * face * w; fx.sy = 1 - 0.015 * w + 0.02 * Math.sin(Math.PI * 2 * 1.5 * t) * rub; fx.pulse = rub;
      fx.glint = 0.6 * seg(t, 2.05, 2.25) * (1 - seg(t, 2.6, 3.05));
    }
  };
  // golden eye-glint light (additive, on the painted face only): called right after F.draw2d(ctx, ox, oy, ...) with the same ctx/origin
  R.drawGlint = function (ctx, F, g, s, ox, oy) {
    if (g <= 0.01) return;
    const o = R.spec.origin, hp = R.spec.head.pivot, c = Math.cos(F._look), sn = Math.sin(F._look), face = F.face >= 0 ? 1 : -1;
    const bx = ox + F._hitX + F._swayX * s, by = oy + F._hitY;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const e of R.EYES) {
      const dx = e[0] - hp[0], dy = e[1] - hp[1], px = hp[0] + dx * c - dy * sn, py = hp[1] + dx * sn + dy * c;
      const X = bx + face * (px - o[0]) * s, Y = by + (py - o[1]) * s + F._bob * s, r = 15 * s;
      const gr = ctx.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, 'rgba(255,236,150,' + (0.85 * g).toFixed(3) + ')'); gr.addColorStop(0.35, 'rgba(255,196,64,' + (0.4 * g).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,160,30,0)');
      ctx.fillStyle = gr; ctx.fillRect(X - r, Y - r, r * 2, r * 2);
    }
    ctx.restore();
  };

})();
