import * as THREE from 'three';
import { mesh, PAL, canvasTex, shellTex, wingTex, blobShadowTex } from './materials.js';
import { STUMP, LOG } from './anim.js';

const SHADOW = blobShadowTex();

export function makeShadow(size) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size * 0.55),
    new THREE.MeshBasicMaterial({ map: SHADOW, transparent: true, depthWrite: false, fog: true })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 4;
  return m;
}

function eye(size = 0.08, color = PAL.eye) {
  const g = new THREE.Group();
  const w = mesh(new THREE.SphereGeometry(size, 8, 6), '#f4f0e4', { outline: false, rimAmt: 0.2 });
  const i = mesh(new THREE.SphereGeometry(size * 0.55, 8, 6), color, { outline: false, emissive: color, rimAmt: 0 });
  i.position.z = size * 0.55;
  const p = mesh(new THREE.SphereGeometry(size * 0.25, 6, 4), '#140c08', { outline: false, rimAmt: 0 });
  p.position.z = size * 0.95;
  g.add(w, i, p);
  return g;
}

export function makeStump() {
  const root = new THREE.Group();
  root.position.set(STUMP.x, 0, STUMP.z);

  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(1.55, 0.0),
    new THREE.Vector2(1.45, 0.18),
    new THREE.Vector2(1.15, 0.55),
    new THREE.Vector2(1.02, 1.3),
    new THREE.Vector2(0.92, 2.3),
    new THREE.Vector2(0.88, 3.3),
    new THREE.Vector2(0.98, 3.95),
    new THREE.Vector2(0.72, 4.25),
    new THREE.Vector2(0.22, 4.5),
    new THREE.Vector2(0.0, 4.52),
  ];
  const trunk = mesh(new THREE.LatheGeometry(pts, 20), PAL.stump, { outlineWidth: 0.06, rimAmt: 0.55 });
  trunk.rotation.y = 0.4;
  root.add(trunk);

  // flatter broken crown — a few chipped slabs, no hook
  root.add(mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.18, 10), PAL.stumpMid, { outlineWidth: 0.04, pos: [0, 4.42, 0] }));
  root.add(mesh(new THREE.BoxGeometry(0.35, 0.16, 0.22), PAL.stumpDark, { outlineWidth: 0.03, pos: [0.35, 4.55, 0.1], rot: [0.1, 0.4, -0.2] }));
  root.add(mesh(new THREE.BoxGeometry(0.28, 0.14, 0.18), PAL.stump, { outlineWidth: 0.025, pos: [-0.28, 4.52, -0.15], rot: [0.15, -0.3, 0.15] }));

  // flared roots / cypress knees
  const knees = [
    [1.7, 0.7, 0.6, 0.18, 1.15, -0.5],
    [1.4, -0.3, 1.5, 0.16, 1.0, 0.4],
    [-1.35, 0.5, 0.9, 0.17, 1.05, 0.3],
    [-0.9, -1.3, 0.5, 0.15, 0.85, -0.25],
    [0.4, 1.6, 0.7, 0.14, 0.95, 0.15],
    [2.15, 0.1, -0.2, 0.13, 0.7, -0.7],
  ];
  for (const [x, z, yOff, r, h, tilt] of knees) {
    const k = mesh(new THREE.CylinderGeometry(r * 0.45, r, h, 8), PAL.stumpDark, { outlineWidth: 0.04, pos: [x, h * 0.35, z], rot: [tilt, 0, tilt * 0.4] });
    root.add(k);
  }

  // the basking log, jutting left
  const log = mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 3.4, 10),
    PAL.stumpMid,
    { outlineWidth: 0.05, pos: [LOG.x - STUMP.x, LOG.y, LOG.z - STUMP.z], rot: [0, 0, Math.PI / 2 + 0.08] }
  );
  root.add(log);
  const logCap = mesh(new THREE.SphereGeometry(0.3, 8, 6), PAL.stumpDark, { outlineWidth: 0.04, pos: [LOG.x - STUMP.x - 1.7, LOG.y, LOG.z - STUMP.z] });
  root.add(logCap);

  // orange bracket fungi — comic pop of color
  for (let i = 0; i < 5; i++) {
    const f = mesh(
      new THREE.CylinderGeometry(0.38 + i * 0.05, 0.22, 0.08, 12),
      i % 2 ? PAL.fungiLit : PAL.fungi,
      { outlineWidth: 0.025, rimAmt: 0.4, pos: [0.85, 1.45 + i * 0.16, 0.7], rot: [0.9, 0.3, 0.2] }
    );
    root.add(f);
  }
  for (let i = 0; i < 3; i++) {
    const f = mesh(
      new THREE.CylinderGeometry(0.28, 0.16, 0.07, 10),
      PAL.fungi,
      { outlineWidth: 0.02, pos: [-0.65, 2.5 + i * 0.14, 0.75], rot: [1.0, -0.4, 0] }
    );
    root.add(f);
  }

  // moss clumps
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1 + 0.2;
    const cl = mesh(
      new THREE.SphereGeometry(0.32, 8, 6),
      i % 2 ? PAL.mossLit : PAL.moss,
      { outline: false, rimAmt: 0.3, pos: [Math.cos(a) * 0.9, 1.6 + (i % 3) * 0.7, Math.sin(a) * 0.9], scale: [1.1, 0.55, 0.9] }
    );
    root.add(cl);
  }

  root.add(makeShadow(5.4));
  return root;
}

export function makeTurtle() {
  const root = new THREE.Group();
  root.scale.setScalar(1.85);
  const body = new THREE.Group();
  root.add(body);

  const shell = mesh(new THREE.SphereGeometry(0.55, 16, 12), PAL.shell, { outlineWidth: 0.045, rimAmt: 0.5, scale: [1.05, 0.58, 0.85] });
  // plate texture as a decal plane on top
  const plate = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshBasicMaterial({ map: shellTex(), transparent: true, depthWrite: false })
  );
  plate.scale.set(1.05, 0.58, 0.85);
  plate.rotation.x = 0.05;
  body.add(shell, plate);

  const belly = mesh(new THREE.SphereGeometry(0.42, 12, 8), PAL.belly, { outline: false, rimAmt: 0.2, pos: [0, -0.12, 0], scale: [1.0, 0.35, 0.75] });
  body.add(belly);

  const neck = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.32, 8), PAL.turtle, { outlineWidth: 0.03, pos: [0.48, 0.02, 0.08], rot: [0, 0, -1.05] });
  const head = mesh(new THREE.SphereGeometry(0.18, 10, 8), PAL.turtleLit, { outlineWidth: 0.03, pos: [0.68, 0.12, 0.1] });
  const beak = mesh(new THREE.ConeGeometry(0.06, 0.12, 6), PAL.belly, { outline: false, pos: [0.84, 0.1, 0.1], rot: [0, 0, -1.2] });
  const e1 = eye(0.045); e1.position.set(0.76, 0.2, 0.22); e1.rotation.y = 0.5;
  const e2 = eye(0.045); e2.position.set(0.7, 0.2, 0.0); e2.rotation.y = -0.2;
  body.add(neck, head, beak, e1, e2);

  // legs
  const legs = [];
  const L = [[0.28, -0.22, 0.32], [0.28, -0.22, -0.22], [-0.22, -0.22, 0.32], [-0.22, -0.22, -0.22]];
  for (const p of L) {
    const lg = mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.28, 6), PAL.turtle, { outlineWidth: 0.025, pos: p, rot: [0.4, 0, 0.2] });
    const ft = mesh(new THREE.SphereGeometry(0.09, 6, 5), PAL.turtleLit, { outline: false, pos: [p[0] + 0.08, p[1] - 0.14, p[2]] });
    body.add(lg, ft);
    legs.push(lg);
  }
  const tail = mesh(new THREE.ConeGeometry(0.07, 0.28, 6), PAL.turtle, { outlineWidth: 0.02, pos: [-0.58, -0.02, 0], rot: [0, 0, 1.2] });
  body.add(tail);

  const shadow = makeShadow(1.6);
  root.userData = { body, shadow, legs };
  return root;
}

export function makeGator() {
  const root = new THREE.Group();
  root.scale.setScalar(1.45);
  const body = new THREE.Group();
  root.add(body);

  const torso = mesh(new THREE.SphereGeometry(0.55, 14, 10), PAL.gator, { outlineWidth: 0.06, rimAmt: 0.4, scale: [2.6, 0.55, 0.7] });
  torso.position.set(0, 0, 0);
  const belly = mesh(new THREE.SphereGeometry(0.42, 10, 8), PAL.gatorBelly, { outline: false, rimAmt: 0.15, pos: [0.1, -0.12, 0], scale: [2.4, 0.35, 0.5] });
  body.add(torso, belly);

  // snout
  const snout = mesh(new THREE.SphereGeometry(0.28, 10, 8), PAL.gatorLit, { outlineWidth: 0.045, pos: [1.55, 0.16, 0], scale: [2.1, 0.55, 0.7] });
  const jaw = mesh(new THREE.SphereGeometry(0.2, 8, 6), PAL.gatorBelly, { outline: false, pos: [1.55, -0.02, 0], scale: [2.0, 0.32, 0.55] });
  body.add(snout, jaw);
  // nostrils
  body.add(mesh(new THREE.SphereGeometry(0.055, 6, 4), PAL.gator, { outline: false, pos: [2.05, 0.32, 0.08] }));
  body.add(mesh(new THREE.SphereGeometry(0.055, 6, 4), PAL.gator, { outline: false, pos: [2.05, 0.32, -0.08] }));

  // eyes on bumps — the readable part
  const bumpL = mesh(new THREE.SphereGeometry(0.16, 8, 6), PAL.gatorLit, { outlineWidth: 0.025, pos: [0.95, 0.42, 0.24] });
  const bumpR = mesh(new THREE.SphereGeometry(0.16, 8, 6), PAL.gatorLit, { outlineWidth: 0.025, pos: [0.95, 0.42, -0.24] });
  const e1 = eye(0.09); e1.position.set(0.98, 0.55, 0.24); e1.rotation.set(-0.55, 0.9, 0);
  const e2 = eye(0.09); e2.position.set(0.98, 0.55, -0.24); e2.rotation.set(-0.55, 0.9, 0);
  body.add(bumpL, bumpR, e1, e2);

  // scutes along the back
  for (let i = 0; i < 6; i++) {
    const s = mesh(new THREE.ConeGeometry(0.08, 0.14, 4), PAL.gatorLit, { outline: false, pos: [-0.6 + i * 0.35, 0.28, 0], rot: [0, Math.PI / 4, 0] });
    body.add(s);
  }

  // one tapered tail (bead-segments read as a caterpillar)
  const tail = new THREE.Group();
  tail.position.set(-1.25, 0.02, 0);
  const tailMesh = mesh(new THREE.CylinderGeometry(0.05, 0.22, 2.4, 8), PAL.gator, { outlineWidth: 0.04, rot: [0, 0, Math.PI / 2], pos: [-1.1, 0, 0] });
  const tailTip = mesh(new THREE.ConeGeometry(0.07, 0.35, 6), PAL.gatorLit, { outlineWidth: 0.025, pos: [-2.4, 0, 0], rot: [0, 0, Math.PI / 2] });
  tail.add(tailMesh, tailTip);
  const segs = [tailMesh, tailTip];
  body.add(tail);

  const shadow = makeShadow(4.2);
  root.userData = { body, tail, segs, shadow };
  return root;
}

export function makeBird() {
  const root = new THREE.Group();
  root.scale.setScalar(1.7);
  const body = new THREE.Group();
  root.add(body);

  const torso = mesh(new THREE.SphereGeometry(0.28, 12, 10), PAL.egret, { outlineWidth: 0.04, rimAmt: 1.0, emissive: '#3a3828', scale: [0.85, 0.9, 1.15] });
  body.add(torso);
  // shade belly slightly
  body.add(mesh(new THREE.SphereGeometry(0.22, 10, 8), PAL.egretShade, { outline: false, rimAmt: 0.2, pos: [0, -0.08, 0.02], scale: [0.8, 0.6, 1.0] }));

  // S-neck
  const neck = new THREE.Group();
  neck.position.set(0.06, 0.16, 0.16);
  const n1 = mesh(new THREE.SphereGeometry(0.08, 8, 6), PAL.egret, { outlineWidth: 0.02, pos: [0, 0.10, 0.06] });
  const n2 = mesh(new THREE.SphereGeometry(0.07, 8, 6), PAL.egret, { outlineWidth: 0.02, pos: [0.02, 0.28, -0.02] });
  const n3 = mesh(new THREE.SphereGeometry(0.065, 8, 6), PAL.egret, { outlineWidth: 0.018, pos: [0.03, 0.48, 0.06] });
  const c1 = mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.2, 6), PAL.egret, { outline: false, pos: [0.01, 0.19, 0.02], rot: [0.4, 0, 0] });
  const c2 = mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.22, 6), PAL.egret, { outline: false, pos: [0.025, 0.38, 0.02], rot: [-0.45, 0, 0] });
  neck.add(n1, c1, n2, c2, n3);
  const head = new THREE.Group();
  head.position.set(0.08, 0.62, 0.16);
  head.add(mesh(new THREE.SphereGeometry(0.11, 10, 8), PAL.egret, { outlineWidth: 0.025 }));
  const beak = mesh(new THREE.ConeGeometry(0.035, 0.42, 6), PAL.beak, { outlineWidth: 0.015, rimAmt: 0.3, pos: [0, -0.02, 0.28], rot: [1.25, 0, 0] });
  head.add(beak);
  const e = eye(0.03); e.position.set(0.07, 0.04, 0.08); e.rotation.y = 0.6;
  const eR = eye(0.03); eR.position.set(-0.07, 0.04, 0.08); eR.rotation.y = -0.6;
  head.add(e, eR);
  // crest
  head.add(mesh(new THREE.ConeGeometry(0.03, 0.16, 5), PAL.egret, { outline: false, pos: [0, 0.14, -0.04], rot: [-0.6, 0, 0] }));
  neck.add(head);
  body.add(neck);

  // wings
  const wingMap = wingTex();
  function wing(sign) {
    const g = new THREE.Group();
    const w = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.8),
      new THREE.MeshBasicMaterial({ map: wingMap, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    w.position.set(sign * 0.35, 0.08, -0.05);
    // flip the right wing
    if (sign < 0) w.scale.x = -1;
    g.add(w);
    // a thin toon volume so the wing has an edge when seen from the side
    const vol = mesh(new THREE.SphereGeometry(0.2, 8, 6), PAL.egret, { outlineWidth: 0.02, rimAmt: 0.6, pos: [sign * 0.2, 0.04, 0], scale: [0.7, 0.2, 1.6] });
    g.add(vol);
    g.position.set(sign * 0.12, 0.05, 0);
    return g;
  }
  const wingL = wing(1);
  const wingR = wing(-1);
  body.add(wingL, wingR);

  // legs
  const legs = new THREE.Group();
  for (const sign of [-1, 1]) {
    const lg = new THREE.Group();
    lg.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.85, 5), PAL.legs, { outlineWidth: 0.012, pos: [0, -0.55, 0] }));
    lg.add(mesh(new THREE.BoxGeometry(0.12, 0.03, 0.16), PAL.beak, { outline: false, pos: [0, -0.98, 0.04] }));
    lg.position.set(sign * 0.09, 0, -0.05);
    legs.add(lg);
  }
  body.add(legs);

  const shadow = makeShadow(1.4);
  root.userData = { body, neck, head, wingL, wingR, legs, shadow };
  return root;
}

export function applyTurtle(obj, p) {
  obj.position.set(p.x, p.y, p.z);
  obj.rotation.set(p.pitch, p.yaw, p.roll);
  obj.userData.body.scale.set(1 / p.stretchY, p.stretchY, 1 / p.stretchY);
  const sh = obj.userData.shadow;
  const above = Math.max(0, p.y);
  sh.visible = p.y > -0.2;
  sh.position.set(p.x, 0.03, p.z);
  const sc = clampShadow(1.15 - above * 0.25);
  sh.scale.set(sc, sc, sc);
  // paddle legs a little when swimming
  if (p.inWater) {
    obj.userData.legs.forEach((lg, i) => {
      lg.rotation.x = 0.4 + Math.sin(p.x * 6 + i) * 0.5;
    });
  }
}

export function applyGator(obj, p) {
  obj.visible = true;
  obj.position.set(p.x, p.y, p.z);
  obj.rotation.set(0, p.yaw, 0);
  const tail = obj.userData.tail;
  tail.rotation.y = p.undulate + p.flick;
  obj.userData.segs.forEach((s, i) => {
    s.rotation.y = Math.sin(p.x * 1.4 + i) * 0.15 + p.flick * (i + 1) * 0.12;
  });
  const sh = obj.userData.shadow;
  sh.position.set(p.x, 0.03, p.z);
  const vis = Math.abs(p.x) < 15.5;
  obj.visible = vis;
  sh.visible = false; // in-water; a blob shadow looks like a hole
}

export function applyBird(obj, p, t) {
  obj.position.set(p.x, p.y, p.z);
  obj.rotation.set(p.pitch, p.yaw, 0);
  obj.userData.body.scale.set(p.stretchX, p.stretchY, p.stretchX);
  // wings: folded flat against body, or flapping
  const fold = p.wingFold;
  const flapAng = Math.sin(t * 21.9911485751) * 0.95 * p.flap;
  // fold=0: wings out to the sides, flapping up/down. fold=1: tucked down along the body.
  obj.userData.wingL.rotation.set(lerp(0.1, 0.15, fold), lerp(0.15, 0.05, fold), lerp(0.05, 1.25, fold) + flapAng);
  obj.userData.wingR.rotation.set(lerp(0.1, 0.15, fold), lerp(-0.15, -0.05, fold), lerp(-0.05, -1.25, fold) - flapAng);
  // neck S-curve / preen
  obj.userData.neck.rotation.set(p.neck * 0.8, p.headYaw, p.neck * 0.4);
  obj.userData.head.rotation.set(p.neck * 0.5, p.headYaw * 0.6, 0);
  // legs trail in flight, stand when landed
  obj.userData.legs.rotation.x = lerp(0.05, 1.35, p.legsHang); // trail behind in flight, not hang like a handle
  const sh = obj.userData.shadow;
  const onGround = p.state === 'landed' || p.y < 5.5;
  sh.visible = onGround && p.y < 7;
  sh.position.set(p.x, 0.03, p.z);
  const sc = clampShadow(0.4 + Math.max(0, 1.2 - p.y * 0.18));
  sh.scale.set(sc, sc, sc);
}

function lerp(a, b, t) { return a + (b - a) * t; }
function clampShadow(v) { return Math.max(0.15, Math.min(1.4, v)); }
