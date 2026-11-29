/* Preset species genomes. Pure data: every creature below is rendered by the same generic shader. */
(function (root) {
  'use strict';
  root.SPECIES = [
    {
      name: 'Isopod',
      body: { segments: 7, length: 0.9, width: 0.27, height: 0.15, taper: 0.35, overlap: 1.45 },
      head: { size: 0.13, length: 0.9, eyes: 2, eyeSize: 0.034, pupils: true },
      legs: { pairs: 7, attach: [0.12, 0.88], femur: 0.14, tibia: 0.17, thickness: 0.028, stance: 0.72, fan: 35, knee: 'up' },
      antennae: { length: 0.34, curl: 0.45, thickness: 0.013 },
      tail: { length: 0.12, segments: 2, thickness: 0.05, curl: 0.1, sway: 0.3 },
      colors: { body: '#c98a55', legs: '#6a3520', accent: '#e8c49a', eyes: '#3dffd0', pupil: '#061010', stripe: 0.28 },
      gait: { type: 'wave', pairPhase: 0.14, duty: 0.65, speed: 0.32, stepHeight: 0.4, stride: 1.0, bob: 0.3 }
    },
    {
      name: 'Spider',
      body: { segments: 2, sizes: [0.72, 1.35], length: 0.62, width: 0.2, height: 0.16, taper: 0 },
      head: { size: 0.075, length: 0.9, eyes: 8, eyeSize: 0.022, pupils: false },
      legs: { pairs: 4, attach: [0.07, 0.3], femur: 0.36, tibia: 0.42, lengths: [1.15, 1.0, 0.9, 1.05], thickness: 0.026,
              stance: 0.86, fan: 55, knee: 'up' },
      horns: { length: 0.06, curve: 1.3, spread: 0.25, thickness: 0.022 },
      colors: { body: '#2b2a33', legs: '#3d3542', accent: '#d8402e', eyes: '#ff3a2a', pupil: '#100000', stripe: 0.35 },
      gait: { type: 'tetrapod', duty: 0.62, speed: 0.45, stepHeight: 0.22, stride: 1.0, bob: 0.2 }
    },
    {
      name: 'Horned Beast',
      body: { segments: 3, sizes: [1.05, 0.9, 1.0], length: 0.9, width: 0.2, height: 0.21, taper: 0.12, overlap: 1.75 },
      head: { size: 0.13, length: 1.35, neck: 0.22, raise: 35, neckThickness: 0.6, eyes: 2, eyeSize: 0.03, pupils: true },
      legs: { pairs: 2, attach: [0.1, 0.9], femur: 0.27, tibia: 0.29, thickness: 0.058, stance: 0.1, fan: 0, reach: 0.8, inset: 0.62,
              knee: ['forward', 'back'] },
      horns: { length: 0.24, curve: 0.65, spread: 0.65, thickness: 0.035 },
      tail: { length: 0.42, segments: 5, thickness: 0.042, curl: 0.35, sway: 0.8 },
      colors: { body: '#6b4a3a', legs: '#4a3226', accent: '#eadcc0', eyes: '#ffd060', pupil: '#120a04', stripe: 0.12 },
      gait: { type: 'trot', duty: 0.56, speed: 0.55, stepHeight: 0.22, stride: 1.2, bob: 0.8 }
    },
    {
      name: 'Raptor',
      body: { segments: 2, sizes: [1.0, 0.85], length: 0.55, width: 0.16, height: 0.17, taper: 0 },
      head: { size: 0.105, length: 1.6, neck: 0.32, raise: 55, neckThickness: 0.5, eyes: 2, eyeSize: 0.027, pupils: true },
      legs: { pairs: 1, attach: [0.55, 0.55], femur: 0.3, tibia: 0.34, thickness: 0.058, stance: 0.15, fan: 0, reach: 0.78, inset: 0.6,
              knee: 'back' },
      tail: { length: 0.75, segments: 6, thickness: 0.085, curl: 0.12, sway: 0.7 },
      wings: { span: 0.26, chord: 0.08, angle: 25, flap: 0.3, rate: 1.4, attach: 0.2 },
      colors: { body: '#3f7d5a', legs: '#c8a050', accent: '#f2e6a0', eyes: '#ffcc33', pupil: '#0a0a02', stripe: 0.18 },
      gait: { type: 'biped', duty: 0.6, speed: 0.6, stepHeight: 0.25, stride: 1.1, bob: 1.0 }
    },
    {
      name: 'Centipede',
      body: { segments: 12, length: 1.5, width: 0.12, height: 0.07, taper: 0.25, overlap: 1.5 },
      head: { size: 0.085, length: 1.1, eyes: 2, eyeSize: 0.02, pupils: false },
      legs: { pairs: 12, attach: [0.06, 0.96], femur: 0.1, tibia: 0.13, thickness: 0.016, stance: 0.7, fan: 20, knee: 'up' },
      antennae: { length: 0.3, curl: 0.1, thickness: 0.01 },
      horns: { length: 0.07, curve: 1.4, spread: 0.5, thickness: 0.016 },
      tail: { length: 0.14, segments: 2, thickness: 0.018, curl: 0.3, sway: 1.0 },
      colors: { body: '#8a2c1c', legs: '#e0a040', accent: '#ffd070', eyes: '#151515', pupil: '#000000', stripe: 0.3 },
      gait: { type: 'wave', pairPhase: 0.12, duty: 0.6, speed: 0.5, stepHeight: 0.35, stride: 1.0, bob: 0.1 }
    },
    {
      name: 'Stag Beetle',
      body: { segments: 3, sizes: [0.6, 0.7, 1.35], length: 0.75, width: 0.24, height: 0.15, taper: 0 },
      head: { size: 0.12, length: 1.0, eyes: 2, eyeSize: 0.03, pupils: false },
      legs: { pairs: 3, attach: [0.25, 0.6], femur: 0.2, tibia: 0.24, thickness: 0.03, stance: 0.65, fan: 40, knee: 'up' },
      antennae: { length: 0.18, curl: 0.6, thickness: 0.01 },
      horns: { length: 0.3, curve: 0.9, spread: 0.85, thickness: 0.03 },
      colors: { body: '#1f2f45', legs: '#141c28', accent: '#c7e3ff', eyes: '#ff9a3c', pupil: '#000000', stripe: 0.1 },
      gait: { type: 'tripod', duty: 0.55, speed: 0.38, stepHeight: 0.35, stride: 1.0, bob: 0.3 }
    },
    {
      name: 'Human',
      humanoid: { height: 0.9, build: 0.5, headRatio: 0.135, legRatio: 0.5, armRatio: 0.34, shoulderWidth: 0.25, hipWidth: 0.17,
                  fingers: 4, sleeve: 0.5, hair: 1, face: { eyes: 1, pupil: 1, nose: 1, ears: 1, earPoint: 0, brow: 0.3, jaw: 0.5 } },
      colors: { body: '#e3b08c', legs: '#3a2a20', accent: '#f0e0c0', eyes: '#f6f6ee', pupil: '#3a5a8a', top: '#4a78b0', bottom: '#3a3f55', hair: '#4a3020' },
      gait: { type: 'human', speed: 0.5, stepHeight: 0.22, stride: 1 }
    },
    {
      name: 'Dwarf',
      humanoid: { height: 0.62, build: 0.95, headRatio: 0.17, legRatio: 0.40, armRatio: 0.36, shoulderWidth: 0.34, hipWidth: 0.22, neckRatio: 0.02,
                  footScale: 1.15, handScale: 1.3, fingers: 4, sleeve: 0.5, hair: 1.6, beard: 1,
                  face: { eyes: 0.9, pupil: 1, nose: 1.8, ears: 0.8, earPoint: 0, brow: 0.8, jaw: 0.9 } },
      colors: { body: '#d9a07c', legs: '#2a1c14', accent: '#f0e0c0', eyes: '#f6f6ee', pupil: '#4a3018', top: '#8a3a2a', bottom: '#4a3a2a', hair: '#b5651d' },
      gait: { type: 'human', speed: 0.36, stepHeight: 0.2, stride: 0.95, sway: 1.4, twist: 1.2, armSwing: 1.1 }
    },
    {
      name: 'Elf',
      humanoid: { height: 1.05, build: 0.08, headRatio: 0.115, legRatio: 0.54, armRatio: 0.36, shoulderWidth: 0.21, hipWidth: 0.14, neckRatio: 0.055,
                  fingers: 4, fingerLength: 1.3, sleeve: 1, hair: 1.4,
                  face: { eyes: 1.2, pupil: 1, nose: 0.7, ears: 1.2, earPoint: 0.9, brow: 0.1, jaw: 0.2 } },
      colors: { body: '#f0d0b0', legs: '#5a4030', accent: '#f0e8c0', eyes: '#f4f8f4', pupil: '#3a9a6a', top: '#3d7a4d', bottom: '#2c4a35', hair: '#e8e0b0' },
      gait: { type: 'human', speed: 0.55, stepHeight: 0.2, stride: 1.1, sway: 1.4, twist: 0.9, armSwing: 0.8 }
    },
    {
      name: 'Orc',
      humanoid: { height: 1.1, build: 1, headRatio: 0.115, legRatio: 0.46, armRatio: 0.42, shoulderWidth: 0.36, hipWidth: 0.2, neckRatio: 0.02,
                  footScale: 1.2, handScale: 1.3, fingers: 4, sleeve: 0, hair: 0,
                  face: { eyes: 0.8, pupil: 1, nose: 1.1, ears: 1.3, earPoint: 0.4, brow: 1, jaw: 1, tusks: 0.22 } },
      colors: { body: '#6a9a4a', legs: '#2a2018', accent: '#f0e8d0', eyes: '#f0d060', pupil: '#701010', top: '#5a3a22', bottom: '#4a3a2a', hair: '#201810' },
      gait: { type: 'human', speed: 0.5, stepHeight: 0.2, stride: 1.05, sway: 0.7, twist: 1.3, armSwing: 1, lean: 0.12 }
    },
    {
      name: 'Goblin',
      humanoid: { height: 0.5, build: 0.3, headRatio: 0.22, legRatio: 0.42, armRatio: 0.42, shoulderWidth: 0.26, hipWidth: 0.17, neckRatio: 0.02,
                  handScale: 1.2, fingers: 4, fingerLength: 1.6, sleeve: 0.5, hair: 0,
                  face: { eyes: 1.6, pupil: 0.7, nose: 2, ears: 1.7, earPoint: 1, brow: 0.5, jaw: 0.3, tusks: 0.05 } },
      colors: { body: '#9ab84a', legs: '#3a2a18', accent: '#f0f0d0', eyes: '#f4e080', pupil: '#201000', top: '#7a5a3a', bottom: '#5a4a30', hair: '#201810' },
      gait: { type: 'run', speed: 0.75, stepHeight: 0.25, stride: 0.9, lean: 0.12 }
    },
    {
      name: 'Robot',
      humanoid: { height: 0.95, build: 0.6, headRatio: 0.12, legRatio: 0.5, armRatio: 0.36, shoulderWidth: 0.27, hipWidth: 0.17,
                  handScale: 1.2, fingers: 0, sleeve: 1, hair: 0,
                  face: { eyes: 1.3, pupil: 0, nose: 0, ears: 0, earPoint: 0, brow: 0.2, jaw: 0.3 } },
      antennae: { length: 0.12, curl: 0.2, thickness: 0.012 },
      colors: { body: '#9aa6b5', legs: '#2a2f3a', accent: '#ff8a30', eyes: '#40e8ff', pupil: '#40e8ff', top: '#c8d0dc', bottom: '#5a6678', hair: '#202020' },
      gait: { type: 'human', speed: 0.45, stepHeight: 0.25, stride: 1.05, sway: 0.3, twist: 0.35, armSwing: 0.8 }
    },
    {
      name: 'Sprinter',
      humanoid: { height: 0.95, build: 0.3, headRatio: 0.13, legRatio: 0.52, armRatio: 0.34, shoulderWidth: 0.24, hipWidth: 0.16,
                  fingers: 4, sleeve: 0, hair: 0.6,
                  face: { eyes: 1, pupil: 1, nose: 1, ears: 1, earPoint: 0, brow: 0.4, jaw: 0.5 } },
      colors: { body: '#a8714f', legs: '#f0f0f0', accent: '#f0e0c0', eyes: '#f6f6ee', pupil: '#2a1a0a', top: '#d83a2a', bottom: '#1a1a24', hair: '#16100a' },
      gait: { type: 'run', speed: 1.25, stepHeight: 0.3, stride: 1, sway: 1, twist: 1, armSwing: 1.1 }
    }
  ];

  // ---------- polish layer per preset (regions not listed use the body-plan defaults in genome.js) ----------
  const POLISH = {
    'Isopod': { regions: { body: { detail: 'chitin', amount: 1.1, pattern: 'mottled', patternStrength: 0.35, patternScale: 1.4, roughness: 0.35, specular: 0.7, belly: 0.35 },
      legs: { detail: 'chitin', amount: 0.7 } } },
    'Spider': { regions: { body: { detail: 'fur', amount: 0.9, pattern: 'spots', patternStrength: 0.55, patternScale: 0.9, roughness: 0.7, specular: 0.25 },
      legs: { detail: 'fur', amount: 0.8, pattern: 'bands', patternStrength: 0.45, patternScale: 1.6, roughness: 0.7, specular: 0.25 } } },
    'Horned Beast': { regions: { body: { detail: 'fur', amount: 0.9, roughness: 0.75, specular: 0.2, sss: 0.15, belly: 0.4 },
      legs: { detail: 'wrinkles', amount: 1.0, roughness: 0.6, specular: 0.3 },
      accent: { detail: 'chitin', amount: 0.8, scale: 1.6, roughness: 0.35, specular: 0.6 } } },
    'Raptor': { regions: { body: { detail: 'scales', amount: 1.1, pattern: 'stripes', patternStrength: 0.4, patternScale: 0.9, belly: 0.5, roughness: 0.45, specular: 0.45, sss: 0.2 },
      legs: { detail: 'scales', amount: 0.9, scale: 1.3, roughness: 0.45 } } },
    'Centipede': { regions: { body: { detail: 'chitin', amount: 1.0, pattern: 'bands', patternStrength: 0.3, patternScale: 1.2, roughness: 0.2, specular: 0.95, belly: 0.25 },
      legs: { detail: 'chitin', amount: 0.7, roughness: 0.25, specular: 0.8 } } },
    'Stag Beetle': { regions: { body: { detail: 'chitin', amount: 0.6, roughness: 0.15, specular: 1.0, metal: 0.2, belly: 0.1 },
      legs: { detail: 'chitin', amount: 0.6, roughness: 0.2, specular: 0.9, metal: 0.15 },
      accent: { detail: 'chitin', amount: 0.5, roughness: 0.15, specular: 1.0, metal: 0.25 } } },
    'Human': { expression: { smile: 0.2 } },
    'Dwarf': { regions: { body: { detail: 'skin', amount: 1.4 }, top: { detail: 'cloth', amount: 1.2, pattern: 'cells', patternStrength: 0.25 }, hair: { detail: 'hair', amount: 1.3 } },
      expression: { smile: 0.1 }, hands: { pose: 'grip' } },
    'Elf': { regions: { body: { detail: 'skin', amount: 0.6, sss: 0.9 }, top: { detail: 'cloth', amount: 0.8, roughness: 0.6, specular: 0.35 } },
      face: { cheeks: 1.3, brow: 0.6 }, expression: { smile: 0.3 } },
    'Orc': { regions: { body: { detail: 'muscle', amount: 1.2, pattern: 'mottled', patternStrength: 0.35, patternScale: 1.3, sss: 0.5, roughness: 0.55 },
      top: { detail: 'wrinkles', amount: 1.3, roughness: 0.65, specular: 0.25 }, bottom: { detail: 'wrinkles', amount: 1.1, roughness: 0.7 } },
      face: { brow: 1.6, cheeks: 1.2, chin: 1.3 }, expression: { smile: -0.2 }, hands: { pose: 'fist', curl: 0.8 }, sculpt: { bulge: 1.5 } },
    'Goblin': { regions: { body: { detail: 'wrinkles', amount: 1.2, pattern: 'mottled', patternStrength: 0.4, patternScale: 1.8, sss: 0.6 } },
      face: { brow: 1.3, cheeks: 0.8 }, expression: { smile: 0.55 }, hands: { pose: 'claw' } },
    'Robot': { regions: { body: { detail: 'metal', amount: 1.0, roughness: 0.28, specular: 1.0, metal: 0.9, sss: 0 },
      legs: { detail: 'metal', amount: 0.8, roughness: 0.32, specular: 0.9, metal: 0.85 },
      top: { detail: 'plates', amount: 0.8, roughness: 0.35, specular: 0.8, metal: 0.7 }, bottom: { detail: 'plates', amount: 0.8, roughness: 0.4, specular: 0.7, metal: 0.6 },
      eyes: { glow: 1.0 }, hair: { detail: 'none' } },
      face: { brow: 0.4, cheeks: 0, lips: 0, eyelids: 0, sockets: 0.6, nostrils: 0, chin: 0.5 }, expression: { smile: 0, blinkRate: 0 }, hands: { pose: 'open', spread: 0.2 }, sculpt: { bulge: 0, crease: 0 } },
    'Sprinter': { regions: { top: { detail: 'cloth', amount: 0.6, roughness: 0.45, specular: 0.5 }, body: { sss: 0.85 } },
      expression: { smile: 0.1, mouthOpen: 0.25 }, hands: { pose: 'relaxed', curl: 1.2 } }
  };
  root.SPECIES.forEach(s => { if (POLISH[s.name]) s.polish = POLISH[s.name]; });
})(typeof window !== 'undefined' ? window : globalThis);
