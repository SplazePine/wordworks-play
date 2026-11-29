// All tunables live here (Reimann rule: content in data files). Units: world units; 1 tick = 1/60 s.
window.SQ_CONFIG = {
  version: 'sq-v3-s2.3',
  view: { w: 960, h: 540, yTop: 130, floorH: 330, kFar: 0.72 },   // 2.5D tilt: far rows are narrower
  world: { w: 960, d: 520 },
  queen: { speed: 2.6, radius: 14, minX: 30, maxX: 930, minY: 30, maxY: 490, startX: 640, startY: 300 },
  silk: { max: 100, cost: 30, regen: 0.22, cooldown: 14, webRadius: 34, webTtl: 2400, maxWebs: 8, layDist: 46 },
  hero: { hp: 5, speed: 1.0, speedEnd: 1.2, radius: 11, stuckTicks: 240, freeImmune: 60, reachDist: 44, fleeMul: 1.35, warnDist: 210 },
  spiderling: { start: 2, speed: 2.2, radius: 6, biteRange: 16, biteCd: 30, dmg: 1, aggro: 280, max: 30, followMin: 36, followMax: 74 },
  cocoon: { hatchTicks: 300 },
  spawn: { first: 120, intervalStart: 210, intervalEnd: 75, jitter: 0.2, durationTicks: 5400, quietTail: 420 },
  eggs: { start: 6, center: { x: 840, y: 215 }, offsets: [[-26, 8], [0, -8], [26, 8], [-13, 26], [14, 26], [0, 10]] },
  mouth: { x: 24, y: 300 },
  lanes: [
    [[24, 300], [260, 140], [560, 110], [790, 190]],
    [[24, 300], [300, 300], [560, 260], [790, 210]],
    [[24, 300], [260, 440], [560, 430], [790, 235]]
  ],
  settings: { music: 0.7, sfx: 0.7, lighting: 1.0 },
  light: { ambientDark: 0.66 },
  // Riemann-built Queen (Reimann's creature system rendered offscreen with WebGL2, composited into the 2D canvas)
  riemann: { rs: 320, camDist: 3.0, pitch: 0.83, drawScale: 1.0, speedMul: 4.5, polish: 1,
    // The Queen: a drider. Spider body + legs (Riemann 'Spider'), with a woman's upper body bolted on. Fierce, not cute. Red is NOT used.
    queen: {
      driderAt: 0.55, driderUp: 0.6, centerY: 0.75, viewSize: 1.0,
      body:  { sizes: [0.7, 1.45], length: 0.72, width: 0.24, height: 0.2 },
      legs:  { femur: 0.34, tibia: 0.44, thickness: 0.034, stance: 0.66 },
      colors: { body: '#a99bb9', legs: '#3d2d57', accent: '#f0b93a', eyes: '#ffc414', pupil: '#2a1a00',
                top: '#1f1a2b', bottom: '#33204a', hair: '#0c0912' },
      crown: { points: 11, height: 0.62, radius: 1.0, thickness: 1.1 },
      humanoid: { height: 1.5, build: 0.3, headRatio: 0.17, handScale: 0.95, fingerLength: 1.55, shoulderWidth: 0.27, fingers: 4, sleeve: 0, hair: 1.4,
                  face: { eyes: 1.15, pupil: 0.5, nose: 0.85, ears: 0.7, earPoint: 0.5, brow: 1.2, jaw: 0.8 } },
      polish: {
        regions: {
          body:   { detail: 'skin', amount: 0.8, roughness: 0.55, specular: 0.35, sss: 0.4 },
          legs:   { detail: 'chitin', amount: 0.9, roughness: 0.22, specular: 0.9 },
          accent: { detail: 'chitin', amount: 0.5, roughness: 0.2, specular: 1.0, metal: 0.8 },
          eyes:   { roughness: 0.05, specular: 1, glow: 2.0 },
          pupil:  { glow: 0.2 },
          top:    { detail: 'chitin', amount: 1.0, roughness: 0.25, specular: 0.9, metal: 0.5 },
          bottom: { detail: 'chitin', amount: 0.7, roughness: 0.3, specular: 0.7, pattern: 'spots', patternStrength: 0.14, patternScale: 0.9 },
          hair:   { detail: 'fur', roughness: 0.6, specular: 0.5 }
        },
        face: { brow: 1.7, cheeks: 1.5, sockets: 0.3, eyelids: 1.0, lips: 0.3, nostrils: 1.2, chin: 0.9 },
        expression: { smile: -1, mouthOpen: 0.75, blinkRate: 0.05 },
        hands: { pose: 'claw', curl: 0.7, spread: 1.3 },
        rim: 1.7
      }
    }
  },
  // Heroes: Riemann humanoids baked once into a sprite atlas (8 facings x 8 walk phases) so many heroes cost almost nothing per frame.
  heroRig: { cell: 128, camDist: 1.05, pitch: 0.83, drawScale: 0.84, centerY: 0.5, strideDist: 56,
    knight: {
      humanoid: { height: 0.9, build: 0.6, headRatio: 0.15, shoulderWidth: 0.27, sleeve: 1, hair: 1.0, face: { brow: 0.6, jaw: 0.7 } },
      colors: { body: '#e2bf9c', legs: '#3a3b4a', accent: '#f2cf7a', eyes: '#f6f6ee', pupil: '#2a3a5a', top: '#d4deef', bottom: '#8d93ac', hair: '#9aa6bd' },
      polish: { regions: { top: { detail: 'chitin', amount: 0.6, roughness: 0.3, specular: 0.9, metal: 0.8 }, bottom: { detail: 'cloth' }, body: { detail: 'skin' } },
                expression: { smile: 0.0 }, hands: { pose: 'grip' }, rim: 2.0 }
    } }
};
