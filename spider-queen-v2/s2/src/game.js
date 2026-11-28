// Pure fixed-step simulation. No DOM, no Date.now, no Math.random.
// Time only moves when stepOnce() is called with a dt (always 1/60 from the hook).
(function (SQ) {
// Pure fixed-step simulation. No DOM, no Date.now, no Math.random.
// Time only moves when stepOnce() is called with a dt (always 1/60 from the hook).

const DT = 1 / 60;

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createInput() {
  return {
    keys: Object.create(null),
    pointer: { x: 0, y: 0, down: false, wasDown: false },
    actions: [],
    _spaceWasDown: false,
    _escWasDown: false,
    _rWasDown: false
  };
}

function applyAction(input, action) {
  if (!action || typeof action !== "object") return;
  if (action.type === "key") {
    input.keys[String(action.code)] = !!action.down;
  } else if (action.type === "pointer") {
    if (typeof action.x === "number") input.pointer.x = action.x;
    if (typeof action.y === "number") input.pointer.y = action.y;
    if ("down" in action) input.pointer.down = !!action.down;
  } else if (action.type === "action") {
    input.actions.push(action);
  }
}

function createState(data) {
  const q = data.queen;
  return {
    data,
    frame: 0,
    status: "playing", // playing | gameover
    menu: false,
    prefs: { music: true, sfx: true, lighting: true },
    eggs: data.eggs.start,
    score: 0,
    queen: { x: q.x, y: q.y },
    webs: [],
    heroes: [],
    spiderlings: [],
    nextId: 1,
    spawnTimer: data.spawn.firstDelay,
    warning: false
  };
}

function resetState(state, data, prefs) {
  const next = createState(data);
  if (prefs) next.prefs = { music: !!prefs.music, sfx: !!prefs.sfx, lighting: !!prefs.lighting };
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
}

function snapshot(state) {
  return {
    frame: state.frame,
    queen: { x: state.queen.x, y: state.queen.y },
    webs: state.webs.map((w) => ({ x: w.x, y: w.y })),
    heroes: state.heroes.map((h) => ({
      id: h.id,
      x: h.x,
      y: h.y,
      trapped: !!h.trapped,
      cocooned: !!h.cocooned
    })),
    spiderlings: state.spiderlings.length,
    score: state.score,
    gameOver: state.status === "gameover",
    eggs: state.eggs,
    cocoons: state.heroes.filter((h) => h.cocooned).length,
    warning: !!state.warning
  };
}

function keyDown(input, ...codes) {
  for (const c of codes) if (input.keys[c]) return true;
  return false;
}

function clampQueen(state) {
  const { arena } = state.data;
  const r = state.data.queen.radius;
  const m = arena.margin + r;
  state.queen.x = Math.min(arena.width - m, Math.max(m, state.queen.x));
  state.queen.y = Math.min(arena.height - m, Math.max(m, state.queen.y));
}

function inWeb(state, x, y) {
  const r = state.data.web.radius;
  const r2 = r * r;
  for (const w of state.webs) {
    const dx = x - w.x, dy = y - w.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function liveHeroes(state) {
  return state.heroes.filter((h) => !h.cocooned);
}

function placeWeb(state, x, y) {
  if (state.status !== "playing" || state.menu) return;
  const web = state.data.web;
  const m = state.data.arena.margin;
  const ax = Math.min(state.data.arena.width - m, Math.max(m, x));
  const ay = Math.min(state.data.arena.height - m, Math.max(m, y));
  if (state.webs.length >= web.max) state.webs.shift();
  state.webs.push({ x: ax, y: ay });
}

function spawnHero(state) {
  const live = liveHeroes(state).length;
  if (live >= state.data.spawn.maxLive) return;
  const s = state.data.spawn;
  state.heroes.push({
    id: state.nextId++,
    x: s.x,
    y: s.y,
    trapped: false,
    cocooned: false,
    trapAcc: 0,
    biteAcc: 0,
    hatchAcc: 0
  });
}

function cocoonHero(state, hero, emit) {
  if (hero.cocooned) return;
  hero.cocooned = true;
  hero.trapped = false;
  hero.trapAcc = 0;
  hero.biteAcc = 0;
  hero.hatchAcc = 0;
  state.score += 1;
  emit("heroCocooned");
}

function stepOnce(state, input, emit, dt) {
  const data = state.data;
  if (dt == null) dt = DT;
  const emitFn = typeof emit === "function" ? emit : function () {};

  // Menu or game-over: time does not advance.
  if (state.menu || state.status === "gameover") return;

  state.frame += 1;

  // Queen movement from held keys
  let mx = 0, my = 0;
  if (keyDown(input, "ArrowLeft", "KeyA")) mx -= 1;
  if (keyDown(input, "ArrowRight", "KeyD")) mx += 1;
  if (keyDown(input, "ArrowUp", "KeyW")) my -= 1;
  if (keyDown(input, "ArrowDown", "KeyS")) my += 1;
  if (mx || my) {
    const len = Math.hypot(mx, my);
    const sp = data.queen.speed;
    state.queen.x += (mx / len) * sp * dt;
    state.queen.y += (my / len) * sp * dt;
    clampQueen(state);
  }

  // Spawn
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnHero(state);
    state.spawnTimer += data.spawn.interval;
  }

  const egg = data.eggs;
  const heroR = data.hero.size * 0.5;
  const qR = data.queen.radius;
  const pad = data.touchPadding;
  state.warning = false;

  for (const h of state.heroes) {
    if (h.cocooned) {
      h.hatchAcc += dt;
      continue;
    }
    const caught = inWeb(state, h.x, h.y);
    if (h.trapped) {
      // stays put
    } else if (caught) {
      h.trapAcc += dt;
      if (h.trapAcc >= data.hero.trapTime) {
        h.trapped = true;
        h.trapAcc = data.hero.trapTime;
        emitFn("heroTrapped");
      } else {
        const dx = egg.x - h.x, dy = egg.y - h.y;
        const len = Math.hypot(dx, dy) || 1;
        const sp = data.hero.slowSpeed;
        h.x += (dx / len) * sp * dt;
        h.y += (dy / len) * sp * dt;
      }
    } else {
      h.trapAcc = 0;
      const dx = egg.x - h.x, dy = egg.y - h.y;
      const len = Math.hypot(dx, dy) || 1;
      const sp = data.hero.speed;
      h.x += (dx / len) * sp * dt;
      h.y += (dy / len) * sp * dt;
    }

    if (!h.trapped && dist(h.x, h.y, egg.x, egg.y) <= egg.radius + heroR) {
      state.eggs -= 1;
      emitFn("eggStolen");
      h._steal = true;
      if (state.eggs <= 0) {
        state.eggs = 0;
        state.status = "gameover";
        state.warning = false;
        emitFn("gameOver");
      }
    }

    if (!h.trapped && !h.cocooned && dist(h.x, h.y, egg.x, egg.y) <= data.warning.distance) {
      state.warning = true;
    }

    if (h.trapped && !h.cocooned && dist(h.x, h.y, state.queen.x, state.queen.y) <= qR + heroR + pad) {
      cocoonHero(state, h, emitFn);
    }
  }

  // Remove heroes who stole an egg (they leave the cave)
  if (state.heroes.some((h) => h._steal)) {
    state.heroes = state.heroes.filter((h) => !h._steal);
  }

  // Hatch cocoons
  const hatched = [];
  for (const h of state.heroes) {
    if (h.cocooned && h.hatchAcc >= data.cocoon.hatchTime) hatched.push(h);
  }
  if (hatched.length) {
    for (const h of hatched) {
      state.spiderlings.push({
        id: state.nextId++,
        x: h.x,
        y: h.y,
        biteAcc: 0
      });
      emitFn("spiderlingHatched");
    }
    const gone = new Set(hatched);
    state.heroes = state.heroes.filter((h) => !gone.has(h));
  }

  // Spiderlings chase the nearest living hero and bite them into cocoons
  for (const s of state.spiderlings) {
    const targets = liveHeroes(state);
    let best = null, bestD = Infinity;
    for (const h of targets) {
      const d = dist(s.x, s.y, h.x, h.y);
      if (d < bestD) {
        best = h;
        bestD = d;
      }
    }
    if (!best) {
      s.biteAcc = 0;
      continue;
    }
    const reach = data.spiderling.radius + heroR + pad;
    if (bestD > 0.001) {
      const sp = data.spiderling.speed;
      s.x += ((best.x - s.x) / bestD) * Math.min(sp * dt, bestD);
      s.y += ((best.y - s.y) / bestD) * Math.min(sp * dt, bestD);
    }
    const nowD = dist(s.x, s.y, best.x, best.y);
    if (nowD <= reach) {
      s.biteAcc += dt;
      if (s.biteAcc >= data.spiderling.biteTime) {
        cocoonHero(state, best, emitFn);
        s.biteAcc = 0;
      }
    } else {
      s.biteAcc = 0;
    }
  }
}

// UI hit targets, in game coordinates. Shared with the renderer.
function menuLayout(data) {
  const w = 280, h = 220;
  const x = (data.arena.width - w) / 2;
  const y = (data.arena.height - h) / 2;
  return {
    x, y, w, h,
    rows: {
      music: { y: y + 78, key: "music", label: "Music" },
      sfx: { y: y + 118, key: "sfx", label: "SFX" },
      lighting: { y: y + 158, key: "lighting", label: "Lighting" }
    },
    rowH: 32,
    rowX: x + 24,
    rowW: w - 48
  };
}

function restartLayout(data) {
  const w = 160, h = 40;
  return {
    x: (data.arena.width - w) / 2,
    y: data.arena.height / 2 + 28,
    w, h
  };
}

function hitRestart(state, x, y) {
  const r = restartLayout(state.data);
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function hitMenuRow(state, x, y) {
  const m = menuLayout(state.data);
  for (const row of Object.values(m.rows)) {
    if (x >= m.rowX && x <= m.rowX + m.rowW && y >= row.y && y <= row.y + m.rowH) {
      return row.key;
    }
  }
  return null;
}

  SQ.DT = DT;
  SQ.makeRng = makeRng;
  SQ.createInput = createInput;
  SQ.applyAction = applyAction;
  SQ.createState = createState;
  SQ.resetState = resetState;
  SQ.snapshot = snapshot;
  SQ.placeWeb = placeWeb;
  SQ.stepOnce = stepOnce;
  SQ.menuLayout = menuLayout;
  SQ.restartLayout = restartLayout;
  SQ.hitRestart = hitRestart;
  SQ.hitMenuRow = hitMenuRow;
})(window.SQ = window.SQ || {});
