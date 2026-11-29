// Painted Queen rig (sq-v3-s2.7): builds frontgait (ST.FG / window.FG) figures from the hand-cut painted parts in assets/queen/parts/.
// Look Mode: Painted Pixels. Visual Floor: refs/spider-queen-v3-ref.jpg (assets/queen/spider-queen-painted.png = ?queen=static).
// Every pixel drawn comes from the approved painting; frontgait only rotates/translates the parts (body + abdomen stay locked).
(function () {
  const P = window.SQ_QUEEN_PARTS;
  const R = { ok: false, err: '', imgs: {}, spec: null, loaded: 0, total: 0 };
  window.QRIG = R;
  // gait tuned for the lair: the Queen scuttles fast (about 190 px/s on screen), so the half-cycle is short and the steps are small.
  R.TUNE = { period: 0.10, stride: 56, bob: 7, idleSway: 3 };   // tuned with the lab foot-slip sweep (period 0.10 s half-cycle, stride 56 body px)
  // arm poses (radians) deliberately smaller than the frontgait defaults: the arms are painted pieces that sit ON the torso, so a modest swing reads as
  // a strike without opening the shoulder socket. L+ raises out-and-up, R- raises out-and-up.
  R.POSES = {
    bite: { Lu: 0.42, Ll: 0.55, Ru: -0.22, Rl: 0.16 },
    web:  { Lu: 0.62, Ll: 0.14, Ru: -0.62, Rl: -0.14 },
    venom: { Lu: 0.12, Ll: 0.14, Ru: -0.85, Rl: 0.3 },
    storm: { Lu: 0.9, Ll: 0.16, Ru: -0.9, Rl: -0.16 }
  };
  R.load = function (base) {
    if (!P || !window.FG) { R.err = 'missing parts spec or frontgait'; return; }
    base = base || 'assets/queen/parts/';
    const names = ['body', 'head'].concat(Object.keys(P.legs), ['armL_upper', 'armL_lower', 'armR_upper', 'armR_lower']);
    R.total = names.length;
    names.forEach(n => { const im = new Image(); im.onload = () => { if (++R.loaded === R.total) build(); }; im.onerror = () => { R.err = 'failed ' + n; }; im.src = base + n + '.png'; R.imgs[n] = im; });
  };
  function build() {
    const I = R.imgs, legs = {};
    for (const n of Object.keys(P.legs)) { const l = P.legs[n]; legs[n] = { img: I[n], crop: l.crop, hip: l.hip, tip: l.tip, hipLocal: l.hipLocal, layer: l.layer, side: l.side }; }
    const arm = (s, k) => { const a = P.arms[s][k]; return { img: I['arm' + s + '_' + k], crop: a.crop, pivot: a.pivot, pivotLocal: a.pivotLocal, tip: a.tip }; };
    R.spec = {
      body: I.body, size: P.size, origin: P.origin, legs, groups: P.groups,
      head: { img: I.head, crop: P.head.crop, pivot: P.head.pivot, pivotLocal: P.head.pivotLocal },
      arms: { L: { upper: arm('L', 'upper'), lower: arm('L', 'lower') }, R: { upper: arm('R', 'upper'), lower: arm('R', 'lower') } },
      trail: false, period: R.TUNE.period, stride: R.TUNE.stride, bob: R.TUNE.bob, idleSway: R.TUNE.idleSway, poses: R.POSES
    };
    R.ok = true;
  }
  // claw tips as frontgait draws them (same maths as frontgait drawLeg): used for the planted-claw shadow ticks and the foot-slip check.
  // returns { leg: { wx, wy (rendered claw tip, world), px, py (the plant it should sit on), err (px), planted } }
  R.tips = function (F, s) {
    const o = R.spec.origin, out = {}, face = F.face >= 0 ? 1 : -1, bobY = F._bob * s;
    for (const n in F._legs) {
      const L = F._legs[n]; if (!L.plant) continue;
      const hx = (L.hip[0] - o[0]) * s, hy = (L.hip[1] - o[1]) * s + bobY, tx = face * (L.plant[0] - F.x), ty = L.plant[1] - F.y;
      const ang = Math.atan2(ty - hy, tx - hx), len = Math.hypot(tx - hx, ty - hy) || 1, rest = L.restLen * s;
      const st = Math.max(0.84, Math.min(1.16, len / rest)), rx = hx + Math.cos(ang) * st * rest, ry = hy + Math.sin(ang) * st * rest;
      const wx = F.x + face * rx, wy = F.y + ry;
      out[n] = { wx, wy, px: L.plant[0], py: L.plant[1], err: Math.hypot(wx - L.plant[0], wy - L.plant[1]), planted: !L.swinging };
    }
    return out;
  };
  R.create = function () { const F = window.FG.create(R.spec); return F; };
})();
