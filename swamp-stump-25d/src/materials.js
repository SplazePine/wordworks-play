import * as THREE from 'three';
import { hash } from './math.js';

export const PAL = {
  skyTop: '#ffe3b8',
  skyHorizon: '#f0a070',
  skyGlow: '#ffefc2',
  fog: '#f3c8a4',
  waterDeep: '#123830',
  waterMid: '#1e5a4c',
  waterLit: '#3e8a72',
  waterSpec: '#ffe6b0',
  stump: '#6a3820',
  stumpMid: '#8a4e2c',
  stumpLit: '#b36a3a',
  stumpDark: '#3a1c10',
  fungi: '#ef6a28',
  fungiLit: '#ffb45a',
  moss: '#3d5c32',
  mossLit: '#6a8a45',
  spanish: '#8b9a68',
  reed: '#141c14',
  reedMid: '#2a3820',
  turtle: '#3a6230',
  turtleLit: '#6a8f40',
  shell: '#2a481e',
  shellPlate: '#1e3416',
  belly: '#d8c078',
  gator: '#234028',
  gatorLit: '#3d5a30',
  gatorBelly: '#6a6a38',
  eye: '#f2cc2a',
  egret: '#f3efe4',
  egretShade: '#c8c2b0',
  beak: '#f0b428',
  legs: '#1c1814',
  sun: '#fff6d0',
  light: '#ffe4b8',
  ambient: '#4a5a70',
  rim: '#ffe2a8',
  outline: '#140c08',
  lily: '#4a7a38',
  lilyEdge: '#2a4a22',
  mud: '#4a3020',
};

const LIGHT_DIR = new THREE.Vector3(-0.55, 0.72, 0.42).normalize();

export function lightDir() { return LIGHT_DIR.clone(); }

export function canvasTex(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function blobShadowTex() {
  return canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    r.addColorStop(0, 'rgba(12,8,16,0.62)');
    r.addColorStop(0.45, 'rgba(12,8,16,0.28)');
    r.addColorStop(1, 'rgba(12,8,16,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}

export function toonMaterial(color, opts = {}) {
  const u = {
    uLight: { value: LIGHT_DIR.clone() },
    uBase: { value: new THREE.Color(color) },
    uRim: { value: new THREE.Color(opts.rim || PAL.rim) },
    uRimAmt: { value: opts.rimAmt == null ? 0.85 : opts.rimAmt },
    uEmissive: { value: new THREE.Color(opts.emissive || '#000000') },
    uFogColor: { value: new THREE.Color(PAL.fog) },
    uFogNear: { value: 28 },
    uFogFar: { value: 130 },
    uOpacity: { value: opts.opacity == null ? 1 : opts.opacity },
  };
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: !!opts.transparent || (u.uOpacity.value < 1),
    depthWrite: opts.depthWrite != null ? opts.depthWrite : true,
    side: opts.side || THREE.FrontSide,
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uLight, uBase, uRim, uEmissive, uFogColor;
      uniform float uRimAmt, uFogNear, uFogFar, uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 n = normalize(vN);
        vec3 L = normalize((viewMatrix * vec4(uLight, 0.0)).xyz);
        float d = dot(n, L);
        float band = d > 0.62 ? 1.0 : (d > 0.28 ? 0.78 : (d > 0.02 ? 0.52 : 0.32));
        vec3 V = normalize(-vV);
        float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        vec3 col = uBase * band + uRim * smoothstep(0.32, 0.92, rim) * uRimAmt + uEmissive;
        float fogF = smoothstep(uFogNear, uFogFar, length(vV));
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, uOpacity);
      }`,
  });
}

export function outlineMaterial(width = 0.045, color = PAL.outline) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uWidth: { value: width },
      uColor: { value: new THREE.Color(color) },
      uFogColor: { value: new THREE.Color(PAL.fog) },
      uFogNear: { value: 28 },
      uFogFar: { value: 130 },
    },
    vertexShader: `
      uniform float uWidth;
      varying vec3 vV;
      void main(){
        vec3 p = position + normalize(normal) * uWidth;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vV = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor, uFogColor;
      uniform float uFogNear, uFogFar;
      varying vec3 vV;
      void main(){
        float fogF = smoothstep(uFogNear, uFogFar, length(vV));
        gl_FragColor = vec4(mix(uColor, uFogColor, fogF), 1.0);
      }`,
  });
}

const _outlineCache = new Map();
function outlineFor(width) {
  const k = String(width);
  if (!_outlineCache.has(k)) _outlineCache.set(k, outlineMaterial(width));
  return _outlineCache.get(k);
}

export function mesh(geo, color, opts = {}) {
  const m = new THREE.Mesh(geo, toonMaterial(color, opts));
  m.castShadow = false;
  m.receiveShadow = false;
  if (opts.outline !== false) {
    const o = new THREE.Mesh(geo, outlineFor(opts.outlineWidth || 0.05));
    o.userData.isOutline = true;
    m.add(o);
  }
  if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
  if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
  if (opts.scale) {
    if (typeof opts.scale === 'number') m.scale.setScalar(opts.scale);
    else m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
  }
  return m;
}

export function makeSwayUniform() {
  return { value: 0 };
}

/** Bend the top of a plane (uv.y), pin the base. */
export function applyWindSway(material, swayUniform, amount = 0.55, speed = 1.6) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = swayUniform;
    sh.uniforms.uAmt = { value: amount };
    sh.uniforms.uSpd = { value: speed };
    sh.vertexShader = 'uniform float uTime, uAmt, uSpd;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 transformed = position;
       float bend = pow(uv.y, 2.0);
       transformed.x += sin(uTime * uSpd + position.x * 0.35) * uAmt * bend;`
    );
  };
  return material;
}

export function waterMaterial(rippleSlots, timeUniform) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: timeUniform,
      uLight: { value: LIGHT_DIR.clone() },
      uDeep: { value: new THREE.Color(PAL.waterDeep) },
      uMid: { value: new THREE.Color(PAL.waterMid) },
      uLit: { value: new THREE.Color(PAL.waterLit) },
      uSpec: { value: new THREE.Color(PAL.waterSpec) },
      uFogColor: { value: new THREE.Color(PAL.fog) },
      uFogNear: { value: 28 },
      uFogFar: { value: 130 },
      uRippleA: { value: new THREE.Vector4(0, 0, -100, 0) }, // x, z, startTime, strength
      uRippleB: { value: new THREE.Vector4(0, 0, -100, 0) },
    },
    vertexShader: `
      uniform float uTime;
      uniform vec4 uRippleA, uRippleB;
      varying vec3 vW; varying vec3 vV; varying vec3 vN;
      float ripple(vec4 R, vec2 xz) {
        float dt = uTime - R.z;
        if (dt < 0.0 || dt > 6.0 || R.w < 0.001) return 0.0;
        float r = length(xz - R.xy);
        float trav = dt * 2.6;
        float ring = exp(-pow((r - trav) * 2.8, 2.0)) * R.w * exp(-dt * 0.55);
        return ring * 0.35;
      }
      void main(){
        vec3 p = position;
        float t = uTime;
        p.y += sin(p.x * 0.55 + t * 1.3962634016) * 0.06 + sin(p.x * 1.3 + p.z * 0.7 + t * 1.74532925199) * 0.035;
        p.y += ripple(uRippleA, p.xz) + ripple(uRippleB, p.xz);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vV = mv.xyz;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uLight, uDeep, uMid, uLit, uSpec, uFogColor;
      uniform float uFogNear, uFogFar;
      uniform vec4 uRippleA, uRippleB;
      varying vec3 vW; varying vec3 vV; varying vec3 vN;
      float rippleH(vec4 R, vec2 xz) {
        float dt = uTime - R.z;
        if (dt < 0.0 || dt > 6.0 || R.w < 0.001) return 0.0;
        float r = length(xz - R.xy);
        float trav = dt * 2.6;
        return exp(-pow((r - trav) * 2.8, 2.0)) * R.w * exp(-dt * 0.55);
      }
      void main(){
        vec2 xz = vW.xz;
        float t = uTime;
        // analytic normal from the same waves
        float e = 0.18;
        float hL = sin((xz.x - e) * 0.55 + t * 1.3962634016) * 0.06 + sin((xz.x - e) * 1.3 + xz.y * 0.7 + t * 1.74532925199) * 0.035;
        float hR = sin((xz.x + e) * 0.55 + t * 1.3962634016) * 0.06 + sin((xz.x + e) * 1.3 + xz.y * 0.7 + t * 1.74532925199) * 0.035;
        float hD = sin(xz.x * 0.55 + t * 1.3962634016) * 0.06 + sin(xz.x * 1.3 + (xz.y - e) * 0.7 + t * 1.74532925199) * 0.035;
        float hU = sin(xz.x * 0.55 + t * 1.3962634016) * 0.06 + sin(xz.x * 1.3 + (xz.y + e) * 0.7 + t * 1.74532925199) * 0.035;
        hL += rippleH(uRippleA, vec2(xz.x - e, xz.y)) + rippleH(uRippleB, vec2(xz.x - e, xz.y));
        hR += rippleH(uRippleA, vec2(xz.x + e, xz.y)) + rippleH(uRippleB, vec2(xz.x + e, xz.y));
        hD += rippleH(uRippleA, vec2(xz.x, xz.y - e)) + rippleH(uRippleB, vec2(xz.x, xz.y - e));
        hU += rippleH(uRippleA, vec2(xz.x, xz.y + e)) + rippleH(uRippleB, vec2(xz.x, xz.y + e));
        vec3 nW = normalize(vec3(hL - hR, 0.55, hD - hU));
        vec3 L = normalize(uLight);
        float diff = dot(nW, L);
        float band = diff > 0.45 ? 1.0 : (diff > 0.1 ? 0.72 : 0.45);
        vec3 base = mix(uDeep, mix(uMid, uLit, band), 0.7);
        // sun glitter
        vec3 V = normalize(cameraPosition - vW);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(nW, H), 0.0), 48.0);
        float fres = pow(1.0 - max(dot(nW, V), 0.0), 2.4);
        vec3 col = base + uSpec * spec * 1.15 + uSpec * fres * 0.22;
        // ring foam
        float foam = rippleH(uRippleA, xz) + rippleH(uRippleB, xz);
        col += vec3(0.85, 0.9, 0.8) * foam * 0.85;
        float fogF = smoothstep(uFogNear, uFogFar, length(vV));
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, 0.62);
      }`,
  });
}

export function postMaterial() {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uScene: { value: null },
      uRes: { value: new THREE.Vector2(960, 540) },
      uSun: { value: new THREE.Vector2(0.28, 0.78) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D uScene;
      uniform vec2 uRes, uSun;
      varying vec2 vUv;
      float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      void main(){
        vec3 col = texture2D(uScene, vUv).rgb;
        // cheap selective bloom: 9-tap on bright pixels
        vec2 px = 1.0 / uRes;
        vec3 bloom = vec3(0.0);
        float wsum = 0.0;
        for (int y = -2; y <= 2; y++) {
          for (int x = -2; x <= 2; x++) {
            float w = 1.0 - 0.18 * float(abs(x) + abs(y));
            vec3 s = texture2D(uScene, vUv + px * vec2(float(x)*2.2, float(y)*2.2)).rgb;
            float b = max(0.0, luma(s) - 0.72) * 2.4;
            bloom += s * b * w;
            wsum += w;
          }
        }
        col += bloom / wsum * 0.7;
        // subtle god rays toward the sun
        vec2 dir = uSun - vUv;
        vec3 rays = vec3(0.0);
        float decay = 1.0;
        vec2 uv = vUv;
        for (int i = 0; i < 10; i++) {
          uv += dir * 0.04;
          vec3 s = texture2D(uScene, uv).rgb;
          float b = max(0.0, luma(s) - 0.68);
          rays += s * b * decay;
          decay *= 0.82;
        }
        col += rays * 0.08;
        // gentle comic grade: a kiss of warmth, keep the painted sky
        float Y = luma(col);
        col *= vec3(1.05, 1.01, 0.97);
        col += vec3(0.02, 0.01, 0.0) * (1.0 - Y);
        col = (col - 0.5) * 1.06 + 0.52;
        col = mix(vec3(Y), col, 1.06);
        // vignette
        vec2 vc = vUv * 2.0 - 1.0;
        vc.x *= 1.12;
        float vig = smoothstep(1.7, 0.4, dot(vc, vc));
        col *= mix(0.58, 1.0, vig);
        gl_FragColor = vec4(clamp(col, 0.0, 1.15), 1.0);
      }`,
  });
}

/** Code-painted sky gradient for a far plane. */
export function skyTex() {
  return canvasTex(8, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, PAL.skyTop);
    grd.addColorStop(0.38, '#ffd08a');
    grd.addColorStop(0.62, '#f2b070');
    grd.addColorStop(1, '#e09078');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
}

export function farTreelineTex() {
  return canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // distant cypress silhouettes, mauve-brown
    for (let i = 0; i < 18; i++) {
      const x = 20 + i * 58 + hash(i + 3) * 24;
      const th = 90 + hash(i + 40) * 80;
      const top = h - th;
      g.fillStyle = i % 3 === 0 ? '#4a3040' : '#3a2834';
      // flared trunk
      g.beginPath();
      g.moveTo(x - 5, h);
      g.lineTo(x - 3, top + 28);
      g.lineTo(x + 3, top + 28);
      g.lineTo(x + 5, h);
      g.fill();
      // feathery crown (cypress teardrop, not a round oak)
      g.beginPath();
      g.moveTo(x, top - 8);
      g.quadraticCurveTo(x + 22 + hash(i) * 10, top + 30, x + 4, top + 70);
      g.lineTo(x - 4, top + 70);
      g.quadraticCurveTo(x - 22 - hash(i + 1) * 10, top + 30, x, top - 8);
      g.fill();
    }
  });
}

export function midCypressTex() {
  return canvasTex(1024, 320, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const x = 40 + i * 112 + hash(i + 90) * 30;
      const th = 160 + hash(i + 11) * 90;
      const top = h - th;
      // trunk
      g.fillStyle = '#2a1c16';
      g.beginPath();
      g.moveTo(x - 10, h);
      g.lineTo(x - 5, top + 40);
      g.lineTo(x + 5, top + 40);
      g.lineTo(x + 12, h);
      g.fill();
      // knees at the waterline
      g.fillStyle = '#2e221c';
      g.beginPath(); g.ellipse(x - 22, h - 8, 7, 22, -0.4, 0, 7); g.fill();
      g.beginPath(); g.ellipse(x + 20, h - 6, 6, 18, 0.35, 0, 7); g.fill();
      // crown
      g.fillStyle = '#1e301c';
      g.beginPath();
      g.moveTo(x, top);
      g.quadraticCurveTo(x + 38, top + 50, x + 8, top + 110);
      g.lineTo(x - 8, top + 110);
      g.quadraticCurveTo(x - 38, top + 50, x, top);
      g.fill();
      g.fillStyle = '#2a4228';
      g.beginPath();
      g.moveTo(x - 4, top + 8);
      g.quadraticCurveTo(x + 22, top + 40, x + 2, top + 80);
      g.lineTo(x - 10, top + 80);
      g.quadraticCurveTo(x - 20, top + 36, x - 4, top + 8);
      g.fill();
      // hanging moss streaks
      g.strokeStyle = 'rgba(120,140,90,0.55)';
      g.lineWidth = 2;
      for (let k = 0; k < 5; k++) {
        const mx = x - 16 + k * 8 + hash(i * 10 + k) * 4;
        g.beginPath();
        g.moveTo(mx, top + 50);
        g.quadraticCurveTo(mx + 6, top + 80, mx - 2, top + 70 + hash(k + i) * 40);
        g.stroke();
      }
    }
  });
}

export function closeTreesTex() {
  return canvasTex(1024, 320, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // left and right framing cypress, open center for the stump
    const trees = [
      { x: 90, th: 280, lean: -0.05 },
      { x: 180, th: 230, lean: 0.02 },
      { x: 850, th: 270, lean: 0.06 },
      { x: 940, th: 220, lean: -0.02 },
    ];
    for (let i = 0; i < trees.length; i++) {
      const T = trees[i], x = T.x, top = h - T.th;
      g.fillStyle = '#2a1c16';
      g.beginPath();
      g.moveTo(x - 14, h);
      g.lineTo(x - 6 + T.lean * 80, top + 40);
      g.lineTo(x + 6 + T.lean * 80, top + 40);
      g.lineTo(x + 16, h);
      g.fill();
      g.fillStyle = '#243422';
      g.beginPath();
      g.moveTo(x + T.lean * 80, top);
      g.quadraticCurveTo(x + 50, top + 60, x + 10, top + 130);
      g.lineTo(x - 10, top + 130);
      g.quadraticCurveTo(x - 50, top + 60, x + T.lean * 80, top);
      g.fill();
      g.fillStyle = '#304a2c';
      g.beginPath();
      g.ellipse(x + T.lean * 80 - 8, top + 50, 22, 40, -0.2, 0, 7);
      g.fill();
    }
  });
}

export function mossRibbonTex() {
  return canvasTex(64, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) {
      const x = 8 + i * 8 + hash(i + 4) * 4;
      const len = 140 + hash(i + 20) * 90;
      g.strokeStyle = `rgba(${90 + hash(i) * 40},${110 + hash(i + 1) * 30},${70},0.85)`;
      g.lineWidth = 2 + hash(i + 8) * 2;
      g.beginPath();
      g.moveTo(x, 8);
      g.bezierCurveTo(x + 8, len * 0.3, x - 10, len * 0.6, x + 2, len);
      g.stroke();
    }
  });
}

export function reedTex() {
  return canvasTex(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const side = i < 20;
      const x = side ? (i * 8 + hash(i) * 6) : (w - (i - 20) * 8 - hash(i) * 6);
      const ht = 80 + hash(i + 7) * 80;
      g.fillStyle = i % 4 === 0 ? '#1a2414' : '#10180e';
      g.beginPath();
      g.moveTo(x - 3, h);
      g.lineTo(x + hash(i + 2) * 10 - 3, h - ht);
      g.lineTo(x + 4, h);
      g.fill();
    }
  });
}

export function wingTex() {
  return canvasTex(128, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f3efe4';
    g.beginPath();
    g.moveTo(8, 32);
    g.quadraticCurveTo(40, 4, 120, 18);
    g.quadraticCurveTo(80, 36, 118, 48);
    g.quadraticCurveTo(40, 58, 8, 36);
    g.closePath();
    g.fill();
    g.strokeStyle = '#c8c2b0';
    g.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(20, 32);
      g.quadraticCurveTo(60, 16 + i * 6, 110, 16 + i * 6);
      g.stroke();
    }
    // black wingtip, comic pop
    g.fillStyle = '#1a1814';
    g.beginPath();
    g.moveTo(100, 16);
    g.quadraticCurveTo(122, 18, 120, 28);
    g.quadraticCurveTo(110, 22, 100, 16);
    g.fill();
  });
}

export function shellTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#2a481e';
    g.beginPath(); g.ellipse(64, 70, 58, 48, 0, 0, 7); g.fill();
    g.fillStyle = '#6a8f40';
    g.beginPath(); g.ellipse(50, 58, 28, 22, -0.3, 0, 7); g.fill();
    g.strokeStyle = '#1a2c12';
    g.lineWidth = 3;
    // scute plates
    g.beginPath(); g.ellipse(64, 62, 18, 16, 0, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(40, 72, 16, 14, 0.3, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(88, 72, 16, 14, -0.3, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(52, 90, 14, 12, 0.2, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(76, 90, 14, 12, -0.2, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(64, 42, 14, 10, 0, 0, 7); g.stroke();
  });
}

