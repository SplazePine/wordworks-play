// SOURCE PIN: copied verbatim from /workspace/gamedevbot/games/spider-queen/web/tools/movespell/frontgait.js (v1.2) | sha256 2c82053655df18b77c5601c8ab2638551cd66a436af9a3c2cdd6e3863bef67ac | copied 2026-11-29 | only change: 1 line `F._legs = legs;` after scaleFor() so tests can read claw-tip plants (foot-slip check)
// ===== movespell/frontgait.js: FRONT-VIEW GAIT, locked-body walk for a front-facing figure =====
// WHY: Movespell walk.js is built for top-down figures (`view top` yaws the whole puppet in the
//   screen plane). A front-facing arachne (or any portrait-style walker) cannot use that: the
//   painted torso would spin or get resliced. This brick keeps the torso (and abdomen) as a locked,
//   never-rotated, never-resliced layer and animates only separate parts: legs at the hips, and —
//   optionally — a head at the neck and 2-bone arms at the shoulders/elbows. Planted feet, a body
//   bob while moving, an idle sway at rest, a gentle head look, and arm gestures live here.
// TALKS TO: the game (ST.FG.create(spec) -> a live figure: step / draw2d / hit / gesture / off).
//   Optional Movespell lifesigns are NOT required; mood, health, hit-flinch and an opt-in trail
//   live here so a front-view walker can stand on its own. Trails are OFF by default (Splaze /
//   Splazebot: enable `trail` only when it fits the creature — poison, fire, holy, stone, blood or water).
//   Head and arms are OPTIONAL. Omit spec.head / spec.arms and the brick is a legs-only walker
//   with a single locked body layer (the Step 9 contract). Rage (F.mood) sharpens head and arm motion.
// DOES NOT: yaw the body, cut or heal the body sprite, or replace walk.js for top-down figs.
// Use:
//   const F = ST.FG.create(spec);          // or FG.create(spec) if loaded standalone
//   F.x, F.y, F.face, F.vx, F.vy           // origin in caller units; face is +1 / -1 (a flip, not a yaw)
//   F.mood, F.health, F.hit([dx,dy]), F.gesture("bite"|"web"|"venom"|"storm"|"swing"|"shoot"|"cast"|"heal"|"bash"|null)
//   each frame: F.step(dt); F.draw2d(ctx, sx, sy, { px })
//   px = drawn height of the body image in pixels (the locked layer is scaled uniformly)
// spec: { body: Image, size:[w,h], origin:[ox,oy], spinner:[sx,sy],
//         legs: { NAME: { img, crop:[x0,y0,x1,y1], hip:[x,y], tip:[x,y],
//                         hipLocal, tipLocal, layer:'back'|'front', side, restLen } },
//         groups: [[names...],[names...]],  // default: two alternating tetrapod groups
//         head: { img, crop, pivot, pivotLocal } | null,          // OPTIONAL
//         arms: { L:{ upper:{img,pivot,pivotLocal,tip}, lower:{...} },
//                 R:{ ... } } | null,                             // OPTIONAL
//         trail: 'poison'|'fire'|'holy'|false,  // OPT-IN, default off
//         period, stride, bob, idleSway }
;(function (root) {
  "use strict";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t); // smoothstep

  // Arm pose offsets (radians) from the painted rest. L+ raises out-and-up; R- raises out-and-up.
  // L is the LEFT of the body image (viewer's left = the front-facing figure's right hand).
  const POSES = {
    bite:  { Lu: 0.70, Ll: 0.85, Ru: -0.35, Rl: 0.25 },
    web:   { Lu: 1.08, Ll: 0.22, Ru: -1.08, Rl: -0.22 },
    venom: { Lu: 0.18, Ll: 0.20, Ru: -1.50, Rl: 0.55 },
    storm: { Lu: 1.62, Ll: 0.28, Ru: -1.62, Rl: -0.28 },
    // Humanoid (front-facing heroes). spec.poses / spec.gestures may add or override these.
    swing: { Lu: 1.15, Ll: 0.35, Ru: 0.18, Rl: 0.10 },
    shoot: { Lu: 0.28, Ll: 0.16, Ru: -1.22, Rl: -0.40 },
    cast:  { Lu: 1.38, Ll: 0.22, Ru: -0.22, Rl: 0.10 },
    heal:  { Lu: 0.88, Ll: 0.16, Ru: -0.88, Rl: -0.16 },
    bash:  { Lu: 0.28, Ll: 0.12, Ru: -1.02, Rl: -0.18 }
  };
  const GEST = {
    bite:  { attack: 0.11, hold: 0.22, release: 0.26 },
    web:   { attack: 0.16, hold: 0.36, release: 0.30 },
    venom: { attack: 0.14, hold: 0.32, release: 0.28 },
    storm: { attack: 0.26, hold: 1.70, release: 0.46 },
    swing: { attack: 0.12, hold: 0.16, release: 0.22 },
    shoot: { attack: 0.16, hold: 0.20, release: 0.24 },
    cast:  { attack: 0.18, hold: 0.28, release: 0.30 },
    heal:  { attack: 0.16, hold: 0.36, release: 0.32 },
    bash:  { attack: 0.10, hold: 0.14, release: 0.20 }
  };

  function create(spec) {
    if (!spec || !spec.body) throw new Error("frontgait: spec.body is required");
    const size = spec.size || [spec.body.width, spec.body.height];
    const BW = size[0], BH = size[1];
    const origin = spec.origin || [BW * 0.5, BH * 0.8];
    const spinner = spec.spinner || [origin[0], BH * 0.88];
    const groups = (spec.groups && spec.groups.length === 2)
      ? spec.groups
      : defaultGroups(spec.legs);
    const period = spec.period != null ? spec.period : 0.36; // seconds per half-cycle
    const stride = spec.stride != null ? spec.stride : 16;   // body-px at full speed
    const bobAmt = spec.bob != null ? spec.bob : 2.4;        // body-px
    const swayAmt = spec.idleSway != null ? spec.idleSway : 0.9;
    const trailKind = spec.trail || null;                    // opt-in: poison|fire|holy
    const cap = spec.cap != null ? spec.cap : 48;
    const poses = Object.assign({}, POSES, spec.poses || {});
    const gests = Object.assign({}, GEST, spec.gestures || {});

    const legs = {};
    for (const name of Object.keys(spec.legs || {})) {
      const L = spec.legs[name];
      const hip = L.hip, tip = L.tip;
      const restLen = L.restLen != null
        ? L.restLen
        : Math.hypot(tip[0] - hip[0], tip[1] - hip[1]);
      const restAng = Math.atan2(tip[1] - hip[1], tip[0] - hip[0]);
      legs[name] = {
        name,
        img: L.img,
        crop: L.crop,
        hip: hip.slice(),
        tip: tip.slice(),
        hipLocal: L.hipLocal || [hip[0] - (L.crop ? L.crop[0] : 0), hip[1] - (L.crop ? L.crop[1] : 0)],
        layer: L.layer || "back",
        side: L.side || (name[0] === "R" ? "R" : "L"),
        restLen: restLen || 1,
        restAng,
        plant: null,     // world px of current planted tip, or null = rest
        from: null,      // swing start (world)
        to: null,        // swing end (world)
        swinging: false
      };
    }

    // Optional head (crown + hair). Pivot is the neck, in body pixels.
    const headSpec = spec.head && spec.head.img ? spec.head : null;
    const head = headSpec ? {
      img: headSpec.img,
      pivot: (headSpec.pivot || [BW * 0.5, BH * 0.24]).slice(),
      pivotLocal: headSpec.pivotLocal
        ? headSpec.pivotLocal.slice()
        : [
            (headSpec.pivot ? headSpec.pivot[0] : BW * 0.5) - (headSpec.crop ? headSpec.crop[0] : 0),
            (headSpec.pivot ? headSpec.pivot[1] : BH * 0.24) - (headSpec.crop ? headSpec.crop[1] : 0)
          ]
    } : null;

    // Optional 2-bone arms. Each side has upper (shoulder→elbow) and lower (elbow→hand).
    const arms = {};
    const armSpec = spec.arms || null;
    if (armSpec) {
      for (const side of ["L", "R"]) {
        const S = armSpec[side];
        if (!S || !S.upper || !S.upper.img || !S.lower || !S.lower.img) continue;
        const U = S.upper, Lo = S.lower;
        const sh = (U.pivot || U.hip).slice();
        const el = (U.tip || Lo.pivot).slice();
        const hd = (Lo.tip || Lo.pivot).slice();
        arms[side] = {
          upperImg: U.img,
          lowerImg: Lo.img,
          sh: sh,
          el: el,
          hand: hd,
          shLocal: U.pivotLocal || [sh[0] - (U.crop ? U.crop[0] : 0), sh[1] - (U.crop ? U.crop[1] : 0)],
          elLocal: Lo.pivotLocal || [el[0] - (Lo.crop ? Lo.crop[0] : 0), el[1] - (Lo.crop ? Lo.crop[1] : 0)],
          uLen: Math.hypot(el[0] - sh[0], el[1] - sh[1]) || 1
        };
      }
    }
    const hasArms = !!(arms.L || arms.R);

    const F = {
      x: 0, y: 0,          // origin in caller / world pixels
      vx: 0, vy: 0,
      face: 1,
      ready: true,
      mood: 0,
      health: 1,
      pxDefault: BH,
      _t: 0,
      _phase: 0,           // 0..1 over 2*period (full cycle)
      _bob: 0,
      _swayX: 0,
      _swayY: 0,
      _moving: 0,
      _flash: 0,
      _hitX: 0,
      _hitY: 0,
      _hitLook: 0,
      _look: 0,
      _lookT: 0,
      _uL: 0, _lL: 0, _uR: 0, _lR: 0,
      _gest: null,         // { name, t, attack, hold, release }
      _faceWas: 1,
      _drops: [],
      _dripAcc: 0
    };

    F._legs = legs; // sq-v3-s2.7: expose legs for the foot-slip check (only local change)
    function scaleFor(px) { return (px || F.pxDefault) / BH; }

    function worldTipAt(leg, ox, oy, face, s, bobY) {
      // tip at rest, for a given origin, in world pixels
      return [
        ox + face * (leg.tip[0] - origin[0]) * s,
        oy + (leg.tip[1] - origin[1]) * s + (bobY || 0)
      ];
    }

    function snapRest(ox, oy, face, s) {
      for (const name of Object.keys(legs)) {
        const L = legs[name];
        L.plant = worldTipAt(L, ox, oy, face, s, 0);
        L.from = L.to = null;
        L.swinging = false;
      }
    }

    function sharpness() { return 1 + 0.85 * clamp(F.mood, 0, 1); }
    function amp() { return 1 + 0.28 * clamp(F.mood, 0, 1); }

    F.hit = function (dir) {
      const dx = (dir && dir[0]) || 0, dy = (dir && dir[1]) || 0;
      const d = Math.hypot(dx, dy) || 1;
      F._hitX = (dx / d) * 10;
      F._hitY = (dy / d) * 6;
      F._flash = 0.18;
      // Look toward the hit in local (unflipped) space. face-flipped so it reads on screen.
      F._hitLook = clamp((dx / d) * F.face, -1, 1) * 0.28;
    };

    F.gesture = function (name, opt) {
      if (!name) { F._gest = null; return; }
      const g = gests[name];
      if (!g) return;
      const sharp = sharpness();
      F._gest = {
        name: name,
        t: 0,
        attack: (opt && opt.attack != null ? opt.attack : g.attack) / sharp,
        hold: opt && opt.hold != null ? opt.hold : g.hold,
        release: (opt && opt.release != null ? opt.release : g.release) / Math.min(sharp, 1.6)
      };
    };

    F.off = function () {
      F._drops.length = 0;
      F._gest = null;
      F.ready = false;
    };

    function gestWeight() {
      const G = F._gest;
      if (!G) return 0;
      const t = G.t, a = G.attack, h = G.hold, r = G.release;
      if (t < a) return ease(clamp(t / (a || 0.001), 0, 1));
      if (t < a + h) return 1;
      if (t < a + h + r) return 1 - ease(clamp((t - a - h) / (r || 0.001), 0, 1));
      return 0;
    }

    F.stepLite = function (dt) {
      // Phase + trails only. Used when the hero is drawn from a baked strip.
      if (dt > 0.05) dt = 0.05;
      F._t += dt;
      const spd = Math.hypot(F.vx, F.vy);
      const moving = spd > 6 ? 1 : (spd > 1.5 ? (spd - 1.5) / 4.5 : 0);
      F._moving = moving;
      if (F._moving > 0.08) F._phase = (F._phase + dt / (period * 2)) % 1;
      if (F._flash > 0) F._flash = Math.max(0, F._flash - dt);
      if (F._gest) {
        F._gest.t += dt;
        if (F._gest.t >= F._gest.attack + F._gest.hold + F._gest.release) F._gest = null;
      }
      if (trailKind) {
        const rate = trailKind === "holy" ? 0.55 : (trailKind === "fire" ? 0.85 : 0.9);
        F._dripAcc += dt * (rate + F.mood * 1.1 + F._moving * 0.6);
        const every = trailKind === "holy" ? 0.22 : 0.16;
        while (F._dripAcc > every) {
          F._dripAcc -= every;
          const jitter = Math.sin(F._t * 17.3) * 3;
          const up = (trailKind === "fire" || trailKind === "holy");
          const s = scaleFor(F.pxDefault);
          F._drops.push({
            x: F.x + F.face * (spinner[0] - origin[0]) * s + jitter,
            y: F.y + (spinner[1] - origin[1]) * s - (up ? 18 * s : 0),
            vx: Math.sin(F._t * 11.1) * (up ? 6 : 8),
            vy: up ? -(22 + (F._t * 13) % 10) : (18 + (F._t * 13) % 10),
            life: (up ? 0.45 : 0.7) + (F.mood * 0.2),
            age: 0,
            r: (trailKind === "holy" ? 2.6 : 2.2) + (F.mood * 1.1),
            kind: trailKind
          });
        }
        while (F._drops.length > cap) F._drops.shift();
      }
      for (let i = F._drops.length - 1; i >= 0; i--) {
        const d = F._drops[i];
        d.age += dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vy += (d.kind === "fire" || d.kind === "holy" ? 8 : 40) * dt;
        if (d.age >= d.life) F._drops.splice(i, 1);
      }
    };

    F.step = function (dt) {
      if (dt > 0.05) dt = 0.05;
      F._t += dt;
      const spd = Math.hypot(F.vx, F.vy);
      const moving = spd > 6 ? 1 : (spd > 1.5 ? (spd - 1.5) / 4.5 : 0);
      F._moving = lerp(F._moving, moving, 1 - Math.pow(0.001, dt));
      const sharp = sharpness();
      const idle = 1 - F._moving;

      if (F.face !== F._faceWas) {
        // a flip, not a yaw: re-seat feet at rest on the new side
        snapRest(F.x, F.y, F.face, scaleFor(F.pxDefault));
        F._faceWas = F.face;
      }

      // phase only advances while moving; it eases out when we stop mid-cycle
      if (F._moving > 0.08) {
        F._phase = (F._phase + dt / (period * 2)) % 1;
      }

      const walkBob = Math.sin(F._phase * TAU * 2) * bobAmt * F._moving;
      F._swayX = Math.sin(F._t * 1.15) * swayAmt * idle;
      F._swayY = Math.sin(F._t * 0.85 + 0.6) * swayAmt * 0.45 * idle;
      F._bob = walkBob + F._swayY;

      if (F._flash > 0) {
        F._flash = Math.max(0, F._flash - dt);
        const k = Math.pow(F._flash / 0.18, 1.4);
        F._hitX *= k; F._hitY *= k;
      } else {
        F._hitX = F._hitY = 0;
      }
      F._hitLook *= Math.pow(0.06, dt);

      // Head: idle look-around, turn toward walk, glance toward hits. Rage sharpens it.
      if (head) {
        const wander = (Math.sin(F._t * 0.72) * 0.55 + Math.sin(F._t * 0.29 + 1.15) * 0.45) * 0.15 * idle;
        const walkLook = F._moving > 0.08
          ? Math.sign(F.vx * F.face || 0) * 0.11 * F._moving
          : 0;
        F._lookT = (wander + walkLook + F._hitLook) * amp();
        const lookK = 1 - Math.pow(0.0007, dt * sharp);
        F._look = lerp(F._look, F._lookT, lookK);
      }

      // Arms: walk sway, idle breath, gesture overlay, hit flinch. Rage sharpens it.
      if (hasArms) {
        if (F._gest) {
          F._gest.t += dt;
          if (F._gest.t >= F._gest.attack + F._gest.hold + F._gest.release) F._gest = null;
        }
        const breath = Math.sin(F._t * 1.35) * 0.045 * idle;
        const sway = Math.sin(F._phase * TAU) * 0.16 * F._moving;
        let tUL = breath + sway;
        let tLL = breath * 0.5 + sway * 0.45;
        let tUR = breath - sway;
        let tLR = breath * 0.5 - sway * 0.45;
        const gw = gestWeight();
        if (gw > 0 && F._gest && poses[F._gest.name]) {
          const P = poses[F._gest.name];
          const A = amp();
          tUL = lerp(tUL, P.Lu * A, gw);
          tLL = lerp(tLL, P.Ll * A, gw);
          tUR = lerp(tUR, P.Ru * A, gw);
          tLR = lerp(tLR, P.Rl * A, gw);
        }
        if (F._flash > 0) {
          const fw = clamp(F._flash / 0.18, 0, 1);
          tUL = lerp(tUL, 0.38, fw);
          tLL = lerp(tLL, 0.42, fw);
          tUR = lerp(tUR, -0.38, fw);
          tLR = lerp(tLR, -0.42, fw);
        }
        const armK = 1 - Math.pow(0.0015, dt * sharp);
        F._uL = lerp(F._uL, tUL, armK);
        F._lL = lerp(F._lL, tLL, armK);
        F._uR = lerp(F._uR, tUR, armK);
        F._lR = lerp(F._lR, tLR, armK);
      }

      // gait: two groups, opposite halves of the cycle. Overlap ~10% for dual-support.
      const s = scaleFor(F.pxDefault);
      const ox = F.x, oy = F.y, face = F.face;
      if (!Object.keys(legs).some((n) => legs[n].plant)) snapRest(ox, oy, face, s);

      const DUTY = 0.55; // each group plants this fraction of the full cycle
      for (let g = 0; g < groups.length; g++) {
        // group 0 stance-centered at phase 0, group 1 at phase 0.5
        let p = (F._phase + (g === 0 ? 0 : 0.5)) % 1;
        const swinging = F._moving > 0.08 && p > DUTY;
        const swingT = swinging ? clamp((p - DUTY) / (1 - DUTY), 0, 1) : 0;
        for (const name of groups[g]) {
          const L = legs[name];
          if (!L) continue;
          if (F._moving <= 0.08) {
            // ease plants back to rest
            const rest = worldTipAt(L, ox, oy, face, s, 0);
            if (!L.plant) L.plant = rest.slice();
            L.plant[0] = lerp(L.plant[0], rest[0], 1 - Math.pow(0.02, dt));
            L.plant[1] = lerp(L.plant[1], rest[1], 1 - Math.pow(0.02, dt));
            L.swinging = false;
            L.from = L.to = null;
            continue;
          }
          if (swinging) {
            if (!L.swinging) {
              L.from = (L.plant || worldTipAt(L, ox, oy, face, s, 0)).slice();
              // plant ahead of the body by the travel over this swing, plus a stride
              const swingDur = (1 - DUTY) * period * 2;
              const ahead = stride * s * F._moving;
              const nd = spd > 0.1 ? [F.vx / spd, F.vy / spd] : [face, 0];
              const futX = ox + nd[0] * (spd * swingDur + ahead);
              const futY = oy + nd[1] * (spd * swingDur + ahead * 0.35);
              L.to = worldTipAt(L, futX, futY, face, s, 0);
              L.swinging = true;
            }
            const t = ease(swingT);
            const lift = 5 * s * Math.sin(Math.PI * t) * (0.7 + 0.3 * F._moving);
            L.plant = [
              lerp(L.from[0], L.to[0], t),
              lerp(L.from[1], L.to[1], t) - lift
            ];
          } else {
            L.swinging = false;
            L.from = L.to = null;
            // stance: keep plant where it is (world), do not slide
            if (!L.plant) L.plant = worldTipAt(L, ox, oy, face, s, 0);
          }
        }
      }

      // opt-in trail (poison drips down; fire and holy drift up)
      if (trailKind) {
        const rate = trailKind === "holy" ? 0.55 : (trailKind === "fire" ? 0.85 : 0.9);
        F._dripAcc += dt * (rate + F.mood * 1.1 + F._moving * 0.6);
        const every = trailKind === "holy" ? 0.22 : 0.16;
        while (F._dripAcc > every) {
          F._dripAcc -= every;
          const jitter = Math.sin(F._t * 17.3) * 3;
          const up = (trailKind === "fire" || trailKind === "holy");
          F._drops.push({
            x: F.x + F.face * (spinner[0] - origin[0]) * s + jitter,
            y: F.y + (spinner[1] - origin[1]) * s - (up ? 18 * s : 0),
            vx: Math.sin(F._t * 11.1) * (up ? 6 : 8),
            vy: up ? -(22 + (F._t * 13) % 10) : (18 + (F._t * 13) % 10),
            life: (up ? 0.45 : 0.7) + (F.mood * 0.2),
            age: 0,
            r: (trailKind === "holy" ? 2.6 : 2.2) + (F.mood * 1.1),
            kind: trailKind
          });
        }
        while (F._drops.length > cap) F._drops.shift();
      }
      for (let i = F._drops.length - 1; i >= 0; i--) {
        const d = F._drops[i];
        d.age += dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vy += (d.kind === "fire" || d.kind === "holy" ? 8 : 40) * dt;
        if (d.age >= d.life) F._drops.splice(i, 1);
      }
    };

    function drawLeg(ctx, L, s, bobY, ox, oy, face) {
      if (!L.img) return;
      // Called inside a ctx that has been translated to the origin and scale(face,1).
      // Local space: x increases toward the character's right, y down, origin at the foot.
      const hipL = [(L.hip[0] - origin[0]) * s, (L.hip[1] - origin[1]) * s + bobY];
      let tipL;
      if (L.plant) {
        // Plants are in world space (F.x, F.y). ox,oy is the screen origin,
        // so subtract the world position, not the screen one.
        tipL = [face * (L.plant[0] - F.x), (L.plant[1] - F.y)];
      } else {
        tipL = [(L.tip[0] - origin[0]) * s, (L.tip[1] - origin[1]) * s + bobY];
      }
      const curAng = Math.atan2(tipL[1] - hipL[1], tipL[0] - hipL[0]);
      const restAng = Math.atan2(L.tip[1] - L.hip[1], L.tip[0] - L.hip[0]);
      const restLenPx = L.restLen * s;
      const curLen = Math.hypot(tipL[0] - hipL[0], tipL[1] - hipL[1]) || 1;
      const stretch = clamp(curLen / (restLenPx || 1), 0.84, 1.16);
      const hx = L.hipLocal[0], hy = L.hipLocal[1];
      ctx.save();
      ctx.translate(hipL[0], hipL[1]);
      ctx.rotate(curAng);
      ctx.scale(stretch, 1);
      ctx.rotate(-restAng);
      ctx.drawImage(L.img, -hx * s, -hy * s, L.img.width * s, L.img.height * s);
      ctx.restore();
    }

    function rot2(dx, dy, ang) {
      const c = Math.cos(ang), sn = Math.sin(ang);
      return [dx * c - dy * sn, dx * sn + dy * c];
    }

    function drawHead(ctx, s, bobY) {
      if (!head || !head.img) return;
      const px = (head.pivot[0] - origin[0]) * s;
      const py = (head.pivot[1] - origin[1]) * s + bobY;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(F._look);
      ctx.drawImage(head.img, -head.pivotLocal[0] * s, -head.pivotLocal[1] * s,
        head.img.width * s, head.img.height * s);
      ctx.restore();
    }

    function drawArm(ctx, side, s, bobY) {
      const A = arms[side];
      if (!A) return;
      const offU = side === "L" ? F._uL : F._uR;
      const offL = side === "L" ? F._lL : F._lR;
      const shx = (A.sh[0] - origin[0]) * s;
      const shy = (A.sh[1] - origin[1]) * s + bobY;
      ctx.save();
      ctx.translate(shx, shy);
      ctx.rotate(offU);
      ctx.drawImage(A.upperImg, -A.shLocal[0] * s, -A.shLocal[1] * s,
        A.upperImg.width * s, A.upperImg.height * s);
      ctx.restore();
      const elOff = rot2((A.el[0] - A.sh[0]) * s, (A.el[1] - A.sh[1]) * s, offU);
      ctx.save();
      ctx.translate(shx + elOff[0], shy + elOff[1]);
      ctx.rotate(offU + offL);
      ctx.drawImage(A.lowerImg, -A.elLocal[0] * s, -A.elLocal[1] * s,
        A.lowerImg.width * s, A.lowerImg.height * s);
      ctx.restore();
    }

    F.drawGround = function (ctx, sx, sy, opt) {
      if (!trailKind || !F._drops.length) return;
      ctx.save();
      for (const d of F._drops) {
        const u = 1 - d.age / d.life;
        const k = d.kind || trailKind;
        ctx.fillStyle = k === "fire"
          ? "rgba(255, 150, 50," + (0.62 * u).toFixed(3) + ")"
          : k === "holy"
            ? "rgba(230, 220, 140," + (0.50 * u).toFixed(3) + ")"
            : "rgba(70, 180, 70," + (0.55 * u).toFixed(3) + ")";
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.r * (1.1 - 0.3 * u), d.r * 0.7, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    };

    F.drawOver = function (ctx, sx, sy, opt) {
      // reserved for flashes / overlays that sit on top of the puppet
    };

    F.draw2d = function (ctx, sx, sy, opt) {
      const px = (opt && opt.px) || F.pxDefault;
      const s = px / BH;
      // The caller may pass sx,sy as the screen position of the origin; F.x/F.y
      // are the same space when the preview/game uses 1 world px = 1 screen px.
      const ox = (sx != null ? sx : F.x) + F._hitX + F._swayX * s;
      const oy = (sy != null ? sy : F.y) + F._hitY;
      const face = F.face >= 0 ? 1 : -1;
      const bobY = F._bob * s;

      if (opt && opt.shadow !== false) {
        ctx.save();
        ctx.fillStyle = "rgba(20,12,10,0.45)";
        ctx.beginPath();
        ctx.ellipse(ox, oy + 4 * s, 28 * s, 8 * s, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      const flash = F._flash > 0;
      const names = Object.keys(legs);
      const back = names.filter((n) => legs[n].layer !== "front");
      const front = names.filter((n) => legs[n].layer === "front");

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      if (flash) ctx.globalAlpha = 0.85;

      // One facing flip around the origin. The body is never rotated or resliced.
      ctx.translate(ox, oy);
      ctx.scale(face, 1);

      for (const n of back) drawLeg(ctx, legs[n], s, bobY, ox, oy, face);

      const bw = BW * s, bh = BH * s;
      ctx.drawImage(spec.body, -origin[0] * s, -origin[1] * s + bobY, bw, bh);

      // Head over the locked torso (hair covers the cloak); arms over the hair.
      drawHead(ctx, s, bobY);
      if (arms.L) drawArm(ctx, "L", s, bobY);
      if (arms.R) drawArm(ctx, "R", s, bobY);

      for (const n of front) drawLeg(ctx, legs[n], s, bobY, ox, oy, face);

      ctx.globalAlpha = 1;
      ctx.restore();
    };

    // initialize plants at 0,0 so first step can snap
    return F;
  }

  function defaultGroups(legMap) {
    const names = Object.keys(legMap || {});
    const a = [], b = [];
    names.forEach((n, i) => (i % 2 === 0 ? a : b).push(n));
    return [a, b];
  }

  const api = { create, version: "1.2" };
  if (typeof ST !== "undefined") ST.FG = api;
  root.FG = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this);
