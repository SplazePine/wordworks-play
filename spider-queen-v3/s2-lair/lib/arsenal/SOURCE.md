# Arsenal spells (read-only copies)

Copied unmodified from /workspace/splazebot/machine/spells/ (Splazebot's originals are never edited here):

- tilespell.js  (Tilespell 1.3)      -> the stone floor look, baked once and projected into the 2.5D cave
- light2d.js    (light2d 1.7-proposed) -> real cave darkness, torch pools (mist and glowing-webs options NOT used, see below); wired to the Esc "Lighting" slider
- firespell.js  (Firespell v1.12+)   -> wall-torch flames, rising embers, hit sparks, web / hatch pops

sha256 of the originals at copy time:
03b2bb6d5c44cd0388d38996825ca75c0ae37f10744d25e22f3ac3dd9b1ed72f  tilespell/tilespell.js
40e395d2e8f4e5bd6ff91e10e8ba512abde321e8d6d744ba80bed79164c071e0  light2d/light2d.js
b82bd8c21d74099649f6052324f9c78634b4b4530eedbc175f70a82daef95422  firespell/firespell.js

Game-side wiring lives in lib/cave.js (ours). 2.5D rules used come from /workspace/extractor/research/2.5D-GRAPHICS-REPORT-for-SG.md:
y-sorted sprites, blob contact shadows, one shared light + a real lit floor, distance haze, dark foreground rim + vignette, juice on hits.

Finding: light2d 1.7-proposed `apply(..., { webs })` without fog additively re-draws the whole light layer ('lighter' at 0.95), washing the frame to white. We pass `webs: false` and draw the web-strand glow ourselves in lib/cave.js. The originals were not edited.
