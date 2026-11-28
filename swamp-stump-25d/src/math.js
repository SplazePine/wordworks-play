/** Deterministic hash in [0, 1). Never use Math.random in this project. */
export function hash(n) {
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  n ^= n >>> 13;
  n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

export const LOOP = 18; // seconds, seamless
export const FPS = 60;
export const W = 960;
export const H = 540;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
export function smoother(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
export function wrap(t, len = LOOP) { t = t % len; return t < 0 ? t + len : t; }
export function sat(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }

/** 0..1 while t is in [a, b], then 0. Loops if needed via wrap at caller. */
export function range(t, a, b) { return b === a ? 0 : sat((t - a) / (b - a)); }
