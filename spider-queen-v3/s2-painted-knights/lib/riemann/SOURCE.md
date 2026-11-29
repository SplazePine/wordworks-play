# Where these files come from (read-only copies of Reimann's creature system)

- `genome.js species.js sim.js humanoid.js`: `/workspace/reimann/singularity-engine/parts/creature/` (the Step 1b upgraded copy: seeded RNG required, touchdown-snap fix, `behavior:'player'` steering).
- `renderer.orig.js`: `/workspace/reimann/creature-system/js/renderer.js` (unmodified; the upgraded copy has no renderer).
- `renderer.queen.js`: generated from `renderer.orig.js` by `tools/make_queen_renderer.py` (transparent background, no floor, no vignette).
Do not hand-edit these; regenerate or re-copy.
