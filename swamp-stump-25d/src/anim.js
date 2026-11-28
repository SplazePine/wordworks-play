import { LOOP, clamp, lerp, smooth, smoother, wrap, range, sat } from './math.js';

// Key world anchors (must match scene)
export const STUMP = { x: 1.35, z: 0, topY: 4.55 };
export const LOG = { x: -1.55, y: 0.42, z: 0.55 };

/** Turtle: bask on the log, dive with a ripple, swim, climb back. Seamless. */
export function turtleAt(t) {
  t = wrap(t);
  const home = { x: LOG.x, y: LOG.y + 0.22, z: LOG.z };
  let x = home.x, y = home.y, z = home.z;
  let pitch = 0, roll = 0, yaw = 0.35;
  let stretchY = 1;
  let inWater = false;
  // idle breathe / head bob while basking 0-5
  if (t < 5.0) {
    y += Math.sin(t * 2.09439510239) * 0.03;
    yaw = 0.35 + Math.sin(t * 1.0471975512) * 0.18;
    pitch = -0.08 + Math.sin(t * 1.3962634016) * 0.05;
  } else if (t < 6.8) {
    // slide into the water, nose down (punchy, not a slow smoother ease-in)
    const u = smooth(Math.pow(range(t, 5.0, 6.6), 0.7));
    x = lerp(home.x, home.x - 2.4, u);
    y = lerp(home.y, -0.55, u);
    z = lerp(home.z, 0.9, u);
    pitch = lerp(-0.08, 0.85, smooth(range(t, 5.0, 6.0)));
    yaw = lerp(0.35, 0.15, u);
    stretchY = lerp(1, 1.15, Math.sin(sat(range(t, 5.0, 6.2)) * Math.PI));
    inWater = t >= 5.12 || y < 0.38;
  } else if (t < 15.2) {
    // swim a shallow arc under the surface, then turn back toward the log
    inWater = true;
    const u = range(t, 6.8, 15.2);
    const sx = home.x - 2.4, ex = home.x - 0.4;
    // go further left, then curve back
    const path = smoother(u);
    x = lerp(sx, -7.5, Math.sin(path * Math.PI * 0.72));
    // actually: start at sx, swim left, then return near log from the left
    x = sx + Math.sin(u * Math.PI) * -4.2 + path * 2.0;
    z = 0.9 + Math.sin(u * Math.PI * 2) * 0.8;
    y = -0.45 + Math.sin(t * 2.09439510239) * 0.08;
    yaw = 0.15 + Math.sin(u * Math.PI) * -0.9 + path * 1.2;
    pitch = 0.15 + Math.sin(t * 2.09439510239) * 0.08;
  } else {
    // climb back onto the log and settle into the opening pose
    const u = smoother(range(t, 15.2, 18));
    const sx = -1.9, sy = -0.25, sz = 0.7;
    x = lerp(sx, home.x, u);
    y = lerp(sy, home.y, u) + Math.sin(u * Math.PI) * 0.35;
    z = lerp(sz, home.z, u);
    pitch = lerp(0.4, -0.08, u);
    yaw = lerp(1.1, 0.35, u);
    stretchY = 1 + Math.sin(u * Math.PI) * 0.08;
    inWater = y < 0.28;
    if (t >= 17.4) inWater = false;
  }
  return { x, y, z, pitch, roll, yaw, stretchY, inWater };
}

/** Gator: one 18s glide, fully off-stage at t=0 and t=18. Eyes and snout up. */
export function gatorAt(t) {
  t = wrap(t);
  // enter from the right-back at t=1.2, cross in front of the stump, exit left at ~14.5
  const t0 = 0.8, t1 = 14.8;
  const u = clamp((t - t0) / (t1 - t0), 0, 1);
  const eased = u; // constant glide speed reads better for a gator
  const x = lerp(16.5, -16.5, eased);
  const z = lerp(-1.8, 2.4, smooth(u));
  const y = 0.08;
  const yaw = Math.PI; // heading left (negative x)
  // tail flick around mid-crossing
  const flickT = 8.4;
  const flick = Math.exp(-Math.pow((t - flickT) * 4.0, 2)) * 1.35;
  const undulate = Math.sin(t * 3.49065850399) * 0.22;
  const visible = t >= t0 && t <= t1;
  return { x, y, z, yaw, flick, undulate, visible, u };
}

/** Bird (egret): fly in, land with squash, preen, take off. Offstage at both ends. */
export function birdAt(t) {
  t = wrap(t);
  const land = { x: STUMP.x + 0.05, y: STUMP.topY + 1.02, z: 0.2 };
  let x, y, z, yaw = 0, pitch = 0;
  let stretchY = 1, stretchX = 1;
  let flap = 0;
  let neck = 0; // -1 preen, 0 rest, +1 look up
  let headYaw = 0;
  let wingFold = 0; // 0 spread, 1 folded
  let legsHang = 1;
  let state = 'flying';

  if (t < 2.4 || t >= 16.8) {
    // off stage, upper right (start) / upper left (end) — both fully out
    const leaving = t >= 16.8;
    x = leaving ? -18 : 18;
    y = 7.2;
    z = leaving ? 1.2 : -1.2;
    yaw = leaving ? 0.4 : -2.5;
    flap = 1;
    wingFold = 0;
    state = 'flying';
  } else if (t < 7.0) {
    // approach from upper right, flare and settle
    const u = smoother(range(t, 2.4, 7.0));
    x = lerp(10.5, land.x, u);
    y = lerp(6.4, land.y, u) + Math.sin(u * Math.PI) * 0.85;
    z = lerp(-1.2, land.z, u);
    yaw = lerp(-2.2, -1.35, u);
    pitch = lerp(-0.15, 0.25, smooth(range(t, 5.6, 6.8)));
    flap = 1 - smooth(range(t, 6.0, 7.0)) * 0.7;
    wingFold = smooth(range(t, 6.4, 7.0));
    legsHang = 1 - smooth(range(t, 6.3, 7.0));
    state = 'flying';
  } else if (t < 13.0) {
    state = 'landed';
    x = land.x; y = land.y; z = land.z;
    yaw = -1.35;
    pitch = 0;
    wingFold = 1;
    legsHang = 0;
    flap = 0;
    // squash on landing 7.0-7.55
    if (t < 7.55) {
      const s = Math.sin(range(t, 7.0, 7.55) * Math.PI);
      stretchY = 1 - 0.28 * s;
      stretchX = 1 / stretchY;
      y = land.y - (1 - stretchY) * 0.55;
    }
    // look around, then preen
    if (t >= 8.0 && t < 10.2) {
      headYaw = Math.sin((t - 8.0) * 2.2) * 0.7;
      neck = 0.15 + Math.sin((t - 8.0) * 1.6) * 0.2;
    } else if (t >= 10.2 && t < 12.4) {
      const p = smooth(range(t, 10.2, 10.7)) * (1 - smooth(range(t, 11.9, 12.4)));
      neck = -0.85 * p;
      headYaw = 0.4 * p;
      wingFold = 1 - 0.25 * p; // lift a wing to preen
    } else {
      neck = 0.1;
      headYaw = Math.sin(t * 1.0471975512) * 0.15;
    }
  } else if (t < 16.8) {
    // takeoff, fly up and left
    state = 'flying';
    const u = smoother(range(t, 13.0, 16.8));
    // hop-crouch then spring
    const crouch = Math.sin(sat(range(t, 13.0, 13.35)) * Math.PI);
    stretchY = 1 - 0.22 * crouch + 0.18 * sat(range(t, 13.3, 13.7));
    stretchX = 1 / Math.max(0.55, stretchY);
    x = lerp(land.x, -16.5, u);
    y = lerp(land.y, 7.4, u) + Math.sin(sat(range(t, 13.2, 16.8)) * Math.PI) * 0.9;
    z = lerp(land.z, 1.2, u);
    yaw = lerp(-1.35, 0.2, u);
    pitch = lerp(0.2, -0.2, u);
    flap = smooth(range(t, 13.15, 13.5));
    wingFold = 1 - flap;
    legsHang = flap;
  }
  return { x, y, z, yaw, pitch, stretchX, stretchY, flap, neck, headYaw, wingFold, legsHang, state };
}

export const MARKS = {
  turtleDive: 5.0,
  birdLand: 7.0,
  birdTakeoff: 13.0,
};

/** Which marks fire when stepping from prevT to nextT (no wrap double-fire). */
export function marksCrossed(prevT, nextT) {
  const out = [];
  const a = wrap(prevT), b = wrap(nextT);
  for (const [name, at] of Object.entries(MARKS)) {
    if (b >= a) {
      if (a < at && b >= at) out.push(name);
    } else {
      // wrapped: fire if the mark sits after a or before/at b
      if (a < at || b >= at) out.push(name);
    }
  }
  return out;
}
