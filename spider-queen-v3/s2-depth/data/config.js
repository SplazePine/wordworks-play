// All tunables live here (Reimann rule: content in data files). Units: world units; 1 tick = 1/60 s.
window.SQ_CONFIG = {
  version: 'sq-v3-s2.1',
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
  riemann: { rs: 256, camDist: 3.0, pitch: 0.83, drawScale: 0.9, speedMul: 4.5, polish: 1, species: 'Spider',
             colors: { body: '#5b2f86', legs: '#4b2a72', accent: '#f2c14e', eyes: '#ffe27a', pupil: '#100018' },
             patternStrength: { body: 0.3, legs: 0.2 },
             horns: { length: 0.11, curve: 1.0, spread: 0.3, thickness: 0.026 } }
};
