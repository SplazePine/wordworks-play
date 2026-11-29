/* Gallery app: species picker, morphing, herd, camera, genome editor, and a capture API (window.CS). */
(function () {
  'use strict';
  const G = window.Genome, S = window.Sim;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const manual = params.has('capture');          // capture mode: nothing advances unless CS.step() is called

  const canvas = $('c');
  let R;
  const transparentBg = params.get('bg') === 'transparent';        // v2: ?bg=transparent -> alpha canvas, no sky / floor
  try { R = new window.Renderer(canvas, { transparent: transparentBg }); }
  catch (e) { const el = $('err'); el.style.display = 'block'; el.textContent = String(e.message || e); console.error(e); return; }

  const species = window.SPECIES.map(g => G.normalizeForExport(g));
  const expanded = new Map();
  const pheno = i => { if (!expanded.has(i)) expanded.set(i, G.expand(species[i])); return expanded.get(i); };

  const state = {
    a: 0, b: -1, blend: 0, autoMorph: false, morphClock: 0,
    speed: 1, behavior: 'wander', herd: false, paused: false,
    scale: manual ? 1 : 0.75,
    trans: null,                     // {from: phenotype, t: 0..1} smooth switch when picking a new species
    cam: { yaw: 0.9, pitch: 0.36, dist: 3.4, zoom: 1, fit: true, auto: true, follow: true, target: [0, 0.3, 0], fixedTarget: null },
    time: 0,
    polish: { off: 0, low: 1, high: 2 }[params.get('polish')] ?? (manual ? 0 : 1),  // polish layer: 0 off, 1 low, 2 high
    style: { classic: 0, crisp: 1, toon: 2 }[params.get('style')] ?? 1               // v2 look: 0 classic (v1), 1 crisp (default), 2 toon / ink
  };
  S.polish = state.polish;

  const world = new S.World();
  const main = new S.Creature(pheno(0), { seed: 3.7, yaw: 0.6 });
  world.creatures.push(main);
  let current = pheno(0);
  let companions = [];

  function desired() {
    const A = pheno(state.a);
    return state.b >= 0 ? G.blend(A, pheno(state.b), state.blend) : A;
  }
  function updatePheno(dt) {
    let P = desired();
    if (state.trans) {
      state.trans.t = Math.min(1, state.trans.t + dt / 1.4);
      const e = state.trans.t * state.trans.t * (3 - 2 * state.trans.t);
      P = G.blend(state.trans.from, P, e);
      if (state.trans.t >= 1) state.trans = null;
    }
    current = P;
    main.P = P;
  }
  function setSpecies(i, opts) {
    opts = opts || {};
    if (i === state.a) return;
    if (!opts.instant) state.trans = { from: current, t: 0 };
    state.a = i;
    $('speciesA').value = String(i);
    showJSON(species[i]);
    if (state.herd) rebuildHerd();
  }
  function rebuildHerd() {
    companions = [];
    world.creatures = [main];
    if (!state.herd) return;
    const n = window.SPECIES.length;
    const picks = [(state.a + 2) % n, (state.a + 4) % n].map(k => k === state.a ? (k + 1) % n : k);
    const offs = [[1.9, -1.2, 2.2], [-1.9, 1.1, -0.8]];
    picks.forEach((k, j) => {
      const c = new S.Creature(pheno(k), { seed: 11 + j * 7, x: main.x + offs[j][0], z: main.z + offs[j][1], yaw: offs[j][2], behavior: state.behavior });
      companions.push(c);
      world.creatures.push(c);
    });
  }

  // ---------- UI ----------
  function fillSelects() {
    const A = $('speciesA'), B = $('speciesB');
    A.innerHTML = ''; B.innerHTML = '<option value="-1">— none —</option>';
    species.forEach((g, i) => {
      A.add(new Option(g.name, String(i)));
      B.add(new Option(g.name, String(i)));
    });
    A.value = String(state.a); B.value = String(state.b);
  }
  function addSpecies(g) {
    const n = G.normalizeForExport(g);
    let name = n.name, k = 2;
    while (species.some(s => s.name === name)) name = n.name + ' ' + (k++);
    n.name = name;
    species.push(n);
    fillSelects();
    return species.length - 1;
  }
  function showJSON(g) { $('json').value = JSON.stringify(G.roundDeep(g), null, 2); }
  function syncLabels() {
    $('blendVal').textContent = state.b >= 0 ? state.blend.toFixed(2) : '—';
    $('speedVal').textContent = state.speed.toFixed(2) + '×';
    $('blend').value = String(state.blend);
  }
  fillSelects();
  showJSON(species[0]);
  syncLabels();

  $('speciesA').addEventListener('change', e => setSpecies(+e.target.value));
  $('speciesB').addEventListener('change', e => {
    const v = +e.target.value;
    state.trans = { from: current, t: 0 };
    state.b = v;
    if (v >= 0 && state.blend === 0 && !state.autoMorph) state.blend = 0.5;
    syncLabels();
  });
  $('blend').addEventListener('input', e => { state.blend = +e.target.value; state.autoMorph = false; $('autoMorph').checked = false; syncLabels(); });
  $('autoMorph').addEventListener('change', e => {
    state.autoMorph = e.target.checked;
    if (state.autoMorph && state.b < 0) { state.b = (state.a + 1) % species.length; $('speciesB').value = String(state.b); }
    state.morphClock = 0;
  });
  $('speed').addEventListener('input', e => { state.speed = +e.target.value; syncLabels(); });
  $('behavior').addEventListener('change', e => { state.behavior = e.target.value; world.creatures.forEach(c => { c.behavior = state.behavior; }); });
  $('herd').addEventListener('change', e => { state.herd = e.target.checked; rebuildHerd(); });
  $('autoOrbit').addEventListener('change', e => { state.cam.auto = e.target.checked; });
  $('scale').addEventListener('change', e => { state.scale = +e.target.value; });
  const setStyle = st => { if (typeof st === 'string') st = { classic: 0, crisp: 1, toon: 2 }[st] ?? 1; state.style = Math.max(0, Math.min(2, st | 0)); const el = $('style'); if (el) el.value = String(state.style); };
  if ($('style')) { $('style').value = String(state.style); $('style').addEventListener('change', e => setStyle(+e.target.value)); }
  const setPolish = lv => { state.polish = S.polish = Math.max(0, Math.min(2, lv | 0)); const el = $('polish'); if (el) el.value = String(state.polish); };
  if ($('polish')) { $('polish').value = String(state.polish); $('polish').addEventListener('change', e => setPolish(+e.target.value)); }
  $('random').addEventListener('click', () => { const i = addSpecies(G.random()); setSpecies(i); });
  $('pause').addEventListener('click', () => { state.paused = !state.paused; $('pause').textContent = state.paused ? 'Play' : 'Pause'; });
  $('apply').addEventListener('click', () => {
    try {
      const g = JSON.parse($('json').value);
      const i = addSpecies(g);
      setSpecies(i);
      $('jsonMsg').textContent = 'Applied “' + species[i].name + '”.';
    } catch (err) { $('jsonMsg').textContent = 'JSON error: ' + err.message; }
  });
  $('copy').addEventListener('click', () => {
    const ta = $('json'); ta.select();
    try { navigator.clipboard.writeText(ta.value); } catch (e) { document.execCommand('copy'); }
    $('jsonMsg').textContent = 'Copied.';
  });
  $('file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { $('json').value = rd.result; $('apply').click(); };
    rd.readAsText(f);
  });
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.code === 'Space') { e.preventDefault(); $('pause').click(); }
    if (e.key === 'r' || e.key === 'R') $('random').click();
    if (e.key === 'p' || e.key === 'P') setPolish((state.polish + 1) % 3);
    if (e.key === 's' || e.key === 'S') setStyle((state.style + 1) % 3);
    const k = parseInt(e.key, 10);
    if (k >= 1 && k <= species.length) setSpecies(k - 1);
  });

  // camera orbit
  let drag = null;
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    state.cam.yaw -= (e.clientX - drag.x) * 0.006;
    state.cam.pitch = Math.max(0.05, Math.min(1.3, state.cam.pitch + (e.clientY - drag.y) * 0.005));
    drag = { x: e.clientX, y: e.clientY };
  });
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const c = state.cam, k = Math.exp(e.deltaY * 0.001);
    if (c.fit) c.zoom = Math.max(0.3, Math.min(4, c.zoom * k)); else c.dist = Math.max(0.6, Math.min(12, c.dist * k));
  }, { passive: false });

  // ---------- simulation + render ----------
  function simStep(dt) {
    state.time += dt;
    if (state.autoMorph && state.b >= 0) {
      state.morphClock += dt;
      state.blend = 0.5 - 0.5 * Math.cos(state.morphClock * Math.PI * 2 / 9);
      syncLabels();
    }
    updatePheno(dt);
    world.speedMul = state.speed;
    world.step(dt);
    if (state.cam.auto) state.cam.yaw += dt * 0.12;
    const tc = state.cam.fixedTarget || main.center();
    const k = state.cam.follow ? Math.min(1, dt * 2.5) : 0;
    for (let i = 0; i < 3; i++) state.cam.target[i] += (tc[i] - state.cam.target[i]) * (state.cam.fixedTarget ? 1 : k);
  }
  function camera() {
    const c = state.cam, t = c.target;
    const dist = c.fit ? c.zoom * (1.0 + 2.7 * current.viewSize) : c.dist;   // frame small and large creatures alike
    return {
      pos: [t[0] + Math.cos(c.pitch) * Math.sin(c.yaw) * dist, t[1] + Math.sin(c.pitch) * dist, t[2] + Math.cos(c.pitch) * Math.cos(c.yaw) * dist],
      target: t, fov: 2.0,
      // keep the creature centred in the area not covered by the side panel
      shift: panelShift()
    };
  }
  function panelShift() {
    const p = $('panel');
    if (!p || p.classList.contains('hidden') || getComputedStyle(p).display === 'none' || window.innerWidth < 700) return 0;
    const free = window.innerWidth - p.offsetWidth - 24;
    return (window.innerWidth / 2 - free / 2) * 2 / window.innerHeight;
  }
  function render() {
    const w = Math.max(1, Math.round(canvas.clientWidth * state.scale));
    const h = Math.max(1, Math.round(canvas.clientHeight * state.scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    S.polish = state.polish;
    const list = world.creatures.map(c => ({ buf: c.emit(), P: c.P }));
    R.draw(list, camera(), w, h, { polish: state.polish, style: state.style, transparent: transparentBg });
    const prims = list.map(l => l.buf.n).join(' + ');
    return { prims, w, h };
  }

  let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!state.paused) {
      const n = Math.max(1, Math.ceil(dt / (1 / 60)));
      for (let i = 0; i < n; i++) simStep(dt / n);
    } else updatePheno(0);
    const info = render();
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    $('stats').textContent = `${fps.toFixed(0)} fps · ${info.w}×${info.h} · prims ${info.prims} · ${current.name}`;
    requestAnimationFrame(frame);
  }

  // ---------- capture / automation API ----------
  window.CS = {
    ready: true,
    species: () => species.map(s => s.name),
    setSpecies: (i, instant) => { setSpecies(i, { instant: instant !== false }); if (instant !== false) state.trans = null; updatePheno(0); },
    setMorph: (b, blend) => { state.b = b; state.blend = blend; state.trans = null; syncLabels(); updatePheno(0); },
    setAutoMorph: on => { state.autoMorph = !!on; state.morphClock = 0; },
    setSpeed: s => { state.speed = s; syncLabels(); },
    setHerd: on => { state.herd = !!on; $('herd').checked = !!on; rebuildHerd(); },
    setBehavior: b => { state.behavior = b; world.creatures.forEach(c => { c.behavior = b; }); },
    hidePanel: on => { $('panel').classList.toggle('hidden', !!on); },
    setCamera: o => { if ('dist' in o) state.cam.fit = false; Object.assign(state.cam, o); if (o.target) state.cam.target = o.target.slice(); },
    snapCamera: () => { state.cam.target = (state.cam.fixedTarget || main.center()).slice(); },
    teleport: (x, z, yaw) => { main.teleport(x, z, yaw); main.P = current; },
    random: seed => { let s = (Math.imul(seed || 1, 2654435761) >>> 0) % 2147483646 + 1; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647; rng(); rng(); rng(); return setSpecies(addSpecies(G.random(rng)), { instant: true }); },
    step: (seconds) => { const n = Math.round(seconds * 60); for (let i = 0; i < n; i++) simStep(1 / 60); },
    render: () => render(),
    creature: () => main,
    setPolish: lv => setPolish(lv),
    setStyle: st => setStyle(st),          // v2: 0|'classic', 1|'crisp', 2|'toon'
    setExpression: o => { S.exprOverride = o ? Object.assign({}, o) : null; },
    main: () => ({ head: main.headPos || null, x: main.x, z: main.z, yaw: main.yaw, dist: main.dist, name: current.name, humanoid: current.hum > 0.5, hH: current.hH }),
    state
  };

  if (!manual) requestAnimationFrame(frame);
  else { updatePheno(0); render(); }
})();
