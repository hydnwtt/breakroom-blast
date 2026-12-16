'use strict';
// Static file server + WebSocket rooms. One Node process hosts everything.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Game, SIZES, DIRS, MAPS } = require('./game');
const maxFor = room => SIZES[room.size === 'big' ? 'big' : 'normal'].players;
const bot = require('./bot');

const portArg = process.argv.indexOf('--port');
const PORT = Number(portArg > -1 ? process.argv[portArg + 1] : process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TICK = 1 / 30;
const MAX_ROOM = 16;
const BOT_NAMES = ['Stapler', 'Printer', 'Toaster', 'Kettle', 'Shredder', 'Fax', 'Vacuum'];
const BOT_COLORS = ['#6f6e77', '#8e4ec6', '#12a594', '#e93d82', '#f5a524', '#3e63dd', '#30a46c'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };

const server = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { rel = '/'; }
  if (rel === '/') rel = '/index.html';
  if (rel === '/team.json') {
    // Every image dropped into public/team becomes a pickable character, named after its file.
    return fs.readdir(path.join(PUBLIC, 'team'), (err, files) => {
      const team = (err ? [] : files).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort().map(f => {
        const base = f.replace(/\.[^.]+$/, '');
        const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        const entry = {
          name: base.trim().split(/[\s_-]+/)[0].toLowerCase().replace(/^\w/, c => c.toUpperCase()).slice(0, 16),   // first name only
          src: '/team/' + encodeURIComponent(f),
        };
        // Generated pixel character, if one has been built for this person.
        if (fs.existsSync(path.join(PUBLIC, 'chars', slug, 'sheet.png'))) { entry.char = slug; entry.thumb = `/chars/${slug}/thumb.png`; }
        return entry;
      });
      // On the public host the photos are left out: list the generated characters instead.
      if (!team.length) {
        let dirs = [];
        try { dirs = fs.readdirSync(path.join(PUBLIC, 'chars')); } catch {}
        for (const slug of dirs.sort()) {
          if (slug === 'robot' || !/^[a-z0-9-]{1,40}$/.test(slug) || !fs.existsSync(path.join(PUBLIC, 'chars', slug, 'sheet.png'))) continue;
          const thumb = `/chars/${slug}/thumb.png`;
          team.push({ name: slug.split('-')[0].replace(/^\w/, c => c.toUpperCase()).slice(0, 16), src: thumb, char: slug, thumb });
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(team));
    });
  }
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 200 * 1024 });
const rooms = new Map();
let nextId = 1;

function cleanProfile(m) {
  const name = String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
  const color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#3e63dd';
  const avatar = typeof m.avatar === 'string' && m.avatar.startsWith('data:image/') && m.avatar.length <= 120000 ? m.avatar : null;
  const char = typeof m.char === 'string' && /^[a-z0-9-]{1,40}$/.test(m.char) && fs.existsSync(path.join(PUBLIC, 'chars', m.char, 'sheet.png')) ? m.char : null;
  return { name, color, avatar, char };
}

function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); }
function broadcast(room, obj) {
  const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
  for (const p of room.players.values()) send(p.ws, s);
}
function sendLobby(room) {
  broadcast(room, {
    t: 'lobby', room: room.code, phase: room.phase, hostId: room.hostId, max: maxFor(room), size: room.size === 'big' ? 'big' : 'normal',
    rounds: room.rounds || 0,
    map: room.map, maps: Object.entries(MAPS).map(([id, m]) => ({ id, name: m.name, blurb: m.blurb })),
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, avatar: p.avatar, char: p.char || null, wins: p.wins, bot: p.bot })),
  });
}

function startGame(room) {
  const ids = [...room.players.keys()].slice(0, maxFor(room));
  if (ids.length < 2) return;
  room.phase = 'playing';
  const mapIds = Object.keys(MAPS);
  room.game = new Game(ids, { size: room.size, map: MAPS[room.map] ? room.map : mapIds[Math.floor(Math.random() * mapIds.length)] });
  room.botState = new Map();
  sendLobby(room);
  broadcast(room, { t: 'start', ...room.game.layout() });
  room.timer = setInterval(() => tick(room), 1000 * TICK);
}

function tick(room) {
  const game = room.game;
  if (game.time >= 0) {
    for (const gp of game.players) {
      const info = room.players.get(gp.id);
      if (!gp.alive) {
        // Knocked-out bots wander the outer wall and lob the odd bomb back in.
        if (gp.ghost && info && info.bot) {
          if (Math.random() < 0.03) gp.dir = ['up', 'down', 'left', 'right', null][Math.floor(Math.random() * 5)];
          if (Math.random() < 0.02) gp.wantBomb = true;
        }
        continue;
      }
      if (!info) { gp.dir = null; continue; }   // player left mid-round
      if (!info.bot) continue;
      if (!room.botState.has(gp.id)) room.botState.set(gp.id, {});
      const a = bot.think(game, gp, room.botState.get(gp.id), TICK);
      gp.dir = a.dir;
      if (a.bomb) gp.wantBomb = true;
      if (a.detonate) gp.wantDetonate = true;
    }
  }
  game.step(TICK);
  broadcast(room, game.snapshot());
  if (game.over) {
    clearInterval(room.timer);
    room.timer = null;
    const winner = room.players.get(game.winner);
    if (winner) winner.wins++;
    room.rounds = (room.rounds || 0) + 1;
    broadcast(room, { t: 'over', winner: game.winner });
    room.endTimeout = setTimeout(() => {
      room.phase = 'lobby';
      room.game = null;
      sendLobby(room);
    }, 6000);
  }
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  room.players.delete(ws.id);
  const humans = [...room.players.values()].filter(p => !p.bot);
  if (!humans.length) {
    clearInterval(room.timer);
    clearTimeout(room.endTimeout);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === ws.id) room.hostId = humans[0].id;
  if (room.game) {
    const gp = room.game.byId.get(ws.id);
    if (gp) { gp.alive = false; gp.dir = null; }
  }
  sendLobby(room);
}

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const room = ws.room;

    if (m.t === 'join') {
      if (room) return;
      const code = String(m.room || '').toUpperCase();
      if (!/^[A-Z0-9]{3,8}$/.test(code)) return send(ws, { t: 'error', msg: 'That room code is not valid.' });
      let r = rooms.get(code);
      if (!r) {
        r = { code, players: new Map(), hostId: null, phase: 'lobby', map: 'random', game: null, timer: null, endTimeout: null, botState: new Map() };
        rooms.set(code, r);
      }
      if (r.players.size >= MAX_ROOM) return send(ws, { t: 'error', msg: 'That room is full.' });
      ws.id = 'p' + nextId++;
      ws.room = r;
      r.players.set(ws.id, { id: ws.id, ws, bot: false, wins: 0, ...cleanProfile(m) });
      if (!r.hostId) r.hostId = ws.id;
      send(ws, { t: 'joined', id: ws.id, room: code });
      sendLobby(r);
      if (r.game) send(ws, { t: 'start', ...r.game.layout() });
      return;
    }
    if (!room) return;
    const me = room.players.get(ws.id);
    if (!me) return;
    const isHost = room.hostId === ws.id;

    switch (m.t) {
      case 'input': {
        const gp = room.game && room.game.byId.get(ws.id);
        if (gp && (gp.alive || gp.ghost)) gp.dir = Object.prototype.hasOwnProperty.call(DIRS, m.dir) ? m.dir : null;
        break;
      }
      case 'bomb': {
        const gp = room.game && room.game.byId.get(ws.id);
        if (gp && (gp.alive || gp.ghost) && room.game.time >= 0) gp.wantBomb = true;
        break;
      }
      case 'detonate': {
        const gp = room.game && room.game.byId.get(ws.id);
        if (gp && gp.alive && room.game.time >= 0) gp.wantDetonate = true;
        break;
      }
      case 'setSize':     // 8 players on the normal floor, or 16 on the big one with a shrinking zone
        if (isHost && room.phase === 'lobby' && (m.size === 'normal' || m.size === 'big')) {
          room.size = m.size;
          sendLobby(room);
        }
        break;
      case 'setMap':
        if (isHost && room.phase === 'lobby' && (m.map === 'random' || Object.prototype.hasOwnProperty.call(MAPS, m.map))) {
          room.map = m.map;
          sendLobby(room);
        }
        break;
      case 'profile':
        Object.assign(me, cleanProfile(m));
        sendLobby(room);
        break;
      case 'start':
        if (isHost && room.phase === 'lobby') startGame(room);
        break;
      case 'addBot': {
        if (!isHost || room.phase !== 'lobby' || room.players.size >= maxFor(room)) break;
        const n = [...room.players.values()].filter(p => p.bot).length;
        const id = 'b' + nextId++;
        room.players.set(id, { id, ws: null, bot: true, wins: 0, name: BOT_NAMES[n % BOT_NAMES.length] + (n >= BOT_NAMES.length ? ' ' + (Math.floor(n / BOT_NAMES.length) + 1) : ''), color: BOT_COLORS[n % BOT_COLORS.length], avatar: null,
          char: fs.existsSync(path.join(PUBLIC, 'chars', 'robot', 'sheet.png')) ? 'robot' : null });   // CPU players share the robot character
        sendLobby(room);
        break;
      }
      case 'resetScores': {
        if (!isHost || room.phase !== 'lobby') break;
        for (const p of room.players.values()) p.wins = 0;
        room.rounds = 0;
        sendLobby(room);
        break;
      }
      case 'removeBot': {
        if (!isHost || room.phase !== 'lobby') break;
        const bots = [...room.players.values()].filter(p => p.bot);
        if (bots.length) { room.players.delete(bots[bots.length - 1].id); sendLobby(room); }
        break;
      }
    }
  });
});

// Keep connections alive through proxies and drop dead ones.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => console.log(`Breakroom Blast running at http://localhost:${PORT}`));
