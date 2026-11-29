// Painted Knight Raider rig (sq-v3-s2.12): Canvas 2D draw of the hand-cut painted parts in assets/knight/parts/.
// Look Mode: Painted Pixels. Visual Floor: refs/knight-raider-v3-ref.jpg (assets/knight/knight-raider-painted.png = ?knight=static).
// Every pixel comes from the approved painting; this file only rotates/translates the parts about their sockets.
// The painting faces west (viewer's left). Marching east uses ctx.scale(-1, 1). ?knight=sdf keeps the v3 SDF atlas.
(function () {
  const P = window.SQ_KNIGHT_PARTS;
  const R = { ok: false, err: '', imgs: {}, spec: null, loaded: 0, total: 0, staticImg: null, staticOk: false };
  window.KRIG = R;
  R.SCALE = (P && P.drawScale) || 0.155;
  R.STRIDE = 48;   // world units per walk cycle (hero speed ~1.7 u/tick)
  const NAMES = ['torso', 'head', 'armSword', 'armShield', 'legL', 'legR'];

  R.load = function (base) {
    if (!P) { R.err = 'missing SQ_KNIGHT_PARTS'; return; }
    base = base || 'assets/knight/parts/';
    R.total = NAMES.length;
    NAMES.forEach(n => {
      const im = new Image();
      im.onload = () => { if (++R.loaded === R.total) build(); };
      im.onerror = () => { R.err = 'failed ' + n; };
      im.src = base + n + '.png';
      R.imgs[n] = im;
    });
    const st = new Image();
    st.onload = () => { R.staticOk = true; };
    st.src = (P.src || 'assets/knight/knight-raider-painted.png');
    R.staticImg = st;
  };

  function build() {
    R.spec = P;
    R.ok = true;
  }

  // face: +1 = painting's own facing (west / left), -1 = flipped (east / right)
  R.pose = function (h, t) {
    const trapped = h.stuck > 0, fleeing = !!h.fleeing;
    const face = (h._face == null ? -1 : h._face);
    const ph = h._ph || 0, walk = !trapped && (h._moving > 0.15);
    const id = h.id || 0;
    let bob = 0, lean = 0, head = 0, sword = 0, shield = 0, legL = 0, legR = 0;
    if (trapped) {
      const jit = Math.sin(t * 0.85 + id * 1.7), jit2 = Math.sin(t * 1.25 + id * 0.9);
      sword = 0.42 + 0.16 * jit;
      shield = -0.20 + 0.10 * jit2;
      legL = 0.10 * jit; legR = -0.10 * jit2;
      head = 0.07 * jit2;
      bob = 1.4 * jit;
      if (h.stuck < 40) {                  // slash: breaking free of the web
        const u = 1 - h.stuck / 40;
        sword = 0.95 - 1.85 * (u * u);
        head = -0.08 * u;
      }
    } else if (fleeing) {
      const w = Math.sin(ph * Math.PI * 2);
      legL = 0.22 * w; legR = -0.22 * w;
      sword = 0.30; shield = 0.05 * w;
      head = -0.07; lean = 0.06;
      bob = (1 - Math.abs(w)) * 2.4;
    } else if (walk) {
      const w = Math.sin(ph * Math.PI * 2), w2 = Math.sin(ph * Math.PI * 4);
      legL = 0.30 * w; legR = -0.30 * w;          // alternating legs
      sword = -0.24 * w;                          // sword arm swings opposite the near leg
      shield = 0.08 * w;                          // shield is held, small counter-sway
      head = 0.045 * w2;                          // plume / helmet bounce
      bob = (1 - Math.abs(w)) * 3.2;              // grounded bob: down on the plant
    } else {
      bob = Math.sin(t * 0.07 + id) * 1.1;
      head = Math.sin(t * 0.055 + id) * 0.03;
      sword = Math.sin(t * 0.045 + id) * 0.035;
    }
    return { face, bob, lean, head, sword, shield, legL, legR, trapped, fleeing };
  };

  function drawLimb(ctx, name, ang) {
    const S = R.spec[name], img = R.imgs[name];
    ctx.save();
    ctx.translate(S.pivot[0], S.pivot[1]);
    ctx.rotate(ang);
    ctx.drawImage(img, -S.pivotLocal[0], -S.pivotLocal[1]);
    ctx.restore();
  }

  // sx,sy = ground point in the destination canvas (feet).
  R.draw = function (ctx, sx, sy, k, pose) {
    if (!R.ok) return;
    const s = R.SCALE * k, S = R.spec, ox = S.origin[0], oy = S.origin[1];
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(sx, sy + (pose.bob || 0) * k);
    ctx.scale((pose.face || 1) * s, s);
    if (pose.lean) ctx.rotate(pose.lean);
    ctx.translate(-ox, -oy);
    ctx.drawImage(R.imgs.torso, S.torso.crop[0], S.torso.crop[1]);
    drawLimb(ctx, 'legR', pose.legR || 0);
    drawLimb(ctx, 'legL', pose.legL || 0);
    drawLimb(ctx, 'armShield', pose.shield || 0);
    drawLimb(ctx, 'armSword', pose.sword || 0);
    drawLimb(ctx, 'head', pose.head || 0);
    ctx.restore();
  };

  // Full-painting sprite (no articulation). Used by ?knight=static and as a load fallback.
  R.drawStatic = function (ctx, sx, sy, k, face) {
    const img = R.staticOk ? R.staticImg : null;
    if (!img) return;
    const s = R.SCALE * k, S = P, ox = S.origin[0], oy = S.origin[1];
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(sx, sy);
    ctx.scale((face || 1) * s, s);
    ctx.drawImage(img, -ox, -oy);
    ctx.restore();
  };

  // Raster a posed knight into `c` with feet at the bottom-centre. Returns {w,h} for PaintCam.
  R.raster = function (c, k, pose) {
    const s = R.SCALE * k, S = R.spec;
    const pad = 6;
    const w = Math.max(8, Math.ceil(S.size[0] * s) + pad * 2);
    const h = Math.max(8, Math.ceil(S.size[1] * s) + pad * 2);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    const face = pose.face || 1;
    const gx = face >= 0 ? (pad + S.origin[0] * s) : (w - pad - S.origin[0] * s);
    const gy = pad + S.origin[1] * s;
    const p = Object.assign({}, pose, { bob: 0 });
    R.draw(g, gx, gy, k, p);
    return { w, h, gx, gy };
  };
})();
