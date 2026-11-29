// Gridspell: the tile / cell world model. Placement, occupancy, queries,
// change events, and adapters so Pathspell and Physics can read the map.
// Never draws. Never keeps a private path solver. No Math.random.
(function (root) {
  "use strict";

  const KEYS = {
    cell: 1, tile: 1, place: 1, upgrade: 1, map: 1, origin: 1
  };
  const TILE_KEYS = { cost: 1, solid: 1, placeable: 1, slow: 1, zone: 1 };
  const PLACE_KEYS = { footprint: 1, on: 1, blocks: 1, nopath: 1, cost: 1 };
  const DIR4 = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const DIR8 = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

  function losRef(x0, y0, x1, y1, solid) {
    if (x0 === x1 && y0 === y1) return true;
    const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
    const adx = Math.abs(x1 - x0), ady = Math.abs(y1 - y0);
    let x = x0, y = y0, err = adx - ady;
    while (x !== x1 || y !== y1) {
      const e2 = 2 * err;
      let sx = 0, sy = 0;
      if (e2 > -ady) { err = err - ady; sx = dx; }
      if (e2 < adx) { err = err + adx; sy = dy; }
      if (sx && sy) {
        if (solid(x + sx, y) && solid(x, y + sy)) return false;
      }
      x = x + sx; y = y + sy;
      if ((x !== x1 || y !== y1) && solid(x, y)) return false;
    }
    return true;
  }

  function parse(text) {
    const S = {
      cell: 1, originX: 0, originY: 0,
      tiles: {}, places: {}, upgrades: {},
      map: null, errors: [], bytes: String(text || "").length
    };
    const lines = String(text || "").split(/\n/);
    for (let li = 0; li < lines.length; li++) {
      const raw = lines[li];
      // A leading "#" is a comment, except `tile # ...` where "#" is the glyph.
      if (/^\s*$/.test(raw)) continue;
      if (/^\s*#/.test(raw) && !/^\s*tile\s+#/.test(raw)) continue;
      const line = raw.replace(/\s+$/, "");
      const t = line.trim().split(/\s+/);
      const err = function (m) { S.errors.push("line " + (li + 1) + ": " + m); };
      const k0 = t[0];
      if (k0 === "map") {
        const rows = [];
        li++;
        while (li < lines.length) {
          const row = lines[li];
          if (row.trim() === "") break;
          if (/^\s*#/.test(row) && !/#/.test(row.trim().slice(1))) { /* fall through as map? */ }
          rows.push(row.replace(/\s+$/, ""));
          li++;
        }
        li--;
        S.map = rows;
        continue;
      }
      if (!KEYS[k0]) { err("unknown keyword " + k0); continue; }
      if (k0 === "cell") {
        S.cell = +t[1];
        if (!(S.cell > 0)) { err("cell must be > 0"); S.cell = 1; }
      } else if (k0 === "origin") {
        S.originX = +t[1] || 0;
        S.originY = +t[2] || 0;
      } else if (k0 === "tile") {
        if (!t[1] || t[1].length !== 1) { err("tile needs a one-character glyph"); continue; }
        const o = { glyph: t[1], name: t[2] || t[1], solid: false, placeable: false, cost: 1, slow: 0, zone: "" };
        let i = 2;
        if (t[2]) {
          const numberedSlow = t[2] === "slow" && t[3] != null && isFinite(+t[3]) && t[3] !== "";
          const isField = t[2] === "solid" || t[2] === "placeable" || t[2] === "cost" || t[2] === "zone" || numberedSlow;
          if (!isField) { o.name = t[2]; i = 3; }
        }
        for (; i < t.length; i++) {
          const w = t[i];
          if (w === "solid") o.solid = true;
          else if (w === "placeable") o.placeable = true;
          else if (w === "cost") o.cost = +t[++i];
          else if (w === "slow") o.slow = +t[++i];
          else if (w === "zone") o.zone = t[++i];
          else { err("unknown tile field " + w); break; }
        }
        S.tiles[o.glyph] = o;
      } else if (k0 === "place") {
        if (!t[1]) { err("place needs a name"); continue; }
        const o = { name: t[1], w: 1, h: 1, on: "placeable", blocks: false, nopath: false, cost: 0 };
        for (let i = 2; i < t.length; i++) {
          const w = t[i];
          if (w === "footprint") { o.w = +t[++i]; o.h = +t[++i]; }
          else if (w === "on") o.on = t[++i];
          else if (w === "blocks") o.blocks = true;
          else if (w === "nopath") o.nopath = true;
          else if (w === "cost") o.cost = +t[++i];
          else { err("unknown place field " + w); break; }
        }
        S.places[o.name] = o;
      } else if (k0 === "upgrade") {
        if (!t[1] || !t[2]) { err("upgrade needs FROM TO"); continue; }
        S.upgrades[t[1]] = t[2];
      }
    }
    if (!S.map || !S.map.length) S.errors.push("map is missing");
    return S;
  }

  function create(text, opt) {
    opt = opt || {};
    const spec = typeof text === "string" ? parse(text) : text;
    if (spec.errors && spec.errors.length) {
      const e = new Error("Gridspell: " + spec.errors[0]);
      e.errors = spec.errors;
      throw e;
    }
    const bind = opt.bind || {};
    let off = opt.off === true;
    const cell = spec.cell;
    const ox = spec.originX || 0, oy = spec.originY || 0;
    const rows = spec.map;
    const h = rows.length;
    const w = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    const cells = new Array(w * h);
    const defaultWall = spec.tiles["#"] || { glyph: "#", name: "wall", solid: true, placeable: false, cost: 0, slow: 0, zone: "" };
    const defaultFloor = spec.tiles["."] || { glyph: ".", name: "floor", solid: false, placeable: true, cost: 1, slow: 0, zone: "" };

    function typOf(ch) {
      return spec.tiles[ch] || (ch === "#" ? defaultWall : defaultFloor);
    }
    for (let r = 0; r < h; r++) {
      const cy = h - 1 - r;
      const line = rows[r] || "";
      for (let cx = 0; cx < w; cx++) {
        const ch = line[cx] || "#";
        const typ = typOf(ch);
        cells[cy * w + cx] = {
          glyph: ch, typ: typ, solid: !!typ.solid, cost: typ.cost,
          placeable: !!typ.placeable, slow: typ.slow || 0, zone: typ.zone || ""
        };
      }
    }

    const occ = Object.create(null); // "x,y" -> id
    const items = Object.create(null); // id -> { id, kind, cx, cy, w, h, cells }
    let serial = 0;
    const last = [];
    const all = [];

    function key(cx, cy) { return cx + "," + cy; }
    function at(cx, cy) {
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) return null;
      return cells[cy * w + cx];
    }
    function emit(kind, ev) {
      ev.event = kind;
      ev.changeId = ev.changeId || ("c" + serial);
      last.push(ev);
      all.push(ev);
      if (!off && typeof bind.on === "function") bind.on(kind, ev);
    }
    function footprint(kind, cx, cy) {
      const out = [];
      for (let j = 0; j < kind.h; j++) {
        for (let i = 0; i < kind.w; i++) out.push({ x: cx + i, y: cy + j });
      }
      return out;
    }
    function isBlocked(cx, cy) {
      const c = at(cx, cy);
      if (!c) return true;
      if (c.solid) return true;
      const id = occ[key(cx, cy)];
      if (id && items[id] && items[id].blocks) return true;
      return false;
    }
    function paintPathMap(trialBlocks, withOrigin) {
      const blocked = Object.create(null);
      if (trialBlocks) for (let i = 0; i < trialBlocks.length; i++) blocked[key(trialBlocks[i].x, trialBlocks[i].y)] = true;
      const out = [];
      out.push("cell " + cell);
      out.push("webcost 4");
      out.push("floorcost 1");
      // Opt-in (pathText({ origin: true })): hand Pathspell this grid's origin.
      if (withOrigin && (ox || oy)) out.push("origin " + ox + " " + oy);
      out.push("map");
      for (let r = 0; r < h; r++) {
        const cy = h - 1 - r;
        let line = "";
        for (let cx = 0; cx < w; cx++) {
          const c = at(cx, cy);
          const k = key(cx, cy);
          const id = occ[k];
          const it = id ? items[id] : null;
          if (blocked[k] || (it && it.blocks) || (c && c.solid)) line = line + "#";
          else if (c && c.zone === "spawn") line = line + "S";
          else if (c && c.zone === "goal") line = line + "G";
          else if ((it && it.cost > 1) || (c && c.cost > 1 && !c.solid)) line = line + "~";
          else line = line + ".";
        }
        out.push(line);
      }
      return out.join("\n") + "\n";
    }

    function canPlaceReason(name, cx, cy) {
      const kind = spec.places[name];
      if (!kind) return { ok: false, reason: "unknown-kind", cells: [] };
      const cellsF = footprint(kind, cx, cy);
      for (let i = 0; i < cellsF.length; i++) {
        const p = cellsF[i];
        const c = at(p.x, p.y);
        if (!c) return { ok: false, reason: "out-of-bounds", cells: cellsF };
        if (kind.on === "placeable" && !c.placeable) return { ok: false, reason: "not-placeable", cells: cellsF };
        if (c.solid && !c.placeable) return { ok: false, reason: "solid", cells: cellsF };
        if (occ[key(p.x, p.y)]) return { ok: false, reason: "occupied", cells: cellsF };
      }
      if (kind.blocks && kind.nopath) {
        if (typeof bind.reach !== "function") return { ok: false, reason: "no-reach-bind", cells: cellsF };
        const ok = bind.reach(paintPathMap(cellsF));
        if (!ok) return { ok: false, reason: "seals-path", cells: cellsF };
      }
      return { ok: true, reason: "ok", cells: cellsF, kind: kind };
    }

    function edgesOf(cx, cy) {
      let bits = 0;
      const n = [[0, 1, 1], [1, 0, 2], [0, -1, 4], [-1, 0, 8]];
      for (let i = 0; i < 4; i++) {
        const nx = cx + n[i][0], ny = cy + n[i][1];
        if (isBlocked(nx, ny) || !at(nx, ny)) bits = bits + n[i][2];
      }
      return bits;
    }

    const G = {};
    G.w = w; G.h = h; G.cell = cell;

    G.at = function (cx, cy) {
      const c = at(cx, cy);
      if (!c) return null;
      const id = occ[key(cx, cy)];
      return {
        glyph: c.glyph, name: c.typ.name, solid: isBlocked(cx, cy) ? true : c.solid,
        baseSolid: c.solid, cost: c.cost, placeable: c.placeable, slow: c.slow,
        zone: c.zone, occ: id || null, edges: edgesOf(cx, cy)
      };
    };

    G.worldToCell = function (x, y) {
      return { x: Math.floor((x - ox) / cell), y: Math.floor((y - oy) / cell) };
    };
    G.cellToWorld = function (cx, cy) {
      return { x: ox + (cx + 0.5) * cell, y: oy + (cy + 0.5) * cell };
    };
    G.neighbors = function (cx, cy, mode) {
      const dirs = mode === 8 ? DIR8 : DIR4;
      const out = [];
      for (let i = 0; i < dirs.length; i++) {
        const x = cx + dirs[i][0], y = cy + dirs[i][1];
        if (at(x, y)) out.push({ x: x, y: y });
      }
      return out;
    };
    G.los = function (ax, ay, bx, by) {
      return losRef(ax, ay, bx, by, function (x, y) { return isBlocked(x, y); });
    };
    G.area = function (cx, cy, r) {
      const out = [];
      const R = r == null ? 1 : r;
      for (let y = cy - R; y <= cy + R; y++) {
        for (let x = cx - R; x <= cx + R; x++) {
          if (at(x, y) && Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= R) out.push({ x: x, y: y });
        }
      }
      return out;
    };
    G.edges = function (cx, cy) { return edgesOf(cx, cy); };

    G.canPlace = function (name, cx, cy) { return canPlaceReason(name, cx, cy); };
    G.ghost = function (name, cx, cy) {
      const r = canPlaceReason(name, cx, cy);
      r.edges = (r.cells || []).map(function (p) { return { x: p.x, y: p.y, edges: edgesOf(p.x, p.y) }; });
      return r;
    };
    G.place = function (name, cx, cy) {
      last.length = 0;
      if (off) return 0;
      const r = canPlaceReason(name, cx, cy);
      if (!r.ok) return 0;
      serial = serial + 1;
      const id = "p" + serial;
      const rec = { id: id, kind: name, cx: cx, cy: cy, w: r.kind.w, h: r.kind.h, cells: r.cells, blocks: !!r.kind.blocks, cost: r.kind.cost || 0 };
      items[id] = rec;
      for (let i = 0; i < r.cells.length; i++) occ[key(r.cells[i].x, r.cells[i].y)] = id;
      emit("place", { changeId: id, id: id, kind: name, cx: cx, cy: cy, cells: r.cells.slice() });
      return id;
    };
    G.release = function (id) {
      last.length = 0;
      if (off) return false;
      const rec = items[id];
      if (!rec) return false;
      for (let i = 0; i < rec.cells.length; i++) delete occ[key(rec.cells[i].x, rec.cells[i].y)];
      delete items[id];
      emit("release", { changeId: id + ":rel", id: id, kind: rec.kind, cx: rec.cx, cy: rec.cy, cells: rec.cells.slice() });
      return true;
    };
    G.upgrade = function (id) {
      last.length = 0;
      if (off) return false;
      const rec = items[id];
      if (!rec) return false;
      const next = spec.upgrades[rec.kind];
      if (!next) return false;
      const prev = rec.kind;
      rec.kind = next;
      const nk = spec.places[next];
      if (nk) { rec.blocks = !!nk.blocks; rec.cost = nk.cost || 0; }
      emit("upgrade", { changeId: id + ":up", id: id, kind: rec.kind, from: prev, cx: rec.cx, cy: rec.cy, cells: rec.cells.slice() });
      return true;
    };
    G.item = function (id) { return items[id] || null; };

    G.spawns = function () {
      const out = [];
      for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
        const c = at(cx, cy);
        if (c && c.zone === "spawn") out.push({ x: cx, y: cy });
      }
      return out;
    };
    G.goals = function () {
      const out = [];
      for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
        const c = at(cx, cy);
        if (c && c.zone === "goal") out.push({ x: cx, y: cy });
      }
      return out;
    };

    G.pathText = function (optP) {
      const trial = optP && (optP.trialBlocks || optP.blocks);
      return paintPathMap(trial, !!(optP && optP.origin));
    };
    G.applyPath = function (PATH) {
      if (!PATH || typeof PATH.blockMany !== "function") return false;
      const list = [];
      for (const id in items) {
        const it = items[id];
        if (it && it.blocks) {
          for (let i = 0; i < it.cells.length; i++) list.push({ x: it.cells[i].x, y: it.cells[i].y });
        }
      }
      if (list.length) PATH.blockMany(list);
      else if (typeof PATH.rebuild === "function") PATH.rebuild();
      return true;
    };
    G.walls = function () {
      const out = [];
      for (let cy = 0; cy < h; cy++) {
        for (let cx = 0; cx < w; cx++) {
          if (!isBlocked(cx, cy)) continue;
          const p = G.cellToWorld(cx, cy);
          out.push({ x: p.x, y: 0.5, z: p.y, sx: cell, sy: 1, sz: cell });
        }
      }
      return out;
    };
    G.physText = function () {
      const lines = [
        "gravity 0",
        "steps 2",
        "iter 4",
        "floor 0 mat flesh",
        "mat flesh bounce .05 grip .9",
        "char walker 0.18 speed 4.2 accel 16 mass 1 mat flesh"
      ];
      const walls = G.walls();
      for (let i = 0; i < walls.length; i++) {
        const u = walls[i];
        lines.push("wall " + u.x + " " + u.y + " " + u.z + " " + u.sx + " " + u.sy + " " + u.sz + " mat flesh");
      }
      return lines.join("\n") + "\n";
    };

    G.events = function () { return last.slice(); };
    G.log = function () { return all.slice(); };
    G.setOff = function (v) { off = v !== false && v !== 0 && v !== "off"; return G; };
    G.off = function () { return off; };
    G.spec = function () { return spec; };
    G.locksInput = function () { return false; };
    return G;
  }

  const api = { parse: parse, create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    const host = root.ST || (root.ST = {});
    host.GRID = api;
    root.GRID = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
