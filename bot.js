'use strict';
// Simple computer players: dodge blasts, break boxes, grab power-ups, hunt.

const { EMPTY, DIRS, CFG } = require('./game');
const DIR_KEYS = Object.keys(DIRS);

function blastCells(game, b, bombs) {
  const W = game.W;
  const cells = [b.y * W + b.x];
  for (const k of DIR_KEYS) {
    const [dx, dy] = DIRS[k];
    for (let n = 1; n <= b.range; n++) {
      const x = b.x + dx * n, y = b.y + dy * n, i = y * W + x;
      if (game.grid[i] !== EMPTY) break;
      cells.push(i);
      if (bombs.some(o => o !== b && o.x === x && o.y === y)) break;
    }
  }
  return cells;
}

// Seconds until each cell burns (Infinity = safe, 0 = burning now).
function dangerMap(game, extra) {
  const { W, H } = game;
  const d = new Float32Array(W * H).fill(Infinity);
  for (let i = 0; i < d.length; i++) if (game.flame[i] > 0) d[i] = 0;
  // A ring of the big map that is about to close counts as danger, so bots walk out of it.
  const zone = game.zoneDanger();
  for (const i of zone) d[i] = Math.min(d[i], game.zoneQueue ? 0.3 : Math.max(0.3, game.zoneWarn));
  const bombs = game.bombs.map(b => ({ x: b.fly ? b.fly.tx : b.x, y: b.fly ? b.fly.ty : b.y, range: b.range, eff: b.timer }));
  if (extra) bombs.push({ ...extra, eff: extra.timer });
  const cells = bombs.map(b => blastCells(game, b, bombs));
  for (let pass = 0; pass < 3; pass++) {
    bombs.forEach((a, ai) => {
      for (const o of bombs) {
        if (o !== a && cells[ai].includes(o.y * W + o.x)) o.eff = Math.min(o.eff, a.eff);
      }
    });
  }
  bombs.forEach((b, bi) => { for (const i of cells[bi]) d[i] = Math.min(d[i], b.eff); });
  return d;
}

// Breadth-first search. Returns the first direction to take toward the nearest
// goal cell, { dir: null } if already on one, or null if none is reachable.
function bfs(W, H, sx, sy, isGoal, canEnter, maxDepth, skipStart) {
  const start = sy * W + sx;
  if (!skipStart && isGoal(sx, sy, start)) return { dir: null, dist: 0 };
  const seen = new Uint8Array(W * H);
  seen[start] = 1;
  let frontier = [[sx, sy, null]];
  for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
    const next = [];
    for (const [x, y, first] of frontier) {
      for (const k of DIR_KEYS) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1], ni = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ni]) continue;
        seen[ni] = 1;
        if (!canEnter(nx, ny, ni)) continue;
        const f = first || k;
        if (isGoal(nx, ny, ni)) return { dir: f, dist: depth };
        next.push([nx, ny, f]);
      }
    }
    frontier = next;
  }
  return null;
}

function think(game, p, st, dt) {
  const { W, H } = game;
  st.cool = (st.cool || 0) - dt;
  const cx = Math.round(p.x), cy = Math.round(p.y), here = cy * W + cx;
  const danger = dangerMap(game, null);
  const open = (x, y) => game.grid[y * W + x] === EMPTY && !game.bombAt(x, y);
  const softNear = (x, y) => DIR_KEYS.some(k => game.grid[(y + DIRS[k][1]) * W + x + DIRS[k][0]] === 2);
  const enemies = game.players.filter(q => q.alive && q.id !== p.id);

  if (danger[here] !== Infinity) {
    const esc = bfs(W, H, cx, cy, (x, y, i) => danger[i] === Infinity, (x, y, i) => open(x, y) && danger[i] > 0.25, 30);
    return { dir: esc ? esc.dir : null, bomb: false };
  }

  const safe = (x, y, i) => open(x, y) && danger[i] === Infinity;
  // Standing clear of its own remote bomb: set it off.
  const detonate = p.remote && game.bombs.some(b => b.owner === p.id && b.remote);
  let active = 0;
  for (const b of game.bombs) if (b.owner === p.id) active++;

  if (active < p.bombsMax && st.cool <= 0) {
    const mine = { x: cx, y: cy, range: p.range, timer: CFG.fuse };
    const hit = blastCells(game, mine, []);
    const enemyInLine = enemies.some(q => hit.includes(Math.round(q.y) * W + Math.round(q.x)));
    if ((softNear(cx, cy) || enemyInLine) && game.rng() < 0.2) {
      const after = dangerMap(game, mine);
      const esc = bfs(W, H, cx, cy, (x, y, i) => after[i] === Infinity, safe, 6, true);
      if (esc) { st.cool = 0.4; return { dir: esc.dir, bomb: true, detonate }; }
      st.avoid = here;
    }
  }

  const goal = bfs(W, H, cx, cy, (x, y, i) => {
    if (i === st.avoid) return false;
    if (game.items.has(i)) return true;
    if (softNear(x, y)) return true;
    return enemies.some(q => Math.abs(Math.round(q.x) - x) + Math.abs(Math.round(q.y) - y) <= 2);
  }, safe, 40);
  if (goal) return { dir: goal.dir, bomb: false, detonate };

  // Nothing to do: wander.
  if (st.cool <= 0) {
    st.cool = 0.5;
    const opts = DIR_KEYS.filter(k => safe(cx + DIRS[k][0], cy + DIRS[k][1], (cy + DIRS[k][1]) * W + cx + DIRS[k][0]));
    st.wander = opts.length ? opts[Math.floor(game.rng() * opts.length)] : null;
  }
  // Re-check every tick: a lane that was clear when chosen may be burning now.
  const w = st.wander && DIRS[st.wander];
  if (w && !safe(cx + w[0], cy + w[1], (cy + w[1]) * W + cx + w[0])) st.wander = null;
  return { dir: st.wander || null, bomb: false, detonate };
}

module.exports = { think };
