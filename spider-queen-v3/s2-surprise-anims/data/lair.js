// Spider Queen v3: the wide lair (level design as DATA, Reimann rule: content in data files). World units; y is depth (0 = back wall, 520 = front).
// Three zones, west -> east: Ruined Gatehouse (warm torchlit stone, moss) -> Pillared Chasm (cool slate, pit, story vignette) -> Silk-Draped Nest (pale silk rock, gold glow).
window.SQ_LAIR = {
  margin: 240,                                   // dark rock baked beyond both world edges so the far (narrow-parallax) rows never run out of floor
  blend: 260,                                    // zone-to-zone transition width
  zones: [
    { name: 'Ruined Gatehouse', x0: 0,    x1: 900,  amb: [0.60, 0.48, 0.60] },
    { name: 'Pillared Chasm',   x0: 900,  x1: 2000, amb: [0.40, 0.47, 0.82] },
    { name: 'Silk-Draped Nest', x0: 2000, x1: 2800, amb: [0.62, 0.54, 0.76] }
  ],
  cam: { look: 110, ease: 0.085, lookEase: 0.035 },
  gate: { x: 150, y: 316 },
  // the recessed chasm pit (an ellipse on the floor; nothing walks on it)
  pit: { x: 1480, y: 330, rx: 178, ry: 84, depth: 46 },
  // wall torches (world x on the back wall). z = zone index (flame / light colour per zone)
  torches: [ { x: 330, z: 0 }, { x: 640, z: 0 }, { x: 960, z: 1 }, { x: 1290, z: 1 }, { x: 1690, z: 1 }, { x: 2040, z: 2 }, { x: 2330, z: 2 }, { x: 2700, z: 2 } ],
  // story vignette (middle zone): a cocooned scout, a dropped torch still burning, a scorch mark
  scout: { x: 1010, y: 372 },
  droppedTorch: { x: 1066, y: 402, ang: 0.35 },
  // y-sorted set pieces: [kind, world x, world y, width, height, seed]
  pillars: [ [1235, 326, 62, 250, 1], [1725, 326, 62, 250, 2], [1085, 158, 56, 236, 3], [1880, 158, 56, 236, 4], [2000, 470, 50, 120, 5] ],
  stalagmites: [ [60, 70, 34, 66, 1], [64, 470, 46, 78, 2], [420, 500, 30, 54, 3], [760, 498, 46, 74, 4], [770, 62, 30, 56, 5], [1120, 500, 34, 60, 6],
                 [1440, 504, 44, 82, 7], [1560, 40, 36, 66, 8], [1920, 506, 48, 78, 9], [2180, 40, 34, 62, 10], [2780, 480, 50, 84, 11], [2790, 70, 40, 72, 12], [1340, 30, 30, 50, 13] ],
  boulders: [ [2150, 112, 62, 52, 1], [2250, 452, 70, 58, 2], [2640, 446, 66, 56, 3], [2735, 150, 58, 50, 4], [2395, 70, 54, 46, 5] ],
  // egg sacs around the nest (breathing): [x, y, width, height, phase]
  sacs: [ [2455, 150, 30, 40, 0.0], [2690, 168, 34, 44, 1.7], [2705, 276, 28, 38, 3.1], [2420, 292, 32, 42, 4.4], [2600, 122, 26, 36, 5.6], [2330, 205, 24, 32, 2.4] ],
  // light shafts (screen-space beams from the ceiling): world x of the top, lean in px, width at the landing, colour, strength, floor landing y (screen)
  shafts: [ { x: 300,  lean: 150, w: 120, c: '#cfe4ff', k: 1.5, land: 380 },
            { x: 1470, lean: -120, w: 150, c: '#a9bdff', k: 1.25, land: 400 },
            { x: 2480, lean: 110, w: 118, c: '#ffe3a3', k: 1.6, land: 360 } ],
  // overhead web drapes (parallax 1.2): [x, length, strands, width]
  drapes: [ [520, 96, 5, 44], [820, 120, 6, 56], [1150, 84, 5, 40], [1380, 130, 6, 60], [1620, 110, 5, 50], [1900, 100, 6, 56],
            [2130, 150, 8, 70], [2230, 118, 6, 54], [2330, 168, 9, 80], [2440, 120, 7, 60], [2560, 190, 10, 90], [2680, 126, 7, 62], [2770, 150, 8, 64] ],
  chains: [ [440, 150], [1010, 175], [1520, 140], [1960, 168] ],
  // near-black foreground silhouettes (parallax 1.4): [kind, x, w, h]  (pillar from the floor edge up, stal from the ceiling down)
  fg: [ ['pillar', 90, 96, 520], ['stal', 700, 120, 150], ['stal', 980, 90, 120], ['pillar', 1180, 84, 520], ['stal', 1500, 130, 160], ['pillar', 1830, 90, 520],
        ['stal', 2100, 110, 140], ['stal', 2330, 96, 130], ['pillar', 2690, 88, 520], ['stal', 2740, 120, 150] ]
};
