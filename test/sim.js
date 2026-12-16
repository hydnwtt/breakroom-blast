'use strict';
// Headless check: run full bot-only matches and make sure each one finishes.
const { Game, MAPS } = require('../game');
const MAP_IDS = Object.keys(MAPS);
const bot = require('../bot');

let failures = 0;
for (let match = 0; match < 140; match++) {
  const big = match >= 100;                      // last 40 matches: the 16-player floor
  const n = big ? 2 + ((match * 5) % 15) : 2 + (match % 7);
  const ids = Array.from({ length: n }, (_, i) => 'b' + i);
  const mapId = MAP_IDS[match % MAP_IDS.length];
  const game = new Game(ids, { map: mapId, size: big ? 'big' : 'normal' });
  const W = game.W;
  const st = new Map(ids.map(id => [id, {}]));
  let ticks = 0, bombs = 0;
  while (!game.over && ticks < 30 * 600) {
    for (const p of game.players) {
      if (!p.alive && p.ghost) { if (Math.random() < 0.05) p.dir = ['up', 'down', 'left', 'right'][Math.floor(Math.random() * 4)]; if (Math.random() < 0.03) p.wantBomb = true; }
      if (p.alive && p.glove && Math.random() < 0.05) p.wantDetonate = true;
      if (!p.alive || game.time < 0) continue;
      const a = bot.think(game, p, st.get(p.id), 1 / 30);
      p.dir = a.dir;
      if (a.bomb) { p.wantBomb = true; bombs++; }
      if (a.detonate) p.wantDetonate = true;
    }
    game.step(1 / 30);
    for (const p of game.players) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('bad position');
      if (p.x % 1 !== 0 && p.y % 1 !== 0) throw new Error('player off both grid axes');
      if (p.alive && game.grid[Math.round(p.y) * W + Math.round(p.x)] !== 0) throw new Error('alive player inside a block');
    }
    JSON.stringify(game.snapshot());
    ticks++;
  }
  const ok = game.over;
  if (!ok) failures++;
  console.log(`match ${match} [${mapId}${big ? ' big' : ''}]: ${n} players, ${ok ? 'finished' : 'DID NOT FINISH'} at ${game.time.toFixed(1)}s, winner=${game.winner}, bombs=${bombs}${big ? ', rings closed=' + game.zoneClosed : ''}`);
}
console.log(failures ? `${failures} FAILED` : 'all matches finished');
process.exit(failures ? 1 : 0);
