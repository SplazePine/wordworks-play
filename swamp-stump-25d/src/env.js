import * as THREE from 'three';
import {
  PAL, canvasTex, skyTex, farTreelineTex, midCypressTex, closeTreesTex,
  mossRibbonTex, reedTex, waterMaterial, applyWindSway, mesh, makeSwayUniform,
  lightDir, blobShadowTex,
} from './materials.js';
import { hash } from './math.js';
import { W, H } from './math.js';

export function makeEnvironment(scene) {
  const timeU = { value: 0 };
  const swayU = makeSwayUniform();
  const env = { timeU, swayU, waterMat: null, sunMesh: null, fireflies: null, ripples: { a: null, b: null } };

  const SKY = new THREE.Color(PAL.fog);
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, 40, 170);

  // --- lights: one shared warm sun + cool ambient ---
  const sun = new THREE.DirectionalLight(PAL.light, 2.35);
  sun.position.copy(lightDir()).multiplyScalar(40);
  scene.add(sun);
  scene.add(new THREE.AmbientLight(PAL.ambient, 1.05));
  scene.add(new THREE.HemisphereLight('#ffd8a8', '#1a3030', 0.35));

  // --- sky dome / far gradient plane ---
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 90),
    new THREE.MeshBasicMaterial({ map: skyTex(), fog: false, depthWrite: false })
  );
  sky.position.set(0, 22, -95);
  sky.renderOrder = -2;
  scene.add(sky);

  // sun disc + soft halo (bloom source)
  const sunG = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 24),
    new THREE.MeshBasicMaterial({ color: PAL.sun, fog: false, depthWrite: false, transparent: true })
  );
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(9.5, 24),
    new THREE.MeshBasicMaterial({
      color: '#ffd090',
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.35,
    })
  );
  sunG.add(halo, disc);
  sunG.position.set(-18, 16, -80);
  scene.add(sunG);
  env.sunMesh = sunG;

  // --- parallax layers (far -> near) ---
  function addLayer(tex, z, width, height, y, opts = {}) {
    const geo = new THREE.PlaneGeometry(width, height, 1, 8);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      depthTest: !opts.overlay,
      fog: opts.fog !== false,
    });
    if (opts.sway) applyWindSway(mat, swayU, opts.amount || 0.7, opts.speed || 1.5);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, y, z);
    m.renderOrder = opts.order || 0;
    scene.add(m);
    return m;
  }
  addLayer(farTreelineTex(), -58, 170, 42, 11, { order: 0 });
  addLayer(midCypressTex(), -30, 110, 40, 9.0, { order: 1, sway: true, amount: 0.45, speed: 1.0471975512 });
  addLayer(closeTreesTex(), -12, 58, 22, 7.0, { order: 2, sway: true, amount: 0.55, speed: 1.3962634016 });

  // mid-ground 3D cypress pair for real parallax against the planes
  for (const side of [-1, 1]) {
    const cy = makeCypress(side * 9.6, -7.2 - side * 0.6, 1.25 + hash(side + 3) * 0.15);
    scene.add(cy);
  }

  // --- water ---
  const waterGeo = new THREE.PlaneGeometry(90, 70, 64, 48);
  waterGeo.rotateX(-Math.PI / 2);
  env.waterMat = waterMaterial(null, timeU);
  const water = new THREE.Mesh(waterGeo, env.waterMat);
  water.position.y = 0;
  water.renderOrder = 3;
  scene.add(water);

  // a slightly darker "mud bank" strip in the far mid, just under the treeline
  const bank = mesh(
    new THREE.PlaneGeometry(80, 14),
    PAL.mud,
    { outline: false, rimAmt: 0.15 }
  );
  bank.rotation.x = -Math.PI / 2;
  bank.position.set(0, -0.04, -18);
  scene.add(bank);

  // lily pads
  for (let i = 0; i < 7; i++) {
    const x = -6 + hash(i + 2) * 12 + (i % 2 ? 1.5 : -2);
    const z = 2.4 + hash(i + 9) * 3.5 - 1.2;
    const pad = mesh(
      new THREE.CircleGeometry(0.45 + hash(i) * 0.25, 12),
      i % 2 ? PAL.lily : '#3a6a30',
      { outlineWidth: 0.025, rimAmt: 0.3, pos: [x, 0.08, z], rot: [-Math.PI / 2, 0, hash(i) * 6] }
    );
    // notch
    pad.renderOrder = 6;
    scene.add(pad);
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.7),
      new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(x, 0.06, z);
    sh.renderOrder = 5;
    scene.add(sh);
  }

  // hanging Spanish moss ribbons (wind sway)
  const mossTex = mossRibbonTex();
  const mossSpots = [
    [-7.6, 6.8, -6.2], [-8.2, 5.5, -5.6],
    [8.0, 7.2, -6.0], [7.4, 5.8, -5.4],
    [1.9, 4.8, 0.7], [1.1, 4.4, -0.7], [0.6, 3.6, 0.9],
    [-2.4, 2.2, -5.5], [3.5, 5.5, -8.0],
  ];
  for (let i = 0; i < mossSpots.length; i++) {
    const [x, y, z] = mossSpots[i];
    const geo = new THREE.PlaneGeometry(0.55 + hash(i) * 0.3, 2.2 + hash(i + 4) * 1.4, 1, 8);
    const mat = new THREE.MeshBasicMaterial({ map: mossTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
    applyWindSway(mat, swayU, 0.85 + hash(i) * 0.4, 1.745329252);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = hash(i + 12) * 1.2 - 0.4;
    m.renderOrder = 5;
    scene.add(m);
  }

  // dark foreground reeds (frames the shot, no fog)
  const reeds = addLayer(reedTex(), 10.5, 46, 6.2, -1.55, { order: 8, fog: false, overlay: true, sway: true, amount: 0.9, speed: 1.745329252 });
  env.reeds = reeds;

  // a few 3D reed blades even closer, left and right corners
  for (let i = 0; i < 14; i++) {
    const side = i < 7 ? -1 : 1;
    const x = side * (9.5 + hash(i) * 3.2);
    const z = 7.5 + hash(i + 3) * 2.5;
    const h = 2.2 + hash(i + 6) * 2.0;
    const blade = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, h, 1, 6),
      applyWindSway(
        new THREE.MeshBasicMaterial({ color: i % 3 ? '#12180e' : '#1c2414', side: THREE.DoubleSide, fog: false, depthWrite: false }),
        swayU, 0.6, 2.09439510239
      )
    );
    blade.position.set(x, h * 0.35 - 0.6, z);
    blade.rotation.y = hash(i + 20) * 2;
    blade.renderOrder = 9;
    scene.add(blade);
  }

  // fireflies (emissive, loopable bob)
  const N = 18;
  const pos = new Float32Array(N * 3);
  const base = [];
  for (let i = 0; i < N; i++) {
    const x = -8 + hash(i + 30) * 16;
    const y = 0.6 + hash(i + 50) * 3.4;
    const z = -4 + hash(i + 70) * 8;
    const periods = [3, 6, 9, 6, 3];
    const period = periods[i % periods.length];
    base.push({ x, y, z, ph: hash(i + 90) * Math.PI * 2, sp: (Math.PI * 2) / period });
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      color: '#fff3a0',
      size: 0.18,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  pts.renderOrder = 7;
  scene.add(pts);
  env.fireflies = { pts, base, pos };

  return env;
}

function makeCypress(x, z, scale) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  const trunk = mesh(
    new THREE.CylinderGeometry(0.28, 0.7, 7.5, 8),
    PAL.stumpDark,
    { outlineWidth: 0.07, rimAmt: 0.3, pos: [0, 3.7, 0] }
  );
  g.add(trunk);
  // tall teardrop cypress canopy (not a round oak)
  for (let i = 0; i < 4; i++) {
    const s = 1.55 - i * 0.28;
    const c = mesh(
      new THREE.SphereGeometry(1, 10, 8),
      i === 3 ? PAL.mossLit : PAL.moss,
      { outlineWidth: 0.07, rimAmt: 0.3, pos: [0.05, 5.6 + i * 1.05, 0], scale: [s * 0.85, s * 1.7, s * 0.75] }
    );
    g.add(c);
  }
  g.add(mesh(new THREE.ConeGeometry(0.45, 1.4, 8), PAL.mossLit, { outlineWidth: 0.05, pos: [0.05, 10.3, 0] }));
  // knees
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    g.add(mesh(
      new THREE.CylinderGeometry(0.08, 0.16, 1.3, 6),
      PAL.stumpDark,
      { outlineWidth: 0.04, pos: [Math.cos(a) * 1.1, 0.5, Math.sin(a) * 1.1], rot: [0.4, 0, 0.3] }
    ));
  }
  return g;
}

export function updateEnvironment(env, t, camera, sunNdc) {
  env.timeU.value = t;
  env.swayU.value = t;
  if (env.fireflies) {
    const { pos, base } = env.fireflies;
    for (let i = 0; i < base.length; i++) {
      const b = base[i];
      // period 6s (divides 18) so the loop is seamless
      const w = t * b.sp + b.ph;
      pos[i * 3] = b.x + Math.sin(w) * 0.35;
      pos[i * 3 + 1] = b.y + Math.sin(w * 1.3) * 0.45;
      pos[i * 3 + 2] = b.z + Math.cos(w * 0.8) * 0.3;
    }
    env.fireflies.pts.geometry.attributes.position.needsUpdate = true;
    // pulse opacity via size — keep material stable; skip
  }
}

export function setRipple(env, slot, x, z, startTime, strength) {
  const v = slot === 'a' ? env.waterMat.uniforms.uRippleA.value : env.waterMat.uniforms.uRippleB.value;
  v.set(x, z, startTime, strength);
}

export function projectSun(camera, sunMesh, out) {
  const v = sunMesh.position.clone().project(camera);
  out.set((v.x + 1) * 0.5, (v.y + 1) * 0.5);
}
