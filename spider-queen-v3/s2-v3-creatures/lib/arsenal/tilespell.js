// Tilespell 1.3 (lookgaps-20261116): 1.2 plus ¾ walk-through (`prop … split Y` / `mask NAME` / `depth D`),
// directional soft cast shadows (`prop … shadow K dir DX DY`, `world shadow DX DY`), artscale and `prop … scale`
// for prop sprites (included in scaleCheck), and opt-in round / ragged floor-hole edges.
// Files that use none of the 1.3 keywords draw exactly as 1.2.
// Tilespell 1.2 (envfix-20261116): 1.1 plus depth layers (under / mist / over / fore, with parallax against the
// Camspell view, half-res baking and a fore fade near actors), floor holes (`terrain ... hole`), decals made from art
// and grouped around anchors (`decal ... art ... near ...`), a road edge that keeps its texture to the lip
// (`road ... lip keep`, optional `kerb`), creep with width jitter and gaps, `artscale`, a world-scale chart
// (`world unit` / `world class`, T.scaleCheck), a variety check on every layer (T.layerCheck), and noise-ragged
// edges (`ragged R` on creep, art decals, layers and props) so moss, canopy and webs never read as a smooth stroke.
// Files that use none of the 1.2 keywords draw exactly as 1.1.
// Tilespell 1.1 added ribbon roads, a seamless ground base,
// baked shading (wall shadow, distance darkening, zone shade, torch pools), and prop contact shadows,
// large props and life / glow hooks. Prop sway and flicker values come from bind.life (Lifesigns owns them);
// glow is emitted as light2d statements for Lightspell. Files that use none of this draw exactly as 1.0.
// Tilespell: the look of a tile level. Terrain groups, code-drawn or art-sheet tiles,
// 4-bit autotile, edge blends by rank, front faces, seeded decals (static ones baked,
// swaying ones drawn live), chunk bake / re-bake, and prop sprites back to front.
// Reads terrain glyphs from a map adapter (Gridspell, Levelspell, or { w, h, glyph }).
// Owns no runtime tile state and decides no gameplay. Camspell gives the view rect.
// No Math.random: every variation comes from an integer hash of (seed, cell, rule).
(function (root) {
  "use strict";

  const RAG_SHARED = typeof WeakMap !== "undefined" ? new WeakMap() : new Map(); // ragged sprite copies, per image object
  const KEYS = { size: 1, seed: 1, chunk: 1, blend: 1, terrain: 1, art: 1, decal: 1, prop: 1, base: 1, road: 1, ribbon: 1, shade: 1, pool: 1, propshade: 1, prebake: 1, layer: 1, put: 1, artscale: 1, world: 1 };
  const TAU = Math.PI * 2;

  function hex(s) {
    let h = String(s || "#000").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return "#" + h.toLowerCase();
  }
  function rgb(s) { const h = hex(s); return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function hash(a, b, c, d) {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ Math.imul(d | 0, 0x85ebca77);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return (h ^ (h >>> 15)) >>> 0;
  }

  function parse(text) {
    const S = { size: 16, seed: 1, chunk: 8, blend: 4, terrains: [], byGlyph: {}, byName: {}, art: {}, decals: [], props: {}, errors: [],
      base: null, roads: {}, ribbons: [], shades: [], pools: [], propshade: 0, prebake: false,
      layers: [], layerBy: {}, artscale: {}, world: null, holes: false };
    const lines = String(text || "").split("\n");
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim();
      if (!line || line[0] === "#") continue;
      const t = line.split(/\s+/);
      const err = function (m) { S.errors.push("line " + (li + 1) + ": " + m); };
      if (!KEYS[t[0]]) { err("unknown keyword " + t[0]); continue; }
      const at = function (w) { const i = t.indexOf(w, 1); return i > 0 ? i : -1; };
      if (t[0] === "size") S.size = Math.max(2, +t[1] | 0);
      else if (t[0] === "seed") S.seed = +t[1] | 0;
      else if (t[0] === "chunk") S.chunk = Math.max(1, +t[1] | 0);
      else if (t[0] === "blend") S.blend = Math.max(0, +t[1] | 0);
      else if (t[0] === "terrain") {
        const gi = at("glyphs"), ci = at("color"), ri = at("rank"), wi = at("wall"), ai = at("alpha");
        if (gi < 0 || ci < 0) { err("terrain needs glyphs and color"); continue; }
        const T = {
          name: t[1], index: S.terrains.length, glyphs: t[gi + 1], base: hex(t[ci + 1]), alt: hex(t[ci + 2] || t[ci + 1]),
          rank: ri > 0 ? +t[ri + 1] : 0, front: wi > 0 ? hex(t[wi + 1]) : null, op: ai > 0 ? Math.max(0, Math.min(1, +t[ai + 1])) : 1
        };
        const hi = at("hole");
        if (hi > 0) {
          T.hole = { lip: t[hi + 1] === "lip" ? Math.max(0, +t[hi + 2]) : 6 };
          if (t.indexOf("round", hi) > 0) T.hole.round = true;
          const rgi = t.indexOf("ragged", hi);
          if (rgi > 0) T.hole.rag = Math.max(0, +t[rgi + 1]);
          S.holes = true;
        }
        S.terrains.push(T);
        S.byName[T.name] = T;
        for (let k = 0; k < T.glyphs.length; k++) S.byGlyph[T.glyphs[k]] = T;
      } else if (t[0] === "art") S.art[t[1]] = t[2];
      else if (t[0] === "decal") {
        const oi = at("on"), di = at("density"), ci = at("color"), si = at("size"), wi = at("sway");
        if (oi < 0 || di < 0) { err("decal needs on and density"); continue; }
        S.decals.push({
          name: t[1], index: S.decals.length, on: t[oi + 1].split(","), density: +t[di + 1],
          color: hex(ci > 0 ? t[ci + 1] : "#fff"), a: si > 0 ? +t[si + 1] : 1, b: si > 0 ? +t[si + 2] : 1,
          sway: wi > 0 ? { amp: +t[wi + 1], period: +t[wi + 2] || 1 } : null
        });
        const ai = at("art"), ni = at("near"), ri = at("r"), sci = at("scale"), ti = at("tone"), ali = at("alpha"), D = S.decals[S.decals.length - 1];
        const rgd = at("ragged");
        if (ai > 0 && rgd > 0) D.rag = Math.max(0, +t[rgd + 1]);
        if (ai > 0) { D.art = t[ai + 1].split(","); D.scale = sci > 0 ? [+t[sci + 1], +(t[sci + 2] || t[sci + 1])] : [0.8, 1.2]; D.tone = ti > 0 ? +t[ti + 1] : 1; D.alpha = ali > 0 ? +t[ali + 1] : 1; S.artDecals = true; }
        if (ni > 0) { D.near = t[ni + 1].split(","); D.nr = ri > 0 ? Math.max(0.5, +t[ri + 1]) : 3; }
      } else if (t[0] === "prop") {
        const gi = at("glow"), lim = gi > 0 ? gi : t.length;
        const atb = function (w) { const i = t.indexOf(w, 1); return i > 0 && i < lim ? i : -1; };
        const ci = atb("color"), si = atb("size"), hi = atb("shadow"), li = atb("life"), fi = atb("fit"), rgp = atb("ragged");
        const spi = atb("split"), mi = atb("mask"), dei = atb("depth"), sci = atb("scale");
        const look = { color: hex(ci > 0 ? t[ci + 1] : "#888"), w: si > 0 ? +t[si + 1] : 8, h: si > 0 ? +t[si + 2] : 8 };
        if (hi > 0 || li > 0 || gi > 0 || fi > 0 || rgp > 0 || spi > 0 || mi > 0 || sci > 0) {
          if (rgp > 0) look.rag = Math.max(0, +t[rgp + 1]);
          look.rich = true; look.shadow = hi > 0 ? +t[hi + 1] : 0; look.life = li > 0 ? t[li + 1] : null;
          look.glow = gi > 0 ? t.slice(gi + 1) : null; look.fit = fi > 0;
          if (hi > 0 && t[hi + 2] === "dir") look.sdir = [+t[hi + 3], +t[hi + 4]];
          if (spi > 0) look.split = +t[spi + 1];
          if (mi > 0) look.mask = t[mi + 1];
          if (dei > 0) look.depth = +t[dei + 1];
          if (sci > 0) look.scale = +t[sci + 1];
        }
        const names = t[1].split(",");
        for (let k = 0; k < names.length; k++) S.props[names[k]] = look;
      } else if (t[0] === "base") {
        const si = at("scale"), di = at("detail"), ai = at("art"), cols = [];
        for (let k = 1; k < t.length && t[k][0] === "#"; k++) cols.push(rgb(t[k]));
        if (!cols.length || si < 0) { err("base needs colours and scale"); continue; }
        S.base = { cols: cols, scale: Math.max(1, +t[si + 1]), detail: di > 0 ? Math.max(1, +t[di + 1]) : 0, art: ai > 0 ? t[ai + 1] : null };
      } else if (t[0] === "road") {
        const wi = at("width"), ci = at("color"), ei = at("edge"), ki = at("creep"), si = at("stone"), ai = at("art");
        if (wi < 0 || ci < 0) { err("road needs width and color"); continue; }
        S.roads[t[1]] = {
          name: t[1], width: +t[wi + 1], core: rgb(t[ci + 1]), alt: rgb(t[ci + 2] && t[ci + 2][0] === "#" ? t[ci + 2] : t[ci + 1]),
          edge: ei > 0 ? Math.max(0, +t[ei + 1]) : 0, creep: ki > 0 ? { col: rgb(t[ki + 1]), px: Math.max(0, +t[ki + 2]) } : null,
          stone: si > 0 ? Math.max(4, +t[si + 1]) : 14, art: ai > 0 ? t[ai + 1] : null
        };
        const R0 = S.roads[t[1]], li = at("lip"), kbi = at("kerb"), ji = at("jitter"), gi = at("gaps");
        if (li > 0 && t[li + 1] === "keep") R0.lip = true;
        if (kbi > 0) R0.kerb = { w: Math.max(2, +t[kbi + 1]), col: rgb(t[kbi + 2] && t[kbi + 2][0] === "#" ? t[kbi + 2] : "#6a6258") };
        const rgi = at("ragged");
        if (R0.creep && rgi > 0) R0.creep.rag = Math.max(0, +t[rgi + 1]);
        if (R0.creep && (ji > 0 || gi > 0)) { R0.creep.jit = ji > 0 ? Math.max(0, Math.min(0.95, +t[ji + 1])) : 0; R0.creep.gaps = gi > 0 ? Math.max(0, Math.min(0.9, +t[gi + 1])) : 0; }
      } else if (t[0] === "ribbon") {
        if (t[2] === "lanes") S.ribbons.push({ style: t[1], lanes: true });
        else if (t[2] === "points") {
          const nums = t.slice(3).map(Number), pts = [];
          for (let k = 0; k + 1 < nums.length; k += 2) pts.push([nums[k], nums[k + 1]]);
          S.ribbons.push({ style: t[1], points: pts });
        } else err("ribbon needs lanes or points");
      } else if (t[0] === "shade") {
        if (t[1] === "wall") S.shades.push({ kind: "wall", terrain: t[2], px: Math.max(1, +t[3]), k: +t[4] });
        else if (t[1] === "far") S.shades.push({ kind: "far", px: Math.max(1, +t[2]), k: +t[3] });
        else if (t[1] === "zone") S.shades.push({ kind: "zone", x: +t[2], y: +t[3], w: +t[4], h: +t[5], k: +t[6] });
        else err("unknown shade " + t[1]);
      } else if (t[0] === "propshade") S.propshade = Math.max(0, Math.min(1, t[1] == null ? 1 : +t[1]));
      else if (t[0] === "prebake") S.prebake = true;
      else if (t[0] === "layer") {
        const kind = t[2], pi = at("par");
        if (["under", "mist", "over", "fore"].indexOf(kind) < 0) { err("layer kind must be under, mist, over or fore"); continue; }
        const fi = at("fill"), hz = at("haze"), fd = at("fade"), rf = at("ref"), al = at("alpha"), tn = at("tone"), ds = at("desat");
        const Ly = { name: t[1], kind: kind, par: pi > 0 ? +t[pi + 1] : (kind === "under" ? 0.7 : kind === "mist" ? 0.85 : kind === "over" ? 1.15 : 1.4),
          half: at("half") > 0, alpha: al > 0 ? +t[al + 1] : 1, tone: tn > 0 ? +t[tn + 1] : 1, desat: ds > 0 ? +t[ds + 1] : 0,
          fill: fi > 0 ? [rgb(t[fi + 1]), rgb(t[fi + 2] && t[fi + 2][0] === "#" ? t[fi + 2] : t[fi + 1])] : null,
          haze: hz > 0 ? { col: rgb(t[hz + 1]), a: +t[hz + 2], scale: t[hz + 3] === "scale" ? Math.max(4, +t[hz + 4]) : 90 } : null,
          fade: fd > 0 ? { r: +t[fd + 1], min: t[fd + 2] === "min" ? +t[fd + 3] : 0.15 } : null,
          ref: rf > 0 ? [+t[rf + 1], +t[rf + 2]] : [0, 0], items: [], rag: at("ragged") > 0 ? Math.max(0, +t[at("ragged") + 1]) : 0 };
        S.layers.push(Ly); S.layerBy[Ly.name] = Ly;
      } else if (t[0] === "put") {
        const Ly = S.layerBy[t[1]];
        if (!Ly) { err("put on unknown layer " + t[1]); continue; }
        const sc = at("scale"), aa = at("a");
        Ly.items.push({ img: t[2], x: +t[3], y: +t[4], scale: sc > 0 ? +t[sc + 1] : 1, flip: at("flip") > 0, top: at("top") > 0, a: aa > 0 ? +t[aa + 1] : 1 });
      } else if (t[0] === "artscale") S.artscale[t[1]] = Math.max(0.05, +t[2] || 1);
      else if (t[0] === "world") {
        S.world = S.world || { unit: 0, classes: [] };
        if (t[1] === "unit") S.world.unit = +t[2];
        else if (t[1] === "class") { const mi = at("max"), ni2 = at("min"); S.world.classes.push({ kinds: t[2].split(","), max: mi > 0 ? +t[mi + 1] : Infinity, min: ni2 > 0 ? +t[ni2 + 1] : 0 }); }
        else if (t[1] === "shadow") S.world.shadow = { dx: +t[2], dy: +t[3] };
        else err("world needs unit, class or shadow");
      }
      else if (t[0] === "pool") {
        const ri = at("r"), ci = at("color"), ai = at("a");
        S.pools.push({ kinds: String(t[1]).split(","), r: ri > 0 ? +t[ri + 1] : 4, col: rgb(ci > 0 ? t[ci + 1] : "#ffb060"), a: ai > 0 ? +t[ai + 1] : 0.4 });
      }
    }
    return S;
  }

  function adapt(map) {
    if (!map) return { w: 0, h: 0, glyph: function () { return null; } };
    const w = map.w, h = map.h;
    const read = typeof map.glyph === "function" ? function (x, y) { return map.glyph(x, y); } : function (x, y) { return map.at(x, y); };
    return { w: w, h: h, glyph: function (x, y) { const v = read(x, y); return v && typeof v === "object" ? v.glyph : v; },
      lanes: typeof map.lanes === "function" ? function () { return map.lanes(); } : null };
  }

  function create(text, opt) {
    opt = opt || {};
    const spec = parse(text);
    if (spec.errors.length && opt.strict !== false) throw new Error("Tilespell: " + spec.errors.join("; "));
    const bind = opt.bind || {};
    let off = !!opt.off;
    const src = adapt(opt.map);
    const W = src.w, H = src.h, S = spec.size, CH = spec.chunk, CP = CH * S;
    const NX = Math.ceil(W / CH), NY = Math.ceil(H / CH);
    const chunks = new Array(NX * NY).fill(null);
    const dirty = new Uint8Array(NX * NY).fill(1);
    const problems = {};
    let bakes = 0;
    const FALL = { name: "?", base: "#ff00ff", alt: "#ff00ff", rank: -1, front: null, index: -1 };

    function terr(x, y) {
      if (x < 0 || y < 0 || x >= W || y >= H) return null;
      const g = src.glyph(x, y);
      const T = spec.byGlyph[g];
      if (!T) { problems["unknown-glyph:" + g] = true; return FALL; }
      return T;
    }
    function mask(x, y) {
      const T = terr(x, y);
      if (!T) return 0;
      const same = function (nx, ny) { const U = terr(nx, ny); return U === null || U === T; };
      return (same(x, y + 1) ? 1 : 0) | (same(x + 1, y) ? 2 : 0) | (same(x, y - 1) ? 4 : 0) | (same(x - 1, y) ? 8 : 0);
    }

    // Decals: static ones are baked; swaying ones are kept per chunk and drawn live.
    function cellDecals(x, y) {
      const T = terr(x, y);
      const out = [];
      if (!T) return out;
      for (let r = 0; r < spec.decals.length; r++) {
        const d = spec.decals[r];
        if (d.art || d.on.indexOf(T.name) < 0) continue;
        const h0 = hash(spec.seed, x, y, 1000 + r);
        if (h0 / 4294967296 >= d.density) continue;
        const h1 = hash(spec.seed, x, y, 2000 + r), h2 = hash(spec.seed, x, y, 3000 + r);
        const s = d.a + (h1 % (d.b - d.a + 1));
        const ox = h2 % Math.max(1, S - s + 1), oy = (h2 >>> 11) % Math.max(1, S - s + 1);
        out.push({
          rule: d.name, r: r, key: (y * W + x) * 64 + r, cx: x, cy: y, terrain: T.name,
          x: x * S + ox, y: (H - 1 - y) * S + oy, s: s, color: d.color,
          sway: d.sway, phase: (hash(spec.seed, x, y, 4000 + r) % 6283) / 1000
        });
      }
      return out;
    }
    const swayBy = new Array(NX * NY);
    function chunkOfCell(x, y) { return Math.floor(x / CH) + Math.floor((H - 1 - y) / CH) * NX; }
    function rebuildSway(ci) {
      const i = ci % NX, j = Math.floor(ci / NX), list = [];
      for (let r = j * CH; r < Math.min(H, (j + 1) * CH); r++) {
        const y = H - 1 - r;
        for (let x = i * CH; x < Math.min(W, (i + 1) * CH); x++) {
          const ds = cellDecals(x, y);
          for (let k = 0; k < ds.length; k++) if (ds[k].sway) list.push(ds[k]);
        }
      }
      swayBy[ci] = list;
    }
    for (let ci = 0; ci < NX * NY; ci++) rebuildSway(ci);

    function band(g, color, alpha, x, y, w, h) { g.globalAlpha = alpha; g.fillStyle = color; g.fillRect(x, y, w, h); }
    function drawCell(g, x, y, px0, py0) {
      const T = terr(x, y);
      const m = mask(x, y);
      const sheet = spec.art[T.name] && typeof bind.image === "function" ? bind.image(spec.art[T.name]) : null;
      g.globalAlpha = 1;
      if (sheet) g.drawImage(sheet, m * S, 0, S, S, px0, py0, S, S);
      else {
        g.fillStyle = T.base; g.fillRect(px0, py0, S, S);
        g.fillStyle = T.alt;
        for (let k = 0; k < 6; k++) {
          const hk = hash(spec.seed, x, y, 100 + k);
          g.fillRect(px0 + (hk % (S - 1)), py0 + ((hk >>> 9) % (S - 1)), 2, 2);
        }
      }
      const B = spec.blend;
      if (B > 0) {
        const N = terr(x, y + 1), E = terr(x + 1, y), So = terr(x, y - 1), Wt = terr(x - 1, y);
        for (let i = 0; i < B; i++) {
          const a = 0.75 * (1 - i / B);
          if (N && N.rank > T.rank) band(g, N.base, a, px0, py0 + i, S, 1);
          if (So && So.rank > T.rank) band(g, So.base, a, px0, py0 + S - 1 - i, S, 1);
          if (E && E.rank > T.rank) band(g, E.base, a, px0 + S - 1 - i, py0, 1, S);
          if (Wt && Wt.rank > T.rank) band(g, Wt.base, a, px0 + i, py0, 1, S);
        }
        g.globalAlpha = 1;
      }
      if (T.front) {
        const below = terr(x, y - 1);
        if (below && below !== T) { const fh = Math.max(1, S >> 2); g.fillStyle = T.front; g.fillRect(px0, py0 + S - fh, S, fh); }
      }
      const ds = cellDecals(x, y);
      for (let k = 0; k < ds.length; k++) {
        if (ds[k].sway) continue;
        g.fillStyle = ds[k].color; g.fillRect(ds[k].x - x * S + px0, ds[k].y - (H - 1 - y) * S + py0, ds[k].s, ds[k].s);
      }
    }
    function makeCanvas(w, h) {
      if (typeof bind.canvas === "function") return bind.canvas(w, h);
      const c = root.document.createElement("canvas"); c.width = w; c.height = h; return c;
    }
    function bake(ci) {
      if (rich) return bakeRich(ci);
      const i = ci % NX, j = Math.floor(ci / NX);
      const cw = Math.min(CP, W * S - i * CP), chh = Math.min(CP, H * S - j * CP);
      let c = chunks[ci];
      if (!c || c.width !== cw || c.height !== chh) c = chunks[ci] = makeCanvas(cw, chh);
      const g = c.getContext("2d");
      for (let r = j * CH; r < Math.min(H, (j + 1) * CH); r++) {
        const y = H - 1 - r;
        for (let x = i * CH; x < Math.min(W, (i + 1) * CH); x++) drawCell(g, x, y, (x - i * CH) * S, (r - j * CH) * S);
      }
      g.globalAlpha = 1;
      dirty[ci] = 0;
      bakes++;
    }
    // ---- 1.1 rich bake: base fill, ribbons, shading and pools, all per world pixel (chunk seams cannot exist) ----
    const rich = !!(spec.base || spec.ribbons.length || spec.shades.length || spec.pools.length ||
      spec.terrains.some(function (q) { return q.op !== 1; }) || spec.holes || spec.artDecals);
    let propList = (opt.props || []).slice();
    let ribbonSrc = null, ribbons = null;
    const artCache = {};
    function artPixels(name) {
      if (artCache[name] !== undefined) return artCache[name];
      const img = typeof bind.image === "function" ? bind.image(name) : null;
      if (!img || !img.width) { artCache[name] = null; return null; }
      const c = makeCanvas(img.width, img.height), g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      artCache[name] = { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
      return artCache[name];
    }
    function vn(x, y, salt) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), K = 4294967296;
      const a = hash(spec.seed, ix, iy, salt) / K, b = hash(spec.seed, ix + 1, iy, salt) / K;
      const c = hash(spec.seed, ix, iy + 1, salt) / K, e = hash(spec.seed, ix + 1, iy + 1, salt) / K;
      return (a + (b - a) * sx) * (1 - sy) + (c + (e - c) * sx) * sy;
    }
    const cellPx = function (p) { return [(p[0] + 0.5) * S, (H - 1 - p[1] + 0.5) * S]; };
    // Centripetal Catmull-Rom through the points, 8 steps per span.
    function smoothLine(P) {
      if (P.length < 3) return P.slice();
      const out = [P[0]];
      const ext = function (k) {
        if (k < 0) return [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]];
        if (k >= P.length) { const n = P.length - 1; return [2 * P[n][0] - P[n - 1][0], 2 * P[n][1] - P[n - 1][1]]; }
        return P[k];
      };
      for (let i = 0; i + 1 < P.length; i++) {
        const p0 = ext(i - 1), p1 = P[i], p2 = P[i + 1], p3 = ext(i + 2);
        const kn = function (a, b) { return Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]))); };
        const t1 = kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3);
        for (let s = 1; s <= 8; s++) {
          const t = t1 + (t2 - t1) * s / 8;
          const L = function (a, b, ta, tb) { return [(tb - t) / (tb - ta) * a[0] + (t - ta) / (tb - ta) * b[0], (tb - t) / (tb - ta) * a[1] + (t - ta) / (tb - ta) * b[1]]; };
          const A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
          const B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3);
          out.push(L(B1, B2, t1, t2));
        }
      }
      return out;
    }
    function buildRibbon(st, pts, width) {
      const P = smoothLine(pts.map(cellPx)), segs = [];
      let cum = 0;
      for (let i = 0; i + 1 < P.length; i++) { const L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); segs.push([P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], cum, L]); cum += L; }
      return { st: st, hw: width / 2, segs: segs };
    }
    function getRibbons() {
      if (ribbons) return ribbons;
      ribbons = [];
      const list = ribbonSrc || spec.ribbons;
      for (let k = 0; k < list.length; k++) {
        const r = list[k], st = spec.roads[r.style];
        if (!st) { problems["unknown-road:" + r.style] = true; continue; }
        if (r.lanes) {
          const ls = src.lanes ? src.lanes() : [];
          if (!src.lanes) problems["no-lanes-in-map"] = true;
          for (let q = 0; q < ls.length; q++) ribbons.push(buildRibbon(st, ls[q].points, ls[q].w * S));
        } else ribbons.push(buildRibbon(st, r.points || [], r.width || st.width));
      }
      return ribbons;
    }
    function segD(px, py, s) {
      const dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy;
      let t = L ? ((px - s[0]) * dx + (py - s[1]) * dy) / L : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const qx = s[0] + t * dx - px, qy = s[1] + t * dy - py;
      return Math.sqrt(qx * qx + qy * qy);
    }
    const sstep = function (e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    function roadColor(st, X, Y, d, hw, out) {
      const art = st.art ? artPixels(st.art) : null;
      if (art) {
        const as = spec.artscale[st.art], AX = as ? X / as : X, AY = as ? Y / as : Y;
        const ax = ((Math.floor(AX) % art.w) + art.w) % art.w, ay = ((Math.floor(AY) % art.h) + art.h) % art.h, o = (ay * art.w + ax) * 4;
        out[0] = art.d[o]; out[1] = art.d[o + 1]; out[2] = art.d[o + 2];
      } else {
        const s0 = st.stone, gx = Math.floor(X / s0), gy = Math.floor(Y / s0);
        let f1 = 1e9, f2 = 1e9, id = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const cx = gx + ox, cy = gy + oy;
          const px = (cx + 0.15 + 0.7 * hash(spec.seed, cx, cy, 7001) / 4294967296) * s0;
          const py = (cy + 0.15 + 0.7 * hash(spec.seed, cx, cy, 7002) / 4294967296) * s0;
          const dd = Math.hypot(X - px, Y - py);
          if (dd < f1) { f2 = f1; f1 = dd; id = hash(spec.seed, cx, cy, 7003); } else if (dd < f2) f2 = dd;
        }
        const gap = f2 - f1, m = Math.min(1, gap / (s0 * 0.12)), dome = 0.8 + 0.2 * Math.min(1, gap / (s0 * 0.5));
        const mix = (id % 1000) / 1000, tone = 0.9 + 0.2 * ((id >>> 10) % 1000) / 1000;
        for (let c = 0; c < 3; c++) {
          const stone = (st.core[c] + (st.alt[c] - st.core[c]) * mix) * tone * dome;
          out[c] = st.alt[c] * 0.5 * (1 - m) + stone * m;
        }
      }
      // worn border: the texture fades into a plain tone near the ribbon edge, so the border follows the curve
      const ein = hw - d, wt = st.lip ? 1 : sstep(st.edge * 0.5, st.edge * 1.5 + 3, ein);
      if (wt < 1) for (let c = 0; c < 3; c++) out[c] = ((st.core[c] + st.alt[c]) * 0.5 * 0.94) * (1 - wt) + out[c] * wt;
      const worn = 1 + 0.08 * Math.max(0, 1 - d / Math.max(1, hw));
      out[0] *= worn; out[1] *= worn; out[2] *= worn;
    }
    function bakeRich(ci) {
      const i = ci % NX, j = Math.floor(ci / NX);
      const cw = Math.min(CP, W * S - i * CP), chh = Math.min(CP, H * S - j * CP);
      let c = chunks[ci];
      if (!c || c.width !== cw || c.height !== chh) c = chunks[ci] = makeCanvas(cw, chh);
      const g = c.getContext("2d");
      const X0 = i * CP, Y0 = j * CP;
      // 1. base
      const im0 = g.createImageData(cw, chh), d0 = im0.data, B = spec.base;
      const bart = B && B.art ? artPixels(B.art) : null;
      for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
        const o = (y * cw + x) * 4;
        d0[o + 3] = 255;
        if (!B) continue;
        const X = X0 + x + 0.5, Y = Y0 + y + 0.5;
        let t = 0.6 * vn(X / B.scale, Y / B.scale, 8001) + 0.25 * vn(X * 3 / B.scale, Y * 3 / B.scale, 8002);
        t += B.detail ? 0.15 * vn(X / B.detail, Y / B.detail, 8003) : 0.15 * 0.5;
        const grain = (hash(spec.seed, X0 + x, Y0 + y, 8004) % 7) - 3;
        const C = B.cols, n = C.length;
        let r, gg, b;
        if (n === 1) { r = C[0][0]; gg = C[0][1]; b = C[0][2]; }
        else {
          // colour ramp: last colour = darkest end, then the first, then the second (#c1 #c2 [#c3])
          const ramp = n >= 3 ? [C[2], C[0], C[1]] : [C[0], C[1]];
          const f = Math.max(0, Math.min(0.9999, (t - 0.2) / 0.6)) * (ramp.length - 1), k = Math.floor(f), u = f - k;
          r = ramp[k][0] + (ramp[k + 1][0] - ramp[k][0]) * u; gg = ramp[k][1] + (ramp[k + 1][1] - ramp[k][1]) * u; b = ramp[k][2] + (ramp[k + 1][2] - ramp[k][2]) * u;
        }
        if (bart) {
          const bs = spec.artscale[B.art], BX = bs ? X / bs : X, BY = bs ? Y / bs : Y;
          const ax = ((Math.floor(BX) % bart.w) + bart.w) % bart.w, ay = ((Math.floor(BY) % bart.h) + bart.h) % bart.h, q = (ay * bart.w + ax) * 4, k2 = 0.55 + 0.9 * t;
          r = bart.d[q] * k2; gg = bart.d[q + 1] * k2; b = bart.d[q + 2] * k2;
        }
        d0[o] = r + grain; d0[o + 1] = gg + grain; d0[o + 2] = b + grain;
      }
      g.putImageData(im0, 0, 0);
      // 2. cell looks over the base (terrain alpha), blends, faces, static decals
      for (let r = j * CH; r < Math.min(H, (j + 1) * CH); r++) {
        const y = H - 1 - r;
        for (let x = i * CH; x < Math.min(W, (i + 1) * CH); x++) drawCellRich(g, x, y, (x - i * CH) * S, (r - j * CH) * S);
      }
      g.globalAlpha = 1;
      if (spec.artDecals) drawArtDecals(g, X0, Y0, cw, chh);
      // 3. ribbons, shading, pools
      const R = getRibbons(), shades = spec.shades;
      let far = null; const walls = [], zones = [];
      for (let k = 0; k < shades.length; k++) {
        if (shades[k].kind === "far") far = shades[k];
        else if (shades[k].kind === "wall") walls.push(shades[k]);
        else zones.push(shades[k]);
      }
      const near = [];
      for (let k = 0; k < R.length; k++) {
        const st = R[k].st, m = R[k].hw + Math.max(st.edge, st.creep ? st.creep.px * (st.creep.jit ? 1 + st.creep.jit : 1) * 1.3 + 4 : 0, st.lip ? st.stone : 0) + (far ? far.px : 0) + 2;
        const segs = R[k].segs.filter(function (s) {
          return Math.max(s[0], s[2]) >= X0 - m && Math.min(s[0], s[2]) <= X0 + cw + m && Math.max(s[1], s[3]) >= Y0 - m && Math.min(s[1], s[3]) <= Y0 + chh + m;
        });
        near.push(segs);
      }
      const pools = [];
      for (let k = 0; k < spec.pools.length; k++) {
        const pl = spec.pools[k];
        for (let q = 0; q < propList.length; q++) {
          const p = propList[q];
          if (pl.kinds.indexOf(p.kind) < 0) continue;
          const px = (p.x + (p.w || 1) / 2) * S, py = (H - p.y - (p.h || 1) / 2) * S, rr = pl.r * S;
          if (px + rr < X0 || px - rr > X0 + cw || py + rr < Y0 || py - rr > Y0 + chh) continue;
          pools.push({ x: px, y: py, r: rr, col: pl.col, a: pl.a });
        }
      }
      if (!R.length && !shades.length && !pools.length) { if (spec.holes) holePass(g, X0, Y0, cw, chh, null); dirty[ci] = 0; bakes++; return; }
      const im = g.getImageData(0, 0, cw, chh), d = im.data, rc = [0, 0, 0];
      for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
        const o = (y * cw + x) * 4, X = X0 + x + 0.5, Y = Y0 + y + 0.5;
        let r0 = d[o], g0 = d[o + 1], b0 = d[o + 2], umin = Infinity;
        for (let k = 0; k < R.length; k++) {
          const segs = near[k];
          if (!segs.length) continue;
          let dd = Infinity, qb = 0;
          for (let q = 0; q < segs.length; q++) { const v = segD(X, Y, segs[q]); if (v < dd) { dd = v; qb = q; } }
          const st = R[k].st, hw = R[k].hw, u = dd - hw;
          if (u < umin) umin = u;
          let a = st.edge > 0 ? Math.max(0, Math.min(1, 0.5 - u / st.edge)) : (u <= 0 ? 1 : 0);
          const ext = st.kerb || (st.creep && st.creep.jit != null) ? arcAt(X, Y, segs[qb]) : null;
          if (st.lip) a = st.kerb ? Math.max(0, Math.min(1, 0.5 - u)) : lipAlpha(st, X, Y, u, hw, segs);
          if (a > 0) {
            roadColor(st, X, Y, dd, hw, rc);
            if (st.kerb && u > -st.kerb.w - 0.5) kerbColor(st, ext, u, rc);
            r0 += (rc[0] - r0) * a; g0 += (rc[1] - g0) * a; b0 += (rc[2] - b0) * a;
          }
          if (st.creep && st.creep.px > 0) {
            const cp = st.creep.px, J = st.creep.jit != null;
            const reach = J ? cp * creepWidth(st.creep, ext) : cp * (0.35 + 0.9 * vn(X / 19, Y / 19, 8101));
            // ragged: wave + noise on the outer edge, faded out where the stretch is thin so gaps stay gaps
            // ragged: wave + noise on the outer edge (|raggedEdge| <= 2.35 R), faded out where the stretch is thin so gaps stay
            // gaps; it is only evaluated in the band where it can change the result
            const RG = st.creep.rag, bd = RG ? 2.4 * RG : 0;
            let edgeK;
            if (!RG) edgeK = 1 - sstep(reach - 3, reach, u);
            else if (u <= reach - bd - 1.2) edgeK = 1;
            else if (u >= reach + bd) edgeK = 0;
            else { const reachR = reach + raggedEdge(X, Y, RG) * sstep(0, 4, reach); edgeK = 1 - sstep(reachR - (J ? 0.6 : 1.2), reachR, u); }
            const inK = J ? sstep(-1.5, 1.5, u) : sstep(-0.4 * cp - 3, -0.4 * cp + 1, u);
            if (inK > 0 && edgeK > 0) {
              const C = st.creep.col;
              if (J) {
                // jitter path: moss clumps. Cover is high inside a clump, the colour runs from a dark olive core to a
                // yellow-green leaf highlight (never neon, never black)
                const cl = vn(X / 5, Y / 5, 8104), ca = inK * edgeK * (0.72 + 0.28 * sstep(0.2, 0.6, cl));
                const lt = Math.max(0, Math.min(1, 0.65 * vn(X / 2.6, Y / 2.6, 8105) + 0.35 * cl));
                const d0 = 0.62;
                for (let c = 0; c < 3; c++) {
                  const hiC = C[c] + ([200, 200, 110][c] - C[c]) * 0.25, v = C[c] * d0 + (hiC - C[c] * d0) * lt;
                  if (c === 0) r0 += (v - r0) * ca; else if (c === 1) g0 += (v - g0) * ca; else b0 += (v - b0) * ca;
                }
              } else {
                const ca = inK * edgeK * (0.55 + 0.4 * vn(X / 7, Y / 7, 8102)), tone = 0.8 + 0.4 * vn(X / 5, Y / 5, 8103);
                r0 += (C[0] * tone - r0) * ca; g0 += (C[1] * tone - g0) * ca; b0 += (C[2] * tone - b0) * ca;
              }
            }
          }
        }
        let keep = 1;
        if (far) keep *= 1 - far.k * (R.length ? sstep(0, far.px, umin) : 1);
        if (walls.length) {
          const cx = Math.floor(X / S), row = Math.floor(Y / S), cy = H - 1 - row, own = terr(cx, cy);
          for (let k = 0; k < walls.length; k++) {
            const wl = walls[k];
            if (own && own.name === wl.terrain) continue;
            const kmax = Math.ceil(wl.px / S);
            for (let q = 1; q <= kmax; q++) {
              const T2 = terr(cx, cy + q);
              if (T2 && T2.name === wl.terrain) {
                const dist = Y - (row - q + 1) * S;
                if (dist < wl.px) keep *= 1 - wl.k * (1 - dist / wl.px);
                break;
              }
            }
          }
        }
        for (let k = 0; k < zones.length; k++) {
          const z = zones[k], zx0 = z.x * S, zx1 = (z.x + z.w) * S, zy0 = (H - z.y - z.h) * S, zy1 = (H - z.y) * S;
          if (X < zx0 || X > zx1 || Y < zy0 || Y > zy1) continue;
          keep *= 1 - z.k * Math.max(0, Math.min(1, Math.min(X - zx0, zx1 - X, Y - zy0, zy1 - Y) / S));
        }
        r0 *= keep; g0 *= keep; b0 *= keep;
        for (let k = 0; k < pools.length; k++) {
          const pl = pools[k], dist = Math.hypot(X - pl.x, Y - pl.y);
          if (dist >= pl.r) continue;
          const f = (1 - dist / pl.r) * (1 - dist / pl.r) * pl.a;
          r0 = r0 * (1 + 2.2 * f * pl.col[0] / 255) + pl.col[0] * f * 0.15;
          g0 = g0 * (1 + 2.2 * f * pl.col[1] / 255) + pl.col[1] * f * 0.15;
          b0 = b0 * (1 + 2.2 * f * pl.col[2] / 255) + pl.col[2] * f * 0.15;
        }
        d[o] = r0; d[o + 1] = g0; d[o + 2] = b0;
      }
      if (spec.holes) holePass(null, X0, Y0, cw, chh, d);
      g.putImageData(im, 0, 0);
      dirty[ci] = 0;
      bakes++;
    }
    // ---- 1.2 ragged edges: a short wave plus two octaves of noise, in px (R = amplitude) ----
    function raggedEdge(X, Y, R) { return R * ((vn(X / 7, Y / 7, 8172) - 0.5) * 1.8 + (vn(X / 3.2, Y / 3.2, 8170) - 0.5) * 1.5 + (vn(X / 1.5, Y / 1.5, 8171) - 0.5) * 0.7 + 0.35 * Math.sin((X + 1.7 * Y) / 2.3)); }
    // sprite edge raggedness: a seeded domain warp (each output pixel reads the sprite a few px away, three noise octaves
    // plus a short wave). Edges get bitten and pushed out unevenly while thin strands survive as strands (no erosion),
    // so coverage stays close to the original. Baked once per (image, R), never per frame.
    const ragC = {};
    function raggedCopy(img, name, R) {
      if (!(R > 0) || !img || !img.width) return img;
      const key = name + "|" + R;
      if (ragC[key] !== undefined) return ragC[key];
      // the warp depends only on the image, the seed and R, so one copy is shared by every Tilespell instance in the page
      let byImg = RAG_SHARED.get(img); if (!byImg) { byImg = {}; RAG_SHARED.set(img, byImg); }
      const rk = spec.seed + "|" + R;
      if (byImg[rk]) return (ragC[key] = byImg[rk]);
      const w = img.width, h = img.height, c = makeCanvas(w, h), g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const src = g.getImageData(0, 0, w, h), sd = src.data, im = g.createImageData(w, h), d = im.data;
      const s1 = R + 2, s2 = 0.4 * R + 1.5, rr = Math.ceil(1.3 * R) + 1, I = new Float64Array((w + 1) * (h + 1));
      for (let y = 0; y < h; y++) { let sr = 0; for (let x = 0; x < w; x++) { sr += sd[(y * w + x) * 4 + 3] > 0 ? 1 : 0; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + sr; } }
      // warp vectors on a 2 px grid, bilinear in between (the finest octave has a 1.7 px scale, so it is kept per pixel)
      const gw = (w >> 1) + 2, gh = (h >> 1) + 2, WX = new Float32Array(gw * gh), WY = new Float32Array(gw * gh);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const x = 2 * i, y = 2 * j;
        WX[j * gw + i] = 1.1 * (vn(x / s1, y / s1, 8401) - 0.5) + 0.85 * (vn(x / s2, y / s2, 8402) - 0.5);
        WY[j * gw + i] = 1.1 * (vn(x / s1, y / s1, 8403) - 0.5) + 0.85 * (vn(x / s2, y / s2, 8404) - 0.5);
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        // the warp reaches at most 1.3 R: pixels with nothing opaque that near stay clear, fully opaque ones stay as they are
        const x0 = Math.max(0, x - rr), x1 = Math.min(w, x + rr + 1), y0 = Math.max(0, y - rr), y1 = Math.min(h, y + rr + 1);
        const box = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        if (box === 0) continue;
        const o = (y * w + x) * 4;
        if (box === (x1 - x0) * (y1 - y0) && x0 === x - rr && y0 === y - rr && x1 === x + rr + 1 && y1 === y + rr + 1) { d[o] = sd[o]; d[o + 1] = sd[o + 1]; d[o + 2] = sd[o + 2]; d[o + 3] = sd[o + 3]; continue; }
        const gi = x >> 1, gj = y >> 1, fx = (x & 1) * 0.5, fy = (y & 1) * 0.5, q0 = gj * gw + gi;
        const bx = (WX[q0] * (1 - fx) + WX[q0 + 1] * fx) * (1 - fy) + (WX[q0 + gw] * (1 - fx) + WX[q0 + gw + 1] * fx) * fy;
        const by = (WY[q0] * (1 - fx) + WY[q0 + 1] * fx) * (1 - fy) + (WY[q0 + gw] * (1 - fx) + WY[q0 + gw + 1] * fx) * fy;
        const wx = R * (bx + 0.4 * (vn(x / 1.7, y / 1.7, 8405) - 0.5) + 0.12 * Math.sin((x + 1.3 * y) / 1.9));
        const wy = R * (by + 0.4 * (vn(x / 1.7, y / 1.7, 8406) - 0.5) + 0.12 * Math.cos((1.3 * x - y) / 1.9));
        const sx = Math.round(x + wx), sy = Math.round(y + wy);
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        const q = (sy * w + sx) * 4;
        d[o] = sd[q]; d[o + 1] = sd[q + 1]; d[o + 2] = sd[q + 2]; d[o + 3] = sd[q + 3];
      }
      g.putImageData(im, 0, 0);
      byImg[rk] = c;
      return (ragC[key] = c);
    }
    // ---- 1.2: arc length and side along a ribbon segment ----
    function arcAt(X, Y, s) {
      const dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy;
      let t = L ? ((X - s[0]) * dx + (Y - s[1]) * dy) / L : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      return { s: (s[4] || 0) + t * (s[5] || 0), side: dx * (Y - s[1]) - dy * (X - s[0]) >= 0 ? 1 : 0 };
    }
    // creep width along the road: one value per 26 px stretch and side, smoothly joined; some stretches are gaps
    function creepWidth(cr, e) {
      const q = e.s / 26, i0 = Math.floor(q), f = sstep(0.3, 0.7, q - i0);
      const one = function (i) { const h = hash(spec.seed, i, e.side, 8150) / 4294967296; if (h < cr.gaps) return 0; const h2 = hash(spec.seed, i, e.side, 8151) / 4294967296; return Math.max(0.05, 1 + cr.jit * (2 * h2 - 1)); };
      return one(i0) * (1 - f) + one(i0 + 1) * f;
    }
    // lip keep: a stone belongs to the road when its centre is inside the ribbon, so the edge follows whole stones
    function lipAlpha(st, X, Y, u, hw, segs) {
      const s0 = st.stone;
      if (u < -s0) return 1;
      if (u > s0) return 0;
      const gx = Math.floor(X / s0), gy = Math.floor(Y / s0);
      let f1 = 1e9, f2 = 1e9, c1 = null, c2 = null;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const cx = gx + ox, cy = gy + oy;
        const px = (cx + 0.15 + 0.7 * hash(spec.seed, cx, cy, 7001) / 4294967296) * s0;
        const py = (cy + 0.15 + 0.7 * hash(spec.seed, cx, cy, 7002) / 4294967296) * s0;
        const dd = Math.hypot(X - px, Y - py);
        if (dd < f1) { f2 = f1; c2 = c1; f1 = dd; c1 = [px, py]; } else if (dd < f2) { f2 = dd; c2 = [px, py]; }
      }
      const inside = function (c) { let m = Infinity; for (let q = 0; q < segs.length; q++) { const v = segD(c[0], c[1], segs[q]); if (v < m) m = v; } return m <= hw; };
      const in1 = inside(c1), in2 = c2 ? inside(c2) : in1, e = (f2 - f1) / 2;
      if (in1 === in2) return in1 ? 1 : 0;
      return in1 ? Math.min(1, 0.5 + e) : Math.max(0, 0.5 - e);
    }
    // kerb: dressed stones along the edge, 2.2 x the kerb width long, with mortar joints
    function kerbColor(st, e, u, out) {
      const K = st.kerb, Lb = K.w * 2.2, q = e.s / Lb, id = Math.floor(q), f = (q - id) * Lb;
      const tone = 0.85 + 0.3 * hash(spec.seed, id, e.side, 8160) / 4294967296;
      // mortar joints a little darker than the stone (not black ticks), the inner seam softer still
      const joint = f < 1.1, seam = u < -K.w + 1.2;
      const bevel = 1 + 0.12 * Math.max(0, Math.min(1, (u + K.w * 0.6) / (K.w * 0.4)));
      for (let c = 0; c < 3; c++) out[c] = joint ? K.col[c] * 0.7 : seam ? K.col[c] * tone * 0.8 : K.col[c] * tone * (u > -K.w * 0.4 ? bevel : 1);
    }
    // holes: floor pixels over a hole terrain become transparent. The 1.2 edge is the union of discs (radius 0.72 cell)
    // on the hole cells, pushed outward by noise up to 0.6 cell, so it is rounded and uneven, never a cell staircase;
    // every pixel of a hole cell stays open. The floor darkens toward the rim (`hole lip PX`).
    // 1.3 opt-in: `hole round` is a disk-opening of each connected component (rounded corners, may close a corner
    // pixel of a hole cell); `hole ragged R` adds the creep ragged field in px.
    let holeCells = null, holeFancy = false, holeComp = null;
    function holeBuild() {
      holeCells = []; holeFancy = false;
      const cells = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const T0 = terr(x, y);
        if (T0 && T0.hole) {
          holeCells.push([x * S, (H - 1 - y) * S, T0.hole.lip, x, y, T0.hole]);
          if (T0.hole.round || T0.hole.rag) holeFancy = true;
          cells.push({ x: x, y: y, hole: T0.hole });
        }
      }
      holeComp = [];
      if (!holeFancy || !cells.length) return;
      const seen = {}, key = function (x, y) { return x + "," + y; };
      const at = {};
      for (let i = 0; i < cells.length; i++) at[key(cells[i].x, cells[i].y)] = cells[i];
      for (let i = 0; i < cells.length; i++) {
        const s0 = cells[i]; if (seen[key(s0.x, s0.y)]) continue;
        const st = [s0], list = [];
        seen[key(s0.x, s0.y)] = 1;
        while (st.length) {
          const c = st.pop(); list.push(c);
          const nb = [[c.x + 1, c.y], [c.x - 1, c.y], [c.x, c.y + 1], [c.x, c.y - 1]];
          for (let k = 0; k < 4; k++) {
            const n = at[key(nb[k][0], nb[k][1])];
            if (n && !seen[key(n.x, n.y)]) { seen[key(n.x, n.y)] = 1; st.push(n); }
          }
        }
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, lip = 0, round = false, rag = 0, filled = true;
        const set = {};
        for (let k = 0; k < list.length; k++) {
          const c = list[k];
          if (c.x < x0) x0 = c.x; if (c.y < y0) y0 = c.y; if (c.x + 1 > x1) x1 = c.x + 1; if (c.y + 1 > y1) y1 = c.y + 1;
          if (c.hole.lip > lip) lip = c.hole.lip; if (c.hole.round) round = true; if (c.hole.rag > rag) rag = c.hole.rag;
          set[key(c.x, c.y)] = 1;
        }
        for (let y = y0; y < y1 && filled; y++) for (let x = x0; x < x1; x++) if (!set[key(x, y)]) filled = false;
        holeComp.push({ x0: x0, y0: y0, x1: x1, y1: y1, lip: lip, round: round, rag: rag, filled: filled, list: list, set: set });
      }
    }
    function holePass(g, X0, Y0, cw, chh, data) {
      if (!holeCells) holeBuild();
      const J = S * 0.6, lipMax = holeCells.reduce(function (m, c) { return Math.max(m, c[2]); }, 0);
      const ragMax = holeFancy ? holeComp.reduce(function (m, c) { return Math.max(m, c.rag || 0); }, 0) : 0;
      const mg = J + lipMax + 0.25 * S + 2 + ragMax + (holeFancy ? S : 0);
      const near = holeCells.filter(function (c) { return c[0] + S + mg >= X0 && c[0] - mg <= X0 + cw && c[1] + S + mg >= Y0 && c[1] - mg <= Y0 + chh; });
      if (!near.length) return;
      let im = null, d = data;
      if (!d) { im = g.getImageData(0, 0, cw, chh); d = im.data; }
      const applyEdge = function (o, e, lip) {
        if (e <= 0) { d[o + 3] = 0; return; }
        if (e < 1) d[o + 3] = Math.round(255 * e);
        if (lip > 0 && e < lip) { const k = 0.3 + 0.7 * (e / lip); d[o] *= k; d[o + 1] *= k; d[o + 2] *= k; }
      };
      if (!holeFancy) {
        // exact 1.2 path
        for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
          const X = X0 + x + 0.5, Y = Y0 + y + 0.5;
          let dh = Infinity, lip = 0;
          for (let k = 0; k < near.length; k++) {
            const c = near[k], v = Math.max(0, Math.hypot(X - c[0] - S / 2, Y - c[1] - S / 2) - 0.72 * S);
            if (v < dh) { dh = v; lip = c[2]; }
          }
          if (dh > mg) continue;
          const o = (y * cw + x) * 4, j = J * (0.65 * vn(X / 21, Y / 21, 8201) + 0.35 * vn(X / 7, Y / 7, 8202)), e = dh - j;
          applyEdge(o, e, lip);
        }
      } else {
        const nearC = holeComp.filter(function (C) {
          const px0 = C.x0 * S, py1 = (H - C.y0) * S, px1 = C.x1 * S, py0 = (H - C.y1) * S;
          return px1 + mg >= X0 && px0 - mg <= X0 + cw && py1 + mg >= Y0 && py0 - mg <= Y0 + chh;
        });
        for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
          const X = X0 + x + 0.5, Y = Y0 + y + 0.5;
          let eBest = Infinity, lip = 0, used = false;
          for (let k = 0; k < nearC.length; k++) {
            const C = nearC[k];
            let e;
            if (C.round && C.filled) {
              // morphological opening of the cell rectangle by a disk of radius 0.5 cell = rounded rect
              const R = 0.5 * S;
              const x0 = C.x0 * S, x1 = C.x1 * S, yTop = (H - C.y1) * S, yBot = (H - C.y0) * S;
              const cx = (x0 + x1) / 2, cy = (yTop + yBot) / 2, hx = (x1 - x0) / 2 - R, hy = (yBot - yTop) / 2 - R;
              const dx = Math.abs(X - cx) - hx, dy = Math.abs(Y - cy) - hy;
              const ox = Math.max(dx, 0), oy = Math.max(dy, 0);
              e = Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - R;
            } else {
              let dh = Infinity;
              for (let q = 0; q < C.list.length; q++) {
                const c = C.list[q], v = Math.max(0, Math.hypot(X - (c.x + 0.5) * S, Y - (H - 1 - c.y + 0.5) * S) - 0.72 * S);
                if (v < dh) dh = v;
              }
              const j = J * (0.65 * vn(X / 21, Y / 21, 8201) + 0.35 * vn(X / 7, Y / 7, 8202));
              e = dh - j;
            }
            if (C.rag) e -= raggedEdge(X, Y, C.rag);
            if (e < eBest) { eBest = e; lip = C.lip; used = true; }
          }
          if (!used || eBest > mg) continue;
          applyEdge((y * cw + x) * 4, eBest, lip);
        }
      }
      if (im) g.putImageData(im, 0, 0);
    }
    // ---- 1.2: decals from art, grouped around anchors (spots, props, landmarks, road edge, walls) ----
    let artList = null;
    function anchorPts(names) {
      const A = [];
      names.forEach(function (a) {
        if (a === "spots" && opt.map && typeof opt.map.spots === "function") opt.map.spots().forEach(function (p) { A.push([p.x, p.y]); });
        else if (a === "props" || a === "landmarks") propList.forEach(function (p) { if (a === "props" || p.landmark) for (let i = 0; i < (p.w || 1); i++) for (let j = 0; j < (p.h || 1); j++) A.push([p.x + i, p.y + j]); });
        else if (a === "walls") for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const T0 = terr(x, y); if (T0 && T0.front) { const b = terr(x, y - 1); if (b && b !== T0) A.push([x, y - 1]); } }
      });
      return A;
    }
    function artDecals() {
      if (artList) return artList;
      artList = [];
      const R = spec.decals.some(function (d) { return d.near && d.near.indexOf("edge") >= 0; }) ? getRibbons() : [];
      for (let r = 0; r < spec.decals.length; r++) {
        const d = spec.decals[r];
        if (!d.art) continue;
        const A = d.near ? anchorPts(d.near) : null, edge = d.near && d.near.indexOf("edge") >= 0, mine = [];
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const T0 = terr(x, y);
          if (!T0 || d.on.indexOf(T0.name) < 0) continue;
          let p = d.density;
          if (A) {
            let dm = Infinity;
            for (let k = 0; k < A.length; k++) { const v = Math.hypot(A[k][0] - x, A[k][1] - y); if (v < dm) dm = v; }
            if (edge) { const X = (x + 0.5) * S, Y = (H - 1 - y + 0.5) * S; for (let k = 0; k < R.length; k++) for (let q = 0; q < R[k].segs.length; q++) { const v = (segD(X, Y, R[k].segs[q]) - R[k].hw) / S; if (v < dm) dm = Math.max(0, v); } }
            if (dm > d.nr) continue;
            p = Math.min(1, d.density * 3 * (1 - dm / d.nr) * (1 - dm / d.nr)) * (0.4 + 1.2 * vn(x / 4, y / 4, 9100 + r));
          }
          if (hash(spec.seed, x, y, 9200 + r) / 4294967296 >= p) continue;
          const h1 = hash(spec.seed, x, y, 9300 + r), flip = (h1 & 1) === 1;
          let ai = (h1 >>> 1) % d.art.length;
          for (let tr = 0; tr < d.art.length; tr++) {
            const cand = d.art[(ai + tr) % d.art.length];
            if (!mine.some(function (m) { return m.art === cand && m.flip === flip && Math.hypot(m.cx - x, m.cy - y) <= 3; })) { ai = (ai + tr) % d.art.length; break; }
          }
          const sc = d.scale[0] + (d.scale[1] - d.scale[0]) * (hash(spec.seed, x, y, 9400 + r) / 4294967296);
          const h2 = hash(spec.seed, x, y, 9500 + r);
          const o = { rule: d.name, art: d.art[ai], flip: flip, scale: Math.round(sc * 100) / 100, cx: x, cy: y,
            x: x * S + (h2 % S), y: (H - 1 - y) * S + ((h2 >>> 11) % S), tone: d.tone, alpha: d.alpha };
          if (d.rag) o.rag = d.rag;
          mine.push(o); artList.push(o);
        }
      }
      return artList;
    }
    const toneL = {};
    function toneLayer(img, name, k, ds) {
      const key = name + "|" + k + "|" + ds;
      if (toneL[key] !== undefined) return toneL[key];
      if (k === 1 && !ds) return (toneL[key] = img);
      const c = makeCanvas(img.width, img.height), g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const im = g.getImageData(0, 0, img.width, img.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; for (let c2 = 0; c2 < 3; c2++) d[i + c2] = (d[i + c2] + (l - d[i + c2]) * ds) * k; }
      g.putImageData(im, 0, 0);
      return (toneL[key] = c);
    }
    function drawArtDecals(g, X0, Y0, cw, chh) {
      const L = artDecals();
      for (let k = 0; k < L.length; k++) {
        const o = L[k], img0 = typeof bind.image === "function" ? bind.image(o.art) : null;
        if (!img0 || !img0.width) { problems["missing-art:" + o.art] = true; continue; }
        const dw = Math.max(1, Math.round(img0.width * o.scale)), dh = Math.max(1, Math.round(img0.height * o.scale));
        const x0 = Math.round(o.x - dw / 2) - X0, y0 = Math.round(o.y - dh / 2) - Y0;
        if (x0 + dw < 0 || y0 + dh < 0 || x0 > cw || y0 > chh) continue;
        const img = decalSprite(img0, o, dw, dh);
        g.save(); g.globalAlpha = o.alpha;
        g.drawImage(img, x0, y0);
        g.restore();
      }
    }
    // each decal look is scaled and flipped once into an integer-sized canvas, so every chunk draws it with a whole-pixel
    // blit and the floor is identical whatever the chunk size (no resampling per chunk)
    const decalC = {};
    function decalSprite(img0, o, dw, dh) {
      const key = o.art + "|" + o.rag + "|" + o.tone + "|" + (o.flip ? 1 : 0) + "|" + dw + "x" + dh;
      if (decalC[key]) return decalC[key];
      const img = toneLayer(raggedCopy(img0, o.art, o.rag), o.art + (o.rag ? "|r" + o.rag : ""), o.tone, 0);
      const c = makeCanvas(dw, dh), g = c.getContext("2d");
      if (o.flip) { g.translate(dw, 0); g.scale(-1, 1); }
      g.drawImage(img, 0, 0, dw, dh);
      return (decalC[key] = c);
    }
    function drawCellRich(g, x, y, px0, py0) {
      const T = terr(x, y);
      const m = mask(x, y);
      const sheet = spec.art[T.name] && typeof bind.image === "function" ? bind.image(spec.art[T.name]) : null;
      const A = T.op;
      if (A > 0) {
        g.globalAlpha = A;
        if (sheet) g.drawImage(sheet, m * S, 0, S, S, px0, py0, S, S);
        else {
          g.fillStyle = T.base; g.fillRect(px0, py0, S, S);
          g.fillStyle = T.alt;
          for (let k = 0; k < 6; k++) {
            const hk = hash(spec.seed, x, y, 100 + k);
            g.fillRect(px0 + (hk % (S - 1)), py0 + ((hk >>> 9) % (S - 1)), 2, 2);
          }
        }
      }
      const Bl = spec.blend;
      if (Bl > 0) {
        const N = terr(x, y + 1), E = terr(x + 1, y), So = terr(x, y - 1), Wt = terr(x - 1, y);
        for (let i = 0; i < Bl; i++) {
          const a = 0.75 * (1 - i / Bl);
          if (N && N.rank > T.rank && N.op > 0) band(g, N.base, N.op * a, px0, py0 + i, S, 1);
          if (So && So.rank > T.rank && So.op > 0) band(g, So.base, So.op * a, px0, py0 + S - 1 - i, S, 1);
          if (E && E.rank > T.rank && E.op > 0) band(g, E.base, E.op * a, px0 + S - 1 - i, py0, 1, S);
          if (Wt && Wt.rank > T.rank && Wt.op > 0) band(g, Wt.base, Wt.op * a, px0 + i, py0, 1, S);
        }
      }
      g.globalAlpha = 1;
      if (T.front && A > 0) {
        const below = terr(x, y - 1);
        if (below && below !== T) { const fh = Math.max(1, S >> 2); g.fillStyle = T.front; g.fillRect(px0, py0 + S - fh, S, fh); }
      }
      const ds = cellDecals(x, y);
      for (let k = 0; k < ds.length; k++) {
        if (ds[k].sway) continue;
        g.fillStyle = ds[k].color; g.fillRect(ds[k].x - x * S + px0, ds[k].y - (H - 1 - y) * S + py0, ds[k].s, ds[k].s);
      }
    }
    function swayX(d, t) { return d.x + d.sway.amp * Math.sin(TAU * t / d.sway.period + d.phase); }

    // ---- test 2: props take the baked ground light at their foot (same far/wall/zone/pool maths as the bake) ----
    function shadeAt(X, Y) {
      let far = null; const walls = [], zones = [];
      for (let k = 0; k < spec.shades.length; k++) { const sh = spec.shades[k]; if (sh.kind === "far") far = sh; else if (sh.kind === "wall") walls.push(sh); else zones.push(sh); }
      let keep = 1;
      if (far) {
        const R = getRibbons(); let umin = Infinity;
        for (let k = 0; k < R.length; k++) { let dd = Infinity; const sg = R[k].segs; for (let q = 0; q < sg.length; q++) { const v = segD(X, Y, sg[q]); if (v < dd) dd = v; } if (dd - R[k].hw < umin) umin = dd - R[k].hw; }
        keep *= 1 - far.k * (R.length ? sstep(0, far.px, umin) : 1);
      }
      if (walls.length) {
        const cx = Math.floor(X / S), row = Math.floor(Y / S), cy = H - 1 - row, own = terr(cx, cy);
        for (let k = 0; k < walls.length; k++) {
          const wl = walls[k]; if (own && own.name === wl.terrain) continue;
          for (let q = 1; q <= Math.ceil(wl.px / S); q++) { const T2 = terr(cx, cy + q); if (T2 && T2.name === wl.terrain) { const dist = Y - (row - q + 1) * S; if (dist < wl.px) keep *= 1 - wl.k * (1 - dist / wl.px); break; } }
        }
      }
      for (let k = 0; k < zones.length; k++) {
        const z = zones[k], zx0 = z.x * S, zx1 = (z.x + z.w) * S, zy0 = (H - z.y - z.h) * S, zy1 = (H - z.y) * S;
        if (X < zx0 || X > zx1 || Y < zy0 || Y > zy1) continue;
        keep *= 1 - z.k * Math.max(0, Math.min(1, Math.min(X - zx0, zx1 - X, Y - zy0, zy1 - Y) / S));
      }
      const out = [keep, keep, keep];
      for (let k = 0; k < spec.pools.length; k++) {
        const pl = spec.pools[k];
        for (let q = 0; q < propList.length; q++) {
          const p = propList[q]; if (pl.kinds.indexOf(p.kind) < 0) continue;
          const dist = Math.hypot(X - (p.x + (p.w || 1) / 2) * S, Y - (H - p.y - (p.h || 1) / 2) * S), rr = pl.r * S;
          if (dist >= rr) continue;
          const f = (1 - dist / rr) * (1 - dist / rr) * pl.a;
          for (let c = 0; c < 3; c++) out[c] = out[c] * (1 + 2.2 * f * pl.col[c] / 255) + pl.col[c] * f * 0.15 / 100;
        }
      }
      return out;
    }
    let toneOf = {};
    const q2 = function (v) { return Math.round(Math.max(0.25, Math.min(1.8, v)) * 50) / 50; };
    function propTone(p) {
      const key = p.kind + "@" + p.x + "," + p.y;
      if (toneOf[key]) return toneOf[key];
      let t3 = [1, 1, 1];
      if (spec.propshade > 0) {
        const cx = (p.x + (p.w || 1) / 2) * S, by = (H - p.y) * S - 2, a = shadeAt(cx, by), b = shadeAt(cx - S * 0.3, by), c = shadeAt(cx + S * 0.3, by);
        for (let i = 0; i < 3; i++) t3[i] = 1 + spec.propshade * ((a[i] + b[i] + c[i]) / 3 - 1);
      }
      const ti = p.tint != null ? +p.tint : 1;
      t3 = t3.map(function (v) { return q2(v * ti); });
      return (toneOf[key] = t3);
    }
    const tone3 = {};
    function toneCopy3(img, kind, t3) {
      const key = kind + "|" + t3.join(",");
      if (tone3[key] !== undefined) return tone3[key];
      const c = makeCanvas(img.width, img.height), g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const im = g.getImageData(0, 0, img.width, img.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = d[i] * t3[0]; d[i + 1] = d[i + 1] * t3[1]; d[i + 2] = d[i + 2] * t3[2]; }
      g.putImageData(im, 0, 0);
      tone3[key] = c;
      return c;
    }
    // a prop takes the rich path when its look asks for it, or when prop shading / per-prop variation is in play
    const partScale = function (look, p) {
      let s = 1;
      if (p && p.kind && spec.artscale[p.kind]) s *= spec.artscale[p.kind];
      if (look && look.scale != null) s *= +look.scale;
      if (p && p.scale != null) s *= +p.scale;
      return s;
    };
    const shadowDir = function (look) {
      if (look && look.sdir) return look.sdir;
      if (spec.world && spec.world.shadow) return [spec.world.shadow.dx, spec.world.shadow.dy];
      return null;
    };
    const richFor = function (look, p) { return !!look && (!!look.rich || spec.propshade > 0 || !!p.flip || (p.scale != null && +p.scale !== 1) || (p.tint != null && +p.tint !== 1) || (p.kind && spec.artscale[p.kind] && spec.artscale[p.kind] !== 1) || (p.part && p.part !== "whole") || (spec.world && spec.world.shadow && look && look.shadow > 0)); };
    const tonesOn = function (p) { return spec.propshade > 0 || (p.tint != null && +p.tint !== 1); };
    function prebake() {
      if (off) return 0;
      for (let ci = 0; ci < NX * NY; ci++) if (dirty[ci] || !chunks[ci]) bake(ci);
      for (let k = 0; k < spec.layers.length; k++) bakeLayer(spec.layers[k]);
      for (let k = 0; k < propList.length; k++) {
        const p = propList[k], look = spec.props[p.kind];
        if (look && look.rag && typeof bind.image === "function") raggedCopy(bind.image(p.kind), p.kind, look.rag);
        if (!richFor(look, p) || !tonesOn(p)) continue;
        let img = typeof bind.image === "function" ? bind.image(p.kind) : null;
        if (!img) continue;
        if (look.rag) img = raggedCopy(img, p.kind, look.rag);
        const t3 = propTone(p);
        toneCopy3(img, p.kind, t3);
        if (look.life) { toneCopy3(img, p.kind, t3.map(function (v) { return q2(v * 1.15); })); toneCopy3(img, p.kind, t3.map(function (v) { return q2(v * 0.85); })); }
      }
      return bakes;
    }

    // ---- 1.2: depth layers. Each is baked once into its own canvas (half res when asked) and drawn with parallax:
    // screen = world - view - (view - ref) * (par - 1). under / mist go before the floor; over / fore after props.
    const LM = 128, lcan = {};
    function layerImg(name) { return typeof bind.image === "function" ? bind.image(name) : null; }
    function bakeLayer(Ly) {
      if (lcan[Ly.name]) return lcan[Ly.name];
      const res = Ly.half ? 0.5 : 1, cw = Math.ceil((W * S + 2 * LM) * res), chh = Math.ceil((H * S + 2 * LM) * res);
      const c = makeCanvas(cw, chh), g = c.getContext("2d"), rects = [];
      if (Ly.fill || Ly.haze) {
        const im = g.createImageData(cw, chh), d = im.data;
        for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) {
          const X = x / res - LM, Y = y / res - LM, o = (y * cw + x) * 4;
          if (Ly.fill) {
            const f = Math.max(0, Math.min(1, Y / (H * S))), n = 0.85 + 0.3 * vn(X / 120, Y / 120, 8301) + 0.08 * (vn(X / 23, Y / 23, 8302) - 0.5);
            for (let c2 = 0; c2 < 3; c2++) d[o + c2] = (Ly.fill[0][c2] + (Ly.fill[1][c2] - Ly.fill[0][c2]) * f) * n * Ly.tone;
            d[o + 3] = 255;
          } else {
            const ha = (sstep(0.3, 0.75, 0.7 * vn(X / Ly.haze.scale, Y / Ly.haze.scale, 8311) + 0.3 * vn(X * 3 / Ly.haze.scale, Y * 3 / Ly.haze.scale, 8312))) * Ly.haze.a;
            d[o] = Ly.haze.col[0]; d[o + 1] = Ly.haze.col[1]; d[o + 2] = Ly.haze.col[2]; d[o + 3] = Math.round(255 * Math.max(0, Math.min(1, ha)));
          }
        }
        g.putImageData(im, 0, 0);
      }
      for (let k = 0; k < Ly.items.length; k++) {
        const it = Ly.items[k], img0 = layerImg(it.img);
        if (!img0 || !img0.width) { problems["missing-art:" + it.img] = true; continue; }
        const img = toneLayer(raggedCopy(img0, it.img, Ly.rag), it.img + (Ly.rag ? "|r" + Ly.rag : ""), Ly.tone, Ly.desat);
        const dw = img0.width * it.scale, dh = img0.height * it.scale, cx = (it.x + 0.5) * S, by = (H - it.y) * S;
        const x0 = (cx - dw / 2 + LM) * res, y0 = ((it.top ? by : by - dh) + LM) * res;
        rects.push([x0 / res - LM - 2, y0 / res - LM - 2, x0 / res - LM + dw + 2, y0 / res - LM + dh + 2]);
        g.save(); g.globalAlpha = it.a;
        if (it.flip) { g.translate(2 * x0 + dw * res, 0); g.scale(-1, 1); }
        g.drawImage(img, x0, y0, dw * res, dh * res);
        g.restore();
      }
      // where the layer can show, in layer px: sparse item rects; an under layer with a fill only shows through holes
      let show = null;
      if (!Ly.fill && !Ly.haze) show = rects;
      else if (Ly.kind === "under" && holeBox) show = [holeBox];
      // perf: a half-res layer is upscaled once here, so frames blit 1:1 instead of rescaling every frame
      let cc = c, rs = res;
      if (res !== 1) {
        cc = makeCanvas(W * S + 2 * LM, H * S + 2 * LM); const ug = cc.getContext("2d");
        ug.imageSmoothingEnabled = true; ug.drawImage(c, 0, 0, cw, chh, 0, 0, cw / res, chh / res); rs = 1;
      }
      // perf: a filled or hazy layer that is not limited to holes keeps only its non-empty 32 px tiles (merged into runs)
      if (show === null && (Ly.fill || Ly.haze)) {
        const tw = cc.width, th = cc.height, TS = 32, a = cc.getContext("2d").getImageData(0, 0, tw, th).data, runs = [];
        for (let ty = 0; ty < th; ty += TS) {
          let start = -1;
          for (let tx = 0; tx <= tw; tx += TS) {
            let any = false;
            if (tx < tw) for (let y = ty; y < Math.min(th, ty + TS) && !any; y++) for (let x = tx; x < Math.min(tw, tx + TS); x++) if (a[(y * tw + x) * 4 + 3]) { any = true; break; }
            if (any && start < 0) start = tx;
            if (!any && start >= 0) { runs.push([start - LM, ty - LM, tx - LM, Math.min(th, ty + TS) - LM]); start = -1; }
          }
        }
        show = runs;
      }
      lcan[Ly.name] = { c: cc, res: rs, show: show, floorBox: Ly.kind === "under" && !!(Ly.fill || Ly.haze) && !!holeBox };
      return lcan[Ly.name];
    }
    // the world-px box of every hole cell plus its edge margin (null when the file has no holes)
    const holeBox = (function () {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const tr = spec.byGlyph[src.glyph(x, y)];
        if (!tr || !tr.hole) continue;
        any = true; x0 = Math.min(x0, x * S); x1 = Math.max(x1, (x + 1) * S); y0 = Math.min(y0, (H - 1 - y) * S); y1 = Math.max(y1, (H - y) * S);
      }
      if (!any) return null;
      const m = 2 * S + 24;
      return [x0 - m, y0 - m, x1 + m, y1 + m];
    })();
    // screen-space boxes (clipped to the view) where layer Ly shows, plus the layer's origin offset
    function layerBoxes(Ly, v) {
      const L = bakeLayer(Ly), k = Ly.par;
      const wx0 = v.x + (v.x - Ly.ref[0]) * (k - 1), wy0 = v.y + (v.y - Ly.ref[1]) * (k - 1);
      const out = [], one = function (a, b, c2, d2) {
        const x0 = Math.max(0, a), y0 = Math.max(0, b), x1 = Math.min(v.w, c2), y1 = Math.min(v.h, d2);
        if (x1 > x0 && y1 > y0) out.push([x0, y0, x1, y1]);
      };
      if (!L.show) one(0, 0, v.w, v.h);
      else for (let i = 0; i < L.show.length; i++) {
        const r = L.show[i];
        // under: the hole box is in floor px (moves with the view), items are in layer px (move with parallax)
        if (L.floorBox) one(r[0] - v.x, r[1] - v.y, r[2] - v.x, r[3] - v.y);
        else one(r[0] - wx0, r[1] - wy0, r[2] - wx0, r[3] - wy0);
      }
      return { L: L, wx0: wx0, wy0: wy0, boxes: out };
    }
    function blit(ctx, B, b, dx, dy) {
      const L = B.L, res = L.res;
      let sx = (b[0] + B.wx0 + LM) * res, sy = (b[1] + B.wy0 + LM) * res, ex = (b[2] + B.wx0 + LM) * res, ey = (b[3] + B.wy0 + LM) * res;
      ex = Math.min(L.c.width, ex); ey = Math.min(L.c.height, ey); sx = Math.max(0, sx); sy = Math.max(0, sy);
      if (ex <= sx || ey <= sy) return 0;
      ctx.drawImage(L.c, sx, sy, ex - sx, ey - sy, dx + sx / res - LM - B.wx0, dy + sy / res - LM - B.wy0, (ex - sx) / res, (ey - sy) / res);
      return 1;
    }
    function drawLayer(ctx, Ly, v, dx, dy) {
      const B = layerBoxes(Ly, v);
      if (!B.boxes.length) return 0;
      ctx.save(); ctx.globalAlpha = Ly.alpha; ctx.imageSmoothingEnabled = true;
      let n = 0;
      for (let i = 0; i < B.boxes.length; i++) n += blit(ctx, B, B.boxes[i], dx, dy);
      ctx.restore();
      return n ? 1 : 0;
    }
    // fore fade mask: alpha a0 out to R/2, smoothstep down to 0 at 1.5R; built per pixel once per (R, min)
    const fadeC = {};
    function fadeMask(R, a0) {
      const key = R + "|" + a0;
      if (fadeC[key]) return fadeC[key];
      const n = Math.ceil(3 * R), c = makeCanvas(n, n), g = c.getContext("2d"), im = g.createImageData(n, n), d = im.data;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (1.5 * R), f = r <= 1 / 3 ? 0 : Math.min(1, (r - 1 / 3) * 1.5);
        d[(y * n + x) * 4 + 3] = Math.round(255 * a0 * (1 - f * f * (3 - 2 * f)));
      }
      g.putImageData(im, 0, 0);
      return (fadeC[key] = c);
    }
    let scratch = null;
    function drawFore(ctx, Ly, v, dx, dy, actors) {
      if (!Ly.fade || !actors || !actors.length) return drawLayer(ctx, Ly, v, dx, dy);
      const B = layerBoxes(Ly, v);
      if (!B.boxes.length) return 0;
      let ux0 = 1e9, uy0 = 1e9, ux1 = -1e9, uy1 = -1e9;
      B.boxes.forEach(function (b) { ux0 = Math.min(ux0, b[0]); uy0 = Math.min(uy0, b[1]); ux1 = Math.max(ux1, b[2]); uy1 = Math.max(uy1, b[3]); });
      ux0 = Math.floor(ux0); uy0 = Math.floor(uy0); ux1 = Math.ceil(ux1); uy1 = Math.ceil(uy1);
      const w = Math.ceil(v.w), h = Math.ceil(v.h);
      if (!scratch || scratch.width !== w || scratch.height !== h) scratch = makeCanvas(w, h);
      const g = scratch.getContext("2d");
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(ux0, uy0, ux1 - ux0, uy1 - uy0);
      g.save(); g.globalAlpha = Ly.alpha; g.imageSmoothingEnabled = true;
      for (let i = 0; i < B.boxes.length; i++) blit(g, B, B.boxes[i], 0, 0);
      g.restore();
      g.globalCompositeOperation = "destination-out";
      const R = Ly.fade.r, a0 = 1 - Ly.fade.min, M = fadeMask(R, a0);
      for (let k = 0; k < actors.length; k++) {
        const ax = actors[k].x - v.x, ay = actors[k].y - v.y;
        if (ax < ux0 - 1.5 * R || ay < uy0 - 1.5 * R || ax > ux1 + 1.5 * R || ay > uy1 + 1.5 * R) continue;
        g.drawImage(M, ax - M.width / 2, ay - M.height / 2);
      }
      g.globalCompositeOperation = "source-over";
      ctx.drawImage(scratch, ux0, uy0, ux1 - ux0, uy1 - uy0, dx + ux0, dy + uy0, ux1 - ux0, uy1 - uy0);
      return 1;
    }

    const T = {};
    T.w = W; T.h = H; T.size = S;
    T.drawLayers = function (ctx, view, t, o2) {
      if (off) return 0;
      const v = view || { x: 0, y: 0, w: W * S, h: H * S }, dx = v.dx || 0, dy = v.dy || 0;
      let n = 0;
      for (let k = 0; k < spec.layers.length; k++) {
        const Ly = spec.layers[k];
        if (Ly.kind === "over") n += drawLayer(ctx, Ly, v, dx, dy);
        else if (Ly.kind === "fore") n += drawFore(ctx, Ly, v, dx, dy, o2 && o2.actors);
      }
      return n;
    };
    T.layers = function () { return spec.layers.map(function (L) { return { name: L.name, kind: L.kind, par: L.par, half: L.half, ref: L.ref.slice(), items: L.items.map(function (i) { return Object.assign({}, i); }) }; }); };
    T.bakeLayers = function () { spec.layers.forEach(bakeLayer); return spec.layers.length; };
    T.ribbons = function () { return getRibbons().map(function (r) { const P = r.segs.map(function (q) { return [q[0], q[1]]; }); if (r.segs.length) { const q = r.segs[r.segs.length - 1]; P.push([q[2], q[3]]); } return { hw: r.hw, points: P }; }); };
    T.artDecals = function () { return artDecals().map(function (o) { return Object.assign({}, o); }); };
    // variety on every layer: identical neighbours (same art and flip within 3 cells, or inside one camera view for
    // put-layer items), one variant's share, and evenly spaced rows (spacing CV < 0.35 over 4 or more items)
    T.layerCheck = function (props) {
      const out = { layers: [], problems: [] };
      const one = function (name, kind, items, put) {
        const n = items.length, rad = items.map(function (a) { return a.r; });
        let same = 0;
        // props and decals: same look within r cells; put-layer items (big set pieces): same look with both centres inside
        // one camera view (view.w x view.h px), because the player sees them side by side
        const near2 = function (a, b) { return put ? Math.abs(a.x - b.x) * S <= put.w && Math.abs(a.y - b.y) * S <= put.h : Math.hypot(a.x - b.x, a.y - b.y) <= a.r; };
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && items[i].v === items[j].v && near2(items[i], items[j])) { same++; break; }
        const cnt = {}; items.forEach(function (a) { cnt[a.v] = (cnt[a.v] || 0) + 1; });
        const share = n ? Math.max.apply(null, Object.keys(cnt).map(function (k) { return cnt[k]; })) / n : 0;
        let cv = null;
        if (n >= 4) { const xs = items.map(function (a) { return a.x; }).sort(function (a, b) { return a - b; }), g = []; for (let i = 1; i < n; i++) g.push(xs[i] - xs[i - 1]); const m = g.reduce(function (a, b) { return a + b; }, 0) / g.length; cv = m > 0 ? Math.sqrt(g.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / g.length) / m : 0; }
        const L = { name: name, kind: kind, n: n, nnSame: same, maxShare: Math.round(share * 1000) / 1000, rowCV: cv == null ? null : Math.round(cv * 1000) / 1000, problems: [] };
        if (same > 0) L.problems.push("layer " + name + ": " + same + " identical neighbours");
        if (cv != null && cv < 0.35) L.problems.push("layer " + name + ": even row (spacing CV " + L.rowCV + ")");
        out.layers.push(L); L.problems.forEach(function (p) { out.problems.push(p); });
      };
      const pl = props || propList;
      one("props", "props", pl.map(function (p) { return { v: p.kind + (p.flip ? "|f" : ""), x: p.x, y: p.y, r: 3 }; }));
      if (spec.artDecals) one("decals", "decals", artDecals().map(function (o) { return { v: o.art + (o.flip ? "|f" : ""), x: o.cx, y: o.cy, r: 3 }; }));
      for (let k = 0; k < spec.layers.length; k++) {
        const Ly = spec.layers[k];
        if (!Ly.items.length) continue;
        one(Ly.name, Ly.kind, Ly.items.map(function (i) { return { v: i.img + (i.flip ? "|f" : ""), x: i.x, y: i.y, r: 0 }; }), { w: 640, h: 480 });
      }
      return out;
    };
    // world scale: each class of prop has a size limit in world units; flags art drawn far too big or small
    T.scaleCheck = function (props) {
      const out = [], Wd = spec.world;
      if (!Wd || !(Wd.unit > 0)) return out;
      const list = props || propList, seen = {};
      for (let k = 0; k < list.length; k++) {
        const p = list[k], cls = Wd.classes.filter(function (c) { return c.kinds.some(function (q) { return q === p.kind || (q.slice(-1) === "*" && p.kind.indexOf(q.slice(0, -1)) === 0); }); })[0];
        if (!cls) continue;
        const look = spec.props[p.kind] || {}, img = typeof bind.image === "function" ? bind.image(p.kind) : null;
        let dw = img && img.width ? img.width : look.w || S, dh = img && img.height ? img.height : look.h || S;
        if (look.fit) { const f = ((p.w || 1) * S) / dw; dw *= f; dh *= f; }
        const ps = partScale(look, p); if (ps !== 1) { dw *= ps; dh *= ps; }
        const big = Math.round(Math.max(dw, dh)), mx = cls.max * Wd.unit, mn = cls.min * Wd.unit;
        let msg = null;
        if (big > mx) msg = p.kind + " " + big + "px > " + Math.round(mx);
        else if (big < mn) msg = p.kind + " " + big + "px < " + Math.round(mn);
        if (msg && !seen[msg]) { seen[msg] = 1; out.push(msg); }
      }
      return out;
    };
    T.mask = mask;
    T.terrainAt = function (x, y) { const t0 = terr(x, y); return t0 ? t0.name : null; };
    T.draw = function (ctx, view, t) {
      if (off) return 0;
      const v = view || { x: 0, y: 0, w: W * S, h: H * S };
      const dx = v.dx || 0, dy = v.dy || 0;
      const vx = Math.floor(v.x), vy = Math.floor(v.y);
      for (let k = 0; k < spec.layers.length; k++) if (spec.layers[k].kind === "under" || spec.layers[k].kind === "mist") drawLayer(ctx, spec.layers[k], { x: vx, y: vy, w: v.w, h: v.h }, dx, dy);
      const i0 = Math.max(0, Math.floor(vx / CP)), i1 = Math.min(NX - 1, Math.floor((vx + v.w - 1) / CP));
      const j0 = Math.max(0, Math.floor(vy / CP)), j1 = Math.min(NY - 1, Math.floor((vy + v.h - 1) / CP));
      let n = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ci = j * NX + i;
        if (dirty[ci] || !chunks[ci]) bake(ci);
        const c = chunks[ci];
        const cx0 = i * CP, cy0 = j * CP;
        const sx = Math.max(vx, cx0) - cx0, sy = Math.max(vy, cy0) - cy0;
        const ex = Math.min(vx + v.w, cx0 + c.width) - cx0, ey = Math.min(vy + v.h, cy0 + c.height) - cy0;
        if (ex <= sx || ey <= sy) continue;
        ctx.drawImage(c, sx, sy, ex - sx, ey - sy, cx0 + sx - vx + dx, cy0 + sy - vy + dy, ex - sx, ey - sy);
        n++;
      }
      // Swaying decals: gathered with a one-chunk margin, drawn in a fixed global order.
      const live = [];
      for (let j = Math.max(0, j0 - 1); j <= Math.min(NY - 1, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(NX - 1, i1 + 1); i++) {
        const list = swayBy[j * NX + i];
        for (let k = 0; k < list.length; k++) {
          const d = list[k], x = swayX(d, t || 0);
          if (x + d.s < vx || x > vx + v.w || d.y + d.s < vy || d.y > vy + v.h) continue;
          live.push(d);
        }
      }
      live.sort(function (a, b) { return a.key - b.key; });
      ctx.globalAlpha = 1;
      for (let k = 0; k < live.length; k++) {
        const d = live[k];
        ctx.fillStyle = d.color;
        ctx.fillRect(swayX(d, t || 0) - vx + dx, d.y - vy + dy, d.s, d.s);
      }
      return n;
    };
    T.touch = function (x, y) {
      const list = [[x, y], [x, y + 1], [x + 1, y], [x, y - 1], [x - 1, y]];
      const seen = {};
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        if (p[0] < 0 || p[1] < 0 || p[0] >= W || p[1] >= H) continue;
        const ci = chunkOfCell(p[0], p[1]);
        if (seen[ci]) continue;
        seen[ci] = true; dirty[ci] = 1; rebuildSway(ci);
      }
      return Object.keys(seen).length;
    };
    T.bakeAll = function () { if (off) return 0; for (let ci = 0; ci < NX * NY; ci++) if (dirty[ci] || !chunks[ci]) bake(ci); return bakes; };
    T.decals = function () {
      const out = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const ds = cellDecals(x, y);
        for (let k = 0; k < ds.length; k++) out.push({ rule: ds[k].rule, cx: x, cy: y, terrain: ds[k].terrain, x: ds[k].x, y: ds[k].y, s: ds[k].s, sway: !!ds[k].sway });
      }
      return out;
    };
    T.swayAt = function (cx, cy, rule, t) {
      const ds = cellDecals(cx, cy);
      for (let k = 0; k < ds.length; k++) if (ds[k].rule === rule && ds[k].sway) return { x: swayX(ds[k], t), y: ds[k].y };
      return null;
    };
    T.propParts = function (p) {
      const look = spec.props[p.kind] || {};
      const depth = look.depth != null ? +look.depth : 1;
      if (look.split || look.mask) {
        // higher y is north / behind in this engine (propOrder draws high y first)
        return [
          Object.assign({}, p, { part: "back", sortY: p.y + depth }),
          Object.assign({}, p, { part: "front", sortY: p.y })
        ];
      }
      return [Object.assign({}, p, { part: "whole", sortY: p.y })];
    };
    T.propOrder = function (props) {
      const raw = props || [], list = [];
      for (let i = 0; i < raw.length; i++) {
        if (raw[i].part) list.push(raw[i]);
        else { const parts = T.propParts(raw[i]); for (let k = 0; k < parts.length; k++) list.push(parts[k]); }
      }
      return list.sort(function (a, b) { const ay = a.sortY != null ? a.sortY : a.y, by = b.sortY != null ? b.sortY : b.y; return by - ay || a.x - b.x; });
    };
    T.drawProps = function (ctx, view, props, t) {
      if (off) return [];
      const v = view || { x: 0, y: 0 };
      const dx = v.dx || 0, dy = v.dy || 0, done = [];
      const list = T.propOrder(props);
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const w = p.w || 1;
        const cx = (p.x + w / 2) * S - v.x + dx, by = (H - p.y) * S - v.y + dy;
        const img = typeof bind.image === "function" ? bind.image(p.kind) : null;
        const look0 = spec.props[p.kind];
        if (richFor(look0, p)) { if (drawRichProp(ctx, p, look0, img, cx, by, w, t || 0, v)) done.push(p.kind + "@" + p.x + "," + p.y); continue; }
        ctx.globalAlpha = 1;
        if (img) ctx.drawImage(img, Math.round(cx - img.width / 2), Math.round(by - img.height));
        else {
          const look = spec.props[p.kind] || { color: "#888888", w: S, h: S };
          ctx.fillStyle = look.color; ctx.fillRect(Math.round(cx - look.w / 2), Math.round(by - look.h), look.w, look.h);
          ctx.fillStyle = "#000000"; ctx.globalAlpha = 0.35; ctx.fillRect(Math.round(cx - look.w / 2), Math.round(by - 2), look.w, 2); ctx.globalAlpha = 1;
        }
        done.push(p.kind + "@" + p.x + "," + p.y);
      }
      return done;
    };
    // Contact shadow, then the sprite. Sway (px at the top) and flicker (brightness factor) are only applied here;
    // their values come from bind.life, which the game wires to Lifesigns. No glow is drawn here (Lightspell's job).
    // Props wholly outside a view that has w and h are skipped (and not reported as drawn).
    const tone = {};
    function toneCopy(img, kind, k) {
      const key = kind + "|" + k;
      if (tone[key] !== undefined) return tone[key];
      const c = makeCanvas(img.width, img.height), g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const im = g.getImageData(0, 0, img.width, img.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) { d[i] = d[i] * k; d[i + 1] = d[i + 1] * k; d[i + 2] = d[i + 2] * k; }
      g.putImageData(im, 0, 0);
      tone[key] = c;
      return c;
    }
    function drawRichProp(ctx, p, look, img, cx, by, w, t, v) {
      if (look.rag && img) img = raggedCopy(img, p.kind, look.rag);
      let dw = img ? img.width : look.w, dh = img ? img.height : look.h;
      if (look.fit) { const k = (w * S) / dw; dw = w * S; dh = dh * k; }
      const ps = partScale(look, p); if (ps !== 1) { dw = Math.round(dw * ps); dh = Math.round(dh * ps); }
      const rx = 0.5 * Math.max(dw, w * S) * 0.95, ry = Math.max(3, rx * 0.3);
      if (v.w && v.h) {
        const dx = v.dx || 0, dy = v.dy || 0, half = Math.max(dw / 2, rx * 1.25) + 8;
        if (cx + half < dx || cx - half > dx + v.w || by + ry * 1.4 + 2 < dy || by - dh - 8 > dy + v.h) return false;
      }
      if (look.shadow > 0 && p.part !== "front") {
        const dir = shadowDir(look);
        if (!dir) {
          ctx.save(); ctx.globalAlpha = 1;
          ctx.fillStyle = "rgba(0,0,0," + (look.shadow * 0.5).toFixed(3) + ")";
          ctx.beginPath(); ctx.ellipse(cx, by - 1, rx * 1.25, ry * 1.4, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "rgba(0,0,0," + (look.shadow * 0.6).toFixed(3) + ")";
          ctx.beginPath(); ctx.ellipse(cx, by - 1, rx, ry, 0, 0, TAU); ctx.fill();
          ctx.restore();
        } else {
          const sdx = dir[0] * S, sdy = -dir[1] * S, len = Math.hypot(sdx, sdy) || 1, ux = sdx / len, uy = sdy / len;
          const off = Math.max(8, 0.85 * rx);
          const ang = Math.atan2(uy, ux);
          ctx.save(); ctx.globalAlpha = 1;
          ctx.translate(cx + ux * off, (by - 1) + uy * off);
          ctx.rotate(ang);
          ctx.fillStyle = "rgba(0,0,0," + (look.shadow * 0.5).toFixed(3) + ")";
          ctx.beginPath(); ctx.ellipse(0, 0, rx * 1.85, ry * 1.05, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "rgba(0,0,0," + (look.shadow * 0.6).toFixed(3) + ")";
          ctx.beginPath(); ctx.ellipse(0, 0, rx * 1.4, ry * 0.8, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
      }
      const life = look.life && typeof bind.life === "function" ? bind.life(p, look.life, t) : null;
      const sw = life && life.sway ? +life.sway : 0;
      const fk = life && life.flicker != null ? Math.max(0.85, Math.min(1.15, +life.flicker)) : 1;
      // brightness without canvas filters: cross-fade to a pre-toned copy (x1.15 or x0.85) by |fk - 1| / 0.15
      let mixA = Math.abs(fk - 1) / 0.15, toned = img && fk !== 1 ? toneCopy(img, p.kind, fk > 1 ? 1.15 : 0.85) : null;
      let col = look.color;
      if (!img && fk !== 1) { const c0 = rgb(look.color); col = "rgb(" + Math.round(Math.min(255, c0[0] * fk)) + "," + Math.round(Math.min(255, c0[1] * fk)) + "," + Math.round(Math.min(255, c0[2] * fk)) + ")"; }
      if (tonesOn(p)) {
        // test 2: the sprite takes the ground light at its foot (and its own tint); flicker cross-fades between toned copies
        const t3 = propTone(p);
        if (img) { const b0 = toneCopy3(img, p.kind, t3); toned = fk !== 1 ? toneCopy3(img, p.kind, t3.map(function (v) { return q2(v * (fk > 1 ? 1.15 : 0.85)); })) : null; img = b0; }
        else { const c0 = rgb(look.color); col = "rgb(" + Math.round(Math.min(255, c0[0] * t3[0] * fk)) + "," + Math.round(Math.min(255, c0[1] * t3[1] * fk)) + "," + Math.round(Math.min(255, c0[2] * t3[2] * fk)) + ")"; }
      }
      ctx.save(); ctx.globalAlpha = 1;
      let x0 = Math.round(cx - dw / 2), y0 = Math.round(by - dh);
      if (sw !== 0) { ctx.transform(1, 0, -sw / Math.max(1, dh), 1, cx, by); x0 = -dw / 2; y0 = -dh; }
      if (p.flip) { ctx.translate(2 * x0 + dw, 0); ctx.scale(-1, 1); }
      const part = p.part || "whole";
      const blit = function (src, dx, dy, dww, dhh, sx, sy, sw0, sh0) {
        if (sx == null) ctx.drawImage(src, dx, dy, dww, dhh);
        else ctx.drawImage(src, sx, sy, sw0, sh0, dx, dy, dww, dhh);
      };
      if (part === "front" && look.mask && typeof bind.image === "function") {
        const mk = bind.image(look.mask);
        if (mk) { blit(mk, x0, y0, dw, dh); if (toned && mixA > 0) { ctx.globalAlpha = mixA; blit(mk, x0, y0, dw, dh); } }
      } else if (img && look.split && part !== "whole") {
        const cut = look.split > 0 && look.split <= 1 ? look.split : look.split / img.height;
        const fh = Math.max(1, Math.round(img.height * cut)), bh = img.height - fh;
        const dfh = Math.max(1, Math.round(dh * cut)), dbh = dh - dfh;
        if (part === "front" && fh > 0) blit(img, x0, y0, dw, dfh, 0, 0, img.width, fh);
        else if (part === "back" && bh > 0) blit(img, x0, y0 + dfh, dw, dbh, 0, fh, img.width, bh);
        if (toned && mixA > 0) {
          ctx.globalAlpha = mixA;
          if (part === "front" && fh > 0) blit(toned, x0, y0, dw, dfh, 0, 0, toned.width, fh);
          else if (part === "back" && bh > 0) blit(toned, x0, y0 + dfh, dw, dbh, 0, fh, toned.width, bh);
        }
      } else if (img && part !== "front") {
        ctx.drawImage(img, x0, y0, dw, dh);
        if (toned && mixA > 0) { ctx.globalAlpha = mixA; ctx.drawImage(toned, x0, y0, dw, dh); }
      } else if (!img && part !== "front") { ctx.fillStyle = col; ctx.fillRect(x0, y0, dw, dh); }
      ctx.restore();
      return true;
    }
    T.setProps = function (list) { propList = (list || []).slice(); if (spec.pools.length || spec.artDecals) dirty.fill(1); artList = null; toneOf = {}; if (spec.prebake) prebake(); return T; };
    T.setRibbons = function (list) { ribbonSrc = (list || []).slice(); ribbons = null; artList = null; dirty.fill(1); toneOf = {}; if (spec.prebake) prebake(); return T; };
    T.prebake = prebake;
    T.lightLines = function (props) {
      const out = [];
      const list = props || propList;
      for (let k = 0; k < list.length; k++) {
        const p = list[k], look = spec.props[p.kind];
        if (!look || !look.glow || !look.glow.length) continue;
        const words = look.glow.slice(), kind = words.shift();
        for (let i = 0; i < words.length; i++) if (words[i] === "r" && words[i + 1] != null) { words[i + 1] = String(+words[i + 1] * S); i++; }
        out.push([kind, (p.x + (p.w || 1) / 2) * S, (p.y + (p.h || 1) / 2) * S].concat(words).join(" "));
      }
      return out.join("\n") + (out.length ? "\n" : "");
    };
    T.stats = function () { return { bakes: bakes, chunks: NX * NY, chunk: CH }; };
    T.problems = function () {
      const p = Object.keys(problems).concat(spec.errors);
      if (spec.world) T.scaleCheck().forEach(function (m) { p.push("world-scale: " + m); });
      if (spec.layers.some(function (L) { return L.items.length; })) T.layerCheck().layers.forEach(function (L) { if (L.kind !== "props" && L.kind !== "decals") L.problems.forEach(function (m) { p.push(m); }); });
      return p;
    };
    T.setOff = function (v2) { off = v2 !== false && v2 !== 0 && v2 !== "off"; return T; };
    T.off = function () { return off; };
    T.spec = function () { return spec; };
    if (spec.prebake) prebake();
    return T;
  }

  const api = { parse: parse, create: create, adapt: adapt, version: "1.3" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const host = root.ST || (root.ST = {}); host.TILE = api; }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
