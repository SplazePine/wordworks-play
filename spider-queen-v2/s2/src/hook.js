(function (SQ) {
const DT = SQ.DT;
const makeRng = SQ.makeRng;
const createInput = SQ.createInput;
const applyAction = SQ.applyAction;
const createState = SQ.createState;
const resetState = SQ.resetState;
const snapshot = SQ.snapshot;
const stepOnce = SQ.stepOnce;
const placeWeb = SQ.placeWeb;
const hitRestart = SQ.hitRestart;
const hitMenuRow = SQ.hitMenuRow;
// window.__game session. Additive: the game plays normally when nothing
// calls this hook. Game logic never uses Date.now or Math.random; only the
// display loop uses the animation clock to decide how many fixed steps to run.


function createSession({ data, draw, requestFrame, cancelFrame }) {
  let rng = makeRng(1);
  let seedValue = 1;
  let state = createState(data);
  const input = createInput();
  const eventLog = [];
  let running = false;
  let raf = 0;
  let acc = 0;
  let lastStamp = 0;
  let ready = false;

  function emit(name) {
    eventLog.push({ frame: state.frame, name: String(name) });
    // Call through window.__game so a runner that wraps mark() still sees it.
    const g = typeof window !== "undefined" ? window.__game : hook;
    if (g && typeof g.mark === "function") g.mark(name);
  }

  function clearInput() {
    input.keys = Object.create(null);
    input.pointer = { x: 0, y: 0, down: false, wasDown: false };
    input.actions = [];
    input._spaceWasDown = false;
    input._escWasDown = false;
    input._rWasDown = false;
  }

  function freshGame(n, keepPrefs) {
    seedValue = (Number(n) >>> 0) || 1;
    rng = makeRng(seedValue);
    const prefs = keepPrefs ? state.prefs : undefined;
    if (state === undefined || !keepPrefs) {
      state = createState(data);
      if (prefs) state.prefs = prefs;
    } else {
      resetState(state, data, prefs);
    }
    state._rng = rng;
    clearInput();
    eventLog.length = 0;
    draw(state);
  }

  function restartKeepSeed() {
    const prefs = state.prefs;
    resetState(state, data, prefs);
    state._rng = rng;
    clearInput();
    eventLog.length = 0;
    draw(state);
  }

  function handleImmediate(action) {
    if (!action || typeof action !== "object") return;
    if (action.type === "action") {
      const name = action.name;
      if (name === "restart") restartKeepSeed();
      else if (name === "placeWeb") {
        const x = typeof action.x === "number" ? action.x : state.queen.x;
        const y = typeof action.y === "number" ? action.y : state.queen.y;
        placeWeb(state, x, y);
        draw(state);
      } else if (name === "toggleMenu") {
        state.menu = !state.menu;
        draw(state);
      }
      return;
    }
    if (action.type === "key" && action.down) {
      if (action.code === "Space") {
        placeWeb(state, state.queen.x, state.queen.y);
        draw(state);
      } else if (action.code === "Escape") {
        state.menu = !state.menu;
        draw(state);
      } else if (action.code === "KeyR") {
        restartKeepSeed();
      }
      return;
    }
    if (action.type === "pointer" && action.down) {
      const x = action.x, y = action.y;
      if (state.status === "gameover" && hitRestart(state, x, y)) {
        restartKeepSeed();
        return;
      }
      if (state.menu) {
        const row = hitMenuRow(state, x, y);
        if (row) {
          state.prefs[row] = !state.prefs[row];
          draw(state);
        }
      }
    }
  }

  function simulateFrame() {
    stepOnce(state, input, emit, DT);
  }

  function tick(stamp) {
    if (!running) return;
    raf = requestFrame(tick);
    if (!lastStamp) lastStamp = stamp;
    let delta = (stamp - lastStamp) / 1000;
    lastStamp = stamp;
    if (delta > 0.25) delta = 0.25;
    acc += delta;
    let steps = 0;
    while (acc >= DT && steps < 8) {
      simulateFrame();
      acc -= DT;
      steps += 1;
    }
    if (steps) draw(state);
  }

  function startLoop() {
    if (running) return;
    running = true;
    acc = 0;
    lastStamp = 0;
    raf = requestFrame(tick);
  }

  function pause() {
    running = false;
    if (raf && cancelFrame) cancelFrame(raf);
    raf = 0;
    lastStamp = 0;
    acc = 0;
  }

  const hook = {
    version: String(data.version),
    get ready() {
      return ready;
    },
    seed(n) {
      // Contract: reset to a fresh game seeded with n, then render once.
      const keepLoop = running;
      if (keepLoop) pause();
      freshGame(n, false);
      if (keepLoop) startLoop();
    },
    pause,
    resume() {
      startLoop();
    },
    step(frames) {
      pause();
      const n = Math.max(0, Math.floor(Number(frames) || 0));
      for (let i = 0; i < n; i++) simulateFrame();
      draw(state);
    },
    input(action) {
      applyAction(input, action);
      handleImmediate(action);
    },
    getState() {
      return snapshot(state);
    },
    mark(name) {
      // No-op in live play. The runner wraps this for contact-sheet shots.
      void name;
    },
    events() {
      const list = eventLog.slice();
      eventLog.length = 0;
      return list;
    }
  };

  function boot() {
    state._rng = rng;
    draw(state);
    ready = true;
    startLoop();
  }

  return { hook, boot, startLoop, pause, getStateObj: () => state };
}

  SQ.createSession = createSession;
})(window.SQ = window.SQ || {});
