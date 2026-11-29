/* Pathspell — opt-in Machine pathfinding spell.
 * Wraps SplazeGames' unchanged brick (brick/pathfinding.js, PF) and adds a
 * .path language, web / terrain costs, same-turn rebuild, deterministic
 * steering + a little separation, and a plug into Physics { top: true }
 * C.move on the Movespell view-top / light2d plane (x, y with y up).
 * No Math.random. No edits to the brick.
 */
(function (root) {
  "use strict";

  const INF = 1e9;
  function loadPF() {
    if (typeof require === "function") {
      try { return require("../brick/pathfinding.js"); } catch (e) {}
      try { return require("./pathfinding.js"); } catch (e) {}
    }
    if (root && root.PF) return root.PF;
    if (root && root.ST && root.ST.PF) return root.ST.PF;
    throw new Error("Pathspell needs the SplazeGames pathfinding brick (PF).");
  }
  const PF = loadPF();
  const DIRS = PF.DIRS;

  // Deterministic min-heap. Ties break by the cell index, then insertion.
  function Heap() {
    this.a = [];
  }
  Heap.prototype.push = function (k, f) {
    const a = this.a;
    a.push({ k: k, f: f });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f < a[i].f || (a[p].f === a[i].f && a[p].k <= a[i].k)) break;
      const t = a[p]; a[p] = a[i]; a[i] = t; i = p;
    }
  };
  Heap.prototype.pop = function () {
    const a = this.a, n = a.length;
    if (!n) return null;
    const top = a[0], last = a.pop();
    if (!a.length) return top;
    a[0] = last;
    let i = 0;
    for (;;) {
      let l = i * 2 + 1, r = l + 1, s = i;
      if (l < a.length && (a[l].f < a[s].f || (a[l].f === a[s].f && a[l].k < a[s].k))) s = l;
      if (r < a.length && (a[r].f < a[s].f || (a[r].f === a[s].f && a[r].k < a[s].k))) s = r;
      if (s === i) break;
      const t = a[s]; a[s] = a[i]; a[i] = t; i = s;
    }
    return top;
  };
  Object.defineProperty(Heap.prototype, "length", { get: function () { return this.a.length; } });

  function words(line) {
    return line.trim().split(/\s+/).filter(Boolean);
  }

  function parse(text) {
    const spec = {
      cell: 1, webcost: 4, floorcost: 1, world: null, ydown: false,
      goal: null, spawns: [], walls: [], webs: [], opens: [],
      lanes: [], lanefile: null, lanewidth: null, map: null,
      simplify: null, mapdown: false, originX: 0, originY: 0, originSet: false,
      errors: []
    };
    const lines = String(text).split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const raw = lines[i];
      if (/^\s*map\s*$/i.test(raw) || /^\s*map\s+#/.test(raw)) {
        const rows = [];
        i++;
        while (i < lines.length) {
          const row = lines[i];
          if (row.trim() === "") break;
          rows.push(row.replace(/\s+$/, ""));
          i++;
        }
        spec.map = rows;
        continue;
      }
      const cut = raw.replace(/#.*$/, "");
      const w = words(cut);
      i++;
      if (!w.length) continue;
      const k = w[0].toLowerCase();
      if (k === "cell") spec.cell = +w[1];
      else if (k === "webcost") spec.webcost = +w[1];
      else if (k === "floorcost") spec.floorcost = +w[1];
      else if (k === "ydown") spec.ydown = true;
      else if (k === "simplify") {
        // add-on (opt-in): "los" shortcuts over open floor; "colinear" is the default.
        if ((w[1] === "los" || w[1] === "colinear") && w.length === 2) spec.simplify = w[1];
        else spec.errors.push("line " + i + ": simplify needs los or colinear");
      } else if (k === "mapdown") {
        if (w.length === 1) spec.mapdown = true;
        else spec.errors.push("line " + i + ": mapdown takes no extra words");
      } else if (k === "origin") {
        const ox = +w[1], oy = +w[2];
        if (w.length !== 3 || !isFinite(ox) || !isFinite(oy) || w[1] === "" || w[2] === "") spec.errors.push("line " + i + ": origin needs x y");
        else { spec.originX = ox; spec.originY = oy; spec.originSet = true; }
      }
      else if (k === "world") spec.world = { w: +w[1], h: +w[2] };
      else if (k === "goal") spec.goal = isFinite(+w[1]) ? { x: +w[1], y: +w[2] } : { name: w[1] };
      else if (k === "spawn") spec.spawns.push({ x: +w[1], y: +w[2] });
      else if (k === "wall") spec.walls.push({ x: +w[1], y: +w[2], w: +(w[3] || 1), h: +(w[4] || 1) });
      else if (k === "web") {
        const rec = { x: +w[1], y: +w[2], w: 1, h: 1, cost: null };
        let j = 3;
        if (w[j] && w[j] !== "cost") { rec.w = +w[j++]; rec.h = +w[j++]; }
        if (w[j] === "cost") rec.cost = +w[j + 1];
        spec.webs.push(rec);
      } else if (k === "open") spec.opens.push({ x: +w[1], y: +w[2] });
      else if (k === "lanewidth") spec.lanewidth = +w[1];
      else if (k === "lanefile") spec.lanefile = w.slice(1).join(" ");
      else if (k === "lane" && w[1] && w[1].toLowerCase() === "file") spec.lanefile = w.slice(2).join(" ");
      else if (k === "lane") {
        const pts = [];
        for (let j = 1; j + 1 < w.length; j += 2) pts.push({ x: +w[j], y: +w[j + 1] });
        if (pts.length) spec.lanes.push(pts);
      }
    }
    if (spec.mapdown && !spec.map) { spec.errors.push("mapdown needs a map"); spec.mapdown = false; }
    if (spec.originSet && (spec.lanes.length || spec.lanefile)) {
      spec.errors.push("origin does not apply to lane / lanefile");
      spec.originX = 0; spec.originY = 0; spec.originSet = false;
    }
    return spec;
  }

  function loadLaneFile(rel, opt) {
    const fs = require("fs");
    const path = require("path");
    const root = (opt && opt.root) || process.cwd();
    const p = path.isAbsolute(rel) ? rel : path.join(root, rel);
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }

  function flipY(y, worldH) { return worldH - y; }

  function paintMap(spec, costs, bin, w, h, floor, webcost) {
    const rows = spec.map;
    const mh = rows.length, mw = rows[0].length;
    for (let r = 0; r < mh; r++) {
      const y = spec.mapdown ? r : mh - 1 - r;
      const line = rows[r];
      for (let x = 0; x < mw && x < w; x++) {
        const ch = line[x] || "#";
        const k = y * w + x;
        if (ch === "#" || ch === "W") { costs[k] = 0; PF.set(bin, x, y, 0); }
        else if (ch === "~" || ch === "*") { costs[k] = webcost; PF.set(bin, x, y, 1); }
        else if (ch >= "2" && ch <= "9") { costs[k] = (ch | 0); PF.set(bin, x, y, 1); }
        else {
          // floor, S, G, X, '.', ' '
          costs[k] = floor; PF.set(bin, x, y, 1);
          if (ch === "S" || ch === "s") spec.spawns.push({ x: x, y: y, cell: true });
          if (ch === "G" || ch === "g") spec.goal = { x: x, y: y, cell: true };
        }
      }
    }
  }

  function fillRect(costs, bin, w, h, rec, costVal, walk) {
    const x0 = rec.x, y0 = rec.y, x1 = x0 + (rec.w || 1), y1 = y0 + (rec.h || 1);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (!PF.inBounds(bin, x, y)) continue;
      costs[y * w + x] = costVal;
      PF.set(bin, x, y, walk ? 1 : 0);
    }
  }

  function terrainAt(costs, w, h, x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    return costs[y * w + x];
  }

  function buildCostField(costs, bin, goal, snapR) {
    const w = bin.w, h = bin.h, N = w * h;
    const cost = new Float32Array(N).fill(INF);
    const next = new Int32Array(N).fill(-1);
    const snap = PF.snapWalkable(bin, goal.x, goal.y, snapR == null ? 6 : snapR);
    if (!snap) return { w: w, h: h, goal: null, cost: cost, next: next, reachable: 0 };
    const at = function (x, y) { return y * w + x; };
    const gk = at(snap.x, snap.y);
    cost[gk] = 0;
    const heap = new Heap();
    heap.push(gk, 0);
    let reachable = 1;
    const seen = new Uint8Array(N);
    while (heap.length) {
      const cur = heap.pop().k;
      if (seen[cur]) continue;
      seen[cur] = 1;
      const cx = cur % w, cy = (cur / w) | 0;
      for (let d = 0; d < DIRS.length; d++) {
        const ni = cx + DIRS[d].dx, nj = cy + DIRS[d].dy;
        if (!PF.inBounds(bin, ni, nj) || !PF.walkable(bin, ni, nj)) continue;
        if (DIRS[d].dx && DIRS[d].dy && (!PF.walkable(bin, cx, nj) || !PF.walkable(bin, ni, cy))) continue;
        const nk = at(ni, nj);
        const terr = costs[nk] || 0;
        if (terr <= 0) continue;
        const ng = cost[cur] + DIRS[d].cost * terr;
        if (ng + 1e-9 < cost[nk]) {
          if (cost[nk] === INF) reachable++;
          cost[nk] = ng;
          heap.push(nk, ng);
        }
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = at(x, y);
      if (cost[k] === INF) continue;
      if (k === gk) { next[k] = k; continue; }
      let best = -1, bc = cost[k];
      for (let d = 0; d < DIRS.length; d++) {
        const ni = x + DIRS[d].dx, nj = y + DIRS[d].dy;
        if (!PF.inBounds(bin, ni, nj) || !PF.walkable(bin, ni, nj)) continue;
        if (DIRS[d].dx && DIRS[d].dy && (!PF.walkable(bin, x, nj) || !PF.walkable(bin, ni, y))) continue;
        const nk = at(ni, nj);
        if (cost[nk] < bc - 1e-9) { bc = cost[nk]; best = nk; }
      }
      next[k] = best;
    }
    return { w: w, h: h, goal: snap, cost: cost, next: next, reachable: reachable };
  }

  function findPathCost(costs, bin, from, to, opts) {
    opts = opts || {};
    const start = PF.snapWalkable(bin, from.x, from.y, opts.snap == null ? 6 : opts.snap);
    const goal = PF.snapWalkable(bin, to.x, to.y, opts.snap == null ? 6 : opts.snap);
    if (!start || !goal) return null;
    const w = bin.w, h = bin.h, N = w * h;
    const at = function (x, y) { return y * w + x; };
    const si = at(start.x, start.y), ti = at(goal.x, goal.y);
    const gs = new Float32Array(N).fill(INF);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heur = function (k) {
      const x = k % w, y = (k / w) | 0;
      const dx = Math.abs(x - goal.x), dy = Math.abs(y - goal.y);
      return Math.max(dx, dy) + (1.41421356 - 1) * Math.min(dx, dy);
    };
    gs[si] = 0;
    const heap = new Heap();
    heap.push(si, heur(si));
    let found = false, iter = 0, limit = opts.limit || (N + 8);
    while (heap.length && iter++ < limit) {
      const cur = heap.pop().k;
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === ti) { found = true; break; }
      const cx = cur % w, cy = (cur / w) | 0;
      for (let d = 0; d < DIRS.length; d++) {
        const ni = cx + DIRS[d].dx, nj = cy + DIRS[d].dy;
        if (!PF.inBounds(bin, ni, nj) || !PF.walkable(bin, ni, nj)) continue;
        if (DIRS[d].dx && DIRS[d].dy && (!PF.walkable(bin, cx, nj) || !PF.walkable(bin, ni, cy))) continue;
        const nk = at(ni, nj);
        if (closed[nk]) continue;
        const terr = costs[nk] || 0;
        if (terr <= 0) continue;
        const ng = gs[cur] + DIRS[d].cost * terr;
        if (ng + 1e-9 < gs[nk]) {
          gs[nk] = ng;
          came[nk] = cur;
          heap.push(nk, ng + heur(nk));
        }
      }
    }
    if (!found && came[ti] === -1 && si !== ti) return null;
    const raw = [];
    let k = ti;
    if (k !== si && came[k] === -1) return null;
    while (k !== -1) {
      raw.push({ x: (k % w) + 0.5, y: ((k / w) | 0) + 0.5 });
      if (k === si) break;
      k = came[k];
    }
    raw.reverse();
    if (opts.smooth === false) return raw;
    const out = [];
    for (let n = 0; n < raw.length; n++) {
      if (n > 0 && n < raw.length - 1) {
        const a = out[out.length - 1], b = raw[n + 1], p = raw[n];
        const dx1 = p.x - a.x, dy1 = p.y - a.y, dx2 = b.x - p.x, dy2 = b.y - p.y;
        if (Math.abs(dx1 * dy2 - dy1 * dx2) < 1e-6) continue;
      }
      out.push(raw[n]);
    }
    return out;
  }

  function cellCenter(G, cx, cy) {
    return { x: G.ox + (cx + 0.5) * G.cell, y: G.oy + (cy + 0.5) * G.cell };
  }
  function worldToCell(G, x, y) {
    return { x: Math.floor((x - G.ox) / G.cell), y: Math.floor((y - G.oy) / G.cell) };
  }

  // Add-on `simplify los`: walk the segment (cell units, centres at k + 0.5)
  // and call fn(cx, cy) for every cell it touches, both side cells at an exact
  // corner crossing. fn returns false to stop.
  function segmentCells(ax, ay, bx, by, fn) {
    let x = Math.floor(ax), y = Math.floor(ay);
    const ex = Math.floor(bx), ey = Math.floor(by);
    if (fn(x, y) === false) return false;
    const dx = bx - ax, dy = by - ay;
    const sx = dx > 0 ? 1 : (dx < 0 ? -1 : 0), sy = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    let tmx = dx > 0 ? (x + 1 - ax) / dx : (dx < 0 ? (ax - x) / -dx : Infinity);
    let tmy = dy > 0 ? (y + 1 - ay) / dy : (dy < 0 ? (ay - y) / -dy : Infinity);
    let guard = 4 * (Math.abs(ex - x) + Math.abs(ey - y) + 2);
    while ((x !== ex || y !== ey) && guard-- > 0) {
      if (Math.abs(tmx - tmy) < 1e-9 && sx && sy) {
        if (fn(x + sx, y) === false) return false;
        if (fn(x, y + sy) === false) return false;
        x += sx; y += sy; tmx += tdx; tmy += tdy;
      } else if (tmx < tmy) { x += sx; tmx += tdx; }
      else { y += sy; tmy += tdy; }
      if (fn(x, y) === false) return false;
    }
    return true;
  }
  function losClear(G, a, b) {
    const ca = { x: Math.floor(a.x), y: Math.floor(a.y) }, cb = { x: Math.floor(b.x), y: Math.floor(b.y) };
    return segmentCells(a.x, a.y, b.x, b.y, function (cx, cy) {
      if (!PF.inBounds(G.bin, cx, cy) || !PF.walkable(G.bin, cx, cy)) return false;
      const end = (cx === ca.x && cy === ca.y) || (cx === cb.x && cy === cb.y);
      if (end) return true;
      return G.costs[cy * G.w + cx] <= G.floorcost + 1e-9;
    });
  }
  function simplifyLos(G, pts) {
    if (!pts || pts.length <= 2) return pts;
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !losClear(G, pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
  function walkableWorld(G, x, y) {
    const c = worldToCell(G, x, y);
    return PF.walkable(G.bin, c.x, c.y);
  }
  function planePos(C, top) {
    if (C && typeof C.at === "function") {
      const a = C.at();
      if (top || (a && a.length >= 3 && top !== false)) return { x: a[0], y: a[2] };
      return { x: a[0], y: a[1] };
    }
    return { x: +C.x, y: +C.y };
  }

  function create(specOrText, opt) {
    opt = opt || {};
    const spec = typeof specOrText === "string" ? parse(specOrText) : specOrText;
    const cell = spec.cell || 1;
    const floor = spec.floorcost == null ? 1 : spec.floorcost;
    const webcost = spec.webcost == null ? 4 : spec.webcost;
    const root = opt.root;

    let laneData = null, worldW = spec.world && spec.world.w, worldH = spec.world && spec.world.h;
    if (spec.lanefile) {
      laneData = (opt.laneData) || loadLaneFile(spec.lanefile, { root: root });
      if (!worldW && laneData.world) { worldW = laneData.world[0]; worldH = laneData.world[1]; }
    }

    let w, h;
    if (spec.map) { w = spec.map[0].length; h = spec.map.length; }
    else if (worldW) { w = Math.ceil(worldW / cell); h = Math.ceil(worldH / cell); }
    else { w = opt.w || 16; h = opt.h || 16; }

    const bin = PF.createGrid(w, h, 0);
    const costs = new Float32Array(w * h); // 0 = blocked

    if (spec.map) paintMap(spec, costs, bin, w, h, floor, webcost);
    else if (laneData) {
      const ydown = !!spec.ydown;
      const flip = function (y) { return ydown ? worldH - y : y; };
      const pts = (laneData.waypoints || []).map(function (p) { return { x: p.x, y: flip(p.y) }; });
      const lane = PF.makeLane(pts);
      const lw = spec.lanewidth != null ? spec.lanewidth : (laneData.laneWidth || cell);
      const radiusCells = (lw / 2) / cell;
      PF.stampLane(bin, lane, radiusCells, 1, { cellSize: cell });
      for (let i = 0; i < w * h; i++) costs[i] = bin.cells[i] ? floor : 0;
      spec._lane = lane;
      spec.spawns = spec.spawns.length ? spec.spawns : [{ x: flip ? laneData.spawn.x : laneData.spawn.x, y: flip(laneData.spawn.y), world: true }];
      // fix spawn x (no flip on x)
      spec.spawns = [{ x: laneData.spawn.x, y: flip(laneData.spawn.y), world: true }];
      spec.goal = { x: laneData.nest.x, y: flip(laneData.nest.y), world: true };
    } else {
      // empty open room by default? keep blocked unless opens/walls say otherwise — safer: fill floor then apply walls
      costs.fill(floor);
      for (let i = 0; i < w * h; i++) bin.cells[i] = 1;
    }

    (spec.walls || []).forEach(function (r) { fillRect(costs, bin, w, h, r, 0, false); });
    (spec.webs || []).forEach(function (r) { fillRect(costs, bin, w, h, r, r.cost != null ? r.cost : webcost, true); });
    (spec.opens || []).forEach(function (r) { fillRect(costs, bin, w, h, r, floor, true); });

    // Extra polyline lanes in cell or world space
    (spec.lanes || []).forEach(function (pts) {
      const lane = PF.makeLane(pts.map(function (p) {
        return p.world || (p.x >= w || p.y >= h) ? p : { x: (p.x + 0.5) * cell, y: (p.y + 0.5) * cell };
      }));
      PF.stampLane(bin, lane, 1.2, 1, { cellSize: cell });
      for (let i = 0; i < w * h; i++) if (bin.cells[i] && costs[i] === 0) costs[i] = floor;
    });

    if (!spec.errors) spec.errors = [];
    const origin = opt.origin && isFinite(+opt.origin.x) && isFinite(+opt.origin.y)
      ? { x: +opt.origin.x, y: +opt.origin.y }
      : { x: spec.originX || 0, y: spec.originY || 0 };
    if (opt.origin && ((spec.lanes || []).length || spec.lanefile) && (origin.x || origin.y)) {
      spec.errors.push("origin does not apply to lane / lanefile");
      origin.x = 0; origin.y = 0;
    }
    const originOn = origin.x !== 0 || origin.y !== 0;
    const G = {
      ox: origin.x, oy: origin.y, errors: spec.errors.slice(),
      cell: cell, w: w, h: h, bin: bin, costs: costs,
      webcost: webcost, floorcost: floor, spec: spec, PF: PF,
      physics: opt.physics || null, top: opt.top !== false,
      field: null, separateDefault: opt.separate !== false
    };

    function asCell(p) {
      if (!p) return null;
      if (p.world) return worldToCell(G, p.x, p.y);
      if (p.cell) return { x: p.x, y: p.y };
      // values already in cell units when they sit on the grid (not with an origin: bare points are world)
      if (!originOn && p.x === (p.x | 0) && p.y === (p.y | 0) && PF.inBounds(bin, p.x, p.y)) return { x: p.x, y: p.y };
      return worldToCell(G, p.x, p.y);
    }
    function asWorld(p) {
      if (!p) return null;
      if (p.world) return { x: p.x, y: p.y };
      if (p.cell || (!originOn && p.x === (p.x | 0) && p.y === (p.y | 0) && PF.inBounds(bin, p.x, p.y))) return cellCenter(G, p.x, p.y);
      return { x: p.x, y: p.y };
    }

    G.goalCell = function () {
      const g = spec.goal;
      if (!g) return { x: w - 2, y: 1 };
      if (g.world) return worldToCell(G, g.x, g.y);
      return { x: g.x, y: g.y };
    };
    G.goalWorld = function () {
      const c = G.field && G.field.goal ? G.field.goal : G.goalCell();
      return cellCenter(G, c.x, c.y);
    };
    G.spawnsWorld = function () {
      const list = (spec.spawns && spec.spawns.length) ? spec.spawns : [{ x: 1, y: h - 2, cell: true }];
      return list.map(asWorld);
    };
    G.spawnWorld = function () { return G.spawnsWorld()[0]; };

    G.rebuild = function () {
      G.field = buildCostField(costs, bin, G.goalCell(), 6);
      return G.field;
    };
    G.block = function (x, y) {
      if (PF.inBounds(bin, x, y)) { costs[y * w + x] = 0; PF.set(bin, x, y, 0); }
      G.rebuild();
      return G.field;
    };
    G.blockMany = function (list) {
      for (let i = 0; i < list.length; i++) {
        const x = list[i].x, y = list[i].y;
        if (PF.inBounds(bin, x, y)) { costs[y * w + x] = 0; PF.set(bin, x, y, 0); }
      }
      G.rebuild();
      return G.field;
    };

    G.open = function (x, y, costVal) {
      if (PF.inBounds(bin, x, y)) { costs[y * w + x] = costVal == null ? floor : costVal; PF.set(bin, x, y, 1); }
      G.rebuild();
      return G.field;
    };
    G.web = function (x, y, costVal) {
      if (PF.inBounds(bin, x, y)) { costs[y * w + x] = costVal == null ? webcost : costVal; PF.set(bin, x, y, 1); }
      G.rebuild();
      return G.field;
    };
    G.place = function (kind, x, y, costVal) {
      if (kind === "web") return G.web(x, y, costVal);
      if (kind === "open") return G.open(x, y, costVal);
      return G.block(x, y);
    };
    G.walkable = function (x, y) { return PF.walkable(bin, x, y); };
    G.costAt = function (x, y) { return terrainAt(costs, w, h, x, y); };
    G.isWeb = function (x, y) { const c = terrainAt(costs, w, h, x, y); return c > floor + 1e-9; };

    function wantLos(opts) {
      const m = (opts && opts.simplify) || spec.simplify;
      return m === "los";
    }
    G.findPath = function (from, to, opts) {
      const a = asCell(from), b = asCell(to || spec.goal);
      let p = findPathCost(costs, bin, a, b, opts);
      if (!p) return null;
      if (wantLos(opts)) p = simplifyLos(G, p);
      return p.map(function (q) { return { x: G.ox + q.x * cell, y: G.oy + q.y * cell, cx: Math.floor(q.x), cy: Math.floor(q.y) }; });
    };
    G.findPathCell = function (from, to, opts) {
      const p = findPathCost(costs, bin, asCell(from), asCell(to || spec.goal), opts);
      return (p && wantLos(opts)) ? simplifyLos(G, p) : p;
    };
    G.cellToWorld = function (cx, cy) { return cellCenter(G, cx, cy); };
    G.worldToCell = function (x, y) { return worldToCell(G, x, y); };

    G.dir = function (x, y) {
      if (!G.field) G.rebuild();
      const cx = (x - G.ox) / cell, cy = (y - G.oy) / cell;
      if (!G.field.goal) return { x: 0, y: 0, ok: false, blocked: true };
      const d = PF.flowDir(G.field, cx, cy);
      if (!d.ok) return { x: 0, y: 0, ok: false, blocked: true, arrived: false };
      return d;
    };

    function unstick(i) {
      const dir = DIRS[i % DIRS.length];
      const len = Math.hypot(dir.dx, dir.dy) || 1;
      return { x: dir.dx / len, y: dir.dy / len };
    }

    G.steerDir = function (x, y, others, separate, index) {
      const d = G.dir(x, y);
      if (!d.ok || d.arrived) return d;
      const g = G.goalWorld();
      const dg = Math.hypot(x - g.x, y - g.y);
      // Near the lair, follow the field only so a pack can enter the arrival bubble.
      if (!separate || dg <= 1.5 * cell) return d;
      let sx = 0, sy = 0, stacked = 0;
      const R = 0.7 * cell;
      const list = others || [];
      const self = index != null ? index : 0;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        const dx = x - o.x, dy = y - o.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-6) { stacked++; continue; }
        if (dist < R) {
          const k = (R - dist) / R;
          // Measured gaps spread sideways only, so a hall pack does not turn around.
          const pushx = (dx / dist) * k, pushy = (dy / dist) * k;
          const side = pushx * -d.y + pushy * d.x;
          sx += -d.y * side; sy += d.x * side;
        }
      }
      if (stacked > 1) {
        let u = unstick(self);
        if (u.x * d.x + u.y * d.y < 0.2) {
          const sign = (self % 2) ? 1 : -1;
          const mag = 1 + 0.35 * ((self / 2) | 0);
          u = { x: -d.y * sign * mag, y: d.x * sign * mag };
        }
        sx += u.x; sy += u.y;
      }
      let weight = 0.85, fx = d.x, fy = d.y;
      for (;;) {
        fx = d.x + sx * weight; fy = d.y + sy * weight;
        const len = Math.hypot(fx, fy) || 1;
        fx /= len; fy /= len;
        if (fx * d.x + fy * d.y >= 0.6 || weight < 0.05) break;
        weight *= 0.5;
      }
      if (fx * d.x + fy * d.y < 0.6) { fx = d.x; fy = d.y; }
      const nx = x + fx * 0.25 * cell, ny = y + fy * 0.25 * cell;
      if (!walkableWorld(G, nx, ny)) return d;
      return { x: fx, y: fy, ok: true, arrived: false, cost: d.cost };
    };

    G.steer = function (C, others, separate, index) {
      const top = G.physics ? !!G.physics.top : G.top;
      const p = planePos(C, top);
      const d = G.steerDir(p.x, p.y, others, separate != null ? separate : G.separateDefault, index);
      if (d.ok && !d.arrived && typeof C.move === "function") C.move(d.x, d.y);
      else if (d.arrived && typeof C.move === "function") C.move(0, 0);
      return d;
    };

    G.arrived = function (x, y) {
      const g = G.goalWorld();
      return Math.hypot(x - g.x, y - g.y) <= 0.6 * cell;
    };

    G.packSpawn = function (i, base, tangent, normal) {
      const t = ((i % 5) - 2) * 0.15 * cell;
      const n = (((i / 5) | 0) - 1) * 0.15 * cell;
      let x = base.x + tangent.x * t + normal.x * n;
      let y = base.y + tangent.y * t + normal.y * n;
      if (!walkableWorld(G, x, y)) {
        const snap = PF.snapWalkable(bin, (x - G.ox) / cell, (y - G.oy) / cell, 6);
        if (snap) { const c = cellCenter(G, snap.x, snap.y); x = c.x; y = c.y; }
        else { x = base.x; y = base.y; }
      }
      return { x: x, y: y };
    };

    G.makeHeroes = function (n, optH) {
      optH = optH || {};
      const base = optH.at || G.spawnWorld();
      const d0 = G.dir(base.x, base.y);
      let tx = d0.ok && !d0.arrived ? d0.x : 1, ty = d0.ok && !d0.arrived ? d0.y : 0;
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const nx = -ty, ny = tx;
      const stacked = !!optH.stacked;
      const heroes = [];
      for (let i = 0; i < n; i++) {
        const p = stacked ? { x: base.x, y: base.y } : G.packSpawn(i, base, { x: tx, y: ty }, { x: nx, y: ny });
        heroes.push({ x: p.x, y: p.y, arrived: false, blocked: false, i: i });
      }
      return heroes;
    };

    G.follow = function (heroes, dt, optH) {
      optH = optH || {};
      const speed = optH.speed != null ? optH.speed : 6 * cell;
      const sep = optH.separate != null ? optH.separate : G.separateDefault;
      const positions = heroes.map(function (h) { return { x: h.x, y: h.y }; });
      let crossings = 0;
      for (let i = 0; i < heroes.length; i++) {
        const h = heroes[i];
        if (h.arrived || G.arrived(h.x, h.y)) { h.arrived = true; continue; }
        const d = G.steerDir(h.x, h.y, sep ? positions : null, sep, i);
        if (d.arrived) { h.arrived = true; continue; }
        if (!d.ok) { h.blocked = true; continue; }
        const step = speed * dt;
        let nx = h.x + d.x * step, ny = h.y + d.y * step;
        if (!walkableWorld(G, nx, ny)) {
          // try flow-only, then shrink
          const f = G.dir(h.x, h.y);
          nx = h.x + f.x * step; ny = h.y + f.y * step;
          if (!walkableWorld(G, nx, ny)) {
            nx = h.x + d.x * step * 0.25; ny = h.y + d.y * step * 0.25;
            if (!walkableWorld(G, nx, ny)) { nx = h.x; ny = h.y; }
          }
        }
        h.x = nx; h.y = ny;
        if (!walkableWorld(G, h.x, h.y)) crossings++;
        if (G.arrived(h.x, h.y)) h.arrived = true;
      }
      return crossings;
    };

    G.snapshot = function () {
      return {
        costs: Array.prototype.slice.call(costs),
        bin: Array.prototype.slice.call(bin),
        w: w, h: h
      };
    };
    G.restore = function (snap) {
      if (!snap || snap.w !== w || snap.h !== h || !snap.costs || !snap.bin) return G;
      for (let i = 0; i < costs.length && i < snap.costs.length; i++) costs[i] = snap.costs[i];
      for (let i = 0; i < bin.length && i < snap.bin.length; i++) bin[i] = snap.bin[i];
      G.rebuild();
      return G;
    };

    G.timeCap = function (speed) {
      speed = speed != null ? speed : 6 * cell;
      if (!G.field || !G.field.goal) return 4;
      const s = G.spawnWorld();
      const c = worldToCell(G, s.x, s.y);
      const k = c.y * w + c.x;
      const dist = (G.field.cost[k] < INF) ? G.field.cost[k] * cell : (w + h) * cell;
      const cap = 4 * (dist / speed) + 2;
      return cap < 4 ? 4 : cap;
    };

    G.rebuild();
    return G;
  }

  function load(file, opt) {
    const fs = require("fs");
    const path = require("path");
    const root = (opt && opt.root) || path.resolve(__dirname, "..");
    const text = fs.readFileSync(path.isAbsolute(file) ? file : path.join(root, file), "utf8");
    return create(text, Object.assign({ root: root }, opt || {}));
  }

  const api = { parse: parse, create: create, load: load, PF: PF, Heap: Heap };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) {
    const host = root.ST || (root.ST = {});
    host.PATH = api;
    root.PATH = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
