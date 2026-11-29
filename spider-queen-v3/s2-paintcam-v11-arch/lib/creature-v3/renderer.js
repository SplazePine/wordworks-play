/* Generic SDF raymarcher (WebGL2). v3 Stage 2: MAXC=20, sdEllSafe, sdRoundCone+NaN guard, F4 owner. The shader never changes per species: it reads a list of primitives
   (tapered capsules + oriented ellipsoids) from a float texture and smooth-unions them.
   v2 (29 Nov 2026): crisp material borders, honest per-material response, eye catchlights, 3-point light rig with
   crevice AO, selectable style (0 classic = v1 look, 1 crisp = default, 2 toon/ink), anti-aliased silhouette
   coverage, optional transparent output (opts.transparent) with no edge speckles. */
(function (root) {
  'use strict';
  const S = root.Sim;
  const MAXC = 20;  // v3: structurally supports 8- and 20-creature scenes

  const FRAG = `
precision highp float;
precision highp int;
precision highp sampler2D;

uniform vec2 uRes;
uniform vec3 uCamPos;
uniform vec3 uCamTa;
uniform float uFov;
uniform vec3 uSun;
uniform float uShift;
uniform sampler2D uPrim;
uniform sampler2D uChunk;
uniform vec4 uBound[MAXC];
uniform int uNPrim[MAXC];
uniform int uNCre;
uniform vec3 uPal[MAXC * 8];
uniform vec4 uM0[MAXC * 8];   // roughness, specular, sss, metal
uniform vec4 uM1[MAXC * 8];   // detail type, amplitude, frequency, glow
uniform vec4 uM2[MAXC * 8];   // pattern type, strength, frequency, belly
uniform vec3 uRef[MAXC];
uniform int uPolish;
uniform float uRim;
uniform float uDetBand;
uniform int uStyle;          // 0 classic (v1), 1 crisp (default), 2 toon / ink
uniform int uTransparent;    // 1: no sky / floor, premultiplied alpha out
uniform int uConeGuard;      // 1: sdRoundCone NaN guard (default); 0 = planted-bug unguarded
uniform vec3 uFillDir;
uniform float uOutline;      // ink outline width in pixels (toon), 0 = off
out vec4 outColor;

float smin(float a, float b, float k) {
  if (k <= 0.0) return min(a, b);
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float sdEllSafe(vec3 p, vec3 r) {
  float k0 = length(p / r);
  if (k0 < 1.0) return (k0 - 1.0) * min(r.x, min(r.y, r.z));
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-6);
}
float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = dot(ba, ba);
  if (l2 < 1e-12) return length(p - a) - max(r1, r2);
  float rr = r1 - r2;
  if (uConeGuard != 0) {
    float L = sqrt(l2);
    if (abs(rr) > 0.99 * L) {
      return r1 >= r2 ? length(p - a) - r1 : length(p - b) - r2;
    }
  }
  float a2 = l2 - rr * rr;
  if (uConeGuard == 0 && a2 <= 0.0) return sqrt(a2); // undefined case: NaN
  float il2 = 1.0 / l2;
  vec3 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  vec3 xv = pa * l2 - ba * y;
  float x2 = dot(xv, xv);
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float sdRoundBox(vec3 p, vec3 hlf, float r) {
  vec3 q = abs(p) - hlf + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float sdTorus(vec3 p, float R, float r) {
  return length(vec2(length(p.xz) - R, p.y)) - r;
}
bool isCarve(float ty) {
  return ty > 1.5 && ty < 2.5 || ty > 2.5 && ty < 3.5 || ty > 5.5 && ty < 6.5 || ty > 9.5 && ty < 10.5 || ty > 13.5 && ty < 14.5;
}
float primDistance(vec3 p, int c, int i) {
  int x = i * TPP;
  vec4 t0 = texelFetch(uPrim, ivec2(x, c), 0);
  vec4 t1 = texelFetch(uPrim, ivec2(x + 1, c), 0);
  vec4 t2 = texelFetch(uPrim, ivec2(x + 2, c), 0);
  float ty = t2.x;
  if (ty < 0.5 || (ty > 1.5 && ty < 2.5)) {
    return sdRoundCone(p, t0.xyz, t1.xyz, t0.w, t1.w);
  }
  vec3 r0 = texelFetch(uPrim, ivec2(x + 3, c), 0).xyz;
  vec3 r1 = texelFetch(uPrim, ivec2(x + 4, c), 0).xyz;
  vec3 q = p - t0.xyz;
  vec3 lq = vec3(dot(q, r0), dot(q, r1), dot(q, cross(r0, r1)));
  if ((ty > 3.5 && ty < 4.5) || (ty > 5.5 && ty < 6.5)) return sdRoundBox(lq, t1.xyz, t1.w);
  if ((ty > 7.5 && ty < 8.5) || (ty > 9.5 && ty < 10.5)) return sdTorus(lq, t1.x, t1.y);
  if ((ty > 11.5 && ty < 12.5) || (ty > 13.5 && ty < 14.5)) return abs(sdEllSafe(lq, t1.xyz)) - t1.w;
  return sdEllSafe(lq, t1.xyz);
}
// returns (distance, blend k, subtract flag). Types 0/2 round cone, 1/3 ellipsoid, 4/6 box, 8/10 torus, 12/14 shell; +2 = subtract.
vec3 prim(vec3 p, int c, int i) {
  int x = i * TPP;
  vec4 t2 = texelFetch(uPrim, ivec2(x + 2, c), 0);
  return vec3(primDistance(p, c, i), t2.z, isCarve(t2.x) ? 1.0 : 0.0);
}
float creatureD(vec3 p, int c) {
  float d = 1e5;
  int n = uNPrim[c];
  for (int j = 0; j < MAXCH; j++) {
    if (j * CHUNK >= n) break;
    vec4 cb = texelFetch(uChunk, ivec2(j, c), 0);
    float db = length(p - cb.xyz) - cb.w;
    if (db > d + 0.12) continue;          // chunk can't affect the smooth union here
    if (db > 0.35) { d = min(d, db); continue; }   // far: its bounding sphere is a safe lower bound
    for (int i = 0; i < CHUNK; i++) {
      int idx = j * CHUNK + i;
      if (idx >= n) break;
      vec3 r = prim(p, c, idx);
      d = r.z > 0.5 ? -smin(-d, r.x, r.y) : smin(d, r.x, r.y);
    }
  }
  return d;
}
float mapC(vec3 p) {
  float d = 1e5;
  for (int c = 0; c < MAXC; c++) {
    if (c >= uNCre) break;
    vec4 b = uBound[c];
    float db = length(p - b.xyz) - b.w;
    if (db > 0.3) { d = min(d, db); continue; }
    if (db > d) continue;
    d = min(d, creatureD(p, c));
  }
  return d;
}
// F4: among creatures whose bounding sphere contains the point (plus k=0.12 margin), pick nearest SURFACE.
int pickOwner(vec3 p) {
  int c = 0, found = 0; float best = 1e9, bd = 1e9;
  for (int k = 0; k < MAXC; k++) {
    if (k >= uNCre) break;
    float db = length(p - uBound[k].xyz) - uBound[k].w;
    if (db < bd) { bd = db; c = k; }
    if (db <= 0.12) {
      float cd = creatureD(p, k);
      if (found == 0 || cd < best) { best = cd; c = k; found = 1; }
    }
  }
  return c;
}
// colour + emissive at a surface point, blended exactly like the distance smooth-union
vec4 colorAt(vec3 p) {
  int c = pickOwner(p);
  float d = 1e5; vec3 col = vec3(0.5); float em = 0.0; int curM = -1;
  int n = uNPrim[c];
  for (int j = 0; j < MAXCH; j++) {
    if (j * CHUNK >= n) break;
    vec4 cb = texelFetch(uChunk, ivec2(j, c), 0);
    if (length(p - cb.xyz) - cb.w > 0.15) continue;
    for (int i = 0; i < CHUNK; i++) {
      int idx = j * CHUNK + i;
      if (idx >= n) break;
      vec3 r = prim(p, c, idx);
      vec4 t2 = texelFetch(uPrim, ivec2(idx * TPP + 2, c), 0);
      float k = r.y;
      if (r.z > 0.5) {
        float sd = -r.x, hs = k <= 0.0 ? (sd > d ? 1.0 : 0.0) : clamp(0.5 + 0.5 * (sd - d) / k, 0.0, 1.0);
        d = mix(d, sd, hs) + k * hs * (1.0 - hs);
        col = mix(col, col * t2.w, hs);
        continue;
      }
      float h = k <= 0.0 ? (r.x < d ? 1.0 : 0.0) : clamp(0.5 + 0.5 * (d - r.x) / k, 0.0, 1.0);
      d = mix(d, r.x, h) - k * h * (1.0 - h);
      int m = int(t2.y + 0.5);
      float hc = h;
      if (uStyle > 0 && m != curM) hc = smoothstep(0.44, 0.56, h);   // v2: hard material border, smooth shape blend
      col = mix(col, uPal[c * 8 + m] * t2.w, hc);
      em = mix(em, m == 3 ? 1.0 : 0.0, hc);
      if (h > 0.5) curM = m;
    }
  }
  return vec4(col, em);
}
vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(1.0, -1.0) * 0.0012;
  return normalize(e.xyy * mapC(p + e.xyy) + e.yyx * mapC(p + e.yyx) + e.yxy * mapC(p + e.yxy) + e.xxx * mapC(p + e.xxx));
}
// ray interval covering all creature bounding spheres
vec2 boundsInterval(vec3 ro, vec3 rd, float pad) {
  float t0 = 1e9, t1 = -1.0;
  for (int c = 0; c < MAXC; c++) {
    if (c >= uNCre) break;
    vec4 b = uBound[c];
    vec3 oc = ro - b.xyz;
    float bb = dot(oc, rd);
    float rr = b.w + pad;
    float h = bb * bb - (dot(oc, oc) - rr * rr);
    if (h > 0.0) {
      h = sqrt(h);
      float tb = -bb + h;
      if (tb > 0.0) { t0 = min(t0, max(-bb - h, 0.0)); t1 = max(t1, tb); }
    }
  }
  return vec2(t0, t1);
}
float softShadow(vec3 ro, vec3 rd) {
  vec2 iv = boundsInterval(ro, rd, 0.05);
  if (iv.y < 0.0) return 1.0;
  float res = 1.0;
  float t = max(iv.x, 0.015);
  for (int i = 0; i < 64; i++) {
    float h = mapC(ro + rd * t);
    res = min(res, 8.0 * h / t);
    t += clamp(h, 0.006, 0.07);
    if (res < 0.002 || t > iv.y) break;
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}
float calcAO(vec3 p, vec3 n) {
  float occ = 0.0, sca = 1.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.01 + 0.1 * float(i) / 4.0;
    occ += (h - mapC(p + h * n)) * sca;
    sca *= 0.8;
  }
  return clamp(1.0 - 2.5 * occ, 0.0, 1.0);
}
vec3 sky(vec3 rd) {
  float h = clamp(rd.y, 0.0, 1.0);
  vec3 col = mix(vec3(0.80, 0.70, 0.58), vec3(0.22, 0.42, 0.70), pow(h, 0.5));
  float s = max(dot(rd, uSun), 0.0);
  col += vec3(1.0, 0.8, 0.5) * (pow(s, 12.0) * 0.35 + pow(s, 300.0) * 1.5);
  return col;
}
// ======================= POLISH LAYER (uPolish 1 = low, 2 = high) =======================
// Procedural surface detail is a displacement of the SDF evaluated in each primitive's local frame
// (blended across smooth-union seams), so it follows limbs as they move. Colour patterns live in
// creature space. The march step is scaled by an estimate of the displacement's Lipschitz constant.
float gFoot = 0.001;   // world size of one pixel at the current ray distance (for detail LOD)
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// (F1, F2, cell id hash) of a jittered 3D grid
vec3 voro(vec3 x) {
  vec3 i = floor(x), f = fract(x); float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int xx = -1; xx <= 1; xx++) {
    vec3 g = vec3(float(xx), float(y), float(z));
    vec3 o = hash33(i + g) * 0.85 + 0.075;
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = hash13(i + g + 7.1); } else if (d < f2) f2 = d;
  }
  return vec3(f1, f2, id);
}
// Lipschitz estimate of each detail pattern (slope of disp per unit of q)
float detL(int ty) {
  if (ty == 1) return 4.0; if (ty == 2) return 8.0; if (ty == 3) return 30.0; if (ty == 4) return 10.0; if (ty == 5) return 3.0;
  if (ty == 6) return 6.0; if (ty == 7) return 4.0; if (ty == 8) return 3.0; if (ty == 9) return 4.0; if (ty == 10) return 45.0; return 0.0;
}
// displacement in [-1, 1] (positive = outward). q = local coords * frequency, fp = cycles per pixel, cav = cavity 0..1
float detailDisp(int ty, vec3 q, vec3 lp, float cw, float fp, out float cav) {
  float d = 0.0;
  if (ty == 1) {                                  // wrinkles: ridged noise grooves
    float r1 = 1.0 - abs(2.0 * vnoise(q * vec3(1.0, 1.0, 0.45)) - 1.0);
    float r2 = 1.0 - abs(2.0 * vnoise(q * 2.13 + 7.0) - 1.0);
    d = 0.35 - pow(r1, 6.0) * 0.9 - pow(r2, 6.0) * 0.45 * (1.0 - smoothstep(0.12, 0.4, fp * 2.13));
  } else if (ty == 2) {                           // scales: domed cells with grooves between
    vec3 v = voro(q);
    d = smoothstep(0.02, 0.25, v.y - v.x) * (1.0 - 0.55 * v.x) - 0.45 + 0.12 * v.z;
  } else if (ty == 3) {                           // plates: flat cells, sharp seams
    vec3 v = voro(q);
    d = smoothstep(0.0, 0.07, v.y - v.x) - 0.55 + 0.25 * v.z;
  } else if (ty == 4) {                           // chitin: segment rings along the part + pits
    float s = fract(q.z + 0.15 * vnoise(q * 0.7));
    d = smoothstep(0.0, 0.1, s) * smoothstep(1.0, 0.86, s) - 0.6 + 0.2 * (vnoise(q * 6.0) - 0.5);
    d -= 0.5 * smoothstep(0.78, 0.95, vnoise(q * 4.0 + 3.0)) * (1.0 - smoothstep(0.12, 0.4, fp * 4.0));
  } else if (ty == 5) {                           // muscle: broad lumps + striations along the limb
    d = (vnoise(vec3(q.x, q.y, q.z * 0.3)) - 0.5) * 1.3 + 0.25 * (vnoise(vec3(q.xy * 4.0, q.z * 0.6)) - 0.5);
  } else if (ty == 6) {                           // skin: soft noise + pores at close range
    d = (vnoise(q) - 0.5) * 0.9;
    d -= 0.45 * smoothstep(0.8, 0.95, vnoise(q * 6.3)) * (1.0 - smoothstep(0.12, 0.4, fp * 6.3));
    cav = clamp(-d, 0.0, 1.0) * 0.35;
    return d;
  } else if (ty == 7) {                           // fur: fine strands + clumps (adds a fuzzy shell)
    d = vnoise(q) * 0.6 + vnoise(q * 2.7 + 1.3) * 0.3 * (1.0 - smoothstep(0.12, 0.4, fp * 2.7)) + vnoise(q * 0.21 + 3.0) * 0.55 - 0.7;
  } else if (ty == 8) {                           // hair: long strands (local y) + locks
    if (uStyle > 0) {                             // v2: clean grooved locks running along the part, no bead noise
      float u = q.x * 0.45 + 2.5 * vnoise(q * vec3(0.12, 0.03, 0.12));
      d = 0.35 - 0.9 * (1.0 - sqrt(abs(sin(u)))) + 0.2 * (vnoise(q * vec3(1.5, 0.08, 1.5)) - 0.5);
    } else
    d = vnoise(vec3(q.x, q.y * 0.07, q.z)) * 0.8 + 0.5 * vnoise(q * vec3(0.18, 0.03, 0.18) + 5.0) - 0.6;
  } else if (ty == 9) {                           // cloth: folds + side seams + weave
    d = sin(q.z * 1.2 + 3.0 * vnoise(q * 0.35)) * 0.4 + 0.15 * (vnoise(q * 3.0) - 0.5);
    float sc = mix(lp.y, lp.x, cw);
    d -= 0.9 * (1.0 - smoothstep(0.0008, 0.0025, abs(sc)));
  } else if (ty == 10) {                          // metal: panels at slightly different heights
    vec3 v = voro(q);
    d = smoothstep(0.0, 0.04, v.y - v.x) * (0.75 + 0.25 * v.z) - 0.55;
  }
  cav = clamp(-d, 0.0, 1.0);
  return d;
}
struct SI { float d; vec3 lp; float cw; float amp; float fq; float ty; float fade; float mat; };
// like prim(), plus local coordinates (lc.xyz) and whether it is an ellipsoid (lc.w); returns (d, k, type, material)
vec4 primL(vec3 p, int c, int i, out vec4 lc) {
  int x = i * TPP;
  vec4 t0 = texelFetch(uPrim, ivec2(x, c), 0);
  vec4 t1 = texelFetch(uPrim, ivec2(x + 1, c), 0);
  vec4 t2 = texelFetch(uPrim, ivec2(x + 2, c), 0);
  vec4 t3 = texelFetch(uPrim, ivec2(x + 3, c), 0);
  float ty = t2.x, d;
  vec3 off = vec3(float(i) * 0.137, float(i) * 0.071, 0.0);
  if (ty < 0.5 || (ty > 1.5 && ty < 2.5)) {
    vec3 pa = p - t0.xyz, ba = t1.xyz - t0.xyz;
    float L2 = max(dot(ba, ba), 1e-8), h = clamp(dot(pa, ba) / L2, 0.0, 1.0);
    d = sdRoundCone(p, t0.xyz, t1.xyz, t0.w, t1.w);
    vec3 e = L2 > 1e-7 ? ba * inversesqrt(L2) : vec3(0.0, 1.0, 0.0);
    vec3 rf = t3.xyz - e * dot(t3.xyz, e);
    rf = dot(rf, rf) > 1e-4 ? normalize(rf) : normalize(cross(e, vec3(0.31, 0.0, 0.95)));
    lc = vec4(dot(pa, rf), dot(pa, cross(e, rf)), dot(pa, e), 0.0);
  } else {
    vec3 r1 = texelFetch(uPrim, ivec2(x + 4, c), 0).xyz;
    vec3 q = p - t0.xyz;
    vec3 lq = vec3(dot(q, t3.xyz), dot(q, r1), dot(q, cross(t3.xyz, r1)));
    if ((ty > 3.5 && ty < 4.5) || (ty > 5.5 && ty < 6.5)) d = sdRoundBox(lq, t1.xyz, t1.w);
    else if ((ty > 7.5 && ty < 8.5) || (ty > 9.5 && ty < 10.5)) d = sdTorus(lq, t1.x, t1.y);
    else if ((ty > 11.5 && ty < 12.5) || (ty > 13.5 && ty < 14.5)) d = abs(sdEllSafe(lq, t1.xyz)) - t1.w;
    else d = sdEllSafe(lq, t1.xyz);
    lc = vec4(lq, 1.0);
  }
  lc.xyz += off;
  return vec4(d, t2.z, ty, t2.y);
}
SI creatureDD(vec3 p, int c) {
  float d = 1e5, cw = 0.0, amp = 0.0, fq = 1.0, ty = 0.0, fade = 1.0, mat = 0.0;
  vec3 lp = vec3(0.0);
  int n = uNPrim[c];
  for (int j = 0; j < MAXCH; j++) {
    if (j * CHUNK >= n) break;
    vec4 cb = texelFetch(uChunk, ivec2(j, c), 0);
    float db = length(p - cb.xyz) - cb.w;
    if (db > d + 0.12) continue;
    if (db > 0.35) { d = min(d, db); continue; }
    for (int i = 0; i < CHUNK; i++) {
      int idx = j * CHUNK + i;
      if (idx >= n) break;
      vec4 lc; vec4 r = primL(p, c, idx, lc);
      float k = max(r.y, 1e-5);
      bool cv = isCarve(r.z);
      float sd = cv ? -r.x : r.x;
      float w = cv ? clamp(0.5 + 0.5 * (sd - d) / k, 0.0, 1.0) : clamp(0.5 + 0.5 * (d - sd) / k, 0.0, 1.0);
      float sw = clamp(abs(2.0 * w - 1.0) * 2.5, 0.0, 1.0);
      if (cv) fade *= sw;
      else if (w > 0.0) {
        fade = mix(fade, 1.0, w) * sw;
        if (w > 0.5) { vec4 m1 = uM1[c * 8 + int(r.w + 0.5)]; lp = lc.xyz; cw = lc.w; amp = m1.y; fq = m1.z; ty = m1.x; mat = r.w; }
      }
      d = cv ? -smin(-d, r.x, r.y) : smin(d, r.x, r.y);
    }
  }
  SI s; s.d = d; s.lp = lp; s.cw = cw; s.amp = amp; s.fq = fq; s.ty = ty; s.fade = fade; s.mat = mat;
  return s;
}
// apply detail displacement; returns (distance, step scale)
vec2 applyDetail(SI s, out float cav, out float disp) {
  cav = 0.0; disp = 0.0;
  int ty = int(s.ty + 0.5);
  float fq = max(s.fq, 1e-3);
  float lod = 1.0 - smoothstep(0.12, 0.4, fq * gFoot);
  float a = s.amp * max(s.fade, 0.0) * lod;
  if (ty == 0 || a < 1e-6) return vec2(s.d, 1.0);
  disp = detailDisp(ty, s.lp * fq, s.lp, s.cw, fq * gFoot, cav);
  float extra = ty == 9 ? 0.9 / 0.0017 : 0.0;
  return vec2(s.d - a * disp, 1.0 / (1.0 + a * (fq * detL(ty) + extra)));
}
// geometry including smooth subtractions (no detail) - used for shadows/AO/the coarse march in polished mode
float mapB(vec3 p) {
  float d = 1e5;
  for (int c = 0; c < MAXC; c++) {
    if (c >= uNCre) break;
    vec4 b = uBound[c];
    float db = length(p - b.xyz) - b.w;
    if (db > 0.3) { d = min(d, db); continue; }
    if (db > d) continue;
    d = min(d, creatureD(p, c));
  }
  return d;
}
vec2 mapD(vec3 p) {
  vec2 d = vec2(1e5, 1.0);
  for (int c = 0; c < MAXC; c++) {
    if (c >= uNCre) break;
    vec4 b = uBound[c];
    float db = length(p - b.xyz) - b.w;
    if (db > 0.3) { if (db < d.x) d = vec2(db, 1.0); continue; }
    if (db > d.x) continue;
    float cav, dsp;
    vec2 r = applyDetail(creatureDD(p, c), cav, dsp);
    if (r.x < d.x) d = r;
  }
  return d;
}
vec3 calcNormalD(vec3 p, float eps) {
  vec2 e = vec2(1.0, -1.0) * eps;
  return normalize(e.xyy * mapD(p + e.xyy).x + e.yyx * mapD(p + e.yyx).x + e.yxy * mapD(p + e.yxy).x + e.xxx * mapD(p + e.xxx).x);
}
struct Surf { vec3 alb; vec4 m0; float glow; float cav; float disp; float fur; float mat; float ty; };
// full polished surface description at a hit point (n = shading normal)
Surf surfAt(vec3 p, vec3 n) {
  int c = pickOwner(p);
  SI s; s.d = 1e5; s.lp = vec3(0.0); s.cw = 0.0; s.amp = 0.0; s.fq = 1.0; s.ty = 0.0; s.fade = 1.0; s.mat = 0.0;
  vec3 col = vec3(0.5); vec4 m0 = vec4(0.5, 0.4, 0.0, 0.0); vec4 m2 = vec4(0.0); float glow = 0.0, pty = 0.0; int curM = -1;
  int n0 = uNPrim[c];
  for (int j = 0; j < MAXCH; j++) {
    if (j * CHUNK >= n0) break;
    vec4 cb = texelFetch(uChunk, ivec2(j, c), 0);
    if (length(p - cb.xyz) - cb.w > 0.15) continue;
    for (int i = 0; i < CHUNK; i++) {
      int idx = j * CHUNK + i;
      if (idx >= n0) break;
      vec4 lc; vec4 r = primL(p, c, idx, lc);
      float k = max(r.y, 1e-5), shade = texelFetch(uPrim, ivec2(idx * TPP + 2, c), 0).w;
      int m = int(r.w + 0.5), mi = c * 8 + m;
      vec3 pc = uPal[mi] * abs(shade) * (shade < 0.0 ? vec3(1.0, 0.58, 0.58) : vec3(1.0));
      if (isCarve(r.z)) {
        float sd = -r.x, w = clamp(0.5 + 0.5 * (sd - s.d) / k, 0.0, 1.0);
        s.d = -smin(-s.d, r.x, r.y);
        s.fade *= clamp(abs(2.0 * w - 1.0) * 2.5, 0.0, 1.0);
        col = mix(col, col * shade, w);
      } else {
        float w = clamp(0.5 + 0.5 * (s.d - r.x) / k, 0.0, 1.0);
        if (w <= 0.0) continue;
        vec4 m1 = uM1[mi];
        s.d = smin(s.d, r.x, r.y);
        // detail coordinates come from the dominant part; the amplitude fades to 0 at the switch so seams stay continuous
        s.fade = mix(s.fade, 1.0, w) * clamp(abs(2.0 * w - 1.0) * 2.5, 0.0, 1.0);
        if (w > 0.5) { s.lp = lc.xyz; s.cw = lc.w; s.amp = m1.y; s.fq = m1.z; }
        float wc = m == 7 ? smoothstep(0.42, 0.58, w) : smoothstep(0.15, 0.85, w);      // crisper material borders than the shape blend
        if (uStyle > 0 && m != curM) wc = smoothstep(0.46, 0.54, w);   // v2: different material = hard cut (no colour smear)
        if (w > 0.5) curM = m;
        col = mix(col, pc, wc); m0 = mix(m0, uM0[mi], wc); glow = mix(glow, m1.w, wc);
        vec4 mm2 = uM2[mi];
        m2.yzw = mix(m2.yzw, mm2.yzw, wc);
        if (w > 0.5) { s.ty = m1.x; s.mat = r.w; pty = mm2.x; }
      }
    }
  }
  Surf o; float cav, disp;
  SI sd = creatureDD(p, c);                  // detail exactly as the distance function sees it
  applyDetail(sd, cav, disp);
  s.ty = sd.ty; s.fq = sd.fq; s.amp = sd.amp;
  vec3 alb = col;
  // colour pattern in creature space
  vec3 pw = p - uBound[c].xyz;
  vec3 fwd = normalize(cross(uRef[c], vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
  int pt = int(pty + 0.5);
  float pf = m2.z, ps = m2.y, pm = 0.0;
  vec3 col2 = uPal[c * 8 + (int(s.mat + 0.5) == 2 ? 0 : 2)];
  if (pt == 1) { float x = dot(pw, fwd) * pf + 1.4 * vnoise(pw * pf * 0.6); pm = smoothstep(0.35, 0.75, sin(x * 6.2832) * 0.5 + 0.5); }
  else if (pt == 2) { vec3 v = voro(pw * pf + 0.4 * vnoise(pw * pf * 2.0)); pm = 1.0 - smoothstep(0.22, 0.32, v.x); }
  else if (pt == 3) { float nn = vnoise(pw * pf) * 0.6 + vnoise(pw * pf * 2.3 + 4.0) * 0.4; pm = smoothstep(0.42, 0.68, nn); }
  else if (pt == 4) { pm = smoothstep(-0.6, 0.6, (p.y - uBound[c].y) / max(uBound[c].w, 1e-3)); }
  else if (pt == 5) { vec3 v = voro(pw * pf); alb *= mix(1.0, 0.72 + 0.5 * v.z, ps); }
  else if (pt == 6) { pm = step(0.68, fract(dot(pw, fwd) * pf + 0.3 * vnoise(pw * 3.0))); }
  alb = mix(alb, col2, pm * ps);
  alb *= uStyle > 0 ? 0.97 + 0.06 * vnoise(pw * 23.0) : 0.93 + 0.14 * vnoise(pw * 37.0);   // subtle albedo breakup
  alb = mix(alb, min(alb * 1.5 + 0.05, vec3(1.0)), m2.w * (1.0 - smoothstep(-0.6, 0.15, n.y)));   // pale belly / countershading
  int ty = int(s.ty + 0.5);
  float lodC = 1.0 - smoothstep(0.12, 0.4, s.fq * gFoot);
  if (ty == 7 || ty == 8) alb *= mix(0.72, 1.18, clamp(disp * 0.6 + 0.5, 0.0, 1.0) * lodC + 0.5 * (1.0 - lodC));
  else alb *= 1.0 - 0.3 * cav * lodC * min(s.amp * 400.0, 1.0);
  o.alb = alb; o.m0 = m0; o.glow = glow; o.cav = cav * lodC; o.disp = disp; o.fur = (ty == 7 || ty == 8) ? 1.0 : 0.0;
  o.mat = float(curM < 0 ? 0 : curM); o.ty = float(ty);
  return o;
}
vec3 shadeV2(vec3 p, vec3 n, vec3 rd, float t, Surf sf);
vec3 groundV2(vec3 ro, vec3 rd, float tg);
vec3 shadePolished(vec3 p, vec3 n, vec3 rd, float t, Surf sf) {
  if (uStyle > 0) return shadeV2(p, n, rd, t, sf);
  vec3 sunCol = vec3(1.15, 0.98, 0.78);
  vec3 alb = sf.alb;
  float rough = sf.m0.x, spec = sf.m0.y, sss = sf.m0.z, metal = sf.m0.w;
  float ndl = dot(n, uSun), dif = clamp(ndl, 0.0, 1.0);
  float wrap = 0.45 * sss, difW = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  float sh = difW > 0.001 ? softShadow(p + n * 0.008, uSun) : 0.0;
  float ao = calcAO(p, n) * (1.0 - 0.5 * sf.cav);
  float gnd = mix(0.45, 1.0, clamp(p.y * 5.0 + 0.4 * n.y + 0.2, 0.0, 1.0));
  vec3 lin = difW * sh * sunCol * 1.25;
  lin += (difW - dif) * sh * sunCol * vec3(0.9, 0.25, 0.12) * sss;   // warm terminator (subsurface)
  lin += (0.55 + 0.45 * n.y) * ao * gnd * vec3(0.36, 0.45, 0.62) * 0.7;
  lin += clamp(0.5 - 0.5 * n.y, 0.0, 1.0) * ao * vec3(0.55, 0.42, 0.3) * 0.35;
  vec3 col = alb * lin * (1.0 - metal * 0.85);
  if (sss > 0.01) {                                             // translucency where the body is thin, lit from behind
    float thin = 1.0 - clamp(-mapB(p - n * 0.02) / 0.02, 0.0, 1.0);
    float back = pow(clamp(dot(rd, uSun), 0.0, 1.0), 3.0);
    col += alb * vec3(1.0, 0.35, 0.2) * thin * back * sss * 0.8 * sunCol;
  }
  vec3 v = -rd, hv = normalize(uSun + v);
  float nh = clamp(dot(n, hv), 0.0, 1.0), nv = clamp(dot(n, v), 0.0, 1.0);
  float shin = clamp(2.0 / max(rough * rough * rough * rough, 1e-4) - 2.0, 2.0, 2048.0);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 Fv = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(hv, v), 0.0, 1.0), 5.0);
  col += Fv * ((shin + 8.0) / 25.13) * pow(nh, shin) * dif * sh * sunCol * spec * 0.35;
  vec3 rf = reflect(rd, n);
  vec3 env = rf.y > 0.0 ? sky(rf) : vec3(0.3, 0.26, 0.22);
  vec3 Fe = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0) * (1.0 - rough);
  col += env * Fe * spec * ao * (1.0 - rough * 0.75) * 0.55;
  col += pow(1.0 - nv, 4.0) * uRim * (0.22 + 0.5 * sf.fur) * vec3(0.75, 0.82, 1.0) * ao * (0.4 + 0.6 * sh);
  col += alb * sf.glow;
  return mix(col, sky(rd), 1.0 - exp(-0.0012 * t * t));
}

// ======================= v2 SHADING =======================
// Honest per-material response: matte skin with wrap + subsurface, matte anisotropic hair, matte cloth,
// crisp chitin / metal / horn, wet eyes with a studio catchlight. 3-point rig: warm key, cool fill, crisp rim.
vec3 shadeV2(vec3 p, vec3 n, vec3 rd, float t, Surf sf) {
  vec3 keyCol = vec3(1.18, 1.0, 0.82), fillCol = vec3(0.42, 0.52, 0.72), rimCol = vec3(0.85, 0.92, 1.1);
  vec3 alb = sf.alb;
  int mt = int(sf.mat + 0.5), ty = int(sf.ty + 0.5);
  float rough = sf.m0.x, spec = sf.m0.y, sss = sf.m0.z, metal = sf.m0.w;
  bool isEye = mt == 3 || mt == 4, isHair = mt == 7 || ty == 8, isFur = ty == 7 && !isHair, isCloth = ty == 9;
  bool isSkin = !isEye && !isHair && sss > 0.35;
  if (isHair) { rough = max(rough, 0.62); spec = min(spec, 0.3); }
  if (isSkin) { rough = max(rough, 0.52); spec = min(spec, 0.26); }
  if (isCloth) { rough = max(rough, 0.82); spec = min(spec, 0.1); }
  if (isFur) { rough = max(rough, 0.75); spec = min(spec, 0.15); }
  if (isEye) { rough = 0.08; spec = max(spec, 0.8); }
  vec3 v = -rd;
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float ndl = dot(n, uSun);
  float wrap = isSkin ? 0.35 * sss : 0.12;
  float difW = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  float sh = difW > 0.001 ? softShadow(p + n * 0.008, uSun) : 0.0;
  float ao = calcAO(p, n);
  ao = pow(ao, 2.0) * (1.0 - 0.6 * sf.cav);          // stronger crevice AO so joints / folds read
  float gnd = uTransparent == 1 ? 1.0 : mix(0.5, 1.0, clamp(p.y * 5.0 + 0.4 * n.y + 0.2, 0.0, 1.0));
  float key = difW * sh;
  if (uStyle == 2) {                                    // toon: 3-band ramp with a crisp terminator
    float k1 = smoothstep(0.30, 0.36, key), k2 = smoothstep(0.78, 0.82, key);
    key = 0.08 + 0.62 * k1 + 0.3 * k2;
  }
  vec3 lin = key * keyCol * 1.4;
  if (isSkin) lin += (difW - clamp(ndl, 0.0, 1.0)) * sh * vec3(0.9, 0.3, 0.16) * sss * 1.2;   // warm terminator
  float fdl = clamp(dot(n, uFillDir) * 0.5 + 0.5, 0.0, 1.0);
  float fillT = uStyle == 2 ? 0.35 + 0.25 * smoothstep(0.45, 0.55, fdl) : fdl * fdl;
  lin += fillCol * fillT * ao * gnd * 0.6;
  lin += clamp(0.5 - 0.5 * n.y, 0.0, 1.0) * ao * vec3(0.5, 0.4, 0.3) * 0.22;   // warm bounce from below
  lin += vec3(0.08, 0.09, 0.11) * ao;                                          // floor of ambient so blacks keep form
  vec3 col = alb * lin * (1.0 - metal * 0.8);
  if (isSkin) {                                          // translucency where thin (ears, fingers), lit from behind
    float thin = 1.0 - clamp(-mapB(p - n * 0.02) / 0.02, 0.0, 1.0);
    float back = pow(clamp(dot(rd, uSun), 0.0, 1.0), 3.0);
    col += alb * vec3(1.0, 0.35, 0.2) * thin * back * sss * 0.8 * keyCol;
  }
  vec3 hv = normalize(uSun + v);
  float nh = clamp(dot(n, hv), 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 Fv = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(hv, v), 0.0, 1.0), 5.0);
  float dif = clamp(ndl, 0.0, 1.0);
  if (isHair) {                                          // Kajiya-Kay: soft streak across strands running down the head
    vec3 T = normalize(vec3(0.0, -1.0, 0.0) - n * dot(vec3(0.0, -1.0, 0.0), n) + vec3(1e-4));
    float th = dot(T, hv), sk = sqrt(max(1.0 - th * th, 0.0));
    float hs = pow(sk, 60.0) * 0.35 + pow(sk, 12.0) * 0.12;
    col += mix(vec3(1.0), alb, 0.5) * hs * dif * sh * spec * keyCol * (uStyle == 2 ? 0.0 : 1.0);
    if (uStyle == 2) col += alb * 0.5 * smoothstep(0.93, 0.96, sk) * dif * sh;
  } else {
    float shin = clamp(2.0 / max(rough * rough * rough * rough, 1e-4) - 2.0, 2.0, 2048.0);
    float sp = ((shin + 8.0) / 25.13) * pow(nh, shin);
    if (uStyle == 2) sp = smoothstep(0.5, 0.6, sp * 0.15) * 4.0;
    col += Fv * sp * dif * sh * keyCol * spec * 0.3 * smoothstep(0.0, 0.2, nv);
    vec3 rf = reflect(rd, n);
    vec3 env = mix(vec3(0.28, 0.25, 0.22), mix(vec3(0.7, 0.66, 0.6), vec3(0.45, 0.6, 0.85), clamp(rf.y, 0.0, 1.0)), smoothstep(-0.1, 0.1, rf.y));
    vec3 Fe = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0) * (1.0 - rough);
    if (uTransparent == 1) env = vec3(0.3, 0.29, 0.31);        // no sky in a game scene: neutral, dim reflections
    float gz = smoothstep(0.02, 0.35, nv);                       // grazing pixels: no white Fresnel fringe (speckles)
    col += env * Fe * spec * ao * (1.0 - rough) * (1.0 - rough) * 0.6 * gz;
  }
  if (isEye) {                                           // studio catchlight: a sharp bright dot up-left of the camera
    vec3 rf = reflect(rd, n);
    vec3 cl = normalize(uFillDir * 0.25 + vec3(0.0, 0.55, 0.0) - rd);
    col += vec3(1.0) * smoothstep(0.985, 0.992, dot(rf, cl)) * 1.6;
    col *= 0.55 + 0.45 * smoothstep(0.0, 0.55, nv);       // eyeball darkens toward the lids (reads as a socket)
  }
  // crisp rim: thin, only on the lit-from-behind silhouette
  float fr = 1.0 - nv;
  float rim = uStyle == 2 ? smoothstep(0.72, 0.76, fr) : smoothstep(0.55, 0.95, fr) * fr;
  float rimL = clamp(dot(n, -uFillDir) * 0.5 + 0.5 + 0.3 * n.y, 0.0, 1.0);
  col += rimCol * rim * rimL * (0.2 + 0.25 * uRim + 0.25 * sf.fur) * ao * (uTransparent == 1 ? 0.5 : 1.0) * min(max(max(alb.r, alb.g), alb.b) * 2.0 + 0.3, 1.0);
  col += alb * sf.glow * (isEye ? 0.55 : 1.0);
  if (uStyle == 2 && uOutline > 0.0) col *= mix(0.25, 1.0, smoothstep(0.12, 0.26, nv));   // ink at grazing angles
  if (uStyle == 1) col *= mix(0.72, 1.0, smoothstep(0.04, 0.3, nv));                       // crisp: soft contour darkening
  if (uTransparent == 1) return col;
  return mix(col, sky(rd), 1.0 - exp(-0.0012 * t * t));
}

vec3 groundV2(vec3 ro, vec3 rd, float tg) {   // same floor as main(), used behind anti-aliased edge pixels
  vec3 p = ro + rd * tg;
  vec2 q = floor(p.xz * 2.0);
  vec3 alb = mix(vec3(0.42, 0.36, 0.29), vec3(0.30, 0.27, 0.23), mod(q.x + q.y, 2.0));
  vec2 g = abs(fract(p.xz * 2.0) - 0.5);
  alb *= 1.0 - 0.12 * smoothstep(0.47, 0.5, max(g.x, g.y));
  alb = mix(alb, vec3(0.36, 0.31, 0.26), clamp(tg / 25.0, 0.0, 1.0));
  float sh = softShadow(p + vec3(0.0, 0.002, 0.0), uSun);
  vec3 lin = uSun.y * sh * vec3(1.15, 0.98, 0.78) * 1.1 + vec3(0.36, 0.45, 0.62) * 0.6;
  return mix(alb * lin, sky(rd), 1.0 - exp(-0.0009 * tg * tg));
}

void main() {
  vec2 uv = (2.0 * gl_FragCoord.xy - uRes) / uRes.y + vec2(uShift, 0.0);
  vec3 ro = uCamPos;
  vec3 ww = normalize(uCamTa - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + uFov * ww);

  vec3 col = sky(rd);
  float tg = rd.y < -1e-4 ? -ro.y / rd.y : 1e9;
  if (uTransparent == 1) { col = vec3(0.0); tg = 1e9; }      // v2: no sky, no floor, rays are not cut at y = 0
  vec2 iv = boundsInterval(ro, rd, 0.02);
  float tEnd = min(iv.y, tg);
  float minR = 1e9, tMin = 0.0;                     // closest miss (in pixels) for anti-aliased silhouette coverage
  bool hit = false;
  float t = iv.x;
  float footK = 2.0 / (uRes.y * uFov);
  if (iv.x < tEnd && uPolish == 0) {
    for (int i = 0; i < 140; i++) {
      float d = mapC(ro + rd * t);
      if (d < 0.0005 * t + 0.0002) { hit = true; break; }
      float pr = d / (footK * t); if (pr < minR) { minR = pr; tMin = t; }
      t += d * 0.9;
      if (t > tEnd) break;
    }
  } else if (iv.x < tEnd) {
    // polished: coarse march on the base SDF; in high mode switch to the detailed SDF inside the detail band
    bool near = false; float lastD = 1.0;
    for (int i = 0; i < 220; i++) {
      vec3 pp = ro + rd * t;
      gFoot = footK * t;
      float eps = 0.0005 * t + 0.0002;
      float d;
      if (near) {
        vec2 dd = mapD(pp);
        d = dd.x; lastD = d;
        if (d < eps) { hit = true; break; }
        if (d > uDetBand * 1.5) near = false;
        t += max(d * dd.y * 0.9, eps * 0.5);
      } else {
        d = mapB(pp);
        if (uPolish == 2 && d < uDetBand) { near = true; continue; }
        if (d < eps) { hit = true; break; }
        float pr = d / (footK * t); if (pr < minR) { minR = pr; tMin = t; }
        t += d * 0.9;
      }
      if (t > tEnd) break;
    }
    if (!hit && near && lastD < 0.003 && (uStyle == 0 || t <= tEnd + 0.002)) hit = true;   // v2: never accept a 'hit' past the end of the ray (white speckles)
  }
  vec3 sunCol = vec3(1.15, 0.98, 0.78);
  float cover = hit ? 1.0 : 0.0;
  vec3 bgCol = col;
  bool ink = uStyle == 2 && uOutline > 0.0;
  float ew = ink ? uOutline + 1.0 : 1.5;
  if (!hit && uStyle > 0 && minR < ew && tMin > 0.0) {   // v2: anti-aliased silhouette edge (toon: solid ink band)
    cover = ink ? 1.0 - smoothstep(uOutline, uOutline + 1.0, minR) : 1.0 - smoothstep(0.0, 1.0, minR / 1.5);
    t = tMin;
    if (uTransparent == 0 && tg < 1e8) bgCol = groundV2(ro, rd, tg);
  }
  bool edge = !hit && cover > 0.0;        // 'hit' stays true only for real surface hits (SG's alpha patch keys on it)
  bool shadeIt = hit || edge;
  if (shadeIt && uPolish > 0) {
    vec3 p = ro + rd * t;
    gFoot = footK * t;
    vec3 n = calcNormalD(p, clamp(gFoot * 0.8, 0.00025, 0.0015));
    if (dot(n, rd) > 0.0) n = normalize(n - rd * dot(n, rd) * 1.01);
    Surf sf = surfAt(p, n);
    col = shadePolished(p, n, rd, t, sf);
    if (uStyle == 2 && uOutline > 0.0 && edge) col = vec3(0.04, 0.035, 0.05);
    if (uStyle == 1 && edge) col *= 0.45;              // crisp: thin dark contour on the AA edge
#ifdef DBG
    if (DBG == 1) { outColor = vec4(n * 0.5 + 0.5, 1.0); return; }
    if (DBG == 2) { outColor = vec4(sf.alb, 1.0); return; }
    if (DBG == 3) { outColor = vec4(vec3(calcAO(p, n)), 1.0); return; }
    if (DBG == 6) { outColor = vec4(vec3(sf.disp * 0.5 + 0.5), 1.0); return; }
    if (DBG == 4) { outColor = vec4(vec3(softShadow(p + n * 0.008, uSun)), 1.0); return; }
#endif
  } else if (shadeIt) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec4 ce = colorAt(p);
    vec3 alb = ce.rgb;
    float dif = clamp(dot(n, uSun), 0.0, 1.0);
    float sh = dif > 0.001 ? softShadow(p + n * 0.008, uSun) : 0.0;
    float ao = calcAO(p, n);
    float gnd = mix(0.45, 1.0, clamp(p.y * 5.0 + 0.4 * n.y + 0.2, 0.0, 1.0));   // contact darkening near the floor
    vec3 lin = dif * sh * sunCol * 1.25;
    lin += (0.55 + 0.45 * n.y) * ao * gnd * vec3(0.36, 0.45, 0.62) * 0.7;
    lin += clamp(0.5 - 0.5 * n.y, 0.0, 1.0) * ao * vec3(0.55, 0.42, 0.3) * 0.35;
    col = alb * lin;
    vec3 hv = normalize(uSun - rd);
    col += pow(clamp(dot(n, hv), 0.0, 1.0), 40.0) * dif * sh * 0.35 * (0.4 + ce.a * 2.0);
    col += pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 3.0) * 0.12 * vec3(0.6, 0.7, 0.9) * ao;
    col += alb * ce.a * 0.9;
    if (uStyle > 0) {                                  // v2 polish-off: fill light, crisp rim, ink edge
      col += alb * clamp(dot(n, uFillDir) * 0.5 + 0.5, 0.0, 1.0) * vec3(0.42, 0.52, 0.72) * 0.25 * ao;
      col += smoothstep(0.6, 0.9, 1.0 - clamp(dot(n, -rd), 0.0, 1.0)) * 0.12 * vec3(0.85, 0.92, 1.1) * ao;
      if (uStyle == 2 && uOutline > 0.0 && edge) col = vec3(0.04, 0.035, 0.05);
    }
    if (uTransparent == 0) col = mix(col, sky(rd), 1.0 - exp(-0.0012 * t * t));
  } else if (tg < 1e8) {
    vec3 p = ro + rd * tg;
    vec2 q = floor(p.xz * 2.0);
    float ch = mod(q.x + q.y, 2.0);
    vec3 alb = mix(vec3(0.42, 0.36, 0.29), vec3(0.30, 0.27, 0.23), ch);
    vec2 g = abs(fract(p.xz * 2.0) - 0.5);
    alb *= 1.0 - 0.12 * smoothstep(0.47, 0.5, max(g.x, g.y));
    alb = mix(alb, vec3(0.36, 0.31, 0.26), clamp(tg / 25.0, 0.0, 1.0));
    float sh = softShadow(p + vec3(0.0, 0.002, 0.0), uSun);
    float occ = 0.0;
    for (int i = 1; i <= 4; i++) {
      float h = 0.05 * float(i);
      occ += max(h - mapC(p + vec3(0.0, h, 0.0)), 0.0) / h * (1.0 - 0.18 * float(i));
    }
    float ao = clamp(1.0 - occ * 0.3, 0.0, 1.0);
    vec3 lin = uSun.y * sh * sunCol * 1.1 + ao * vec3(0.36, 0.45, 0.62) * 0.6;
    col = alb * lin;
    col = mix(col, sky(rd), 1.0 - exp(-0.0009 * tg * tg));
  }
  if (!(col.x == col.x && col.y == col.y && col.z == col.z)) col = vec3(0.0);   // v2: NaN guard
  col = max(col, vec3(0.0));
  if (edge && uTransparent == 0) col = mix(bgCol, col, cover);   // v2: anti-aliased silhouette over sky / floor
  // tonemap + gamma
  col *= 0.8;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  vec3 colNV = col;                                  // v2: un-vignetted copy for transparent output
  vec2 qv = gl_FragCoord.xy / uRes;
  col *= 0.85 + 0.15 * pow(16.0 * qv.x * qv.y * (1.0 - qv.x) * (1.0 - qv.y), 0.2);
  outColor = vec4(col, 1.0);
  if (uTransparent == 1) outColor = vec4(colNV * cover, cover);    // premultiplied alpha, soft 1.5 px edge, 0 elsewhere
}`;

  const VERT = `in vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  class Renderer {
    /** opts.transparent: create an alpha canvas so draw(..., {transparent: true}) can output premultiplied alpha */
    constructor(canvas, ropts) {
      this.canvas = canvas;
      const attrs = { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true };
      if (ropts && ropts.transparent) { attrs.alpha = true; attrs.premultipliedAlpha = true; }
      const gl = canvas.getContext('webgl2', attrs);
      if (!gl) throw new Error('WebGL2 is not available in this browser.');
      this.gl = gl;
      const head = `#version 300 es\n${root.CS_DEBUG ? '#define DBG ' + root.CS_DEBUG + '\n' : ''}#define MAXC ${MAXC}\n#define MAXCH ${S.MAXCH}\n#define CHUNK ${S.CHUNK}\n#define TPP ${S.TEX_PER_PRIM}\n`;
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader compile error:\n' + gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, head + VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, head + FRAG));
      gl.bindAttribLocation(prog, 0, 'aPos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Program link error:\n' + gl.getProgramInfoLog(prog));
      this.prog = prog;
      gl.useProgram(prog);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      this.primW = S.MAXP * S.TEX_PER_PRIM;
      this.primData = new Float32Array(this.primW * MAXC * 4);
      this.chunkData = new Float32Array(S.MAXCH * MAXC * 4);
      const mkTex = (unit, w, h) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
        return t;
      };
      this.primTex = mkTex(0, this.primW, MAXC);
      this.chunkTex = mkTex(1, S.MAXCH, MAXC);
      const U = n => gl.getUniformLocation(prog, n);
      this.u = { res: U('uRes'), cam: U('uCamPos'), ta: U('uCamTa'), fov: U('uFov'), sun: U('uSun'), prim: U('uPrim'), chunk: U('uChunk'),
        bound: U('uBound'), nprim: U('uNPrim'), ncre: U('uNCre'), pal: U('uPal'), shift: U('uShift'),
        m0: U('uM0'), m1: U('uM1'), m2: U('uM2'), ref: U('uRef'), polish: U('uPolish'), rim: U('uRim'), band: U('uDetBand'),
        style: U('uStyle'), transparent: U('uTransparent'), fill: U('uFillDir'), outline: U('uOutline'), coneGuard: U('uConeGuard') };
      this.style = 1;          // v2 default: crisp
      gl.uniform1i(this.u.prim, 0);
      gl.uniform1i(this.u.chunk, 1);
      const sun = [0.55, 0.75, 0.38], l = Math.hypot(...sun);
      gl.uniform3f(this.u.sun, sun[0] / l, sun[1] / l, sun[2] / l);
      const fl = [-0.7, 0.35, 0.45], fll = Math.hypot(...fl);
      gl.uniform3f(this.u.fill, fl[0] / fll, fl[1] / fll, fl[2] / fll);
    }
    /** creatures: array of {buf: PrimBuf, P: phenotype}; cam: {pos, target, fov} */
    /** opts: {polish 0..2, style 0 classic | 1 crisp | 2 toon (default this.style), transparent, outline px} */
    draw(creatures, cam, width, height, opts) {
      const gl = this.gl, polish = (opts && opts.polish) | 0;
      const style = opts && typeof opts.style === 'number' ? opts.style | 0 : this.style;
      const transparent = !!(opts && opts.transparent);
      const n = Math.min(creatures.length, MAXC);
      const bounds = new Float32Array(MAXC * 4), np = new Int32Array(MAXC), pal = new Float32Array(MAXC * 8 * 3);
      const m0 = new Float32Array(MAXC * 32), m1 = new Float32Array(MAXC * 32), m2 = new Float32Array(MAXC * 32), ref = new Float32Array(MAXC * 3);
      let maxAmp = 0, rim = 0;
      // one-hot amplitude vectors -> (type = argmax, amplitude = top1 - top2): types never pop during a morph
      const top2 = v => { let a = 0, b = -1, c2 = 0; v.forEach((x, i) => { if (x > b) { c2 = b; b = x; a = i; } else if (x > c2) c2 = x; }); return [a, Math.max(0, b - Math.max(c2, 0))]; };
      for (let c = 0; c < n; c++) {
        const { buf, P } = creatures[c];
        this.primData.set(buf.data.subarray(0, buf.n * S.TEX_PER_PRIM * 4), c * this.primW * 4);
        this.chunkData.set(buf.chunks, c * S.MAXCH * 4);
        bounds.set(buf.bound, c * 4);
        np[c] = buf.n;
        [P.cBody, P.cLegs, P.cAccent, P.cEyes, P.cPupil, P.cTop, P.cBottom, P.cHair].forEach((col, m) => pal.set(col, (c * 8 + m) * 3));
        ref.set(buf.ref || [1, 0, 0], c * 3);
        rim = Math.max(rim, P.pRim || 0);
        if (P.pDet) for (let m = 0; m < 8; m++) {
          const o = (c * 8 + m) * 4, [dt, da] = top2(P.pDet[m]), [pt, pa] = top2(P.pPat[m]);
          m0.set(P.pM0[m], o);
          // v2: restrained surface detail (skin, wrinkles, muscle, hair, fur displacements toned down)
          const tame = style > 0 ? ({ 1: 0.6, 2: 0.8, 3: 0.75, 5: 0.7, 6: 0.45, 7: 0.8, 8: 0.7 }[dt] || 1) : 1;
          m1.set([dt, da * tame, P.pDetF[m], P.pGlow[m]], o);
          m2.set([pt, pa, P.pPatF[m], P.pBelly[m]], o);
          maxAmp = Math.max(maxAmp, m1[o + 1]);
        }
      }
      if (opts && typeof opts.rim === 'number') rim = opts.rim;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.primTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.primW, MAXC, gl.RGBA, gl.FLOAT, this.primData);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.chunkTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, S.MAXCH, MAXC, gl.RGBA, gl.FLOAT, this.chunkData);
      gl.viewport(0, 0, width, height);
      gl.uniform2f(this.u.res, width, height);
      gl.uniform3fv(this.u.cam, cam.pos);
      gl.uniform3fv(this.u.ta, cam.target);
      gl.uniform1f(this.u.fov, cam.fov || 2.0);
      gl.uniform1f(this.u.shift, cam.shift || 0);
      gl.uniform4fv(this.u.bound, bounds);
      gl.uniform1iv(this.u.nprim, np);
      gl.uniform1i(this.u.ncre, n);
      gl.uniform3fv(this.u.pal, pal);
      gl.uniform4fv(this.u.m0, m0); gl.uniform4fv(this.u.m1, m1); gl.uniform4fv(this.u.m2, m2);
      gl.uniform3fv(this.u.ref, ref);
      gl.uniform1i(this.u.polish, polish);
      gl.uniform1f(this.u.rim, rim);
      gl.uniform1f(this.u.band, 2.5 * maxAmp + 0.002);
      gl.uniform1i(this.u.style, style);
      gl.uniform1i(this.u.transparent, transparent ? 1 : 0);
      const guardOff = (opts && opts.coneGuard === 0) || (root.Sim && root.Sim.bugs && root.Sim.bugs.noConeGuard);
      gl.uniform1i(this.u.coneGuard, guardOff ? 0 : 1);
      gl.uniform1f(this.u.outline, opts && typeof opts.outline === 'number' ? opts.outline : (style === 2 ? 1.5 : 0));
      if (transparent) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  root.Renderer = Renderer;
  root.Renderer.MAXC = MAXC;
  root.Renderer.STYLES = { classic: 0, crisp: 1, toon: 2 };
  root.Renderer.VERSION = 2;
})(typeof window !== 'undefined' ? window : globalThis);
