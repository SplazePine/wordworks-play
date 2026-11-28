(function (SQ) {
const menuLayout = SQ.menuLayout;
const restartLayout = SQ.restartLayout;
// Plain-shape renderer for Section 2. Red is used only for the attack warning
// when a hero is close to the eggs.


const C = {
  page: "#0c0a10",
  floor: "#241c28",
  floorLit: "#2c2333",
  wall: "#120e16",
  rim: "#3a3144",
  entrance: "#07060a",
  queen: "#8a6bb3",
  queenHead: "#9b7ec4",
  queenEye: "#f0e8c8",
  queenLeg: "#6b528a",
  hero: "#6d7d8c",
  heroSlow: "#5e7080",
  heroTrap: "#8a8070",
  silk: "rgba(230, 220, 205, 0.28)",
  silkLine: "rgba(236, 228, 214, 0.7)",
  cocoon: "#c9b48a",
  cocoonLine: "#a89268",
  spider: "#4a3068",
  spiderLeg: "#3a2454",
  egg: "#e8d5a3",
  eggRim: "#c4ae78",
  hud: "#e8e0d4",
  hudDim: "rgba(232, 224, 212, 0.7)",
  panel: "rgba(16, 12, 20, 0.92)",
  panelLine: "rgba(232, 224, 212, 0.28)",
  warn: "#d12f2f"
};

function render(ctx, state) {
  const data = state.data;
  const W = data.arena.width;
  const H = data.arena.height;
  const lit = state.prefs.lighting;
  const floor = lit ? C.floorLit : C.floor;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C.wall;
  ctx.fillRect(0, 0, W, H);

  const m = data.arena.margin;
  ctx.fillStyle = floor;
  roundRect(ctx, m, m, W - 2 * m, H - 2 * m, 18);
  ctx.fill();
  ctx.strokeStyle = C.rim;
  ctx.lineWidth = 2;
  ctx.stroke();

  drawEntrance(ctx, data, lit);
  drawEggs(ctx, data, state.eggs, state.warning);
  for (const w of state.webs) drawWeb(ctx, w.x, w.y, data.web.radius);
  for (const h of state.heroes) {
    if (h.cocooned) drawCocoon(ctx, h.x, h.y, data.cocoon.radius);
    else drawHero(ctx, h, data.hero.size);
  }
  for (const s of state.spiderlings) drawSpiderling(ctx, s.x, s.y, data.spiderling.radius, state.frame);
  drawQueen(ctx, state.queen.x, state.queen.y, data.queen.radius, state.frame, moving(state));

  if (!lit) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(0, 0, W, H);
    // Keep the queen just readable in the dark
    ctx.save();
    ctx.globalAlpha = 0.85;
    drawQueen(ctx, state.queen.x, state.queen.y, data.queen.radius, state.frame, moving(state));
    ctx.restore();
  }

  drawHud(ctx, state);
  if (state.status === "gameover") drawGameOver(ctx, data);
  if (state.menu) drawMenu(ctx, state);
}

function moving(state) {
  // Visual only: a slight walk cycle when the last frame moved. We don't
  // store last position, so the renderer just uses frame parity if webs exist
  // or always a gentle idle. Idle pulse is enough.
  return state.frame;
}

function drawEntrance(ctx, data, lit) {
  const x = 0;
  const y = data.spawn.y;
  ctx.fillStyle = C.entrance;
  ctx.beginPath();
  ctx.ellipse(data.arena.margin, y, 38, 70, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lit ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.ellipse(data.arena.margin + 6, y, 22, 52, 0, 0, Math.PI * 2);
  ctx.fill();
  void x;
}

function drawEggs(ctx, data, count, warning) {
  const { x, y, radius } = data.eggs;
  const spots = [
    [0, 4, 1],
    [-16, -6, 0.82],
    [15, -8, 0.78],
    [-6, -18, 0.7],
    [8, 16, 0.68]
  ];
  const show = Math.max(0, Math.min(spots.length, count));
  for (let i = 0; i < show; i++) {
    const [ox, oy, s] = spots[i];
    const r = 11 * s;
    ctx.beginPath();
    ctx.ellipse(x + ox, y + oy, r * 0.85, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = C.egg;
    ctx.fill();
    ctx.strokeStyle = C.eggRim;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  if (warning && count > 0) {
    ctx.strokeStyle = C.warn;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = C.warn;
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("!", x, y - radius - 12);
  }
}

function drawWeb(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = C.silk;
  ctx.fill();
  ctx.strokeStyle = C.silkLine;
  ctx.lineWidth = 1;
  const rings = 3;
  for (let i = 1; i <= rings; i++) {
    ctx.beginPath();
    ctx.arc(x, y, (radius * i) / rings, 0, Math.PI * 2);
    ctx.stroke();
  }
  const spokes = 8;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
    ctx.stroke();
  }
}

function drawHero(ctx, h, size) {
  const s = size;
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.fillStyle = h.trapped ? C.heroTrap : h.trapAcc > 0 ? C.heroSlow : C.hero;
  ctx.fillRect(-s / 2, -s / 2, s, s);
  // Little helmet triangle — still a plain shape
  ctx.beginPath();
  ctx.moveTo(-s / 2, -s / 2);
  ctx.lineTo(0, -s / 2 - 8);
  ctx.lineTo(s / 2, -s / 2);
  ctx.closePath();
  ctx.fill();
  if (h.trapped) {
    ctx.strokeStyle = C.silkLine;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-s / 2, -4);
    ctx.lineTo(s / 2, 4);
    ctx.moveTo(-s / 2, 4);
    ctx.lineTo(s / 2, -4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCocoon(ctx, x, y, r) {
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.75, r * 1.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = C.cocoon;
  ctx.fill();
  ctx.strokeStyle = C.cocoonLine;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - r * 0.4, y - r * 0.4);
  ctx.quadraticCurveTo(x + r * 0.5, y, x - r * 0.3, y + r * 0.5);
  ctx.stroke();
}

function drawSpiderling(ctx, x, y, r, frame) {
  const phase = (frame % 20) / 20;
  ctx.fillStyle = C.spider;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.spiderLeg;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const k = i % 4;
    const a = side * (0.4 + k * 0.35) + Math.sin(phase * Math.PI * 2 + k) * 0.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * 2.1, y + Math.sin(a) * r * 1.4);
    ctx.stroke();
  }
}

function drawQueen(ctx, x, y, r, frame, phaseSrc) {
  const walk = Math.sin((phaseSrc || 0) * 0.25) * 0.15;
  ctx.strokeStyle = C.queenLeg;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const k = i % 4;
    const a = side * (0.35 + k * 0.38) + walk * (k % 2 ? 1 : -1);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * 2.15, y + Math.sin(a) * r * 1.35);
    ctx.stroke();
  }
  ctx.fillStyle = C.queen;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.queenHead;
  ctx.beginPath();
  ctx.arc(x - r * 0.75, y, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Two tiny eyes
  ctx.fillStyle = C.queenEye;
  ctx.beginPath();
  ctx.arc(x - r * 0.95, y - 3.5, 2.2, 0, Math.PI * 2);
  ctx.arc(x - r * 0.95, y + 3.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawHud(ctx, state) {
  const cocoons = state.heroes.filter((h) => h.cocooned).length;
  ctx.font = "16px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = C.hud;
  const line = `Eggs ${state.eggs}    Cocoons ${cocoons}    Spiderlings ${state.spiderlings.length}`;
  ctx.fillText(line, 20, 16);
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = C.hudDim;
  ctx.fillText("WASD or arrows move    Space spins a web    Esc menu", 20, state.data.arena.height - 28);
}

function drawGameOver(ctx, data) {
  const W = data.arena.width, H = data.arena.height;
  ctx.fillStyle = "rgba(12, 10, 16, 0.72)";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.egg;
  ctx.font = "bold 36px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("The eggs are gone.", W / 2, H / 2 - 24);
  const r = restartLayout(data);
  roundRect(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = "#3d3348";
  ctx.fill();
  ctx.strokeStyle = C.panelLine;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = C.hud;
  ctx.font = "18px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Restart", W / 2, r.y + r.h / 2);
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = C.hudDim;
  ctx.fillText("or press R", W / 2, r.y + r.h + 18);
}

function drawMenu(ctx, state) {
  const m = menuLayout(state.data);
  ctx.fillStyle = C.panel;
  roundRect(ctx, m.x, m.y, m.w, m.h, 12);
  ctx.fill();
  ctx.strokeStyle = C.panelLine;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = C.hud;
  ctx.font = "bold 20px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Paused", m.x + m.w / 2, m.y + 18);
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = C.hudDim;
  ctx.fillText("Esc to close", m.x + m.w / 2, m.y + 44);
  ctx.textAlign = "left";
  ctx.font = "16px ui-sans-serif, system-ui, sans-serif";
  for (const row of Object.values(m.rows)) {
    const on = state.prefs[row.key];
    roundRect(ctx, m.rowX, row.y, m.rowW, m.rowH, 6);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fill();
    // Checkbox
    ctx.strokeStyle = C.hud;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(m.rowX + 10, row.y + 8, 16, 16);
    if (on) {
      ctx.fillStyle = C.egg;
      ctx.fillRect(m.rowX + 13, row.y + 11, 10, 10);
    }
    ctx.fillStyle = C.hud;
    ctx.textBaseline = "middle";
    ctx.fillText(row.label, m.rowX + 36, row.y + m.rowH / 2);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

  SQ.render = render;
})(window.SQ = window.SQ || {});
