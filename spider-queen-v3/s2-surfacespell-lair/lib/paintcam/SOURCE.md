# lib/paintcam/ = Gametools' sealed packet src/, copied VERBATIM (never patched)

Source: /workspace/gametools/handoffs/paint-and-camera-kit-v1-20261129/src/  (packet status PROPOSED, SNAPSHOT, sealed 2026-11-29 America/Chicago)
Copied with `cp -r src/. lib/paintcam/`; `sha256sum` of every file matches the packet (verified at copy time; CHECKSUMS.sha256 of the packet also verifies clean).

Loaded by index.html (this order): lib/paintcam/lookspell.js (ST.LOOKSPELL, never ST.LOOK), lib/paintcam/depthspell.js (ST.DEPTH, kit copy 0.6.1-proposed, umbra default 0), lib/paintcam/paintcam.js (ST.PAINTCAM / PaintCamKit).
The packet's tilespell / light2d / firespell are byte-identical to lib/arsenal/ (already loaded; sha256 compared), so they are not loaded twice.
NOT loaded on purpose: vendor/camspell.js + vendor/worldspell.js (the game has its own follow camera; kit.cam stays null and the view is passed through hooks.view),
hook.js (it would replace the game's own window.__game test hook), vendor/painted.js, pathspell, gridspell, demo/.
Game-side wiring: index.html (PC object + render), lib/cave.js (moon wash + torch emitters), lib/lair.js (pillar casters). Friction log: tests/PAINTCAM-GAPS.md.

file                          sha256
demo/minimal.html                39bd88e85d3ea92a2dccfac18b32495c9dd50d0e45aa7f99e66234ee8546b24d
depthspell.js                f33c6cddaf89b1dd916fb9f1f87446c554be43760b1db1bcc9624ed1e31decf3
hook.js                b20b5e89c5bd1f80f11e1a4c82b1d8801d5f16c4e5bdf9cac73f78d04b638bc2
lookspell.js                c59022e9a95d215e6f57534ac98ce7b9cb2f9c56533fbea0b60561dc026ff132
paintcam.js                be7be77347e91c7ac0abe1fbd12c9aed406c2d3c9a94b22972663ca8c8710cfa
recipes/default.json                4e91c08cd9e8551af007f1309745fbc7d57ae080e16fd1655eab46a02f339077
vendor/camspell.js                29d055ad75f70da6dc8cbba0f2c632422487e47b255af2ed4b9b979930081b28
vendor/depthspell.js                ce4f01e1d4bf5a8f38ac41cfd12ffa126a5946def0d4909971cd24adbbda552c
vendor/firespell.js                b82bd8c21d74099649f6052324f9c78634b4b4530eedbc175f70a82daef95422
vendor/gridspell.js                014207e08996db9b649650d3f689bf7c903fc58e90dba8fad38ccc4cf145be97
vendor/light2d.js                40e395d2e8f4e5bd6ff91e10e8ba512abde321e8d6d744ba80bed79164c071e0
vendor/lookspell.js                c59022e9a95d215e6f57534ac98ce7b9cb2f9c56533fbea0b60561dc026ff132
vendor/painted.js                588951a87a111623b7b283c633ba7aa110e02d2699382f88879a17eec5fdb0d6
vendor/pathspell.js                4c4d94eead402be3c380f0a790d79a10ce515ec9531ace1134c9219f793e1a9a
vendor/tilespell.js                03b2bb6d5c44cd0388d38996825ca75c0ae37f10744d25e22f3ac3dd9b1ed72f
vendor/worldspell.js                6b268c5282af815b67ea82042a6cf1977d616912eca12f07d1fcbcb6153f491a
