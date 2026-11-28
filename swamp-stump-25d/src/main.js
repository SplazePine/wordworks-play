import * as THREE from 'three';
import { W, H, FPS, LOOP, wrap } from './math.js';
import { PAL, postMaterial } from './materials.js';
import { makeEnvironment, updateEnvironment, setRipple, projectSun } from './env.js';
import { makeStump, makeTurtle, makeGator, makeBird, applyTurtle, applyGator, applyBird } from './characters.js';
import { turtleAt, gatorAt, birdAt, marksCrossed, STUMP } from './anim.js';

const VERSION = 'swamp-stump-25d-v1';

const qs = new URLSearchParams(location.search);
const FROZEN = qs.has('t') ? parseFloat(qs.get('t')) : null;

// --- renderer (hidden WebGL) + visible 2D present canvas (kit-friendly) ---
const view = document.getElementById('view');
const ctx2d = view.getContext('2d', { alpha: false });

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, alpha: false });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.autoClear = true;
// Keep the WebGL canvas out of the kit's default "canvas" query by not inserting it.
renderer.domElement.width = W;
renderer.domElement.height = H;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(18, W / H, 0.5, 220);

const env = makeEnvironment(scene);
const stump = makeStump();
scene.add(stump);

// cheap flipped reflections of the stump (static)
const stumpMirror = stump.clone();
stumpMirror.scale.y = -1;
stumpMirror.traverse((o) => {
  if (o.userData && o.userData.isOutline) { o.visible = false; return; }
  if (o.isMesh && o.material) {
    const m = o.material.clone();
    if (m.color) m.color.multiplyScalar(0.35);
    if (m.uniforms && m.uniforms.uBase) m.uniforms.uBase.value.multiplyScalar(0.35);
    if (m.uniforms && m.uniforms.uRimAmt) m.uniforms.uRimAmt.value = 0;
    m.transparent = true;
    m.opacity = 0.35;
    m.depthWrite = false;
    if (m.uniforms && m.uniforms.uOpacity) m.uniforms.uOpacity.value = 0.35;
    o.material = m;
  }
});
stumpMirror.position.y = 0;
// the stump group sits at y=0; flipping scale.y mirrors through its local origin at the waterline — good.
scene.add(stumpMirror);

const turtle = makeTurtle();
const gator = makeGator();
const bird = makeBird();
scene.add(turtle, gator, bird);
scene.add(turtle.userData.shadow, gator.userData.shadow, bird.userData.shadow);

// reflections of moving critters
function makeMirror(src) {
  const c = src.clone();
  c.traverse((o) => {
    if (o.userData && o.userData.isOutline) { o.visible = false; return; }
    if (o.isMesh && o.material) {
      const m = o.material.clone();
      if (m.color) m.color.multiplyScalar(0.4);
      if (m.uniforms && m.uniforms.uBase) m.uniforms.uBase.value.multiplyScalar(0.4);
      if (m.uniforms && m.uniforms.uRimAmt) m.uniforms.uRimAmt.value = 0;
      m.transparent = true;
      m.depthWrite = false;
      if (m.uniforms && m.uniforms.uOpacity) m.uniforms.uOpacity.value = 0.4;
      else m.opacity = 0.4;
      o.material = m;
    }
  });
  scene.add(c);
  return c;
}
const turtleM = makeMirror(turtle);
const birdM = makeMirror(bird);
// hide the mirror's own contact shadow
function hideShadows(g) {
  g.traverse((o) => {
    if (o.isMesh && o.material && o.material.map && o.rotation && Math.abs(o.rotation.x + Math.PI / 2) < 0.01) o.visible = false;
  });
}
hideShadows(stumpMirror);
hideShadows(turtleM);
hideShadows(birdM);

// --- post: render scene to a target, grade/bloom/vignette to the default buffer ---
const rt = new THREE.WebGLRenderTarget(W, H, {
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  type: THREE.UnsignedByteType,
  colorSpace: THREE.SRGBColorSpace,
});
const postMat = postMaterial();
postMat.uniforms.uScene.value = rt.texture;
postMat.uniforms.uRes.value.set(W, H);
const postScene = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
postScene.add(postQuad);
const sunUv = new THREE.Vector2(0.28, 0.78);

// --- hook / clock state ---
const state = {
  frame: 0,
  paused: false,
  frozen: Number.isFinite(FROZEN),
  events: [],
  turtle: turtleAt(0),
  gator: gatorAt(0),
  bird: birdAt(0),
  rippleA: -100,
  rippleB: -100,
};

function tOf() { return state.frame / FPS; }

function poseReflections() {
  // reflect through the water plane y=0: copy transform, flip Y
  function follow(src, dst, hideUnder) {
    dst.position.set(src.position.x, -src.position.y, src.position.z);
    dst.rotation.set(-src.rotation.x, src.rotation.y, -src.rotation.z);
    dst.scale.set(src.scale.x, src.scale.y, src.scale.z);
    dst.visible = src.visible && (!hideUnder || src.position.y > 0.05);
  }
  follow(turtle, turtleM, true);
  follow(bird, birdM, true);
}

function applyWorld(t) {
  updateEnvironment(env, t, camera, sunUv);
  const tu = turtleAt(t);
  const ga = gatorAt(t);
  const bi = birdAt(t);
  state.turtle = tu;
  state.gator = ga;
  state.bird = bi;
  applyTurtle(turtle, tu);
  applyGator(gator, ga);
  applyBird(bird, bi, t);

  // ripples: dive at 5.0, gator flick at 8.4
  if (state.rippleA < 0 && t >= 5.0) {
    state.rippleA = 5.0;
    setRipple(env, 'a', tu.x, tu.z, 5.0, 1.15);
  }
  if (state.rippleB < 0 && t >= 8.4) {
    state.rippleB = 8.4;
    setRipple(env, 'b', ga.x, ga.z, 8.4, 0.7);
  }
  // keep uniforms in sync if we jumped in time (e.g. ?t=)
  if (t >= 5.0 && t < 5.0 + 6) setRipple(env, 'a', turtleAt(5.05).x, turtleAt(5.05).z, 5.0, 1.15);
  else if (t < 5.0) setRipple(env, 'a', 0, 0, -100, 0);
  if (t >= 8.4 && t < 8.4 + 6) setRipple(env, 'b', gatorAt(8.4).x, gatorAt(8.4).z, 8.4, 0.7);
  else if (t < 8.4) setRipple(env, 'b', 0, 0, -100, 0);

  // looping camera drift (returns to start at t=LOOP)
  const u = (t / LOOP) * Math.PI * 2;
  camera.position.set(1.0 + Math.sin(u) * 0.9, 3.35 + Math.cos(u) * 0.18, 34.0);
  camera.lookAt(0.4 + Math.sin(u) * 0.15, 2.05, 0);
  poseReflections();
}

function render() {
  const t = wrap(tOf());
  applyWorld(t);
  projectSun(camera, env.sunMesh, postMat.uniforms.uSun.value);
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
  ctx2d.drawImage(renderer.domElement, 0, 0);
}

function fireMarks(prevT, nextT) {
  const names = marksCrossed(prevT, nextT);
  for (const name of names) {
    state.events.push({ frame: state.frame, name });
    if (window.__game && typeof window.__game.mark === 'function') window.__game.mark(name);
  }
}

function advanceOne() {
  const prevT = tOf();
  state.frame += 1;
  const nextT = tOf();
  fireMarks(prevT, nextT);
  // if we wrapped, reset ripple flags so the next loop can fire them again
  if (wrap(nextT) < wrap(prevT)) {
    state.rippleA = -100;
    state.rippleB = -100;
  }
}

function getState() {
  const tu = state.turtle;
  const ga = state.gator;
  const bi = state.bird;
  return {
    frame: state.frame,
    turtle: { x: tu.x, y: tu.y, inWater: !!tu.inWater },
    gator: { x: ga.x },
    bird: { x: bi.x, y: bi.y, state: bi.state },
  };
}

function seed(n) {
  // art is a pure function of time; n is accepted for the contract
  state.frame = 0;
  state.events.length = 0;
  state.rippleA = -100;
  state.rippleB = -100;
  applyWorld(0);
  render();
}

const api = {
  version: VERSION,
  ready: false,
  seed,
  pause() { state.paused = true; },
  resume() { if (!state.frozen) { state.paused = false; last = performance.now(); acc = 0; } },
  step(frames) {
    const n = frames | 0;
    for (let i = 0; i < n; i++) advanceOne();
    applyWorld(wrap(tOf()));
    render();
  },
  input(_a) { /* vignette: no input */ },
  getState,
  mark(_name) { /* runner wraps this; no-op in live play */ },
  events() { const e = state.events.slice(); state.events.length = 0; return e; },
};

window.__game = api;

// live clock (unused when ?t= freezes time, and unused after pause())
let last = 0, acc = 0;
function loop(now) {
  if (!state.paused && !state.frozen) {
    if (!last) last = now;
    acc += Math.min(100, now - last);
    while (acc >= 1000 / FPS) {
      advanceOne();
      acc -= 1000 / FPS;
    }
    last = now;
    render();
  }
  requestAnimationFrame(loop);
}

function boot() {
  if (state.frozen) {
    state.paused = true;
    state.frame = Math.max(0, Math.round(FROZEN * FPS));
    applyWorld(wrap(tOf()));
    render();
  } else {
    seed(1);
  }
  api.ready = true;
  requestAnimationFrame(loop);
}

if (document.readyState === 'complete') boot();
else window.addEventListener('load', boot);
