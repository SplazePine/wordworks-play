/* SQ drider: Spider Queen = spider body plan (8 legs, abdomen) + the humanoid upper body (torso, arms, head, hair, crown)
   bolted onto the cephalothorax. Our addition to Reimann's creature system (his files are untouched; this is our copy).
   A drider phenotype is expand(genome with BOTH a spider body plan and a humanoid section), with P.drider = true, P.hum = 0. */
(function (root) {
  'use strict';
  const S = root.Sim, V = S.V, C = S.Creature.prototype;
  C.emitDrider = function (RB) {
    const P = this.P, self = this;
    const bobY = P.bob * P.stepH * 0.12 * Math.sin(this.phase * Math.PI * 4);
    // 1) the spider (legs, cephalothorax, abdomen)
    const B = { cone: (a, ra, b, rb, m, k, s, cv) => RB.cone(a, ra, b, rb, m, k, s, cv), ell: (c, r, r0, r1, m, k, s, cv) => RB.ell(c, r, r0, r1, m, k, s, cv) };
    this.emitCre(B);
    // 2) the woman: her waist sits in the cephalothorax, facing the way the spider walks
    const fr = this.frame(P.segS[0] + P.segL[0] * (P.driderAt || 0.3));
    this.drider = { anchor: [fr.p[0], P.bodyY + bobY + P.segH[0] * (P.driderUp || 0.35), fr.p[1]] };
    this.hmove = 0;
    this.emitHum(RB, 1);
  };
})(typeof window !== 'undefined' ? window : globalThis);
