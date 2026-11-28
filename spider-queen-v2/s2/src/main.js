(function (SQ) {
const data = SQ.data;
const createSession = SQ.createSession;
const render = SQ.render;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = data.arena.width;
const H = data.arena.height;
canvas.width = W;
canvas.height = H;

function fit() {
  const pad = 16;
  const sw = Math.max(1, window.innerWidth - pad * 2);
  const sh = Math.max(1, window.innerHeight - pad * 2);
  const scale = Math.min(sw / W, sh / H);
  canvas.style.width = Math.round(W * scale) + "px";
  canvas.style.height = Math.round(H * scale) + "px";
}

function eventToGame(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * W;
  const y = ((ev.clientY - rect.top) / rect.height) * H;
  return { x, y };
}

function draw(state) {
  render(ctx, state);
}

const session = createSession({
  data,
  draw,
  requestFrame: (fn) => requestAnimationFrame(fn),
  cancelFrame: (id) => cancelAnimationFrame(id)
});

window.__game = session.hook;

// Live keyboard/mouse use the same input() path as the robot.
window.addEventListener("keydown", (ev) => {
  if (ev.code === "Space" || ev.code.startsWith("Arrow") || ev.code === "Escape") {
    ev.preventDefault();
  }
  if (ev.repeat) return;
  window.__game.input({ type: "key", code: ev.code, down: true });
});
window.addEventListener("keyup", (ev) => {
  window.__game.input({ type: "key", code: ev.code, down: false });
});

canvas.addEventListener("pointerdown", (ev) => {
  canvas.setPointerCapture(ev.pointerId);
  const p = eventToGame(ev);
  window.__game.input({ type: "pointer", x: p.x, y: p.y, down: true });
});
canvas.addEventListener("pointermove", (ev) => {
  const p = eventToGame(ev);
  window.__game.input({ type: "pointer", x: p.x, y: p.y, down: ev.buttons !== 0 });
});
canvas.addEventListener("pointerup", (ev) => {
  const p = eventToGame(ev);
  window.__game.input({ type: "pointer", x: p.x, y: p.y, down: false });
});
canvas.addEventListener("pointercancel", (ev) => {
  const p = eventToGame(ev);
  window.__game.input({ type: "pointer", x: p.x, y: p.y, down: false });
});

window.addEventListener("resize", fit);
fit();
session.boot();

})(window.SQ = window.SQ || {});
