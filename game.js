'use strict';
// Authoritative game simulation. Pure logic: no networking, no rendering.

// Board sizes. 'big' is the 16-player floor: larger, with a safe zone that shrinks as players are knocked out.
const SIZES = {
  normal: { W: 17, H: 13, players: 8, zoneRings: 0, closingAt: 120,
    spawns: [[1, 1], [15, 11], [15, 1], [1, 11], [8, 1], [8, 11], [1, 6], [15, 6]] },
  big: { W: 25, H: 19, players: 16, zoneRings: 4, closingAt: 200,
    spawns: [[1, 1], [23, 17], [23, 1], [1, 17], [7, 7], [17, 11], [17, 7], [7, 11], [7, 1], [17, 17], [17, 1], [7, 17], [1, 7], [23, 11], [23, 7], [1, 11]] },
};
const EMPTY = 0, HARD = 1, SOFT = 2;
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const MAX_PLAYERS = SIZES.normal.players;

const CFG = {
  fuse: 2.6,            // seconds before a bomb goes off
  remoteFuse: 10,       // remote bombs go off on their own after this long
  flame: 0.5,           // seconds a blast stays dangerous
  baseSpeed: 4,         // tiles per second
  speedStep: 0.5,
  minSpeed: 3,
  maxSpeed: 7,
  maxBombs: 8,
  maxRange: 8,
  softDensity: 0.78,    // share of open cells that start as boxes
  itemChance: 0.42,     // share of boxes hiding a pickup
  zoneWarn: 6,          // seconds of warning before a ring of the big map closes
  zoneStep: 0.035,      // seconds between each block of a closing ring
  zoneEvery: 45,        // a ring closes at least this often, even if nobody is knocked out
  closingStep: 0.3,     // seconds between each closing block
  countdown: 3,
  kickSpeed: 8,         // tiles per second for a kicked bomb
  beltSpeed: 1.6,       // tiles per second a conveyor carries players and bombs
  curseTime: 12,
  shieldGrace: 1.5,     // seconds of safety after a shield pops
  scatterMax: 6,        // pickups a knocked-out player drops back onto the floor
};

// Pickups. Weight = how often each turns up inside a box.
//  b extra bomb   r longer blast   s speed up     F full blast    k kick bombs
//  p piercing     d remote bombs   h shield       x curse         g slow down
//  u punch glove (knock the bomb in front of you three tiles away, over anything)
const ITEM_WEIGHTS = { b: 5, r: 5, s: 4, k: 2, u: 2, p: 1, d: 1, h: 1, F: 1, x: 2, g: 1 };
const CURSES = ['slow', 'fast', 'auto', 'nobomb', 'weak', 'reverse'];

const MAPS = {
  office: { name: 'Open Office', blurb: 'The classic floor plan.' },
  mailroom: { name: 'Mail Room', blurb: 'A conveyor loop carries people and bombs around the room.', belts: true },
  servers: { name: 'Server Room', blurb: 'Step on a glowing pad to warp across the room.', pads: true },
  archive: { name: 'Archive Room', blurb: 'Tall shelving hides anyone and anything underneath it.', tunnels: true },
  power: {
    name: 'Power Lunch', blurb: 'Everyone starts fully loaded, with few boxes. Short round.',
    density: 0.3, closingAt: 60, loadout: { bombsMax: 4, range: 5, speed: 5, kick: true },
  },
};

function spiral(W, H) {
  const out = [];
  let x0 = 1, y0 = 1, x1 = W - 2, y1 = H - 2;
  while (x0 <= x1 && y0 <= y1) {
    for (let x = x0; x <= x1; x++) out.push(y0 * W + x);
    for (let y = y0 + 1; y <= y1; y++) out.push(y * W + x1);
    if (y1 > y0) for (let x = x1 - 1; x >= x0; x--) out.push(y1 * W + x);
    if (x1 > x0) for (let y = y1 - 1; y > y0; y--) out.push(y * W + x0);
    x0++; y0++; x1--; y1--;
  }
  return out;
}

function beltLoop(W, H) {
  const m = new Map(), R = W - 4, B = H - 4;
  for (let x = 3; x < R; x++) m.set(3 * W + x, 'right');
  for (let y = 3; y < B; y++) m.set(y * W + R, 'down');
  for (let x = R; x > 3; x--) m.set(B * W + x, 'left');
  for (let y = B; y > 3; y--) m.set(y * W + 3, 'up');
  return m;
}

function shelfCells(W, H) {
  const s = new Set();
  for (let x = 5; x <= W - 6; x++) { s.add(3 * W + x); s.add((H - 4) * W + x); }
  for (let y = 5; y <= H - 6; y++) { s.add(y * W + 5); s.add(y * W + W - 6); }
  return s;
}

// The outer wall, clockwise from the top-left corner. Knocked-out players ride it.
function perimeter(W, H) {
  const out = [];
  for (let x = 0; x < W; x++) out.push([x, 0]);
  for (let y = 1; y < H; y++) out.push([W - 1, y]);
  for (let x = W - 2; x >= 0; x--) out.push([x, H - 1]);
  for (let y = H - 2; y >= 1; y--) out.push([0, y]);
  return out;
}
// Interior cells exactly `ring` steps in from the outer wall, in clockwise order.
function ringCells(W, H, ring) {
  const out = [], x0 = 1 + ring, y0 = 1 + ring, x1 = W - 2 - ring, y1 = H - 2 - ring;
  if (x0 > x1 || y0 > y1) return out;
  for (let x = x0; x <= x1; x++) out.push(y0 * W + x);
  for (let y = y0 + 1; y <= y1; y++) out.push(y * W + x1);
  if (y1 > y0) for (let x = x1 - 1; x >= x0; x--) out.push(y1 * W + x);
  if (x1 > x0) for (let y = y1 - 1; y > y0; y--) out.push(y * W + x0);
  return out;
}
// For a wall cell: which way is clockwise, and which way points into the room.
function wallSide(x, y, W, H) {
  if (y === 0 && x < W - 1) return { along: 'right', inward: x > 0 ? [0, 1] : null };
  if (x === W - 1 && y < H - 1) return { along: 'down', inward: y > 0 ? [-1, 0] : null };
  if (y === H - 1 && x > 0) return { along: 'left', inward: x < W - 1 ? [0, -1] : null };
  return { along: 'up', inward: y < H - 1 ? [1, 0] : null };
}
const wrapIn = (v, size) => (v < 1 ? v + size - 2 : v > size - 2 ? v - (size - 2) : v);

class Game {
  constructor(ids, opts = {}) {
    const rng = this.rng = opts.rng || Math.random;
    this.mapId = MAPS[opts.map] ? opts.map : 'office';
    const map = this.map = MAPS[this.mapId];
    const size = this.size = SIZES[opts.size] ? opts.size : 'normal';
    const S = SIZES[size], W = this.W = S.W, H = this.H = S.H;
    this.perim = perimeter(W, H);
    this.closingAt = map.closingAt ? Math.round(map.closingAt * S.closingAt / SIZES.normal.closingAt) : S.closingAt;
    // Shrinking safe zone (big map only): rings closed so far, and the one being warned about or closing now.
    this.zoneRings = S.zoneRings; this.zoneClosed = 0; this.zoneWarn = 0; this.zoneQueue = null; this.zoneTimer = 0;
    this.grid = new Uint8Array(W * H);
    this.flame = new Float32Array(W * H);
    this.hidden = new Map();  // cell -> pickup inside a box
    this.reveal = new Map();  // cell -> pickup appearing once the blast clears
    this.items = new Map();   // cell -> pickup on the floor
    this.belts = map.belts ? beltLoop(W, H) : new Map();   // cell -> direction
    this.pads = new Map();                              // cell -> destination cell
    for (const [ax, ay, bx, by] of map.pads ? [[5, 3, W - 6, H - 4], [W - 6, 3, 5, H - 4]] : []) {
      this.pads.set(ay * W + ax, by * W + bx);
      this.pads.set(by * W + bx, ay * W + ax);
    }
    this.tunnels = map.tunnels ? shelfCells(W, H) : new Set();
    this.bombs = [];
    this.events = [];         // one-tick notes for the client: knock-outs, warps, pickups
    this.time = -CFG.countdown;
    this.over = false;
    this.winner = null;
    this.endTimer = null;
    this.closeOrder = spiral(W, H);
    this.closeIndex = 0;
    this.closeTimer = 0;

    const spawns = S.spawns.slice(0, Math.max(ids.length, 2));
    const order = spawns.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    this.players = ids.slice(0, S.players).map((id, i) => {
      const [x, y] = spawns[order[i]];
      return {
        id, x, y, alive: true, dir: null, face: 'down', moving: false,
        bombsMax: 1, range: 2, speed: CFG.baseSpeed, wantBomb: false, wantDetonate: false,
        kick: false, pierce: false, remote: false, glove: false, shield: false, invuln: 0, ghost: null,
        curse: null, curseT: 0, warpCd: 0, collected: [],
        ...(map.loadout || {}),
      };
    });
    this.byId = new Map(this.players.map(p => [p.id, p]));

    const bag = [];
    for (const k in ITEM_WEIGHTS) for (let n = 0; n < ITEM_WEIGHTS[k]; n++) bag.push(k);
    const density = map.density || CFG.softDensity;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || (x % 2 === 0 && y % 2 === 0)) {
          this.grid[i] = HARD;
          continue;
        }
        if (this.belts.has(i) || this.pads.has(i) || this.tunnels.has(i)) continue;
        const nearSpawn = this.players.some(p => Math.abs(p.x - x) + Math.abs(p.y - y) <= 2);
        if (nearSpawn || rng() >= density) continue;
        this.grid[i] = SOFT;
        if (rng() < CFG.itemChance) this.hidden.set(i, bag[Math.floor(rng() * bag.length)]);
      }
    }
  }

  bombAt(x, y) {
    for (const b of this.bombs) if (!b.fly && b.x === x && b.y === y) return b;
    return null;
  }
  playerIn(x, y) {
    for (const p of this.players) if (p.alive && Math.round(p.x) === x && Math.round(p.y) === y) return p;
    return null;
  }
  speedOf(p) { return p.curse === 'slow' ? 2 : p.curse === 'fast' ? 9 : p.speed; }

  blocked(p, x, y) {
    const { W, H } = this;
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    if (this.grid[y * W + x] !== EMPTY) return true;
    const b = this.bombAt(x, y);
    return !!b && !b.passers.has(p.id);
  }

  // Movement keeps one axis locked to the grid at all times. Pressing into a
  // corner slides the player onto the nearest open lane.
  moveDir(p, dirKey, dist, canKick) {
    const d = DIRS[dirKey];
    const a = d[0] !== 0 ? 'x' : 'y';
    const o = a === 'x' ? 'y' : 'x';
    const s = d[0] !== 0 ? d[0] : d[1];
    const cell = (av, ov) => (a === 'x' ? this.blocked(p, av, ov) : this.blocked(p, ov, av));
    let moved = false;

    const near = Math.round(p[o]);
    const off = p[o] - near;
    if (off !== 0) {
      const ca = Math.round(p[a]);
      let target = null;
      if (!cell(ca + s, near)) target = near;
      else {
        const other = off > 0 ? near + 1 : near - 1;
        if (!cell(ca + s, other) && !cell(ca, other)) target = other;
      }
      if (target === null) return false;
      const need = Math.abs(target - p[o]);
      const m = Math.min(dist, need);
      p[o] += Math.sign(target - p[o]) * m;
      if (need - m < 1e-9) p[o] = target;
      dist -= m;
      moved = true;
      if (p[o] !== target || dist <= 0) return moved;
    }

    const cur = Math.round(p[a]);
    let n = p[a] + s * dist;
    if (cell(cur + s, p[o])) {
      if (s > 0) n = Math.min(n, Math.max(cur, p[a]));
      else n = Math.max(n, Math.min(cur, p[a]));
      // Walking into a bomb with the kick pickup sends it sliding.
      if (canKick && p.kick && Math.abs(p[a] - cur) < 0.2) {
        const bx = a === 'x' ? cur + s : p[o], by = a === 'x' ? p[o] : cur + s;
        const b = this.bombAt(bx, by);
        if (b && !b.slide) { b.slide = { dx: d[0], dy: d[1], speed: CFG.kickSpeed, belt: false }; b.prog = 0; }
      }
    }
    if (n !== p[a]) moved = true;
    p[a] = n;
    return moved;
  }

  placeBomb(p) {
    const { W, H } = this;
    const x = Math.round(p.x), y = Math.round(p.y);
    if (this.bombAt(x, y)) return false;
    if (this.grid[y * W + x] !== EMPTY) return false;
    let active = 0;
    for (const b of this.bombs) if (b.owner === p.id) active++;
    if (active >= p.bombsMax) return false;
    const passers = new Set();
    for (const q of this.players) {
      if (q.alive && Math.abs(q.x - x) < 1 && Math.abs(q.y - y) < 1) passers.add(q.id);
    }
    this.bombs.push({
      x, y, owner: p.id, passers, slide: null, prog: 0, fly: null,
      timer: p.remote ? CFG.remoteFuse : CFG.fuse,
      range: p.curse === 'weak' ? 1 : p.range, pierce: p.pierce, remote: p.remote,
    });
    return true;
  }

  explode(b) {
    const { W, H } = this;
    this.bombs.splice(this.bombs.indexOf(b), 1);
    this.flame[b.y * W + b.x] = CFG.flame;
    for (const key in DIRS) {
      const [dx, dy] = DIRS[key];
      for (let k = 1; k <= b.range; k++) {
        const x = b.x + dx * k, y = b.y + dy * k, i = y * W + x;
        if (this.grid[i] === HARD) break;
        if (this.grid[i] === SOFT) {
          this.grid[i] = EMPTY;
          this.flame[i] = CFG.flame;
          const h = this.hidden.get(i);
          if (h) { this.hidden.delete(i); this.reveal.set(i, h); }
          if (b.pierce) continue;   // piercing blasts keep going through boxes
          break;
        }
        const other = this.bombAt(x, y);
        if (other) { other.timer = 0; break; }
        this.items.delete(i);
        this.flame[i] = CFG.flame;
      }
    }
  }

  freeCell(x, y) {
    const { W, H } = this;
    const i = y * W + x;
    return this.grid[i] === EMPTY && !this.bombAt(x, y) && !this.items.has(i) && !this.pads.has(i);
  }

  // Send a bomb through the air: n tiles along (dx, dy), over anything, wrapping
  // round the room, and on to the next open tile if the landing spot is taken.
  launch(b, dx, dy, n) {
    const { W, H } = this;
    let tx = b.x, ty = b.y;
    for (let k = 0; k < n; k++) { tx = wrapIn(tx + dx, W); ty = wrapIn(ty + dy, H); }
    for (let tries = 0; tries < 40 && (this.grid[ty * W + tx] !== EMPTY || this.bombAt(tx, ty)); tries++) {
      tx = wrapIn(tx + dx, W); ty = wrapIn(ty + dy, H);
    }
    b.slide = null; b.prog = 0; b.passers = new Set();
    b.fly = { fx: b.x, fy: b.y, tx, ty, dx, dy, t: 0, dur: 0.45 };
  }

  moveBombs(dt) {
    const { W, H } = this;
    for (const b of this.bombs) {
      if (b.fly) {
        b.fly.t += dt;
        if (b.fly.t < b.fly.dur) continue;
        const { tx, ty, dx, dy } = b.fly;
        b.fly = null; b.x = tx; b.y = ty;
        if (this.grid[ty * W + tx] !== EMPTY || this.bombs.some(o => o !== b && !o.fly && o.x === tx && o.y === ty)) { this.launch(b, dx, dy, 1); continue; }
        for (const q of this.players) if (q.alive && Math.abs(q.x - tx) < 1 && Math.abs(q.y - ty) < 1) b.passers.add(q.id);
        continue;
      }
      const here = b.y * W + b.x;
      if (!b.slide && this.belts.has(here)) {
        const [dx, dy] = DIRS[this.belts.get(here)];
        b.slide = { dx, dy, speed: CFG.beltSpeed, belt: true };
      }
      if (!b.slide) continue;
      const nx = b.x + b.slide.dx, ny = b.y + b.slide.dy;
      if (!this.freeCell(nx, ny) || this.playerIn(nx, ny)) { b.slide = null; b.prog = 0; continue; }
      b.prog += b.slide.speed * dt;
      if (b.prog >= 1) {
        b.x = nx; b.y = ny; b.prog -= 1;
        b.passers = new Set();
        for (const q of this.players) if (q.alive && Math.abs(q.x - nx) < 1 && Math.abs(q.y - ny) < 1) b.passers.add(q.id);
        if (b.slide.belt) { b.slide = null; b.prog = 0; }
      }
    }
  }

  pickUp(p, item) {
    this.events.push(['pick', p.id, item]);
    if (item === 'x') { p.curse = CURSES[Math.floor(this.rng() * CURSES.length)]; p.curseT = CFG.curseTime; return; }
    if (item === 'g') { p.speed = Math.max(CFG.minSpeed, p.speed - CFG.speedStep); return; }
    p.collected.push(item);
    if (item === 'b') p.bombsMax = Math.min(CFG.maxBombs, p.bombsMax + 1);
    else if (item === 'r') p.range = Math.min(CFG.maxRange, p.range + 1);
    else if (item === 's') p.speed = Math.min(CFG.maxSpeed, p.speed + CFG.speedStep);
    else if (item === 'F') p.range = CFG.maxRange;
    else if (item === 'k') p.kick = true;
    else if (item === 'p') p.pierce = true;
    else if (item === 'd') p.remote = true;
    else if (item === 'h') p.shield = true;
    else if (item === 'u') p.glove = true;
  }

  knockOut(p) {
    const { W, H } = this;
    p.alive = false; p.dir = null; p.moving = false; p.curse = null;
    this.events.push(['ko', p.id, Math.round(p.x), Math.round(p.y)]);
    // Their pickups scatter back onto open floor for everyone else.
    const drops = p.collected.slice().sort(() => this.rng() - 0.5).slice(0, CFG.scatterMax);
    const open = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (this.freeCell(x, y) && this.flame[y * W + x] <= 0 && !this.playerIn(x, y)) open.push(y * W + x);
    }
    for (const item of drops) {
      if (!open.length) break;
      this.items.set(open.splice(Math.floor(this.rng() * open.length), 1)[0], item);
    }
    p.collected = [];
    // Until the walls start closing, they ride the outer wall and lob bombs back in.
    if (this.time < this.closingAt) {
      let best = 0, bd = Infinity;
      this.perim.forEach(([x, y], n) => { const d = Math.abs(x - p.x) + Math.abs(y - p.y); if (d < bd) { bd = d; best = n; } });
      p.ghost = { pos: best, cd: 2.5 };
    }
  }

  stepGhost(p, dt) {
    const { W, H } = this;
    const g = p.ghost;
    if (this.time >= this.closingAt) { p.ghost = null; return; }
    const N = this.perim.length;
    const [gx, gy] = this.perim[((Math.round(g.pos) % N) + N) % N];
    const side = wallSide(gx, gy, W, H);
    if (p.dir === side.along) g.pos += 7 * dt;
    else if (p.dir === OPPOSITE[side.along]) g.pos -= 7 * dt;
    g.pos = ((g.pos % N) + N) % N;
    g.cd -= dt;
    if (p.wantBomb) {
      p.wantBomb = false;
      if (g.cd <= 0 && side.inward && !this.bombs.some(b => b.owner === p.id)) {
        const b = { x: gx, y: gy, owner: p.id, passers: new Set(), slide: null, prog: 0, fly: null, timer: CFG.fuse, range: 2, pierce: false, remote: false };
        this.bombs.push(b);
        this.launch(b, side.inward[0], side.inward[1], 3);
        g.cd = 3;
      }
    }
  }

  step(dt) {
    const { W, H } = this;
    this.events = [];
    this.time += dt;
    if (this.time < 0 || this.over) return;

    for (const p of this.players) {
      if (!p.alive) { if (p.ghost) this.stepGhost(p, dt); continue; }
      if (p.invuln > 0) p.invuln -= dt;
      if (p.warpCd > 0) p.warpCd -= dt;
      if (p.curse && (p.curseT -= dt) <= 0) p.curse = null;
      if (p.curse === 'auto') p.wantBomb = true;
      if (p.curse === 'nobomb') p.wantBomb = false;

      if (p.wantDetonate) {
        p.wantDetonate = false;
        const mine = this.bombs.find(b => b.owner === p.id && b.remote && !b.fly);
        if (mine) mine.timer = 0;
        else if (p.glove) {     // same button punches the bomb you are facing
          const [dx, dy] = DIRS[p.face];
          const front = this.bombAt(Math.round(p.x) + dx, Math.round(p.y) + dy);
          if (front) { this.launch(front, dx, dy, 3); this.events.push(['punch', p.id]); }
        }
      }
      // Drop the bomb on the cell the player is standing on before moving off it.
      if (p.wantBomb) { p.wantBomb = false; this.placeBomb(p); }

      p.moving = false;
      const dir = p.dir && p.curse === 'reverse' ? OPPOSITE[p.dir] : p.dir;
      if (dir) { p.face = dir; p.moving = this.moveDir(p, dir, this.speedOf(p) * dt, true); }
      const belt = this.belts.get(Math.round(p.y) * W + Math.round(p.x));
      if (belt) this.moveDir(p, belt, CFG.beltSpeed * dt, false);

      const i = Math.round(p.y) * W + Math.round(p.x);
      const dest = this.pads.get(i);
      if (dest === undefined) p.onPad = false;
      else if (!p.onPad && p.warpCd <= 0 && Math.abs(p.x - Math.round(p.x)) + Math.abs(p.y - Math.round(p.y)) < 0.35) {
        const tx = dest % W, ty = Math.floor(dest / W);
        if (!this.bombAt(tx, ty)) {
          this.events.push(['warp', p.id, i, dest]);
          p.x = tx; p.y = ty; p.onPad = true; p.warpCd = 0.6;
        }
      }
      const at = Math.round(p.y) * W + Math.round(p.x);
      const item = this.items.get(at);
      if (item) { this.items.delete(at); this.pickUp(p, item); }
    }

    // Curses spread to anyone the carrier touches.
    for (const p of this.players) {
      if (!p.alive || !p.curse) continue;
      for (const q of this.players) {
        if (q === p || !q.alive || q.curse) continue;
        if (Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 0.7) { q.curse = p.curse; q.curseT = p.curseT; this.events.push(['pick', q.id, 'x']); }
      }
    }

    this.moveBombs(dt);
    for (const b of this.bombs) {
      for (const id of b.passers) {
        const p = this.byId.get(id);
        if (!p || !p.alive || Math.abs(p.x - b.x) >= 1 || Math.abs(p.y - b.y) >= 1) b.passers.delete(id);
      }
      if (!b.fly) b.timer -= dt;
    }

    for (let i = 0; i < this.flame.length; i++) {
      if (this.flame[i] <= 0) continue;
      this.flame[i] -= dt;
      if (this.flame[i] <= 0) {
        this.flame[i] = 0;
        const r = this.reveal.get(i);
        if (r) { this.reveal.delete(i); this.items.set(i, r); }
      }
    }

    for (;;) {
      const b = this.bombs.find(b => b.timer <= 0 && !b.fly);
      if (!b) break;
      this.explode(b);
    }

    this.stepZone(dt);
    if (this.time >= this.closingAt) {
      this.closeTimer -= dt;
      while (this.closeTimer <= 0 && this.closeIndex < this.closeOrder.length) {
        const i = this.closeOrder[this.closeIndex++];
        if (this.grid[i] === HARD) continue;
        this.closeCell(i);
        this.closeTimer += CFG.closingStep;
      }
    }

    let alive = 0;
    for (const p of this.players) {
      if (!p.alive) continue;
      const i = Math.round(p.y) * W + Math.round(p.x);
      if (this.grid[i] === HARD) this.knockOut(p);
      else if (this.flame[i] > 0 && p.invuln <= 0) {
        if (p.shield) { p.shield = false; p.invuln = CFG.shieldGrace; this.events.push(['shield', p.id]); }
        else this.knockOut(p);
      }
      if (p.alive) alive++;
    }

    const total = this.players.length;
    const done = total > 1 ? alive <= 1 : alive === 0;
    if (done && this.endTimer === null) this.endTimer = 1;
    if (this.endTimer !== null) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.over = true;
        const left = this.players.filter(p => p.alive);
        this.winner = total > 1 && left.length === 1 ? left[0].id : null;
      }
    }
  }

  // Turn one floor cell into wall, clearing whatever was on it.
  closeCell(i) {
    const W = this.W;
    this.grid[i] = HARD;
    this.flame[i] = 0;
    this.hidden.delete(i); this.reveal.delete(i); this.items.delete(i);
    this.belts.delete(i); this.tunnels.delete(i);
    const other = this.pads.get(i);                 // a warp pad goes dark at both ends
    if (other !== undefined) { this.pads.delete(i); this.pads.delete(other); }
    this.bombs = this.bombs.filter(b => b.fly || b.y * W + b.x !== i);
  }

  // Big map: the safe zone shrinks one ring at a time. How far it should have shrunk depends
  // on how many players are out (down to the last ring when two are left), with a slow
  // timer as a backstop. Each ring gets a warning first, then closes block by block.
  zoneTarget() {
    if (!this.zoneRings) return 0;
    const n0 = this.players.length, alive = this.players.filter(p => p.alive).length;
    const byKo = n0 > 2 ? Math.floor((n0 - alive) * this.zoneRings / (n0 - 2)) : 0;
    return Math.min(this.zoneRings, Math.max(byKo, Math.floor(this.time / CFG.zoneEvery)));
  }
  stepZone(dt) {
    if (!this.zoneRings || this.time >= this.closingAt) { this.zoneWarn = 0; this.zoneQueue = null; return; }
    if (this.zoneQueue) {
      this.zoneTimer -= dt;
      while (this.zoneTimer <= 0 && this.zoneQueue.length) {
        const i = this.zoneQueue.shift();
        if (this.grid[i] !== HARD) this.closeCell(i);
        this.zoneTimer += CFG.zoneStep;
      }
      if (!this.zoneQueue.length) { this.zoneQueue = null; this.zoneClosed++; }
    } else if (this.zoneWarn > 0) {
      this.zoneWarn -= dt;
      if (this.zoneWarn <= 0) { this.zoneWarn = 0; this.zoneQueue = ringCells(this.W, this.H, this.zoneClosed); this.zoneTimer = 0; }
    } else if (this.zoneTarget() > this.zoneClosed) {
      this.zoneWarn = CFG.zoneWarn;
      this.events.push(['zone', this.zoneClosed]);
    }
  }
  // Cells that are about to close (for bots, and mirrored on the client from the ring number).
  zoneDanger() {
    return this.zoneWarn > 0 || this.zoneQueue ? ringCells(this.W, this.H, this.zoneClosed) : [];
  }

  // Sent once when the round starts: the parts of the map that never move.
  layout() {
    return { w: this.W, h: this.H, size: this.size, map: this.mapId, name: this.map.name, closingAt: this.closingAt, belts: Array.from(this.belts), pads: Array.from(this.pads), tunnels: Array.from(this.tunnels) };
  }

  snapshot() {
    const { W, H } = this;
    const f = [];
    for (let i = 0; i < this.flame.length; i++) if (this.flame[i] > 0) f.push(i);
    const r3 = v => Math.round(v * 1000) / 1000;
    const snap = {
      t: 's',
      time: r3(this.time),
      g: Array.from(this.grid).join(''),
      p: this.players.map(p => [
        p.id, r3(p.x), r3(p.y), p.alive ? 1 : 0, p.face, p.moving ? 1 : 0,
        p.curse || '', (p.shield ? 'h' : '') + (p.invuln > 0 ? 'i' : '') + (p.kick ? 'k' : '') + (p.pierce ? 'p' : '') + (p.remote ? 'd' : '') + (p.glove ? 'u' : ''),
        p.bombsMax, p.range, p.ghost ? this.perim[Math.round(p.ghost.pos) % this.perim.length] : 0,
      ]),
      b: this.bombs.map(b => {
        if (b.fly) {   // in the air: straight-line position plus how high it is (0..1)
          const k = Math.min(1, b.fly.t / b.fly.dur);
          return [r3(b.fly.fx + (b.fly.tx - b.fly.fx) * k), r3(b.fly.fy + (b.fly.ty - b.fly.fy) * k), r3(b.timer), (b.pierce ? 1 : 0) + (b.remote ? 2 : 0), r3(Math.sin(Math.PI * k))];
        }
        return [
          r3(b.x + (b.slide ? b.slide.dx * b.prog : 0)), r3(b.y + (b.slide ? b.slide.dy * b.prog : 0)),
          r3(b.timer), (b.pierce ? 1 : 0) + (b.remote ? 2 : 0), 0,
        ];
      }),
      f,
      i: Array.from(this.items),
    };
    if (this.zoneWarn > 0 || this.zoneQueue) snap.z = [this.zoneClosed, r3(Math.max(0, this.zoneWarn))];
    if (this.events.length) snap.e = this.events;
    return snap;
  }
}

module.exports = { Game, SIZES, EMPTY, HARD, SOFT, DIRS, CFG, MAPS, MAX_PLAYERS };
