# lib/paintcam/ = Gametools' sealed packet src/, copied VERBATIM (never patched)

Source: /workspace/gametools/handoffs/paint-and-camera-kit-v1.1-20261129/src/  (packet status PROPOSED, SNAPSHOT, sealed 2026-11-29 America/Chicago, API 0.1.1-proposed)
Packet CHECKSUMS.sha256 sha256: 0091d735074815a9bf3a9faece255e18eae88e8617712feb936a1d9103b62630
Copied with `cp -a src/. lib/paintcam/`; `sha256sum` of every file matches the packet (verified at copy time).

Loaded by index.html (this order): lib/paintcam/lookspell.js (ST.LOOKSPELL, never ST.LOOK), lib/paintcam/depthspell.js (ST.DEPTH, kit copy 0.6.2-proposed, umbra default 0), lib/paintcam/paintcam.js (ST.PAINTCAM / PaintCamKit 0.1.1-proposed), lib/paintcam/hook.js (PaintCamHook.merge into window.__game, never clobbers, state under __game.paintcam).
The packet's tilespell / light2d / firespell are byte-identical to lib/arsenal/ (already loaded; sha256 compared), so they are not loaded twice.
NOT loaded on purpose: vendor/camspell.js + vendor/worldspell.js (the game has its own follow camera; kit.cam stays null and the view is passed through hooks.view),
vendor/painted.js, pathspell, gridspell, demo/, recipes/ (recipe defaults are inlined in index.html).
Game-side wiring: index.html (PC object + render + setMood / padW / PaintCamHook), lib/cave.js (moon wash + flameEmitter), lib/lair.js (pillar casters + painted West Gate arch).

file                          sha256
demo/minimal.html                917dfb7045d84953c51512813f4bb60676b4896b525dcbfb283cc02b685b81ac
depthspell.js                    60ad7f5132b82d3904bb8c6aae87b30f44c326990d1c685f377eedb50c425478
hook.js                          6443d7b1bde8109583fead8db15319edaf0bc8375c87e9b9ac0f943f0c91524f
lookspell.js                     4b3ebffe09137f0b9ba9a7f7f995f6cbcacd89458065a672de0963d9b7c968e8
paintcam.js                      16fe96fcc15248e62621fbaa991dd4471dbd5b159913fd116328a55927b1b88f
recipes/default.json             a4985f6adfce37efba5e596203cdd09ddcf2a08d946642afb1a3dc96f97c641d
vendor/camspell.js               29d055ad75f70da6dc8cbba0f2c632422487e47b255af2ed4b9b979930081b28
vendor/depthspell.js             ce4f01e1d4bf5a8f38ac41cfd12ffa126a5946def0d4909971cd24adbbda552c
vendor/firespell.js              b82bd8c21d74099649f6052324f9c78634b4b4530eedbc175f70a82daef95422
vendor/gridspell.js              014207e08996db9b649650d3f689bf7c903fc58e90dba8fad38ccc4cf145be97
vendor/light2d.js                40e395d2e8f4e5bd6ff91e10e8ba512abde321e8d6d744ba80bed79164c071e0
vendor/lookspell.js              c59022e9a95d215e6f57534ac98ce7b9cb2f9c56533fbea0b60561dc026ff132
vendor/painted.js                588951a87a111623b7b283c633ba7aa110e02d2699382f88879a17eec5fdb0d6
vendor/pathspell.js              4c4d94eead402be3c380f0a790d79a10ce515ec9531ace1134c9219f793e1a9a
vendor/tilespell.js              03b2bb6d5c44cd0388d38996825ca75c0ae37f10744d25e22f3ac3dd9b1ed72f
vendor/worldspell.js             6b268c5282af815b67ea82042a6cf1977d616912eca12f07d1fcbcb6153f491a
