/* Bayou Bounty — EXPERIMENT exp/depth-slice-turn (PROPOSED). 100% Canvas 2D Painted Pixels.
   1) Depth-sliced raft: 6 painted top-down layers (waterline/wake, wet cypress logs, lashed deck planks,
      rope gunwale + chest base, chest lid + lantern base/glass, lantern cap + top highlight), stacked bottom->top
      with ~2.5 px screen-Y per layer (1 px extrusion sub-steps), rotated by heading and squashed to the 3/4 camera.
      Textures are sampled from our own painted sprites (dock planks, cypress bark, chest gold).
   2) Upright Bayou Hunter billboard (painted cutout) with flip-squash turnaround, aim lean and a brass harpoon
      drawn from his grip toward the aim target.
   3) 3-segment painted gator (tail / torso / head sliced from gator.png, feathered overlaps, no seams) on a
      lagging curved spine, plus a directional sun rim light (8 baked edge masks per segment, picked by the local
      direction to the canopy sun and cross-faded). No red anywhere in here. */
(function (root) {
  'use strict';
  const A = { ready: false };
  const SQ = 0.55;                                  // top-down -> 3/4 camera squash
  const STEP = 2.5;                                 // screen-Y per depth layer
  const RW = 196, RH = 150;                         // raft top-down footprint (world px)
  const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function crop(img, x, y, w, h) { const c = cnv(w, h); c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h); return c; }
  function shade(src, k) { const c = cnv(src.width, src.height), g = c.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(12,8,4,' + k + ')'; g.fillRect(0, 0, c.width, c.height); return c; }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  /* ---------------- raft layers ---------------- */
  function buildRaft(IMG) {
    const W = RW + 20, H = RH + 20, ox = W / 2, oy = H / 2;
    const plankTex = crop(IMG.dock, 115, 122, 100, 40), barkTex = crop(IMG.cypress, 96, 120, 60, 90), goldTex = crop(IMG.chest, 40, 70, 120, 50);
    const L = {};
    // L0 waterline shadow + wake rim
    L.wake = cnv(W + 40, H + 40); { const g = L.wake.getContext('2d'); g.translate(20, 20); g.fillStyle = 'rgba(4,18,16,0.45)'; rr(g, 4, 6, W - 8, H - 6, 18); g.fill(); g.filter = 'blur(3px)'; g.strokeStyle = 'rgba(235,252,246,0.38)'; g.lineWidth = 6; rr(g, -2, 0, W + 4, H + 6, 24); g.stroke(); g.filter = 'none'; }
    // L1 wet cypress logs (run along x)
    L.logs = cnv(W, H); { const g = L.logs.getContext('2d'); const n = 7, lh = RH / n;
      for (let i = 0; i < n; i++) { const y = 10 + i * lh, x0 = 8 + (i % 2) * 4, w = RW - (i % 2) * 8;
        const gr = g.createLinearGradient(0, y, 0, y + lh); gr.addColorStop(0, '#2a2016'); gr.addColorStop(0.35, '#6b5236'); gr.addColorStop(0.6, '#4a3824'); gr.addColorStop(1, '#1d150d');
        g.fillStyle = gr; rr(g, x0, y + 1, w, lh - 2, lh / 2 - 1); g.fill();
        g.save(); rr(g, x0, y + 1, w, lh - 2, lh / 2 - 1); g.clip(); g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.75; for (let x = x0; x < x0 + w; x += 60) g.drawImage(barkTex, 0, 0, 60, 90, x, y, 60, lh); g.restore();
        g.fillStyle = '#8a6a44'; g.beginPath(); g.ellipse(x0 + 3, y + lh / 2, 3, lh / 2 - 2, 0, 0, 6.283); g.ellipse(x0 + w - 3, y + lh / 2, 3, lh / 2 - 2, 0, 0, 6.283); g.fill(); } }
    // L2 lashed deck planks (run along y)
    L.deck = cnv(W, H); { const g = L.deck.getContext('2d'); const n = 12, pw = (RW - 16) / n;
      for (let i = 0; i < n; i++) { const x = 18 + i * pw, j = (rnd() - 0.5) * 6, tone = 0.62 + rnd() * 0.25;
        g.fillStyle = 'rgb(' + (104 * tone | 0) + ',' + (78 * tone | 0) + ',' + (48 * tone | 0) + ')'; g.fillRect(x, 16 + j, pw - 1.5, RH - 12);
        g.save(); g.beginPath(); g.rect(x, 16 + j, pw - 1.5, RH - 12); g.clip(); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.7;
        g.translate(x + pw / 2, 16 + RH / 2); g.rotate(Math.PI / 2 + 0.33); g.drawImage(plankTex, -RH / 2 - 10, -pw, RH + 20, pw * 2.2); g.restore();
        g.strokeStyle = 'rgba(20,12,6,0.75)'; g.lineWidth = 1.2; g.strokeRect(x, 16 + j, pw - 1.5, RH - 12); }
      g.fillStyle = 'rgba(60,40,22,0.9)'; [34, RH / 2 + 10, RH - 4].forEach(y => g.fillRect(14, y, RW - 8, 5)); }   // cross battens
    // L3 rope gunwale rail (+ corner lashings)
    L.rope = cnv(W, H); { const g = L.rope.getContext('2d'); g.lineWidth = 5; g.strokeStyle = '#a07a46'; rr(g, 12, 13, RW - 4, RH - 2, 8); g.stroke();
      g.lineWidth = 2; g.strokeStyle = '#d8b27a'; g.setLineDash([3, 4]); rr(g, 12, 12, RW - 4, RH - 2, 8); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#5a3d20'; [[14, 15], [RW + 6, 15], [14, RH + 8], [RW + 6, RH + 8], [W / 2, 13], [W / 2, RH + 10]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); }); }
    // objects (small canvases placed at deck-local positions; chest + lantern columns)
    const CH = { lx: 52, ly: 28, w: 46, h: 32 }, LN = { lx: -74, ly: -46, r: 11 };
    L.chestBase = cnv(CH.w, CH.h); { const g = L.chestBase.getContext('2d'); g.fillStyle = '#5b3c1e'; g.fillRect(0, 0, CH.w, CH.h); g.strokeStyle = '#d1a24a'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, CH.w - 3, CH.h - 3); g.fillStyle = '#e6bb57'; [[3, 3], [CH.w - 3, 3], [3, CH.h - 3], [CH.w - 3, CH.h - 3]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 3, 0, 6.283); g.fill(); }); }
    L.chestLid = cnv(CH.w, CH.h); { const g = L.chestLid.getContext('2d'); g.fillStyle = '#4a3018'; g.fillRect(0, 0, CH.w, CH.h); g.save(); g.beginPath(); g.rect(4, 4, CH.w - 8, CH.h - 8); g.clip(); g.drawImage(goldTex, 0, 0, 120, 50, 0, 0, CH.w, CH.h); g.restore(); g.strokeStyle = '#e6bb57'; g.lineWidth = 2; g.strokeRect(1, 1, CH.w - 2, CH.h - 2); }
    L.lanBase = cnv(28, 28); { const g = L.lanBase.getContext('2d'); g.fillStyle = '#2b2219'; g.beginPath(); g.arc(14, 14, 12, 0, 6.283); g.fill(); g.strokeStyle = '#a8823f'; g.lineWidth = 2; g.stroke(); }
    L.lanGlass = cnv(28, 28); { const g = L.lanGlass.getContext('2d'), gr = g.createRadialGradient(14, 14, 1, 14, 14, 11); gr.addColorStop(0, '#fff6c8'); gr.addColorStop(0.5, '#ffc45c'); gr.addColorStop(1, '#a86a1c'); g.fillStyle = gr; g.beginPath(); g.arc(14, 14, 9, 0, 6.283); g.fill(); g.strokeStyle = '#3a2a18'; g.lineWidth = 1.5; for (let a = 0; a < 6.28; a += 1.57) { g.beginPath(); g.moveTo(14, 14); g.lineTo(14 + Math.cos(a) * 10, 14 + Math.sin(a) * 10); g.stroke(); } }
    L.lanCap = cnv(28, 28); { const g = L.lanCap.getContext('2d'); g.fillStyle = '#3a2c1c'; g.beginPath(); g.arc(14, 14, 11, 0, 6.283); g.fill(); g.fillStyle = '#c9a050'; g.beginPath(); g.arc(14, 14, 4, 0, 6.283); g.fill(); g.strokeStyle = 'rgba(255,230,160,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.arc(14, 14, 9, 3.6, 5.6); g.stroke(); }
    // L5 top highlight: warm sun sheen on the rope rail top
    L.sheen = cnv(W, H); { const g = L.sheen.getContext('2d'), gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, 'rgba(255,226,150,0.55)'); gr.addColorStop(0.5, 'rgba(255,226,150,0.05)'); gr.addColorStop(1, 'rgba(255,226,150,0)'); g.strokeStyle = gr; g.lineWidth = 3; rr(g, 12, 11, RW - 4, RH - 2, 8); g.stroke(); }
    // layer table: [canvas, fromY, toY] in screen px above the waterline (1 px extrusion steps, lower steps darker)
    const D = (c) => [c, shade(c, 0.45)];
    A.raft = {
      W, H, ox, oy, CH, LN, L,
      // 6 layers, bases STEP (2.5 px) apart, each extruded upward in 1 px sub-steps for solid wooden thickness
      plates: [ { c: L.wake, y: [0, 0], big: 20 },                       // L0 waterline shadow / wake
                { c: D(L.logs), y: [STEP * 1, STEP * 3] },               // L1 wet cypress logs   2.5 -> 7.5
                { c: D(L.deck), y: [STEP * 3 + 1, STEP * 4] },           // L2 lashed deck        8.5 -> 10
                { c: D(L.rope), y: [STEP * 4 + 1, STEP * 5 + 1] } ],     // L3 rope gunwale      11 -> 13.5
      objs: [ { c: D(L.chestBase), y: [STEP * 4, STEP * 8], lx: CH.lx, ly: CH.ly, w: CH.w, h: CH.h },              // L3 chest base box
              { c: [L.chestLid, L.chestLid], y: [STEP * 8 + 1, STEP * 8 + 2], lx: CH.lx, ly: CH.ly, w: CH.w, h: CH.h }, // L4 chest lid (gold)
              { c: D(L.lanBase), y: [STEP * 4, STEP * 5], lx: LN.lx, ly: LN.ly, w: 28, h: 28 },                      // L4 lantern base
              { c: [L.lanGlass, L.lanGlass], y: [STEP * 5 + 1, STEP * 9], lx: LN.lx, ly: LN.ly, w: 28, h: 28 },        // L4 glass column
              { c: D(L.lanCap), y: [STEP * 9 + 1, STEP * 10], lx: LN.lx, ly: LN.ly, w: 28, h: 28 } ],                 // L5 lantern cap
      sheenY: STEP * 5 + 2                                                                                          // L5 top highlight
    };
  }
  // deck-local (lx, ly, h) -> world offset from raft centre
  function raftLocal(hd, lx, ly, h) { const c = Math.cos(hd), s = Math.sin(hd); return { x: lx * c - ly * s, y: (lx * s + ly * c) * SQ - h }; }
  function drawRaftStack(ctx, x, y, hd, opt, partFilter) {
    const R = A.raft; if (!R) return;
    const c = Math.cos(hd), s = Math.sin(hd);
    const plate = (img, yy, big) => { ctx.save(); ctx.translate(x, y - yy); ctx.scale(1, SQ); ctx.rotate(hd); ctx.drawImage(img, -R.ox - (big || 0), -R.oy - (big || 0)); ctx.restore(); };
    const obj = (img, o, yy) => { const lx = o.lx * c - o.ly * s, ly = (o.lx * s + o.ly * c) * SQ; ctx.save(); ctx.translate(x + lx, y + ly - yy); ctx.scale(1, SQ); ctx.rotate(hd); ctx.drawImage(img, -o.w / 2, -o.h / 2); ctx.restore(); };
    if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
    if (partFilter !== 'front') R.plates.forEach(p => { if (p.y[0] === p.y[1]) { plate(p.c, 0, p.big); return; } for (let yy = p.y[0]; yy <= p.y[1]; yy += 1) plate(yy < p.y[1] ? p.c[1] : p.c[0], yy); });
    if (partFilter !== 'front') plate(R.L.sheen, R.sheenY);
    R.objs.forEach(o => {
      const front = (o.lx * s + o.ly * c) > 0;                 // in front of the hunter (closer to camera)
      if ((partFilter === 'back' && front) || (partFilter === 'front' && !front)) return;
      for (let yy = o.y[0]; yy <= o.y[1]; yy += 1) obj(yy < o.y[1] ? o.c[1] : o.c[0], o, yy);
    });
    ctx.globalAlpha = 1;
  }

  /* ---------------- rim masks (baked once) ---------------- */
  const DIRS = 8;
  function rimMasks(src, px, col) {
    const out = [];
    for (let k = 0; k < DIRS; k++) {
      const a = k / DIRS * Math.PI * 2, dx = Math.cos(a) * px, dy = Math.sin(a) * px;
      const c = cnv(src.width, src.height), g = c.getContext('2d');
      g.drawImage(src, 0, 0);
      g.globalCompositeOperation = 'destination-out'; g.drawImage(src, -dx, -dy);   // keep edge pixels whose light-side neighbour is empty
      g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
      out.push(c);
    }
    return out;
  }
  function drawRim(ctx, masks, ang, k, x, y, w, h) {
    // ang = local direction from the actor toward the sun (radians, sprite space); cross-fade the two nearest masks
    let f = ((ang / (Math.PI * 2)) % 1 + 1) % 1 * DIRS; const i0 = Math.floor(f) % DIRS, i1 = (i0 + 1) % DIRS, t = f - Math.floor(f);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = k * (1 - t); ctx.drawImage(masks[i0], x, y, w, h);
    ctx.globalAlpha = k * t; ctx.drawImage(masks[i1], x, y, w, h);
    ctx.restore();
  }

  /* ---------------- gator: 3 feathered segments ---------------- */
  const GJ = { J1: [116, 96], J2: [214, 116], PT: [165, 108], A: [167, 175], F: 14 };   // joints in gator.png px
  function buildGator(img) {
    const W = img.naturalWidth, H = img.naturalHeight;
    const seg = (x0, x1, featherL, featherR) => {
      const c = cnv(W, H), g = c.getContext('2d'); g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      const gr = g.createLinearGradient(0, 0, W, 0), F = GJ.F, st = (x) => clamp(x / W, 0, 1);
      if (featherL) { gr.addColorStop(st(x0 - F), 'rgba(0,0,0,0)'); gr.addColorStop(st(x0 + F), 'rgba(0,0,0,1)'); } else { gr.addColorStop(st(Math.max(0, x0)), 'rgba(0,0,0,1)'); }
      if (featherR) { gr.addColorStop(st(x1 - F), 'rgba(0,0,0,1)'); gr.addColorStop(st(x1 + F), 'rgba(0,0,0,0)'); } else { gr.addColorStop(st(Math.min(W, x1 + F + 2)), 'rgba(0,0,0,1)'); gr.addColorStop(st(Math.min(W, x1 + F + 3)), 'rgba(0,0,0,0)'); }
      g.fillStyle = gr; g.fillRect(0, 0, W, H); return c;
    };
    // drawn tail -> torso -> head; each upper piece feathers over the hard-edged piece under it (no seam at rest)
    const tail = seg(0, GJ.J1[0], false, false), torso = seg(GJ.J1[0], GJ.J2[0], true, false), head = seg(GJ.J2[0], W, true, false);
    // the tail is hard up to J1+F+2 (under the torso feather); torso hard up to J2+F+2 (under the head feather)
    const gold = 'rgba(255,206,120,1)';
    A.gator = { W, H, tail, torso, head, rim: { tail: rimMasks(tail, 4, gold), torso: rimMasks(torso, 4, gold), head: rimMasks(head, 4, gold) } };
  }
  const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  // g: { x, y, fx (signed flip -1..1, animated), rH, rT, rL (head/torso/tail screen rotations), sq, white, alpha }
  function drawGator(ctx, g, sun, opt) {
    const Gt = A.gator; if (!Gt) return; const s = opt.s, fx = g.fx, sx = Math.abs(fx) < 0.06 ? 0.06 * Math.sign(fx || 1) : fx;
    const stretch = 1 + (opt.sq || 0) * 0.12, vs = (1 - (opt.sq || 0) * 0.08) * (1 + (1 - Math.abs(sx)) * 0.06);
    ctx.save(); ctx.translate(g.x, g.y); ctx.scale(sx * stretch * s, vs * s); if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
    const PT = GJ.PT, A0 = GJ.A, base = [PT[0] - A0[0], PT[1] - A0[1]];
    const j1 = rot([GJ.J1[0] - PT[0], GJ.J1[1] - PT[1]], g.rT), j2 = rot([GJ.J2[0] - PT[0], GJ.J2[1] - PT[1]], g.rT);
    const parts = [
      { img: Gt.tail, rim: Gt.rim.tail, at: [base[0] + j1[0], base[1] + j1[1]], piv: GJ.J1, r: g.rL },
      { img: Gt.torso, rim: Gt.rim.torso, at: base, piv: PT, r: g.rT },
      { img: Gt.head, rim: Gt.rim.head, at: [base[0] + j2[0], base[1] + j2[1]], piv: GJ.J2, r: g.rH }
    ];
    parts.forEach(P => {
      ctx.save(); ctx.translate(P.at[0], P.at[1]); ctx.rotate(P.r); ctx.drawImage(P.img, -P.piv[0], -P.piv[1]);
      if (opt.white) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = opt.white; ctx.drawImage(P.img, -P.piv[0], -P.piv[1]); ctx.restore(); }
      if (sun && opt.rim > 0) {
        // local light direction: world dir to the sun, through the flip + segment rotation (sprite space is y-down)
        const wx = sun.x - g.x, wy = sun.y - g.y; let la = Math.atan2(wy, wx * Math.sign(sx)) - P.r;
        const elev = clamp(-Math.sin(la), 0, 1);               // dorsal (upward-facing) edges catch the most light
        drawRim(ctx, P.rim, la, opt.rim * (0.35 + 0.65 * elev), -P.piv[0], -P.piv[1], Gt.W, Gt.H);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  /* ---------------- hunter ---------------- */
  const HU = { ax: 0.47, ay: 0.97, grip: [0.85, 0.23] };
  function buildHunter(img) { A.hunter = { img, W: img.naturalWidth, H: img.naturalHeight, rim: rimMasks(img, 5, 'rgba(255,214,140,1)') }; }
  function hunterGrip(h, fx, s, lean) { const H = A.hunter; const gx = (HU.grip[0] - HU.ax) * H.W * s, gy = (HU.grip[1] - HU.ay) * H.H * s; const r = rot([gx * fx, gy], lean); return { x: h.x + r[0], y: h.y + r[1] }; }
  function drawHunter(ctx, h, sun, opt) {
    const H = A.hunter; if (!H) return; const s = opt.s, fx = Math.abs(h.fx) < 0.06 ? 0.06 * Math.sign(h.fx || 1) : h.fx;
    ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.lean); ctx.scale(fx * (1 + (opt.sq || 0) * 0.1), (1 - (opt.sq || 0) * 0.08) * (1 + (1 - Math.abs(fx)) * 0.05));
    if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
    const w = H.W * s, hh = H.H * s; ctx.drawImage(H.img, -w * HU.ax, -hh * HU.ay, w, hh);
    if (opt.white) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = opt.white; ctx.drawImage(H.img, -w * HU.ax, -hh * HU.ay, w, hh); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
    if (sun && opt.rim > 0) { const la = Math.atan2(sun.y - h.y, (sun.x - h.x) * Math.sign(fx)) - h.lean; drawRim(ctx, H.rim, la, opt.rim * 0.6, -w * HU.ax, -hh * HU.ay, w, hh); }
    ctx.restore();
  }
  function drawHarpoonHeld(ctx, grip, a) {
    ctx.save(); ctx.translate(grip.x, grip.y); ctx.rotate(a);
    const sh = ctx.createLinearGradient(0, -2, 0, 2); sh.addColorStop(0, '#a77a45'); sh.addColorStop(1, '#5e3f1f'); ctx.fillStyle = sh; ctx.fillRect(-46, -2.2, 132, 4.4);
    ctx.fillStyle = '#c99a3c'; ctx.fillRect(-8, -3.2, 10, 6.4); ctx.fillRect(70, -3, 8, 6);   // brass ferrules
    const gr = ctx.createLinearGradient(80, 0, 104, 0); gr.addColorStop(0, '#b8862f'); gr.addColorStop(1, '#ffe08a'); ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(104, 0); ctx.lineTo(82, -8); ctx.lineTo(87, 0); ctx.lineTo(82, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  A.build = function (IMG) { buildRaft(IMG); buildGator(IMG.gator); buildHunter(IMG.hunter); A.ready = true; };
  Object.assign(A, { SQ, STEP, RW, RH, raftLocal, drawRaftStack, drawGator, drawHunter, hunterGrip, drawHarpoonHeld, HU, GJ });
  root.Actors25D = A;
})(window);
