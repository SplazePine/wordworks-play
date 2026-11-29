/* Spider Queen's bridge to the Riemann Creature System v3 packet (lib/creature-v3/, a verbatim copy of Gametools' sealed src/).
   Nothing in lib/creature-v3/ is edited. Everything the game needs that v3 does not provide lives here, per instance:
     G1  player steering     v3's Sim has no behavior:'player' (SG's v2 copy had it) -> instance-level steer() override (port of SE upgrade U3)
     G2  per-part material   v3's emitPart hardwires MAT.ACCENT for every spec part -> we read an optional part.mat and re-tag the
                             prims after emit (the prim order is deterministic: parts in order, count x mirror)
     G3  palette / materials v3 specs carry no colours or material response -> spec.game_ext (colors, rough/spec/sss/metal/glow,
                             detail, pattern) is applied onto the phenotype P after Spec.create
   All three are documented in tests/V3-GAPS.md as candidates for a Protocol v1 return-repro packet to Gametools. */
(function (root) {
  'use strict';
  const S = root.Sim, G = root.Genome, SP = root.Spec, V = S && S.V;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const KEYS = ['cBody', 'cLegs', 'cAccent', 'cEyes', 'cPupil', 'cTop', 'cBottom', 'cHair'];
  const DET_AMP = { none: [0, 1], wrinkles: [0.0022, 45], scales: [0.0026, 95], plates: [0.0032, 26], chitin: [0.0024, 15],
    muscle: [0.0035, 20], skin: [0.0007, 120], fur: [0.0055, 210], hair: [0.0035, 160], cloth: [0.0026, 22], metal: [0.0016, 14] };   // = genome.js DET_AF
  const hex = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => Math.pow(parseInt(h.substr(i, 2), 16) / 255, 2.2)); };   // renderer palette is linear; spec colours are sRGB hex

  function applyExt(P, spec) {
    const ext = spec.game_ext; if (!ext) return;
    ext.colors.forEach((h, i) => { P[KEYS[i]] = hex(h); });
    const Sz = clamp((spec.unit_body_size || 1), 0.5, 1.6);
    P.pM0 = []; P.pGlow = []; P.pDet = []; P.pDetF = [];
    ext.mats.forEach(m => {
      P.pM0.push([m[0], m[1], m[2], m[3]]); P.pGlow.push(m[4]);
      const dv = G.DETAILS.map(() => 0); const af = DET_AMP[m[5]] || DET_AMP.none;
      if (m[5] !== 'none') dv[G.DETAILS.indexOf(m[5])] = af[0] * m[6] * Sz;
      P.pDet.push(dv); P.pDetF.push(m[7] / Sz);
    });
    if (ext.abdomen_pattern) {     // pattern colour is the ACCENT slot (gold) in the renderer
      const pv = G.PATTERNS.map(() => 0); pv[G.PATTERNS.indexOf(ext.abdomen_pattern.type)] = ext.abdomen_pattern.strength;
      P.pPat[6] = pv; P.pPatF[6] = 8 * ext.abdomen_pattern.scale / Sz;
    }
    if (ext.rim != null) P.pRim = ext.rim;
  }

  // G1: the player's go/turn command drives the creature (port of SG's v2 sim.js 'player' steer; no wander, no separation)
  function playerSteer(dt, world) {
    const P = this.P, go = this.input && this.input.go ? 1 : 0;
    const speed = P.speed * world.speedMul * go, maxRate = speed / P.turnR;
    const desired = clamp((this.input && this.input.turn) || 0, -1, 1) * maxRate;
    this.yawRate += (desired - this.yawRate) * Math.min(1, dt * 2.5);
    this.yaw += this.yawRate * dt;
    return speed;
  }

  function create(name, opts) {
    const spec = JSON.parse(JSON.stringify(root.SQ_SPECS[name]));
    const c = SP.create(spec, Object.assign({ seed: 3.7, yaw: 0 }, opts || {}));
    applyExt(c.P, spec);
    const slots = (spec.game_ext && spec.game_ext.slots) || {}, tags = [];
    for (const part of spec.parts) {
      const n = (part.count || 1) * (part.mirror ? 2 : 1) * (part.prim === 'bezier_tube' ? 8 : 1);
      for (let i = 0; i < n; i++) tags.push(part.mat != null ? slots[part.mat] : 2);
    }
    c.behavior = 'player'; c.input = { go: 0, turn: 0 }; c.steer = playerSteer;
    c.__tags = tags; c.__retagOk = true;
    const protoEmit = S.Creature.prototype.emit;
    c.emit = function () {            // G2: prims 0..base-1 are the engine body + legs, then the spec parts in order
      const B = protoEmit.call(this), base = B.n - this.__tags.length, T = S.TEX_PER_PRIM * 4;
      if (base < 0 || B.n >= S.MAXP) { this.__retagOk = false; return B; }
      for (let i = 0; i < this.__tags.length; i++) B.data[(base + i) * T + 9] = this.__tags[i];
      return B;
    };
    c.spec = spec;
    return c;
  }

  root.V3 = { create, applyExt, playerSteer, ok: !!(S && G && SP && root.SQ_SPECS) };
})(window);
