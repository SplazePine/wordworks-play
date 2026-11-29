// Camspell: follow, deadzone, look-ahead, room clamp, shake, punch-in and pans.
// Add-on (opt-in): C.resize(w,h) and C.drag(dx,dy) for a resizable view and drag-pan.
// Add-on (opt-in): CAM.coverFit / C.cover / C.coverScale / C.dragPx for cover-fit zoom.
// Physics only signals hits (C.hit). Camspell shakes. Cuespell may call C.pan / C.punch.
// Comfort cap plus an off switch. Spell time is deterministic. No unseeded random.
// Test 2: critically damped spring, edge-following lock, eased look-ahead,
// goal clamp, eased pan/punch, sub-pixel state, smooth rumble shake.
(function (root) {
  "use strict";
  const DEFAULT_STEP = 1 / 60;

  function parse(text) {
    const S = {
      tick: DEFAULT_STEP,
      viewW: 640,
      viewH: 480,
      roomW: 42,
      roomH: 28,
      cell: 30,
      deadX: 2,
      deadY: 1.5,
      smooth: 7,
      lookahead: 3,
      shakeamp: 12,
      shakedur: 0.45,
      comfort: true,
      punchZ: 1.18,
      punchDur: 0.70,
      pan: 0.80,
      errors: [],
      bytes: String(text || "").length
    };
    String(text || "").split(/\n/).forEach(function (raw, li) {
      const line = raw.replace(/(^|\s)#(\s.*)?$/, "").trim();
      if (!line) return;
      const t = line.split(/\s+/);
      const err = function (m) { S.errors.push("line " + (li + 1) + ": " + m); };
      if (t[0] === "tick") {
        if (t[1] && t[1].indexOf("/") >= 0) {
          const p = t[1].split("/");
          S.tick = (+p[0]) / (+p[1] || 1);
        } else S.tick = +t[1];
      } else if (t[0] === "view") {
        S.viewW = +t[1]; S.viewH = +t[2];
      } else if (t[0] === "room") {
        S.roomW = +t[1]; S.roomH = +t[2];
      } else if (t[0] === "cell") {
        S.cell = +t[1];
      } else if (t[0] === "deadzone") {
        S.deadX = +t[1]; S.deadY = +(t[2] != null ? t[2] : t[1]);
      } else if (t[0] === "smooth") {
        S.smooth = +t[1];
      } else if (t[0] === "lookahead") {
        S.lookahead = +t[1];
      } else if (t[0] === "shakeamp") {
        S.shakeamp = +t[1];
      } else if (t[0] === "shakedur") {
        S.shakedur = +t[1];
      } else if (t[0] === "comfort") {
        S.comfort = t[1] !== "off" && t[1] !== "false" && t[1] !== "0";
      } else if (t[0] === "punch") {
        S.punchZ = +t[1]; S.punchDur = +t[2];
      } else if (t[0] === "pan") {
        S.pan = +t[1];
      } else {
        err("unknown word " + t[0]);
      }
    });
    return S;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function sign(v) { return v < 0 ? -1 : (v > 0 ? 1 : 0); }

  function springStep(x, v, g, dt, w) {
    if (!(w > 0) || !(dt > 0)) return { x: x, v: v };
    const e = Math.exp(-w * dt);
    const d = x - g;
    return {
      x: g + (d + (v + w * d) * dt) * e,
      v: (v - (v + w * d) * w * dt) * e
    };
  }

  function hermite(u, p0, v0, p1, v1, dur) {
    u = u < 0 ? 0 : (u > 1 ? 1 : u);
    const d0 = v0 * dur, d1 = v1 * dur;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    return h00 * p0 + h10 * d0 + h01 * p1 + h11 * d1;
  }

  function hermiteVel(u, p0, v0, p1, v1, dur) {
    if (!(dur > 0)) return 0;
    u = u < 0 ? 0 : (u > 1 ? 1 : u);
    const d0 = v0 * dur, d1 = v1 * dur;
    const u2 = u * u;
    const dh00 = 6 * u2 - 6 * u;
    const dh10 = 3 * u2 - 4 * u + 1;
    const dh01 = -6 * u2 + 6 * u;
    const dh11 = 3 * u2 - 2 * u;
    return (dh00 * p0 + dh10 * d0 + dh01 * p1 + dh11 * d1) / dur;
  }

  function coverFit(playW, playH, roomW, roomH, opt) {
    opt = opt || {};
    playW = +playW; playH = +playH; roomW = +roomW; roomH = +roomH;
    if (!isFinite(playW) || !isFinite(playH) || !isFinite(roomW) || !isFinite(roomH)) return null;
    const top = opt.top == null ? 0 : +opt.top;
    const bot = opt.bot == null ? 0 : +opt.bot;
    const left = opt.left == null ? 0 : +opt.left;
    const right = opt.right == null ? 0 : +opt.right;
    if (!isFinite(top) || !isFinite(bot) || !isFinite(left) || !isFinite(right)) return null;
    const pw = playW - left - right;
    const ph = playH - top - bot;
    if (!(pw > 0) || !(ph > 0) || !(roomW > 0) || !(roomH > 0)) return null;
    let scale = Math.max(pw / roomW, ph / roomH);
    if (opt.snap != null && isFinite(+opt.snap) && +opt.snap > 0) {
      const nearInt = Math.max(1, Math.round(scale));
      if (Math.abs(scale - nearInt) / nearInt < +opt.snap) scale = nearInt;
    }
    return {
      scale: scale,
      vw: pw / scale,
      vh: ph / scale,
      playW: pw,
      playH: ph,
      roomW: roomW,
      roomH: roomH
    };
  }

  function create(specOrText, opt) {
    opt = opt || {};
    const spec = typeof specOrText === "string" ? parse(specOrText) : (specOrText || parse(""));
    const step = spec.tick || DEFAULT_STEP;
    const omega = spec.smooth;
    let off = !!opt.off;
    let comfortOn = spec.comfort !== false;
    let T = 0;
    let leftover = 0;
    let started = false;
    let target = { x: 0, y: 0, faceX: 0, faceY: 0 };
    let lock = null;
    let lookX = 0, lookY = 0, lookVX = 0, lookVY = 0;
    let vis0W = spec.viewW / spec.cell;
    let vis0H = spec.viewH / spec.cell;
    let cx = vis0W / 2, cy = vis0H / 2;
    let vx = 0, vy = 0;
    let zoom = 1;
    let trauma = null;
    let punch = null;
    let pan = null;
    let dragHold = false; // after C.drag, skip follow-spring until follow/snap/pan
    let coverScale = 1;
    let covered = false;
    const listeners = { "*": [] };
    const C = { spec: spec, stepSec: step };

    function emit(event, payload) {
      payload = payload || {};
      payload.event = event;
      const list = (listeners[event] || []).concat(listeners["*"]);
      for (let i = 0; i < list.length; i++) list[i](payload);
    }
    C.on = function (event, fn) {
      if (typeof event === "function") { listeners["*"].push(event); return C; }
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(fn);
      return C;
    };

    function setTarget(x, y, opts) {
      opts = opts || {};
      target.x = +x; target.y = +y;
      if (opts.face && (opts.face.x || opts.face.y)) {
        const len = Math.hypot(opts.face.x, opts.face.y) || 1;
        target.faceX = opts.face.x / len;
        target.faceY = opts.face.y / len;
      } else if (opts.vx || opts.vy) {
        const len = Math.hypot(opts.vx || 0, opts.vy || 0);
        if (len > 1e-9) {
          target.faceX = (opts.vx || 0) / len;
          target.faceY = (opts.vy || 0) / len;
        } else {
          target.faceX = 0; target.faceY = 0;
        }
      } else {
        target.faceX = 0; target.faceY = 0;
      }
    }

    C.follow = function (x, y, opts) {
      dragHold = false;
      setTarget(x, y, opts);
      if (!started) C.snap();
      return C;
    };

    C.snap = function () {
      dragHold = false;
      lookX = target.faceX * spec.lookahead;
      lookY = target.faceY * spec.lookahead;
      lookVX = 0; lookVY = 0;
      const des = { x: target.x + lookX, y: target.y + lookY };
      lock = { x: des.x, y: des.y };
      updateLock(des);
      const g = clampGoal(lock.x, lock.y, 1);
      cx = g.x; cy = g.y; vx = 0; vy = 0;
      started = true;
      return C;
    };

    C.hit = C.shake = function (amp, dur) {
      let a = amp == null ? 0 : +amp;
      let d = dur == null ? spec.shakedur : +dur;
      if (!comfortOn) a = 0;
      a = Math.min(Math.max(0, a), spec.shakeamp);
      d = Math.min(Math.max(0, d), spec.shakedur);
      trauma = { t0: T, amp: a, dur: d };
      emit("hit", { amp: a, dur: d });
      return C;
    };

    C.punch = function (z, dur) {
      const Z = z == null ? spec.punchZ : +z;
      const d = dur == null ? spec.punchDur : +dur;
      punch = { t0: T, z: Z, dur: d };
      emit("punch", { z: Z, dur: d });
      return C;
    };

    C.pan = function (x, y, dur) {
      dragHold = false;
      const d = dur == null ? spec.pan : +dur;
      pan = { x0: cx, y0: cy, vx0: vx, vy0: vy, x1: +x, y1: +y, t0: T, dur: d };
      emit("pan", { x: +x, y: +y, dur: d });
      return C;
    };

    C.comfort = function (on) {
      comfortOn = on !== false && on !== 0 && on !== "off";
      return C;
    };
    C.setOff = function (on) { off = !!on; return C; };

    C.resize = function (w, h) {
      if (w == null || h == null || !isFinite(+w) || !isFinite(+h) || !(+w > 0) || !(+h > 0)) return C;
      spec.viewW = +w;
      spec.viewH = +h;
      const g = clampGoal(cx, cy, 1);
      cx = g.x; cy = g.y;
      if (pan) {
        const pg = clampGoal(pan.x1, pan.y1, 1);
        pan.x1 = pg.x; pan.y1 = pg.y;
      }
      return C;
    };

    // dx, dy are room units (same space as C.pan / follow / view().cx). Snaps immediately.
    C.drag = function (dx, dy) {
      dx = +dx || 0;
      dy = +dy || 0;
      pan = null;
      vx = 0; vy = 0;
      cx += dx; cy += dy;
      if (lock) { lock.x += dx; lock.y += dy; }
      const g = clampGoal(cx, cy, 1);
      cx = g.x; cy = g.y;
      if (lock) {
        const lg = clampGoal(lock.x, lock.y, 1);
        lock.x = lg.x; lock.y = lg.y;
      }
      dragHold = true;
      started = true;
      return C;
    };

    // Cover-fit: play rectangle (optional chrome insets) into the room in the same
    // units as room*cell. Calls C.resize(vw, vh). Invalid args are a no-op and return C.
    C.cover = function (canvasW, canvasH, opt) {
      const roomW = spec.roomW * spec.cell;
      const roomH = spec.roomH * spec.cell;
      const fit = coverFit(canvasW, canvasH, roomW, roomH, opt);
      if (!fit) return C;
      C.resize(fit.vw, fit.vh);
      coverScale = fit.scale;
      covered = true;
      const out = {
        scale: fit.scale, vw: fit.vw, vh: fit.vh,
        playW: fit.playW, playH: fit.playH,
        roomW: fit.roomW, roomH: fit.roomH,
        camera: C
      };
      return out;
    };
    C.coverScale = function () { return covered ? coverScale : 1; };
    // Pointer delta in play/canvas pixels to room units via the last cover scale (or 1).
    // Map-drag still applies the minus: C.dragPx(-dx, -dy).
    C.dragPx = function (dx, dy) {
      const s = covered ? coverScale : 1;
      return C.drag((+dx || 0) / s, (+dy || 0) / s);
    };

    C.viewSize = function () { return { w: spec.viewW, h: spec.viewH }; };

    function currentZoom() {
      if (!punch) return 1;
      const d = punch.dur || 0;
      if (d <= 0) return 1;
      const u = (T - punch.t0) / d;
      if (u <= 0 || u >= 1) return 1;
      return 1 + (punch.z - 1) * 0.5 * (1 - Math.cos(2 * Math.PI * u));
    }

    function shakeNow() {
      if (!trauma || !comfortOn) return { x: 0, y: 0 };
      const d = trauma.dur;
      if (d <= 0) return { x: 0, y: 0 };
      const u = (T - trauma.t0) / d;
      if (u >= 1 || u < 0) return { x: 0, y: 0 };
      const env = (1 - u) * (1 - u);
      const ph = T - trauma.t0;
      const a = trauma.amp;
      // 3–5.5 Hz rumble, all sines start at 0 so the first frame does not pop.
      // Independent axes, scaled so hypot(x, y) never exceeds amp (comfort cap is radial).
      const inv = 1 / Math.SQRT2;
      const pxX = a * env * inv * (
        0.55 * Math.sin(2 * Math.PI * 3.8 * ph) +
        0.30 * Math.sin(2 * Math.PI * 5.2 * ph) +
        0.15 * Math.sin(2 * Math.PI * 2.6 * ph)
      );
      const pxY = a * env * inv * (
        0.55 * Math.sin(2 * Math.PI * 4.2 * ph) +
        0.30 * Math.sin(2 * Math.PI * 3.3 * ph) +
        0.15 * Math.sin(2 * Math.PI * 5.6 * ph)
      );
      return { x: pxX / spec.cell, y: pxY / spec.cell };
    }

    function visFor(z) {
      return { w: (spec.viewW / spec.cell) / z, h: (spec.viewH / spec.cell) / z };
    }

    function clampGoal(x, y, z) {
      const v = visFor(z);
      const loX = v.w / 2, hiX = spec.roomW - v.w / 2;
      const loY = v.h / 2, hiY = spec.roomH - v.h / 2;
      return {
        x: hiX < loX ? (loX + hiX) / 2 : clamp(x, loX, hiX),
        y: hiY < loY ? (loY + hiY) / 2 : clamp(y, loY, hiY)
      };
    }

    function boxOf(z) {
      const v = visFor(z);
      return {
        loX: v.w / 2, hiX: spec.roomW - v.w / 2,
        loY: v.h / 2, hiY: spec.roomH - v.h / 2
      };
    }

    function projectAxis(x, v, lo, hi, loDot, hiDot) {
      if (hi < lo) return { x: (lo + hi) / 2, v: 0 };
      if (x > hi) return { x: hi, v: Math.min(v, hiDot) };
      if (x < lo) return { x: lo, v: Math.max(v, loDot) };
      return { x: x, v: v };
    }

    function rideBox(x, y, velx, vely, prevZ, z, dt) {
      const a = boxOf(prevZ), b = boxOf(z);
      const inv = dt > 0 ? 1 / dt : 0;
      const px = projectAxis(x, velx, b.loX, b.hiX, (b.loX - a.loX) * inv, (b.hiX - a.hiX) * inv);
      const py = projectAxis(y, vely, b.loY, b.hiY, (b.loY - a.loY) * inv, (b.hiY - a.hiY) * inv);
      return { x: px.x, vx: px.v, y: py.x, vy: py.v };
    }

    function clampCenter(x, y, z) {
      const v = visFor(z);
      let ox = x - v.w / 2, oy = y - v.h / 2;
      const maxX = Math.max(0, spec.roomW - v.w);
      const maxY = Math.max(0, spec.roomH - v.h);
      ox = clamp(ox, 0, maxX);
      oy = clamp(oy, 0, maxY);
      return { cx: ox + v.w / 2, cy: oy + v.h / 2, x: ox, y: oy, w: v.w, h: v.h };
    }

    function updateLock(des) {
      if (!lock) lock = { x: des.x, y: des.y };
      const ox = des.x - lock.x, oy = des.y - lock.y;
      if (Math.abs(ox) > spec.deadX) lock.x = des.x - sign(ox) * spec.deadX;
      if (Math.abs(oy) > spec.deadY) lock.y = des.y - sign(oy) * spec.deadY;
    }

    function stepOne() {
      T += step;
      zoom = currentZoom();
      // Follow and pans are clamped in the base (zoom=1) box. Punch zoom is
      // applied in view() around this center so a punch does not resize the
      // allowed box and yank the camera.

      const wantLX = target.faceX * spec.lookahead;
      const wantLY = target.faceY * spec.lookahead;
      const slx = springStep(lookX, lookVX, wantLX, step, omega);
      const sly = springStep(lookY, lookVY, wantLY, step, omega);
      lookX = slx.x; lookVX = slx.v; lookY = sly.x; lookVY = sly.v;

      const panning = pan && (T - pan.t0) <= pan.dur + 1e-12;
      if (panning) {
        const dur = pan.dur || 0;
        const u = dur <= 0 ? 1 : (T - pan.t0) / dur;
        const uu = u < 0 ? 0 : (u > 1 ? 1 : u);
        const g = clampGoal(pan.x1, pan.y1, 1);
        cx = hermite(uu, pan.x0, pan.vx0, g.x, 0, dur);
        cy = hermite(uu, pan.y0, pan.vy0, g.y, 0, dur);
        vx = dur > 0 ? hermiteVel(uu, pan.x0, pan.vx0, g.x, 0, dur) : 0;
        vy = dur > 0 ? hermiteVel(uu, pan.y0, pan.vy0, g.y, 0, dur) : 0;
        if (uu >= 1) { vx = 0; vy = 0; }
      } else if (dragHold) {
        vx = 0; vy = 0;
        const g = clampGoal(cx, cy, 1);
        cx = g.x; cy = g.y;
      } else {
        const des = { x: target.x + lookX, y: target.y + lookY };
        updateLock(des);
        const g = clampGoal(lock.x, lock.y, 1);
        const sx = springStep(cx, vx, g.x, step, omega);
        const sy = springStep(cy, vy, g.y, step, omega);
        cx = sx.x; vx = sx.v; cy = sy.x; vy = sy.v;
      }
      const held = rideBox(cx, cy, vx, vy, 1, 1, step);
      cx = held.x; vx = held.vx; cy = held.y; vy = held.vy;
      started = true;
    }

    C.step = function (dt) {
      if (dt == null) { leftover = 0; stepOne(); return C; }
      leftover += +dt;
      let guard = 0;
      while (leftover + 1e-12 >= step && guard++ < 1000) {
        leftover -= step;
        stepOne();
      }
      return C;
    };

    C.view = function () {
      if (off) {
        const v = visFor(1);
        return { x: 0, y: 0, w: v.w, h: v.h, zoom: 1, ox: 0, oy: 0, shakeX: 0, shakeY: 0, cx: v.w / 2, cy: v.h / 2 };
      }
      const z = currentZoom();
      const cl = clampCenter(cx, cy, z);
      const sh = shakeNow();
      return {
        x: cl.x, y: cl.y, w: cl.w, h: cl.h, zoom: z,
        ox: cl.x + sh.x, oy: cl.y + sh.y,
        shakeX: sh.x, shakeY: sh.y,
        cx: cl.cx, cy: cl.cy
      };
    };

    C.toScreen = function (wx, wy, canvasW, canvasH) {
      canvasW = canvasW == null ? spec.viewW : canvasW;
      canvasH = canvasH == null ? spec.viewH : canvasH;
      const v = C.view();
      return {
        x: (wx - v.ox) / v.w * canvasW,
        y: canvasH - (wy - v.oy) / v.h * canvasH
      };
    };

    C.clampedCenter = function (wx, wy, z) {
      return clampCenter(wx, wy, z == null ? 1 : z);
    };

    return C;
  }

  function load(file, opt) {
    const fs = require("fs");
    const path = require("path");
    const rootDir = (opt && opt.root) || path.resolve(__dirname, "..");
    const text = fs.readFileSync(path.isAbsolute(file) ? file : path.join(rootDir, file), "utf8");
    return create(text, Object.assign({ root: rootDir }, opt || {}));
  }

  const api = { parse: parse, create: create, load: load, coverFit: coverFit };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    const host = root.ST || (root.ST = {});
    host.CAM = api;
    root.CAM = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
