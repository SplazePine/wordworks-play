/* Spider Queen v3: the lair's set pieces, parallax layers and reactive life. OUR game code (look only, own seeded RNG, never touches the simulation).
   Layers, back to front (parallax = how fast it scrolls against the floor at the camera):
     wall 0.72 (lib/cave.js) -> chasm under-floor 0.8 (cave.js) -> floor + play 1.0 -> set pieces y-sorted with the actors 1.0 ->
     overhead chains + silk canopy 1.12-1.15 (lit) -> light shafts 1.03 (light2d) + dust motes inside the beams only -> web drapes 1.2 ->
     near-black blurred foreground pillars/stalactites 1.4 and a rock rim 1.45 (they fade when the Queen or a hero passes behind).
   Reactive: drapes sway when the Queen brushes past; strikes dim the light a touch and shake dust loose; pops and sparks come from Firespell (lib/cave.js). */
(function (root) {
  'use strict';
  const Lair = root.Lair = { ok: false, err: '' };
  let E = null, LA = null;
  const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  function mul32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const SPR = {};
  Lair.usePaintedArch = false;   // host flips this with SurfaceSpell ON (s2.11 painted arch)
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

  // ------------------------------------------------------------------ sprites (baked once)
  function pillarSprite(w, h, seed, cool) {
    const key = 'p' + w + 'x' + h + seed; if (SPR[key]) return SPR[key];
    const r = mul32(seed * 77), c = cnv(w * 1.5, h + 26), g = c.getContext('2d'), cx = c.width / 2, top = 18, bot = h + 6;
    let gr = g.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); gr.addColorStop(0, cool ? '#4d5470' : '#554a5c'); gr.addColorStop(0.45, cool ? '#36405a' : '#3b3347'); gr.addColorStop(1, '#16131f');
    const broken = seed % 2 === 1, brk = top + (broken ? 20 + r() * 20 : 0);
    g.fillStyle = gr; g.beginPath(); g.moveTo(cx - w * 0.36, bot); g.lineTo(cx - w * 0.36, brk); if (broken) { g.lineTo(cx - w * 0.1, brk + 10); g.lineTo(cx + w * 0.05, brk - 6); g.lineTo(cx + w * 0.36, brk + 14); } else g.lineTo(cx + w * 0.36, top);
    g.lineTo(cx + w * 0.36, bot); g.closePath(); g.fill();
    for (let y = bot - 30; y > brk + 6; y -= 28 + r() * 14) { g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(cx - w * 0.36, y, w * 0.72, 2); g.fillStyle = 'rgba(210,205,255,0.10)'; g.fillRect(cx - w * 0.36, y + 2, w * 0.72, 1); }
    g.fillStyle = 'rgba(220,215,255,0.16)'; g.fillRect(cx - w * 0.33, brk + 2, 3, bot - brk - 6);
    g.strokeStyle = 'rgba(8,6,14,0.7)'; g.lineWidth = 1.3; for (let i = 0; i < 5; i++) { let x = cx + (r() - 0.5) * w * 0.6, y = brk + 12 + r() * (bot - brk) * 0.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 8; y += 8 + r() * 10; g.lineTo(x, y); } g.stroke(); }
    if (!broken) { g.fillStyle = cool ? '#59607e' : '#625569'; rr(g, cx - w * 0.52, top - 8, w * 1.04, 14, 3); g.fill(); rr(g, cx - w * 0.44, top + 4, w * 0.88, 9, 2); g.fill(); g.fillStyle = 'rgba(210,205,255,0.35)'; g.fillRect(cx - w * 0.5, top - 8, w, 2); }
    g.fillStyle = cool ? '#59607e' : '#625569'; rr(g, cx - w * 0.5, bot - 12, w, 12, 3); g.fill(); rr(g, cx - w * 0.62, bot - 2, w * 1.24, 14, 3); g.fill(); g.fillStyle = 'rgba(210,205,255,0.3)'; g.fillRect(cx - w * 0.6, bot - 2, w * 1.2, 2);
    for (let i = 0; i < 6; i++) { const mx = cx + (r() - 0.5) * w * 0.9, mw = 8 + r() * 14; g.fillStyle = 'rgba(70,118,76,' + (0.35 + r() * 0.3) + ')'; g.beginPath(); g.ellipse(mx, bot + 1, mw, 4 + r() * 4, 0, Math.PI, 0); g.fill(); }
    return (SPR[key] = c);
  }
  function stalagSprite(w, h, seed, tone) {
    const key = 's' + w + 'x' + h + seed + tone; if (SPR[key]) return SPR[key];
    const r = mul32(seed * 31), c = cnv(w * 1.4, h + 14), g = c.getContext('2d'), cx = c.width / 2, by = h + 6;
    const lean = (r() - 0.5) * w * 0.25, tip = [cx + lean, 4], L = [cx - w / 2, by], R = [cx + w / 2, by], M = [cx + (r() - 0.5) * w * 0.2, by - 2];
    const facet = (a, b2, c2, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b2[0], b2[1]); g.lineTo(c2[0], c2[1]); g.closePath(); g.fill(); };
    const pal = [['#4a3d3d', '#2a2224'], ['#363f58', '#1f2434'], ['#6c6784', '#403d58']][tone];
    facet(L, tip, M, pal[0]); facet(M, tip, R, pal[1]);
    g.strokeStyle = 'rgba(210,195,235,0.42)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(L[0] + 1, L[1] - 1); g.lineTo(tip[0], tip[1]); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 4; i++) { const y = by - (i + 1) * h / 5; g.fillRect(cx - w * (0.4 - i * 0.08), y, w * (0.8 - i * 0.16), 1.6); }
    if (tone === 0) { g.fillStyle = 'rgba(70,118,76,0.5)'; g.beginPath(); g.ellipse(cx, by - 1, w * 0.46, 5, 0, Math.PI, 0); g.fill(); }
    if (tone === 2) { g.strokeStyle = 'rgba(245,242,255,0.5)'; g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(cx - w * 0.45, by - 4 - i * h / 7); g.quadraticCurveTo(cx, by - 12 - i * h / 7 + 4, cx + w * 0.45, by - 3 - i * h / 7); g.stroke(); } }
    return (SPR[key] = c);
  }
  function boulderSprite(w, h, seed) {
    const key = 'b' + w + 'x' + h + seed; if (SPR[key]) return SPR[key];
    const r = mul32(seed * 17), c = cnv(w * 1.5, h * 1.5), g = c.getContext('2d'), cx = c.width / 2, by = c.height - 8;
    g.fillStyle = '#2f2a3d'; g.beginPath(); for (let i = 0; i <= 14; i++) { const a = Math.PI + i / 14 * Math.PI, m = 0.9 + r() * 0.18; const x = cx + Math.cos(a) * w * 0.5 * m, y = by + Math.sin(a) * h * m; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.fill();
    let gr = g.createLinearGradient(cx - w / 2, by - h, cx + w / 2, by); gr.addColorStop(0, 'rgba(160,150,190,0.30)'); gr.addColorStop(1, 'rgba(0,0,0,0.30)'); g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(240,236,255,0.30)'; g.beginPath(); g.ellipse(cx, by - h * 0.55, w * 0.46, h * 0.5, 0, 0, 7); g.fill();       // the silk blanket
    for (let i = 0; i < 12; i++) { const a = r() * 6.28; g.strokeStyle = 'rgba(248,245,255,' + (0.40 + r() * 0.35) + ')'; g.lineWidth = 1 + r() * 0.8; g.beginPath(); g.moveTo(cx + Math.cos(a) * w * 0.5, by - h * 0.2 + Math.sin(a) * h * 0.3); g.quadraticCurveTo(cx + (r() - 0.5) * w * 0.3, by - h * (0.7 + r() * 0.5), cx + Math.cos(a + 2.4) * w * 0.5, by - h * 0.2 + Math.sin(a + 2.4) * h * 0.3); g.stroke(); }
    g.strokeStyle = 'rgba(245,242,255,0.5)'; g.lineWidth = 0.9; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(cx + (r() - 0.5) * w * 0.6, by - h * 0.1); g.lineTo(cx + (r() - 0.5) * w * 1.4, by + 2); g.stroke(); }
    return (SPR[key] = c);
  }
  function sacSprite() {
    if (SPR.sac) return SPR.sac;
    const c = cnv(64, 84), g = c.getContext('2d');
    g.fillStyle = 'rgba(245,242,255,0.5)'; g.lineWidth = 1; g.strokeStyle = 'rgba(245,242,255,0.5)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(32 + (i - 2) * 4, 70); g.lineTo(32 + (i - 2) * 14, 82); g.stroke(); }
    const gr = g.createRadialGradient(26, 30, 3, 32, 44, 34); gr.addColorStop(0, '#fff4d2'); gr.addColorStop(0.5, '#e9cf92'); gr.addColorStop(1, '#a8803c'); g.fillStyle = gr; g.beginPath(); g.ellipse(32, 44, 26, 34, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(120,84,30,0.55)'; g.lineWidth = 1.2; g.stroke();
    g.strokeStyle = 'rgba(150,100,40,0.35)'; g.lineWidth = 1; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(14 + i * 9, 20 + (i % 2) * 8); g.quadraticCurveTo(32, 36 + i * 6, 20 + i * 8, 70); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(23, 28, 6, 11, -0.4, 0, 7); g.fill();
    g.strokeStyle = 'rgba(250,247,255,0.7)'; g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(10 + i * 9, 10 + (i % 3) * 3); g.quadraticCurveTo(32, 30 + i * 4, 54 - i * 9, 74); g.stroke(); }
    return (SPR.sac = c);
  }
  function archSprites() {
    if (SPR.archF) return;
    const AW = 340, AH = 262, cx = AW / 2, cy = 116, oR = [152, 106], iR = [96, 64], r = mul32(808);
    const F = cnv(AW, AH), g = F.getContext('2d'), B = cnv(AW, AH), b = B.getContext('2d');
    // back panel: the daylight beyond the gate
    b.save(); b.beginPath(); b.ellipse(cx, cy, iR[0], iR[1], 0, Math.PI, 0); b.lineTo(cx + iR[0], AH - 12); b.lineTo(cx - iR[0], AH - 12); b.closePath(); b.clip();
    let gr = b.createLinearGradient(0, cy - iR[1], 0, AH); gr.addColorStop(0, '#6f9ccc'); gr.addColorStop(0.55, '#b9d6ee'); gr.addColorStop(1, '#f1f7fc'); b.fillStyle = gr; b.fillRect(0, 0, AW, AH);
    gr = b.createRadialGradient(cx + 20, cy + 40, 4, cx + 20, cy + 40, 120); gr.addColorStop(0, 'rgba(255,252,236,0.9)'); gr.addColorStop(1, 'rgba(255,252,236,0)'); b.fillStyle = gr; b.fillRect(0, 0, AW, AH);
    b.fillStyle = '#5c7f94'; b.beginPath(); b.moveTo(0, AH - 80); for (let x = 0; x <= AW; x += 20) b.lineTo(x, AH - 90 - Math.sin(x * 0.04) * 14 - r() * 6); b.lineTo(AW, AH); b.lineTo(0, AH); b.closePath(); b.fill();
    b.fillStyle = '#35566a'; b.beginPath(); b.moveTo(0, AH - 40); for (let x = 0; x <= AW; x += 14) b.lineTo(x, AH - 52 - Math.sin(x * 0.08 + 2) * 10 - r() * 8); b.lineTo(AW, AH); b.lineTo(0, AH); b.closePath(); b.fill();
    for (const s of [-0.7, 0.5]) { b.fillStyle = '#243f4e'; b.beginPath(); const x0 = cx + s * 60; b.moveTo(x0, AH - 56); b.lineTo(x0 - 8, AH - 20); b.lineTo(x0 + 8, AH - 20); b.closePath(); b.fill(); }
    b.fillStyle = 'rgba(8,6,14,0.55)'; gr = b.createLinearGradient(cx - iR[0], 0, cx - iR[0] + 34, 0); gr.addColorStop(0, 'rgba(6,4,10,0.6)'); gr.addColorStop(1, 'rgba(6,4,10,0)'); b.fillStyle = gr; b.fillRect(cx - iR[0], 0, 40, AH);
    gr = b.createLinearGradient(cx + iR[0], 0, cx + iR[0] - 34, 0); gr.addColorStop(0, 'rgba(6,4,10,0.6)'); gr.addColorStop(1, 'rgba(6,4,10,0)'); b.fillStyle = gr; b.fillRect(cx + iR[0] - 40, 0, 40, AH);
    b.restore();
    // front: columns + a broken arch ring
    const stone = (x, y, w, h, shade) => { const base = 58 + shade * 26; g.fillStyle = 'rgb(' + (base + 8) + ',' + base + ',' + (base + 14) + ')'; rr(g, x + 1, y + 1, w - 2, h - 2, 3); g.fill(); g.fillStyle = 'rgba(255,240,255,0.10)'; g.fillRect(x + 3, y + 1, w - 6, 1.5); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 3, y + h - 3, w - 6, 2); };
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? cx - oR[0] : cx + iR[0], w = oR[0] - iR[0];
      for (let y = AH - 18; y > cy - 4; y -= 26) { const h = 24 + r() * 3; stone(x0, y - h, w, h, r()); if (r() < 0.6) { g.fillStyle = 'rgba(0,0,0,0.30)'; g.fillRect(x0 + w * (0.3 + r() * 0.4), y - h + 2, 2, h - 4); } }
      g.fillStyle = '#4b4258'; rr(g, x0 - 7, AH - 14, w + 14, 14, 3); g.fill(); g.fillStyle = 'rgba(255,240,255,0.18)'; g.fillRect(x0 - 6, AH - 14, w + 12, 2);
    }
    const N = 15;
    for (let i = 0; i < N; i++) {
      if (i >= 10 && i <= 12) continue;                                  // the broken stretch on the right
      const a0 = Math.PI + i / N * Math.PI, a1 = Math.PI + (i + 1) / N * Math.PI, sh = r(), base = 60 + sh * 28;
      g.fillStyle = 'rgb(' + (base + 8 | 0) + ',' + (base | 0) + ',' + (base + 14 | 0) + ')'; g.beginPath();
      g.moveTo(cx + Math.cos(a0) * iR[0], cy + Math.sin(a0) * iR[1]); g.lineTo(cx + Math.cos(a0) * oR[0], cy + Math.sin(a0) * oR[1]); g.lineTo(cx + Math.cos(a1) * oR[0], cy + Math.sin(a1) * oR[1]); g.lineTo(cx + Math.cos(a1) * iR[0], cy + Math.sin(a1) * iR[1]); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1.5; g.stroke();
      if (i === 7) { g.fillStyle = '#7a6a48'; g.fill(); }            // keystone, dull gold
    }
    g.fillStyle = 'rgba(70,118,76,0.55)'; g.beginPath(); g.ellipse(cx - 60, cy - oR[1] + 6, 40, 7, -0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + 30, cy - oR[1] + 2, 28, 5, 0.1, 0, 7); g.fill();
    for (let i = 0; i < 9; i++) { const x = cx - 130 + i * 30 + r() * 10, len = 10 + r() * 40; g.strokeStyle = 'rgba(66,116,72,0.8)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, cy - 40 + r() * 20); g.quadraticCurveTo(x + 4, cy - 20 + len * 0.5, x - 2, cy - 10 + len); g.stroke(); }
    for (const [x, y, w, h] of [[cx + 118, AH - 36, 38, 22], [cx + 140, AH - 18, 30, 16], [cx - 168, AH - 26, 34, 20], [cx + 70, AH - 14, 24, 14]]) { stone(x, y, w, h, r()); }
    SPR.archF = F; SPR.archB = B; SPR.archW = AW; SPR.archH = AH;
  }

  // s2.11: startup-cached painted weathered stone West Gate arch (density 2, seeded PRNG).
  // Used only while SurfaceSpell is ON; setOff / K / ?surface=off keeps the original s2.9 blocky arch.
  function paintedArchSprite() {
    if (SPR.archPaint) return SPR.archPaint;
    const D = 2, AW = 340, AH = 262, cx = AW / 2, cy = 116, oR = [152, 106], iR = [96, 64];
    const rnd = mul32(8081);
    const hash = (n, s) => { let x = Math.imul((n + (s | 0) * 19) | 0, 0x9E3779B1); x = Math.imul(x ^ (x >>> 16), 0x85EBCA6B); x = Math.imul(x ^ (x >>> 13), 0xC2B2AE35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
    const n2 = (x, y, s) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = hash(xi + yi * 197, s), b = hash(xi + 1 + yi * 197, s), c = hash(xi + (yi + 1) * 197, s), d = hash(xi + 1 + (yi + 1) * 197, s);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
    const fbm = (x, y, s) => n2(x, y, s) * 0.5 + n2(x * 2.13, y * 2.13, s + 11) * 0.25 + n2(x * 4.27, y * 4.27, s + 23) * 0.125 + n2(x * 8.1, y * 8.1, s + 37) * 0.0625;
    const rgb = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a) + ')';
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const BASE = [108, 90, 88], LIT = [168, 138, 124], SHD = [52, 42, 44], MOS = [62, 92, 66], WARM = [255, 176, 100], COOL = [150, 176, 220], MORT = [38, 30, 32], GOLD = [150, 128, 88];
    const F = cnv(AW * D, AH * D), g = F.getContext('2d');
    g.scale(D, D); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';

    function opening(ctx) {
      ctx.beginPath(); ctx.ellipse(cx, cy, iR[0], iR[1], 0, Math.PI, 0);
      ctx.lineTo(cx + iR[0], AH - 12); ctx.lineTo(cx - iR[0], AH - 12); ctx.closePath();
    }
    function stonePath(pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
    function edge(x0, y0, x1, y1, n, jag) {
      const pts = []; for (let i = 0; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t + (rnd() - 0.5) * jag, y0 + (y1 - y0) * t + (rnd() - 0.5) * jag]); } return pts;
    }
    function blockPts(x, y, w, h, jag) {
      return edge(x, y, x + w, y, 5, jag).concat(edge(x + w, y, x + w, y + h, 4, jag), edge(x + w, y + h, x, y + h, 5, jag), edge(x, y + h, x, y, 4, jag));
    }
    function paintStone(pts, shade, opt) {
      opt = opt || {};
      let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
      for (const p of pts) { if (p[0] < minx) minx = p[0]; if (p[1] < miny) miny = p[1]; if (p[0] > maxx) maxx = p[0]; if (p[1] > maxy) maxy = p[1]; }
      let col = mix(mix(SHD, BASE, 0.4 + shade * 0.6), LIT, shade * 0.42);
      if (opt.tint) col = mix(col, opt.tint, opt.tintK || 0.25);
      stonePath(pts); g.fillStyle = rgb(col); g.fill();
      const gr = g.createLinearGradient(minx, miny, maxx, maxy);
      gr.addColorStop(0, rgb(LIT, 0.20 + shade * 0.12)); gr.addColorStop(0.5, rgb(col, 0)); gr.addColorStop(1, rgb(SHD, 0.40));
      g.fillStyle = gr; g.fill();
      g.strokeStyle = rgb(MORT, 0.78); g.lineWidth = 1.1 + rnd() * 0.55; g.lineJoin = 'round'; g.stroke();
      g.save(); stonePath(pts); g.clip();
      const nD = 5 + (rnd() * 7 | 0);
      for (let i = 0; i < nD; i++) {
        const dx = minx + rnd() * (maxx - minx), dy = miny + rnd() * (maxy - miny), rad = 2 + rnd() * 7;
        const dab = rnd() < 0.5 ? mix(col, SHD, 0.25 + rnd() * 0.35) : mix(col, LIT, 0.2 + rnd() * 0.4);
        g.fillStyle = rgb(dab, 0.26 + rnd() * 0.25);
        g.beginPath(); g.ellipse(dx, dy, rad, rad * (0.45 + rnd() * 0.55), (rnd() - 0.5) * 1.4, 0, 7); g.fill();
      }
      if (rnd() < 0.5) {
        g.strokeStyle = rgb(SHD, 0.32 + rnd() * 0.28); g.lineWidth = 0.65; g.beginPath();
        let ax = minx + rnd() * (maxx - minx), ay = miny + rnd() * (maxy - miny); g.moveTo(ax, ay);
        for (let k = 0; k < 3 + (rnd() * 3 | 0); k++) { ax += (rnd() - 0.5) * 11; ay += 3 + rnd() * 8; g.lineTo(ax, ay); }
        g.stroke();
      }
      g.restore();
    }

    // plinths + stacked pillar courses (right pillar is broken mid-rise, with rubble)
    function pillar(side) {
      const x0 = side < 0 ? cx - oR[0] - 6 : cx + iR[0] - 2, w = oR[0] - iR[0] + 10, broken = side > 0;
      const topY = broken ? (cy + 22 + rnd() * 14) : (cy - 10);
      paintStone(blockPts(x0 - 9, AH - 18, w + 18, 16, 2.3), 0.32);
      paintStone(blockPts(x0 - 5, AH - 30, w + 10, 14, 1.9), 0.44);
      let y = AH - 30;
      while (y > topY + 6) {
        const h = 19 + rnd() * 9, ww = w + (rnd() - 0.5) * 5, xx = x0 + (rnd() - 0.5) * 3 + (w - ww) / 2;
        if (broken && y - h < topY) {
          const pts = blockPts(xx, topY - 2, ww, y - topY + 3, 3.4);
          for (let i = 0; i < pts.length; i++) if (pts[i][1] < topY + 10) pts[i][1] += (rnd() - 0.15) * 12;
          paintStone(pts, 0.22 + rnd() * 0.35);
          break;
        }
        paintStone(blockPts(xx, y - h, ww, h + 1.3, 2.05), 0.28 + rnd() * 0.48);
        y -= h - 1;
      }
      if (broken) {
        for (let i = 0; i < 7; i++) {
          const rw = 9 + rnd() * 18, rh = 6 + rnd() * 12;
          paintStone(blockPts(x0 - 4 + rnd() * (w + 8), AH - 26 - rnd() * 40, rw, rh, 2.5), 0.18 + rnd() * 0.4);
        }
      }
    }
    pillar(-1); pillar(1);

    // voussoirs (skip a broken stretch on the right) + a warm keystone
    const N = 15;
    for (let i = 0; i < N; i++) {
      if (i >= 10 && i <= 12) continue;
      const a0 = Math.PI + (i / N) * Math.PI + (rnd() - 0.5) * 0.03;
      const a1 = Math.PI + ((i + 1) / N) * Math.PI + (rnd() - 0.5) * 0.03;
      const inM = 0.97 + rnd() * 0.05, outM = 1.015 + rnd() * 0.055;
      const pt = (ang, rx, ry, j) => [cx + Math.cos(ang) * rx + (rnd() - 0.5) * j, cy + Math.sin(ang) * ry + (rnd() - 0.5) * j];
      const pts = [
        pt(a0, iR[0] * inM, iR[1] * inM, 1.6),
        pt(a0, oR[0] * outM, oR[1] * outM, 2.3),
        pt((a0 + a1) / 2, oR[0] * (outM + 0.012), oR[1] * (outM + 0.012), 2.6),
        pt(a1, oR[0] * outM, oR[1] * outM, 2.3),
        pt(a1, iR[0] * inM, iR[1] * inM, 1.6),
        pt((a0 + a1) / 2, iR[0] * (inM - 0.012), iR[1] * (inM - 0.012), 1.5)
      ];
      const isKey = i === 7;
      paintStone(pts, isKey ? 0.72 : 0.3 + rnd() * 0.46, isKey ? { tint: GOLD, tintK: 0.32 } : null);
    }
    // jagged broken ends where voussoirs are missing
    for (const i of [9.7, 13.15]) {
      const a = Math.PI + (i / N) * Math.PI, rx = (iR[0] + oR[0]) / 2, ry = (iR[1] + oR[1]) / 2;
      const bx = cx + Math.cos(a) * rx, by = cy + Math.sin(a) * ry;
      paintStone(blockPts(bx - 10, by - 7, 18 + rnd() * 8, 12 + rnd() * 8, 3.0), 0.25 + rnd() * 0.3);
    }

    // punch the arch opening so the misty ridge vista stays visible
    g.save(); g.globalCompositeOperation = 'destination-out'; opening(g); g.fill(); g.restore();

    // pixel pass: flagstone grain, moss in crevices, cool moon on the inner edge, warm torch on the inner-right
    const im = g.getImageData(0, 0, F.width, F.height), P = im.data, PW = F.width, PH = F.height;
    const aAt = (x, y) => (x < 0 || y < 0 || x >= PW || y >= PH) ? 0 : P[(y * PW + x) * 4 + 3];
    const inOpen = (lx, ly) => {
      if (ly >= AH - 12) return false;
      if (ly >= cy) return lx > (cx - iR[0]) && lx < (cx + iR[0]);
      const dx = (lx - cx) / iR[0], dy = (ly - cy) / iR[1];
      return dx * dx + dy * dy < 1;
    };
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const i = (y * PW + x) * 4; if (P[i + 3] < 10) continue;
      const lx = x / D, ly = y / D;
      const grn = fbm(lx * 0.17, ly * 0.17, 9) - 0.5;
      P[i] = clamp(P[i] + grn * 20, 0, 255); P[i + 1] = clamp(P[i + 1] + grn * 17, 0, 255); P[i + 2] = clamp(P[i + 2] + grn * 14, 0, 255);
      const luma = P[i] * 0.3 + P[i + 1] * 0.5 + P[i + 2] * 0.2, mossN = fbm(lx * 0.07, ly * 0.09, 21);
      if (luma < 82 && mossN > 0.55) {
        const mk = Math.min(1, (mossN - 0.55) * 2.2);
        P[i] = P[i] * (1 - mk * 0.72) + MOS[0] * mk * 0.72;
        P[i + 1] = P[i + 1] * (1 - mk * 0.72) + MOS[1] * mk * 0.72;
        P[i + 2] = P[i + 2] * (1 - mk * 0.72) + MOS[2] * mk * 0.72;
      }
      const edge = aAt(x - 2, y) < 8 || aAt(x + 2, y) < 8 || aAt(x, y - 2) < 8 || aAt(x, y + 2) < 8;
      if (edge) {
        const toward = inOpen(lx + (inOpen(lx + 2, ly) ? 2 : inOpen(lx - 2, ly) ? -2 : 0), ly + (inOpen(lx, ly + 2) ? 2 : 0));
        if (toward || inOpen(lx + 1.5, ly) || inOpen(lx - 1.5, ly) || inOpen(lx, ly + 1.5) || inOpen(lx, ly - 1.5)) {
          const warmK = sstep(cx - 10, cx + 80, lx) * sstep(cy - 40, AH - 40, ly);
          const coolK = (1 - warmK) * 0.85;
          P[i] = clamp(P[i] + COOL[0] * 0.22 * coolK + WARM[0] * 0.28 * warmK - 8, 0, 255);
          P[i + 1] = clamp(P[i + 1] + COOL[1] * 0.22 * coolK + WARM[1] * 0.22 * warmK - 8, 0, 255);
          P[i + 2] = clamp(P[i + 2] + COOL[2] * 0.28 * coolK + WARM[2] * 0.14 * warmK - 8, 0, 255);
        }
      }
    }
    g.putImageData(im, 0, 0);

    // fill the opening with a SurfaceSpell-matching misty ridge vista (same depth as the frame, so the window never shows the floor)
    g.save(); opening(g); g.clip();
    (function paintVista() {
      const w = AW, h = AH, vr = mul32(9091);
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#9a98ac'); sky.addColorStop(0.5, '#ddd2c6'); sky.addColorStop(1, '#f4e4cc');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      const sun = g.createRadialGradient(w * 0.58, h * 0.55, 2, w * 0.58, h * 0.55, w * 0.42);
      sun.addColorStop(0, 'rgba(255,246,224,0.95)'); sun.addColorStop(1, 'rgba(255,240,215,0)'); g.fillStyle = sun; g.fillRect(0, 0, w, h);
      const layers = [['#c4bdc8', 0.48, 0.11], ['#a89fb0', 0.58, 0.13], ['#8a8296', 0.69, 0.14], ['#6e667c', 0.80, 0.11]];
      layers.forEach(([col, base, amp], li) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= w; x += 2) {
          const n = fbm(x * 0.018 + li * 13, 30 + li, 40 + li), ridge = 1 - Math.abs(fbm(x * 0.009 + li * 7, 50 + li, 60 + li) * 2 - 1);
          g.lineTo(x, h * base - (n * 0.5 + ridge * 0.9) * amp * h);
        }
        g.lineTo(w, h); g.closePath(); g.fill();
        const mist = g.createLinearGradient(0, h * (base - amp * 0.2), 0, h * (base + 0.12));
        mist.addColorStop(0, 'rgba(236,228,222,0)'); mist.addColorStop(1, 'rgba(236,228,222,' + (0.5 - li * 0.08) + ')');
        g.fillStyle = mist; g.fillRect(0, h * (base - amp), w, h * (amp + 0.2));
      });
      // soft inner contact shadow so the vista sits behind the stone jambs
      for (const [x0, x1] of [[cx - iR[0], cx - iR[0] + 36], [cx + iR[0], cx + iR[0] - 36]]) {
        const gr = g.createLinearGradient(x0, 0, x1, 0);
        gr.addColorStop(0, 'rgba(6,4,10,0.58)'); gr.addColorStop(1, 'rgba(6,4,10,0)');
        g.fillStyle = gr; g.fillRect(Math.min(x0, x1), 0, 36, h);
      }
      const vg = g.createLinearGradient(0, cy - iR[1], 0, cy - iR[1] + 28);
      vg.addColorStop(0, 'rgba(6,4,10,0.35)'); vg.addColorStop(1, 'rgba(6,4,10,0)');
      g.fillStyle = vg; g.fillRect(0, 0, w, cy + 8);
      const bg = g.createLinearGradient(0, AH - 40, 0, AH - 12);
      bg.addColorStop(0, 'rgba(6,4,10,0)'); bg.addColorStop(1, 'rgba(6,4,10,0.18)');
      g.fillStyle = bg; g.fillRect(0, AH - 40, w, 40);
    })();
    g.restore();

    // hanging moss / vines + pale silk wisps (drawn after the grain so they stay crisp)
    g.save();
    function vine(x0, y0, len, lean, wide) {
      g.strokeStyle = rgb([48, 78, 52], 0.82); g.lineWidth = wide; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + lean * 0.45, y0 + len * 0.45, x0 + lean, y0 + len); g.stroke();
      for (let k = 0; k < 3 + (rnd() * 3 | 0); k++) {
        const t = 0.15 + rnd() * 0.7, vx = x0 + lean * t * t, vy = y0 + len * t;
        g.fillStyle = rgb(mix(MOS, [40, 70, 46], rnd()), 0.7 + rnd() * 0.25);
        g.beginPath(); g.ellipse(vx + (rnd() - 0.5) * 4, vy, 2.2 + rnd() * 2.4, 3.4 + rnd() * 3.2, (rnd() - 0.5) * 0.8, 0, 7); g.fill();
      }
    }
    for (let i = 0; i < 7; i++) vine(cx - 90 + i * 22 + rnd() * 8, cy - oR[1] + 8 + rnd() * 10, 16 + rnd() * 36, (rnd() - 0.55) * 14, 1.3 + rnd() * 0.8);
    for (let i = 0; i < 4; i++) vine(cx - oR[0] + 10 + rnd() * 30, cy + 10 + i * 28 + rnd() * 10, 18 + rnd() * 24, 6 + rnd() * 10, 1.2 + rnd() * 0.6);
    g.strokeStyle = 'rgba(236,230,252,0.42)'; g.lineWidth = 0.9; g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const x0 = cx - 70 + i * 28 + rnd() * 8, y0 = cy - 70 + rnd() * 16, len = 22 + rnd() * 40, sw = (rnd() - 0.5) * 16;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + sw * 0.5, y0 + len * 0.5, x0 + sw, y0 + len); g.stroke();
    }
    g.restore();

    F.lw = AW; F.lh = AH;
    return (SPR.archPaint = F);
  }

  function scoutSprite() {
    if (SPR.scout) return SPR.scout;
    const c = cnv(64, 128), g = c.getContext('2d'), r = mul32(33);
    for (const s of [-1, 1]) { g.strokeStyle = 'rgba(240,238,255,0.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(32 + s * 8, 34); g.quadraticCurveTo(32 + s * 22, 14, 32 + s * 26, 0); g.stroke(); }
    g.fillStyle = '#3a2f2a'; for (const s of [-1, 1]) { rr(g, 32 + s * 7 - 6, 112, 12, 12, 3); g.fill(); }
    let gr = g.createLinearGradient(14, 0, 50, 0); gr.addColorStop(0, '#f2eef9'); gr.addColorStop(0.55, '#d8d2e8'); gr.addColorStop(1, '#a9a2c0'); g.fillStyle = gr;
    g.beginPath(); g.ellipse(32, 24, 11, 13, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(15, 40); g.quadraticCurveTo(14, 34, 22, 34); g.lineTo(42, 34); g.quadraticCurveTo(50, 34, 49, 42); g.lineTo(47, 110); g.quadraticCurveTo(32, 118, 17, 110); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(80,72,110,0.55)'; g.lineWidth = 1.2; for (let y = 38; y < 112; y += 7) { g.beginPath(); g.moveTo(16, y + (r() - 0.5) * 3); g.quadraticCurveTo(32, y + 6 + (r() - 0.5) * 4, 48, y - 1 + (r() - 0.5) * 3); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 0.9; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(16 + r() * 32, 36 + r() * 70); g.lineTo(16 + r() * 32, 40 + r() * 70); g.stroke(); }
    g.fillStyle = 'rgba(30,24,50,0.28)'; g.beginPath(); g.ellipse(28, 23, 2.6, 3.4, 0, 0, 7); g.ellipse(36, 23, 2.6, 3.4, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(30,24,50,0.18)'; g.beginPath(); g.ellipse(32, 31, 4, 2, 0, 0, 7); g.fill();
    return (SPR.scout = c);
  }
  // near-black foreground silhouettes, blurred (depth of field)
  function fgSprite(kind, w, h, seed) {
    const key = 'f' + kind + w + 'x' + h + seed; if (SPR[key]) return SPR[key];
    const pad = 12, r = mul32(seed * 13 + w), c = cnv(w + pad * 2, h + pad * 2), g = c.getContext('2d'), t = cnv(c.width, c.height), a = t.getContext('2d');
    a.fillStyle = '#06050b';
    if (kind === 'pillar') { a.beginPath(); a.moveTo(pad, h + pad); a.lineTo(pad + w * 0.06, pad + 30); a.lineTo(pad + w * 0.18, pad); a.lineTo(pad + w * 0.82, pad); a.lineTo(pad + w * 0.94, pad + 30); a.lineTo(pad + w, h + pad); a.closePath(); a.fill();
      const gr = a.createLinearGradient(pad, 0, pad + w, 0); gr.addColorStop(0, 'rgba(70,60,110,0.30)'); gr.addColorStop(0.3, 'rgba(70,60,110,0)'); a.fillStyle = gr; a.fillRect(pad, pad, w, h); }
    else { for (let i = 0; i < 3; i++) { const ww = w * (i === 1 ? 0.5 : 0.34), x0 = pad + (i === 0 ? 0 : i === 1 ? w * 0.28 : w * 0.64), hh = h * (i === 1 ? 1 : 0.55 + r() * 0.2); a.beginPath(); a.moveTo(x0, pad - 4); a.lineTo(x0 + ww, pad - 4); a.lineTo(x0 + ww * 0.5 + (r() - 0.5) * 8, pad + hh); a.closePath(); a.fill(); }
      a.fillStyle = 'rgba(70,60,110,0.25)'; a.fillRect(pad + w * 0.3, pad, 3, h * 0.6); }
    if ('filter' in g) g.filter = 'blur(2.4px)'; g.drawImage(t, 0, 0); if ('filter' in g) g.filter = 'none';
    c.padY = pad; return (SPR[key] = c);
  }
  function rimTile() {
    if (SPR.rim) return SPR.rim;
    const w = 900, h = 120, pad = 10, r = mul32(404), c = cnv(w, h), g = c.getContext('2d'), t = cnv(w, h), a = t.getContext('2d');
    a.fillStyle = '#06050b'; a.beginPath(); a.moveTo(0, h); let x = 0; a.lineTo(0, h - 28);
    while (x < w) { const dx = 26 + r() * 50, hh = 22 + r() * 56; a.quadraticCurveTo(x + dx * 0.5, h - hh - 20, x + dx, h - 20 - r() * 30); x += dx; } a.lineTo(w, h); a.closePath(); a.fill();
    if ('filter' in g) g.filter = 'blur(3px)'; g.drawImage(t, 0, 0); g.drawImage(t, -w, 0); g.drawImage(t, w, 0); if ('filter' in g) g.filter = 'none';
    return (SPR.rim = c);
  }
  function canopySprite() {
    if (SPR.canopy) return SPR.canopy;
    const w = 520, h = 210, c = cnv(w, h), g = c.getContext('2d'), r = mul32(606), cx = w / 2;
    const edge = (u) => { const m = Math.abs(u - 0.5) * 2; return 60 + (1 - m * m) * 120 + Math.abs(Math.sin(u * Math.PI * 7)) * -26 + 26; };
    let gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(236,230,252,0.58)'); gr.addColorStop(0.7, 'rgba(236,230,252,0.30)'); gr.addColorStop(1, 'rgba(236,230,252,0.06)'); g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, 0); for (let i = 0; i <= 56; i++) { const u = i / 56; g.lineTo(u * w, edge(u)); } g.lineTo(w, 0); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(250,248,255,0.55)'; g.lineWidth = 1; for (let i = 0; i <= 20; i++) { const u = i / 20; g.beginPath(); g.moveTo(cx + (u - 0.5) * 120, 0); g.quadraticCurveTo(u * w + (r() - 0.5) * 10, edge(u) * 0.55, u * w, edge(u)); g.stroke(); }
    g.strokeStyle = 'rgba(250,248,255,0.4)'; g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i <= 56; i++) { const u = i / 56; i ? g.lineTo(u * w, edge(u)) : g.moveTo(0, edge(0)); } g.stroke();
    for (let i = 0; i < 7; i++) { const u = (i + 0.5) / 7; g.strokeStyle = 'rgba(250,248,255,0.5)'; g.beginPath(); g.moveTo(u * w, edge(u)); g.lineTo(u * w + (r() - 0.5) * 6, edge(u) + 16 + r() * 22); g.stroke(); }
    return (SPR.canopy = c);
  }
  const DOT = (() => { const c = cnv(16, 16), g = c.getContext('2d'), gr = g.createRadialGradient(8, 8, 0, 8, 8, 8); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 16); return c; })();

  // ------------------------------------------------------------------ state (look only)
  const S = { dr: [], ch: [], fade: [], motes: [], cd: 0, lastDust: -99, t: 0, sw: new Map() };
  function toneAt(x) { return x < LA.zones[1].x0 ? 0 : x < LA.zones[2].x0 ? 1 : 2; }
  Lair.reset = function () { S.dr.forEach(d => { d.a = 0; d.v = 0; }); S.ch.forEach(d => { d.a = 0; d.v = 0; }); S.fade.fill(1); Cave.dip = 0; S.lastDust = -99; };
  Lair.init = function (env) {
    E = env; LA = env.LAIR;
    try {
      archSprites(); paintedArchSprite(); scoutSprite(); sacSprite(); canopySprite(); rimTile();
      S.dr = LA.drapes.map(() => ({ a: 0, v: 0 })); S.ch = LA.chains.map(() => ({ a: 0, v: 0 })); S.fade = LA.fg.map(() => 1);
      const r = mul32(2026); S.motes = LA.shafts.map(() => Array.from({ length: 34 }, () => ({ u: r(), v: r() - 0.5, sp: 0.0006 + r() * 0.0014, ph: r() * 6.28, sz: 1.4 + r() * 2.2 })));
      Lair.ok = true;
    } catch (e) { Lair.err = String(e && e.message || e); Lair.ok = false; }
    return Lair.ok;
  };
  // per game tick: sway physics (drapes + chains react to the Queen brushing past), light dip decay, foreground fade
  Lair.step = function (G, CAM) {
    if (!Lair.ok) return; S.t++;
    const W = E.W, q = G.queen, [qsx, qsy] = E.px(q.x, q.y), moving = Math.hypot(q.fx, q.fy) > 0 && S.qx != null && Math.abs(q.x - S.qx) + Math.abs(q.y - S.qy) > 0.01;
    S.qx = q.x; S.qy = q.y;
    const wind = (i, t) => Math.sin(t * 0.017 + i * 1.7) * 0.0009 + Math.sin(t * 0.0071 + i * 0.6) * 0.0006;
    LA.drapes.forEach((d, i) => {
      const s = S.dr[i], sx = W / 2 + (d[0] - CAM.x) * 1.2, dx = qsx - sx, reach = d[3] * 0.5 + 70;
      if (moving && Math.abs(dx) < reach && qsy < 400) s.v += -Math.sign(dx || 1) * 0.0075 * (1 - Math.abs(dx) / reach) * (0.5 + 0.5 * (d[1] / 100));
      s.v += -s.a * 0.012 - s.v * 0.035 + wind(i, S.t); s.a = clamp(s.a + s.v, -0.6, 0.6);
    });
    LA.chains.forEach((d, i) => { const s = S.ch[i], sx = W / 2 + (d[0] - CAM.x) * 1.15, dx = qsx - sx; if (moving && Math.abs(dx) < 80 && qsy < 330) s.v += -Math.sign(dx || 1) * 0.004 * (1 - Math.abs(dx) / 80); s.v += -s.a * 0.01 - s.v * 0.025 + wind(i + 9, S.t) * 0.6; s.a = clamp(s.a + s.v, -0.5, 0.5); });
    // foreground silhouettes fade when the Queen or a hero stands behind them
    const actors = [[qsx, qsy]]; for (const h of G.heroes) actors.push(E.px(h.x, h.y));
    LA.fg.forEach((f, i) => {
      const sx = W / 2 + (f[1] - CAM.x) * 1.4, hw = f[2] / 2 + 26; let hit = false;
      for (const [ax, ay] of actors) if (Math.abs(ax - sx) < hw && ay > 110 && (f[0] === 'pillar' || ay < f[3] + 70)) { hit = true; break; }
      S.fade[i] += ((hit ? 0.18 : 1) - S.fade[i]) * 0.12;
    });
    Cave.dip *= 0.93; if (Cave.dip < 0.002) Cave.dip = 0;
  };
  Lair.react = function (kind, wx, wy) {       // strikes dim the light a touch, shake dust loose and kick the nearest drapes
    if (!Lair.ok) return;
    const P = { bite: 0.10, silk: 0.05, snap: 0.08, hatch: 0.12, steal: 0.30 }[kind] || 0.04; Cave.dip = Math.min(0.6, Cave.dip + P);
    LA.drapes.forEach((d, i) => { const dx = Math.abs(d[0] - wx); if (dx < 520) S.dr[i].v += (((i * 7 + S.t) % 2) ? 1 : -1) * P * 0.05 * (1 - dx / 520); });
    if (S.t - S.lastDust > 14) { S.lastDust = S.t; Cave.dust(wx, kind === 'steal' ? 10 : kind === 'bite' ? 3 : kind === 'silk' ? 2 : 5); }
  };

  // ------------------------------------------------------------------ set pieces (y-sorted with the actors)
  Lair.sprites = function (list, ctx) {
    const W = E.W, vis = (wx, wy, w) => { const sx = E.px(wx, wy)[0], hw = w * E.kOf(wy) * 0.8 + 40; return sx > -hw && sx < W + hw; };
    const put = (img, wx, wy, w, h, ax, ay, extra) => {          // draw `img` (k=1 size w x h) with its anchor (ax, ay in img px) on the floor point
      if (!vis(wx, wy, w)) return;
      list.push({ y: wy + (extra || 0), draw() { const [sx, sy] = E.px(wx, wy), k = E.kOf(wy); ctx.imageSmoothingEnabled = true; ctx.drawImage(img, sx - ax * k, sy - ay * k, w * k, h * k); } });
    };
    const g = LA.gate, AW = SPR.archW, AH = SPR.archH;
    if (Lair.usePaintedArch && SPR.archPaint) {
      // vista plate already sits in the opening (SurfaceSpell); painted frame only
      put(SPR.archPaint, g.x, g.y + 16, AW, AH, AW / 2, AH - 6, 0);
    } else {
      put(SPR.archB, g.x, g.y - 30, AW, AH, AW / 2, AH - 8, 0);
      put(SPR.archF, g.x, g.y + 16, AW, AH, AW / 2, AH - 6, 0);
    }
    for (const [x, y, w, h, seed] of LA.pillars) { if (!vis(x, y, w * 1.5)) continue; const img = pillarSprite(w, h, seed, x > LA.zones[1].x0); list.push({ y, draw() { const [sx, sy] = E.px(x, y), k = E.kOf(y); E.shadow(x, y, w * 0.7, 0.9); ctx.drawImage(img, sx - img.width / 2 * k, sy - (h + 6) * k, img.width * k, img.height * k); } }); }
    for (const [x, y, w, h, seed] of LA.stalagmites) { if (!vis(x, y, w * 1.4)) continue; const img = stalagSprite(w, h, seed, toneAt(x)); list.push({ y, draw() { const [sx, sy] = E.px(x, y), k = E.kOf(y); ctx.fillStyle = 'rgba(6,3,10,0.45)'; ctx.beginPath(); ctx.ellipse(sx + 3 * k, sy + 1, w * 0.62 * k, w * 0.2 * k, 0, 0, 7); ctx.fill(); ctx.drawImage(img, sx - img.width / 2 * k, sy - (h - 2) * k - 14 * k + 8 * k, img.width * k, img.height * k); } }); }
    for (const [x, y, w, h, seed] of LA.boulders) { if (!vis(x, y, w * 1.5)) continue; const img = boulderSprite(w, h, seed); list.push({ y, draw() { const [sx, sy] = E.px(x, y), k = E.kOf(y); ctx.fillStyle = 'rgba(6,3,10,0.45)'; ctx.beginPath(); ctx.ellipse(sx + 4 * k, sy + 2, w * 0.6 * k, w * 0.2 * k, 0, 0, 7); ctx.fill(); ctx.drawImage(img, sx - img.width / 2 * k, sy - (img.height - 8) * k, img.width * k, img.height * k); } }); }
    // the cocooned scout (a faint struggle), standing wrapped beside the dropped torch
    { const s = LA.scout; if (vis(s.x, s.y, 60)) list.push({ y: s.y, draw() { const [sx, sy] = E.px(s.x, s.y), k = E.kOf(s.y) * 1.25, img = SPR.scout, wig = Math.sin(S.t * 0.03) * 0.012; E.shadow(s.x, s.y, 14, 1);
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(wig + 0.04); ctx.drawImage(img, -img.width / 2 * k, -(img.height - 6) * k, img.width * k, img.height * k); ctx.restore(); } }); }
    // breathing egg sacs around the nest
    for (const [x, y, w, h, ph] of LA.sacs) { if (!vis(x, y, w, 60)) continue; list.push({ y, draw() { const [sx, sy] = E.px(x, y), k = E.kOf(y), br = 1 + 0.06 * Math.sin(S.t * 0.045 + ph), sw = w * k * (2 - br), sh = h * k * br; E.shadow(x, y, w * 0.55, 0.8); ctx.drawImage(sacSprite(), sx - sw / 2, sy - sh + 3 * k, sw, sh * 1.12); } }); }
  };
  Lair.setClock = function (t) { S.t = t; };
  // s2.9: the pillars as shadow casters for the Paint & Camera Kit's Depthspell (screen px, feet = ground point; img cropped so its bottom IS the feet). Look only.
  const CROP = new Map();
  Lair.casters = function () {
    const out = []; if (!Lair.ok) return out; const W = E.W;
    for (const [x, y, w, h, seed] of LA.pillars) {
      const [sx, sy] = E.px(x, y), k = E.kOf(y); if (sx < -w * 3 || sx > W + w * 3) continue;
      const img = pillarSprite(w, h, seed, x > LA.zones[1].x0); let c = CROP.get(img);
      if (!c) { c = cnv(img.width, h + 6); c.getContext('2d').drawImage(img, 0, 0); CROP.set(img, c); }
      out.push({ x: sx, y: sy, w: img.width * k, h: (h + 6) * k, img: c, len: 0.5, soft: 0.9, name: 'pillar' + seed });
    }
    return out;
  };

  // ------------------------------------------------------------------ overhead layer that the cave light reaches: chains + the nest's silk canopy
  Lair.drawOverheadLit = function (ctx, t) {
    const W = E.W, cam = E.CAM.x;
    LA.chains.forEach((c, i) => {
      const sx = W / 2 + (c[0] - cam) * 1.15; if (sx < -40 || sx > W + 40) return; const st = S.ch[i], len = c[1], n = Math.round(len / 10), ang = st.a;
      let x = sx, y = -8;
      for (let k = 0; k < n; k++) { const a = ang * (0.4 + 0.6 * k / n); const nx = x + Math.sin(a) * 10, ny = y + Math.cos(a) * 10; ctx.save(); ctx.translate((x + nx) / 2, (y + ny) / 2); ctx.rotate(-Math.atan2(nx - x, ny - y));
        ctx.fillStyle = '#2a2531'; ctx.strokeStyle = 'rgba(160,150,190,0.55)'; ctx.lineWidth = 1.2; if (k % 2) { ctx.beginPath(); ctx.ellipse(0, 0, 3.4, 6.2, 0, 0, 7); ctx.fill(); ctx.stroke(); } else { rr(ctx, -3.2, -5.4, 6.4, 10.8, 3); ctx.fill(); ctx.stroke(); } ctx.restore(); x = nx; y = ny; }
      ctx.fillStyle = '#2a2531'; ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.lineTo(x + 2, y + 14); ctx.quadraticCurveTo(x, y + 18, x - 2, y + 14); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(160,150,190,0.5)'; ctx.stroke();
    });
    { const ec = E.C.eggs.center, sx = W / 2 + (ec.x - cam) * 1.12; if (sx > -300 && sx < W + 300) { const img = SPR.canopy, sw = 1 + 0.02 * Math.sin(t * 0.02), dx = 6 * Math.sin(t * 0.013);
      ctx.save(); ctx.globalAlpha = 0.65; ctx.drawImage(img, sx - img.width / 2 * sw + dx, -6, img.width * sw, img.height); ctx.restore(); } }
  };

  // ------------------------------------------------------------------ air: dust motes inside the beams only, then web drapes (pale silk glints, parallax 1.2)
  Lair.drawAir = function (ctx, t, strength) {
    if (!Lair.ok) return; const W = E.W, cam = E.CAM.x;
    if (strength > 0.12) {
      const geo = Cave.shaftGeom(cam); ctx.save(); ctx.globalCompositeOperation = 'lighter';
      geo.forEach((s, si) => {
        const dx = s.bx - s.ax, dy = s.by - s.ay, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, col = s.c;
        if (Math.min(s.ax, s.bx) > W + 200 || Math.max(s.ax, s.bx) < -200) return;
        for (const m of S.motes[si]) {
          const u = (m.u + t * m.sp) % 1, wd = (0.275 + 0.225 * u) * s.w, v = m.v + 0.05 * Math.sin(t * 0.012 + m.ph);
          if (Math.abs(v) > 0.5) continue;
          const env = Math.pow(Math.sin(Math.PI * u), 0.7) * Math.pow(1 - Math.pow(Math.abs(2 * v), 2.4), 1.2), tw = 0.55 + 0.45 * Math.sin(t * 0.05 + m.ph * 3);
          const x = s.ax + dx * u + nx * v * wd * 2 + Math.sin(t * 0.01 + m.ph) * 3, y = s.ay + dy * u + ny * v * wd * 2 + Math.cos(t * 0.013 + m.ph) * 2, sz = m.sz * (0.8 + 0.4 * u) * 2.4;
          ctx.globalAlpha = Math.min(0.9, env * tw * 0.8 * strength); ctx.fillStyle = col; ctx.drawImage(DOT, x - sz / 2, y - sz / 2, sz, sz);
        }
      });
      ctx.restore();
    }
    // web drapes
    ctx.save(); ctx.lineCap = 'round';
    LA.drapes.forEach((d, i) => {
      const sx = W / 2 + (d[0] - cam) * 1.2; if (sx < -d[3] - 40 || sx > W + d[3] + 40) return; const st = S.dr[i], n = d[2], len = d[1], wd = d[3], r = mul32(d[0] * 3 + 5);
      const pts = [];
      for (let j = 0; j < n; j++) { const u = n > 1 ? j / (n - 1) - 0.5 : 0, L = len * (0.62 + 0.38 * r()), bend = st.a * (0.55 + 0.45 * j / n); pts.push([sx + u * wd * 0.35, -4, sx + u * wd + Math.sin(bend) * L, L * Math.cos(bend * 0.8), sx + u * wd * 0.7 + Math.sin(bend * 0.6) * L * 0.4, L * 0.45]); }
      const ga = 0.30 + 0.12 * strength;
      for (let j = 0; j < n - 1; j++) {        // cross threads between neighbouring strands
        const a = pts[j], b = pts[j + 1]; ctx.strokeStyle = 'rgba(236,232,252,' + (ga * 0.55).toFixed(3) + ')'; ctx.lineWidth = 0.8;
        for (let f = 0.28; f < 0.95; f += 0.2 + 0.05 * (j % 2)) { const ax = a[0] + (a[2] - a[0]) * f * 0.98, ay = a[1] + (a[3] - a[1]) * f, bx = b[0] + (b[2] - b[0]) * f * 0.98, by = b[1] + (b[3] - b[1]) * f; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + 5, bx, by); ctx.stroke(); }
      }
      for (const p of pts) { const gr = ctx.createLinearGradient(0, p[1], 0, p[3]); gr.addColorStop(0, 'rgba(244,240,255,' + ga + ')'); gr.addColorStop(1, 'rgba(244,240,255,0.04)'); ctx.strokeStyle = gr; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo(p[4], p[5], p[2], p[3]); ctx.stroke(); }
    });
    ctx.restore();
  };

  // ------------------------------------------------------------------ foreground: near-black blurred silhouettes at parallax 1.4 + a rock rim at 1.45
  Lair.drawForeground = function (ctx, G, strength) {
    if (!Lair.ok) return; const W = E.W, H = E.H, cam = E.CAM.x;
    LA.fg.forEach((f, i) => {
      const [kind, x, w, h] = f, sx = W / 2 + (x - cam) * 1.4; if (sx < -w - 60 || sx > W + w + 60) return;
      const img = fgSprite(kind, w, h, i + 1), a = S.fade[i];
      const edgeA = sstep(250, 400, Math.abs(sx - W / 2));         // they live at the screen edges and dissolve toward the lit centre
      if (edgeA < 0.02) return; ctx.globalAlpha = a * edgeA * (0.6 + 0.4 * Math.max(0.4, strength)); ctx.drawImage(img, sx - img.width / 2, kind === 'pillar' ? H - img.height + 20 : -14);
    });
    ctx.globalAlpha = 1;
    const rim = SPR.rim, off = -(((cam * 1.45) % rim.width) + rim.width) % rim.width;
    ctx.globalAlpha = 0.95; for (let x = off - rim.width; x < W + rim.width; x += rim.width) ctx.drawImage(rim, x, H - rim.height + 30);
    ctx.globalAlpha = 1;
    // a soft vignette keeps the eye on the lit lane
    const gr = ctx.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(4,3,8,' + 0.34 * strength + ')'); gr.addColorStop(0.16, 'rgba(4,3,8,0)'); gr.addColorStop(0.84, 'rgba(4,3,8,0)'); gr.addColorStop(1, 'rgba(4,3,8,' + 0.34 * strength + ')'); ctx.fillStyle = gr; ctx.fillRect(0, 54, W, H - 54);
  };

  // ------------------------------------------------------------------ HUD helpers: the lair strip (minimap) + off-screen raider arrows
  Lair.drawHud = function (ctx, G) {
    if (!Lair.ok) return; const W = E.W, H = E.H, WW = E.WW, cam = E.CAM.x, ec = E.C.eggs.center, mx = 250, mw = 460, my = 58, mh = 9, X = (x) => mx + x / WW * mw, warnD = E.C.hero.warnDist;
    ctx.save();
    ctx.fillStyle = 'rgba(8,5,12,0.62)'; rr(ctx, mx - 6, my - 4, mw + 12, mh + 8, 5); ctx.fill();
    const z = LA.zones, cols = ['rgba(255,160,90,0.38)', 'rgba(90,130,230,0.38)', 'rgba(240,232,255,0.42)'];
    z.forEach((zz, i) => { ctx.fillStyle = cols[i]; ctx.fillRect(X(zz.x0), my, X(zz.x1) - X(zz.x0), mh); });
    ctx.fillStyle = 'rgba(6,5,12,0.9)'; ctx.beginPath(); ctx.ellipse(X(LA.pit.x), my + mh / 2, LA.pit.rx / WW * mw, mh * 0.36, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#cfe4ff'; ctx.fillRect(X(LA.gate.x) - 3, my - 1, 6, mh + 2);
    ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(X(ec.x), my + mh / 2, 4, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1; ctx.strokeRect(X(cam - W / 2) + 0.5, my - 2.5, W / WW * mw, mh + 5);
    let threat = false;
    for (const h of G.heroes) { const near = !h.fleeing && h.stuck <= 0 && Math.hypot(h.x - ec.x, h.y - ec.y) < warnD; if (near) threat = true; ctx.fillStyle = near ? '#e62828' : h.fleeing ? '#9aa6bd' : '#f6efd2'; ctx.beginPath(); ctx.arc(X(h.x), my + mh / 2, near ? 3.2 : 2.4, 0, 7); ctx.fill(); }
    const q = G.queen; ctx.fillStyle = '#c9a8ff'; ctx.beginPath(); ctx.moveTo(X(q.x), my - 2); ctx.lineTo(X(q.x) + 4, my + mh / 2); ctx.lineTo(X(q.x), my + mh + 2); ctx.lineTo(X(q.x) - 4, my + mh / 2); ctx.closePath(); ctx.fill();
    ctx.font = 'bold 12px "Trebuchet MS",system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,5,12,0.85)'; ctx.fillStyle = '#d8cfe8';
    const zw = Cave.zoneW(cam), zi = zw[0] >= zw[1] && zw[0] >= zw[2] ? 0 : zw[1] >= zw[2] ? 1 : 2; ctx.strokeText(z[zi].name, 16, 72); ctx.fillText(z[zi].name, 16, 72);
    // off-screen raider arrows at the screen edge (gold-white); a red one only for the egg-raid attack warning
    const pulse = 0.65 + 0.35 * Math.sin(G.t * 0.12), tri = (x, y, dir, col, s) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * s, y - s * 0.9); ctx.lineTo(x - dir * s, y + s * 0.9); ctx.closePath(); ctx.fill(); };
    for (const h of G.heroes) { if (h.fleeing) continue; const [sx, sy] = E.px(h.x, h.y); if (sx > 6 && sx < W - 6) continue; const dir = sx < 0 ? -1 : 1, near = h.stuck <= 0 && Math.hypot(h.x - ec.x, h.y - ec.y) < warnD;
      ctx.globalAlpha = near ? 1 : 0.55 + 0.3 * pulse; tri(dir < 0 ? 8 : W - 8, clamp(sy - 28, 96, 430), dir, near ? '#e62828' : '#f2e6b8', 10); }
    ctx.globalAlpha = 1;
    const [ex, ey] = E.px(ec.x, ec.y);
    if (threat && (ex < 0 || ex > W)) { const dir = ex < 0 ? -1 : 1; tri(dir < 0 ? 10 : W - 10, clamp(ey - 20, 110, 420), dir, 'rgba(230,40,40,' + (0.6 + 0.4 * pulse) + ')', 15); ctx.fillStyle = '#e62828'; ctx.font = 'bold 22px "Trebuchet MS",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', dir < 0 ? 34 : W - 34, clamp(ey - 12, 118, 428)); }
    ctx.restore();
  };
})(typeof window !== 'undefined' ? window : globalThis);
