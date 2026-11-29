# lib/surfacespell/ = Gametools' sealed packet src/, copied VERBATIM (never patched)

Source: /workspace/gametools/handoffs/surfacespell-v1-20261129/src/  (packet status PROPOSED, SNAPSHOT, sealed 2026-11-29 America/Chicago)
Copied with `cp` of the five `src/*.js` files; `sha256sum` of every file matches the packet (verified at copy time). Packet `CHECKSUMS.sha256` sha256: `f01f3f54cc07c7caee9589b2d986630f2ff5a8104e5b4d1349794db361dacb77`.

Loaded by index.html (this order): lib/surfacespell/surfacespell.js (ST.SURFACE / SurfaceSpell), stonefloor.js, lightshaft.js, organicprop.js (also registers paintGrade), platelayer.js.
Game-side wiring: index.html (SS object + render + fullscreen fit), lib/cave.js (`Cave.decorate` for floor vignettes). Friction log: tests/SURFACESPELL-GAPS.md.
Reference Fidelity Lock: SurfaceSpell paints ENVIRONMENT only. The Painted Pixels Queen is never drawn, replaced, or restyled by this kit.

file                          sha256
lightshaft.js                760d9b7085333cb4f758db2d21817a145e04310d7c475062a5ce9f6906858f0f
organicprop.js                e98b70a28203f7024114dd2df96a32396696227c03e99f827d2ef500313630a8
platelayer.js                af94061bccd09cbcbf9111c552b53d0bcf0923bce64a9c0456f2a764668589b8
stonefloor.js                febb0bb037f902658c7a1f98526c0f787fbce4a59e3d72f4544e1c74876115d6
surfacespell.js                d51112531403e2ca6f531d4dd04cd4e972db677c458710d61523a8062a080a74
