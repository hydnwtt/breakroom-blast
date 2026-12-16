'use strict';
const $ = s => document.querySelector(s);
const COLORS = ['#e5484d', '#3e63dd', '#30a46c', '#f5a524', '#8e4ec6', '#12a594', '#e93d82', '#6f6e77'];
let W = 17, H = 13;   // board size; the 16-player floor is 25 x 19 and arrives with the round's start message

// ---------- pixel lettering (our own 5x7 font, drawn to small canvases) ----------
const GLYPHS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01110 10001 10000 10000 10000 10001 01110',
  D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '11111 00100 00100 00100 00100 00100 11111',
  J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110', 2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110', 4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000', 8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00010 01100', '!': '00100 00100 00100 00100 00100 00000 00100', '?': '01110 10001 00001 00110 00100 00000 00100',
  '.': '00000 00000 00000 00000 00000 00000 00100', ':': '00000 00100 00000 00000 00000 00100 00000', '-': '00000 00000 00000 01110 00000 00000 00000',
  "'": '00100 00100 00000 00000 00000 00000 00000',
};
// Returns a canvas with the text. `rows` gives a colour per glyph row (7 of them) for banded lettering.
function pxText(text, scale = 3, rows = '#fff1e8', outline = false) {
  text = String(text).toUpperCase();
  const pad = outline ? 1 : 0, c = document.createElement('canvas');
  c.width = Math.max(1, text.length * 6 - 1) + pad * 2 + 1; c.height = 7 + pad * 2 + 1;
  const g = c.getContext('2d');
  const draw = (ox, oy, colour) => {
    for (let n = 0; n < text.length; n++) {
      const gl = GLYPHS[text[n]]; if (!gl) continue;
      gl.split(' ').forEach((row, y) => { for (let x = 0; x < 5; x++) if (row[x] === '1') { g.fillStyle = colour || (Array.isArray(rows) ? rows[y] : rows); g.fillRect(pad + n * 6 + x + ox, pad + y + oy, 1, 1); } });
    }
  };
  if (outline) for (const [ox, oy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [1, 2], [0, 2], [2, 1], [2, 2]]) draw(ox, oy, '#12151c');
  else draw(1, 1, '#12151c');
  draw(0, 0);
  c.style.width = c.width * scale + 'px'; c.className = 'px';
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', text);
  return c;
}
function pxInto(el, text, scale, rows, outline) { el.textContent = ''; if (text) el.appendChild(pxText(text, scale, rows, outline)); }
const GOLD = ['#fff8d0', '#fff1a0', '#ffd23f', '#ffd23f', '#f5a524', '#f5a524', '#e06c1a'];
for (const el of document.querySelectorAll('[data-px]')) pxInto(el, el.dataset.px, Number(el.dataset.s) || 3, GOLD);

let ws = null, myId = null, lobby = null, view = 'title';
let snap = null, prev = null, closingAt = 120;
const smooth = new Map();     // id -> smoothed draw position
const avatars = new Map();    // id -> { src, img }
let profile = { name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], avatar: null, char: null };
let layout = { belts: new Map(), pads: new Map(), tunnels: new Set(), name: '' };
try { Object.assign(profile, JSON.parse(localStorage.getItem('bb-profile') || '{}')); } catch {}

// ---------- screens ----------
function show(v) {
  view = v;
  for (const id of ['title', 'join', 'lobby', 'game']) $('#' + id).hidden = id !== v;
  $('#bg').hidden = v === 'game';
  if (v !== 'game') $('#results').hidden = true;
  $('#musicBtn').hidden = v === 'title' || v === 'join';
  if (v === 'title' || v === 'join') stopMusic();
  if (v === 'game') resize();
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---------- join screen ----------
const params = new URLSearchParams(location.search);
$('#name').value = profile.name;
$('#room').value = (params.get('room') || '').toUpperCase();
COLORS.forEach(c => {
  const b = document.createElement('button');
  b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'Color ' + c);
  b.onclick = () => { profile.color = c; paintJoin(); };
  b.dataset.c = c;
  $('#colors').appendChild(b);
});
function paintJoin() {
  for (const b of $('#colors').children) b.setAttribute('aria-pressed', String(b.dataset.c === profile.color));
  const a = $('#avatarBtn');
  a.style.borderColor = profile.color;
  a.style.backgroundImage = profile.avatar ? `url(${profile.avatar})` : '';
  a.classList.toggle('has', !!profile.avatar);
}
paintJoin();

$('#avatarBtn').onclick = () => $('#avatarFile').click();
// Shrink any photo to a small square headshot. Tall photos are cropped near the top, where faces are.
function useImage(src, done) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const s = Math.min(img.width, img.height);
    const sy = img.height > img.width ? (img.height - s) * 0.15 : (img.height - s) / 2;
    c.getContext('2d').drawImage(img, (img.width - s) / 2, sy, s, s, 0, 0, 96, 96);
    profile.avatar = c.toDataURL('image/jpeg', 0.82);
    paintJoin();
    if (done) done();
  };
  img.onerror = () => { $('#joinErr').textContent = 'That image could not be read.'; };
  img.src = src;
}
$('#avatarFile').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  profile.char = null;
  useImage(url, () => URL.revokeObjectURL(url));
  for (const b of $('#team').children) b.setAttribute('aria-pressed', 'false');
};

// Team roster: one button per photo in the server's team folder.
fetch('/team.json').then(r => r.json()).then(team => {
  if (!team.length) return;
  teamList = team;
  $('#teamWrap').hidden = false;
  for (const m of team) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    const img = document.createElement('img'); img.src = m.thumb || m.src; img.alt = '';
    if (m.thumb) img.className = 'px';
    const n = document.createElement('span'); n.textContent = m.name;
    b.append(img, n);
    b.onclick = () => {
      for (const o of $('#team').children) o.setAttribute('aria-pressed', String(o === b));
      $('#name').value = m.name;
      sfx('select', 0.4);
      profile.char = m.char || null;
      useImage(m.thumb || m.src);
    };
    $('#team').appendChild(b);
  }
}).catch(() => {});

$('#room').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
$('#joinBtn').onclick = join;
$('#name').onkeydown = $('#room').onkeydown = e => { if (e.key === 'Enter') join(); };

function join() {
  profile.name = $('#name').value.trim();
  if (!profile.name) { $('#joinErr').textContent = 'Enter your name first.'; return; }
  let room = $('#room').value;
  if (!room) room = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  if (room.length < 3) { $('#joinErr').textContent = 'Room codes are 3 to 8 letters or numbers.'; return; }
  try { localStorage.setItem('bb-profile', JSON.stringify(profile)); } catch {}
  $('#joinErr').textContent = '';
  $('#joinBtn').disabled = true;
  audio();
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', room, ...profile }));
  ws.onmessage = e => onMessage(JSON.parse(e.data));
  ws.onclose = () => {
    $('#joinBtn').disabled = false;
    if (view !== 'join') { show('join'); $('#joinErr').textContent = 'Connection lost. Join again to get back in.'; }
    else if (!$('#joinErr').textContent) $('#joinErr').textContent = 'Could not reach the game server.';
    ws = null; myId = null; snap = null;
  };
}
const sendMsg = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

// ---------- messages ----------
function onMessage(m) {
  if (m.t === 'error') { $('#joinErr').textContent = m.msg; ws.close(); }
  else if (m.t === 'joined') {
    myId = m.id;
    history.replaceState(null, '', '?room=' + m.room);
    show('lobby'); sfx('join', 0.5); startMusic();
  } else if (m.t === 'lobby') {
    lobby = m;
    for (const p of m.players) {
      const cur = avatars.get(p.id);
      if (p.avatar && (!cur || cur.src !== p.avatar)) {
        const img = new Image(); img.src = p.avatar;
        avatars.set(p.id, { src: p.avatar, img });
      } else if (!p.avatar) avatars.delete(p.id);
    }
    paintLobby();
    if (m.phase === 'lobby' && view === 'game') { show('lobby'); snap = null; }
  } else if (m.t === 'start') {
    closingAt = m.closingAt;
    setBoard(m.w || 17, m.h || 13);
    layout = { belts: new Map(m.belts || []), pads: new Map(m.pads || []), tunnels: new Set(m.tunnels || []), name: m.name || '' };
    fx.length = 0;
    snap = prev = null; smooth.clear();
    $('#banner').hidden = true; $('#results').hidden = true;
    show('game');
  } else if (m.t === 's') {
    prev = snap; snap = m;
    if (view !== 'game') show('game');
    onSnapshot();
  } else if (m.t === 'over') {
    const w = lobby && lobby.players.find(p => p.id === m.winner);
    showResults(m.winner);
    sfx(w ? 'win' : 'draw', 0.5, () => beep(w ? [523, 659, 784, 1047] : [330, 262], 0.12, 'triangle'));
  }
}

function faceEl(p) {
  const d = document.createElement('div');
  d.className = 'face';
  d.style.borderColor = p.color;
  if (p.avatar) d.style.backgroundImage = `url(${p.avatar})`;
  else if (p.char) d.style.backgroundImage = `url(/chars/${p.char}/thumb.png)`;
  else d.textContent = p.name.slice(0, 1).toUpperCase();
  return d;
}

function paintLobby() {
  if (!lobby) return;
  pxInto($('#roomCode'), lobby.room, 3);
  $('#shareLink').value = `${location.origin}/?room=${lobby.room}`;
  const list = $('#playerList');
  list.textContent = '';
  lobby.players.forEach((p, i) => {
    const li = document.createElement('li'); if (p.id === myId) li.className = 'me';
    const info = document.createElement('div'); info.className = 'info';
    const who = document.createElement('span'); who.className = 'who'; who.textContent = p.name;
    const tag = document.createElement('span'); tag.className = 'tag';
    tag.textContent = [p.id === myId ? 'you' : '', p.id === lobby.hostId ? 'host' : '', p.bot ? 'bot' : '', i >= lobby.max ? 'watching' : ''].filter(Boolean).join(' · ') || `player ${i + 1}`;
    info.append(who, tag);
    const wins = document.createElement('span'); wins.className = 'wins'; wins.textContent = p.wins ? '★' + p.wins : '';
    li.append(faceEl(p), info, wins);
    list.appendChild(li);
  });
  for (let i = lobby.players.length; i < lobby.max; i++) { const li = document.createElement('li'); li.className = 'open'; li.textContent = 'OPEN'; list.appendChild(li); }
  const host = lobby.hostId === myId;
  // Scoreboard: everyone in the room ranked by round wins.
  const board = $('#scoreboard'); board.textContent = '';
  const ranked = [...lobby.players].sort((a, b) => b.wins - a.wins);
  ranked.forEach((p, i) => {
    const li = document.createElement('li'); if (i === 0 && p.wins > 0) li.className = 'top';
    const rank = document.createElement('span'); rank.className = 'rank'; rank.textContent = p.wins === (ranked[i - 1] || {}).wins ? '' : String(i + 1);
    const who = document.createElement('span'); who.className = 'who'; who.textContent = p.name;
    const wins = document.createElement('span'); wins.className = 'wins'; wins.textContent = `${p.wins} win${p.wins === 1 ? '' : 's'}`;
    li.append(rank, faceEl(p), who, wins); board.appendChild(li);
  });
  $('#roundsNote').textContent = lobby.rounds ? `${lobby.rounds} round${lobby.rounds === 1 ? '' : 's'} played` : 'No rounds played yet';
  $('#resetScores').hidden = !host;
  $('#resetScores').disabled = !lobby.rounds && !lobby.players.some(p => p.wins);
  $('#hostControls').hidden = !host;
  $('#startBtn').disabled = lobby.players.length < 2;
  for (const b of document.querySelectorAll('#sizes button')) {
    b.disabled = !host; b.setAttribute('aria-pressed', String(b.dataset.size === (lobby.size || 'normal')));
    b.onclick = () => { sfx('select', 0.4); sendMsg({ t: 'setSize', size: b.dataset.size }); };
  }
  $('#sizeBlurb').textContent = lobby.size === 'big'
    ? 'Bigger floor. The outer ring closes as players are knocked out, pushing everyone to the middle.'
    : 'The standard floor.';
  list.classList.toggle('many', lobby.max > 8);
  const maps = $('#maps');
  maps.textContent = '';
  for (const m of [{ id: 'random', name: 'Random' }, ...lobby.maps]) {
    const b = document.createElement('button');
    b.type = 'button'; b.disabled = !host; b.setAttribute('aria-pressed', String(m.id === lobby.map));
    const pic = document.createElement('canvas'), src = mapThumb(m.id);
    pic.width = src.width; pic.height = src.height; pic.getContext('2d').drawImage(src, 0, 0);
    const n = document.createElement('span'); n.textContent = m.name;
    b.append(pic, n);
    b.onclick = () => { sfx('select', 0.4); sendMsg({ t: 'setMap', map: m.id }); };
    maps.appendChild(b);
  }
  const chosen = lobby.maps.find(m => m.id === lobby.map);
  $('#mapBlurb').textContent = chosen ? chosen.blurb : 'A different floor every round.';
  $('#addBot').disabled = lobby.players.length >= lobby.max;
  $('#removeBot').disabled = !lobby.players.some(p => p.bot);
  const hostName = (lobby.players.find(p => p.id === lobby.hostId) || {}).name || 'the host';
  $('#lobbyNote').textContent = host
    ? (lobby.players.length < 2 ? 'Invite teammates with the link, or add a bot to practice.' : 'You are the host: pick a stage and start the round.')
    : `Waiting for ${hostName} to start the round.`;
  paintChips();
}
$('#copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText($('#shareLink').value); toast('Invite link copied'); }
  catch { $('#shareLink').select(); toast('Press Cmd/Ctrl+C to copy'); }
};
$('#resetScores').onclick = e => {
  const b = e.currentTarget;                      // two clicks, so the scores can't be wiped by accident
  if (b.dataset.sure) { delete b.dataset.sure; b.textContent = 'Reset scores'; sendMsg({ t: 'resetScores' }); toast('Scores reset'); return; }
  b.dataset.sure = '1'; b.textContent = 'Click again to reset';
  setTimeout(() => { delete b.dataset.sure; b.textContent = 'Reset scores'; }, 3000);
};
$('#addBot').onclick = () => sendMsg({ t: 'addBot' });
$('#removeBot').onclick = () => sendMsg({ t: 'removeBot' });
$('#startBtn').onclick = () => sendMsg({ t: 'start' });

// ---------- in-game HUD ----------
function paintChips() {
  if (!lobby || !snap) return;
  const chips = $('#chips');
  chips.classList.toggle('many', lobby.players.length > 8);   // 16-player rounds: smaller chips so they stay on one or two rows
  chips.textContent = '';
  for (const row of snap.p) {
    const p = lobby.players.find(q => q.id === row[0]);
    if (!p) continue;
    const c = document.createElement('div');
    c.className = 'chip' + (row[3] ? '' : ' out');
    const n = document.createElement('span'); n.textContent = p.name;
    c.append(faceEl(p), n);
    if (p.wins) { const w = document.createElement('span'); w.className = 'wins'; w.textContent = '★' + p.wins; c.append(w); }
    chips.appendChild(c);
  }
}
function banner(text) {
  const b = $('#banner');
  b.hidden = !text; banner.text = text;
  pxInto(b, text, text && text.length > 4 ? 5 : 8, GOLD, true);
}

let lastAliveKey = '', lastCount = null;
function onSnapshot() {
  const aliveKey = snap.p.map(r => r[0] + r[3]).join();
  if (aliveKey !== lastAliveKey) { lastAliveKey = aliveKey; paintChips(); }

  const clock = $('#clock');
  if (snap.time < 0) {
    const n = Math.ceil(-snap.time);
    if (n !== lastCount) { lastCount = n; banner(String(n)); sfx('count', 0.4, () => beep([440], 0.08)); }
    clock.textContent = '';
  } else {
    if (lastCount !== null) { lastCount = null; banner('Go!'); sfx('go', 0.45, () => beep([880], 0.2)); setTimeout(() => { if (banner.text === 'Go!') banner(''); }, 700); }
    const left = closingAt - snap.time, zone = snap.z && left > 0;
    clock.classList.toggle('hot', left <= 0 || !!zone);
    clock.textContent = zone ? (snap.z[1] > 0 ? `Zone shrinks in ${Math.ceil(snap.z[1])}` : 'Zone shrinking!') : left > 0 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : 'Closing time!';
  }

  for (const e of snap.e || []) {
    const row = snap.p.find(r => r[0] === e[1]);
    if (e[0] === 'ko') { const info = lobby && lobby.players.find(p => p.id === e[1]); addFx('ko', e[2], e[3], { sheet: sheetFor(info) }); }
    else if (e[0] === 'pick' && row) {
      addFx('pick', row[1], row[2], { col: ITEM_COL[e[2]] });
      if (e[2] === 'x' || e[2] === 'g') sfx('curse', 0.45, () => beep([330, 247, 196], 0.07, 'sawtooth', 0.05)); else sfx('pickup', 0.45, () => beep([660, 990], 0.06, 'triangle'));
    }
    else if (e[0] === 'punch') sfx('punch', 0.5, () => beep([180, 120], 0.05, 'square', 0.06));
    else if (e[0] === 'shield' && row) { addFx('shield', row[1], row[2]); sfx('shield', 0.5, () => beep([880, 440], 0.08, 'square', 0.05)); }
    else if (e[0] === 'zone') sfx('hurry', 0.45, () => beep([880, 660, 880], 0.15, 'square', 0.05));
    else if (e[0] === 'warp') { addFx('warp', e[2] % W, Math.floor(e[2] / W)); addFx('warp', e[3] % W, Math.floor(e[3] / W)); sfx('warp', 0.4, () => beep([520, 1040], 0.05, 'sine')); }
  }
  if (prev) {
    for (let i = 0; i < snap.g.length; i++) if (prev.g[i] === '2' && snap.g[i] === '0') addFx('box', i % W, Math.floor(i / W));
    const oldF = new Set(prev.f);
    if (snap.f.some(i => !oldF.has(i))) sfx('explode', 0.55, boom);
    if (snap.b.length > prev.b.length) sfx('place', 0.4, () => beep([220], 0.05, 'square', 0.04));
    prev.p.forEach((r, k) => { if (r[3] && snap.p[k] && !snap.p[k][3]) sfx('ko', 0.5, () => beep([392, 311, 233], 0.1, 'sawtooth', 0.06)); });
    if (prev.time < closingAt && snap.time >= closingAt) sfx('hurry', 0.45, () => beep([880, 880, 880], 0.15, 'square', 0.05));
  }
}

// ---------- input ----------
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
const held = [];
let sentDir = null;
function syncDir() {
  const dir = held.length ? held[held.length - 1] : null;
  if (dir !== sentDir) { sentDir = dir; sendMsg({ t: 'input', dir }); }
}
addEventListener('keydown', e => {
  if (view !== 'game') return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === ' ') { e.preventDefault(); if (!e.repeat) sendMsg({ t: 'bomb' }); return; }
  if (k === 'm' || k === 'M') { if (!e.repeat) toggleMusic(); return; }
  if (k === 'e' || k === 'Shift') { e.preventDefault(); if (!e.repeat) sendMsg({ t: 'detonate' }); return; }
  const dir = KEYS[k];
  if (!dir) return;
  e.preventDefault();
  if (!held.includes(dir)) held.push(dir);
  syncDir();
});
addEventListener('keyup', e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const i = held.indexOf(KEYS[k]);
  if (i > -1) { held.splice(i, 1); syncDir(); }
});
addEventListener('blur', () => { held.length = 0; syncDir(); });

// ---------- sound ----------
let actx = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function beep(freqs, len = 0.1, type = 'sine', vol = 0.07) {
  const a = audio(); if (!a) return;
  freqs.forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * len;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len * 1.6);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + len * 1.7);
  });
}
// Recorded effects from /sfx; anything that fails to load falls back to a beep.
const SFX = {}, sfxLast = {};
const SFX_NAMES = ['place', 'explode', 'pickup', 'curse', 'ko', 'kick', 'punch', 'land', 'warp', 'shield', 'count', 'go', 'hurry', 'win', 'draw', 'join', 'select'];
let sfxLoading = false;
function loadSfx() {
  const a = audio(); if (!a || sfxLoading) return;
  sfxLoading = true;
  for (const n of SFX_NAMES) fetch(`/sfx/${n}.wav`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => a.decodeAudioData(b)).then(buf => { SFX[n] = buf; }).catch(() => {});
}
function sfx(name, vol = 0.5, fallback) {
  const a = audio(); if (!a) return;
  loadSfx();
  const buf = SFX[name];
  if (!buf) { if (fallback) fallback(); return; }
  if (a.currentTime - (sfxLast[name] || -1) < 0.05) return;     // don't stack the same sound
  sfxLast[name] = a.currentTime;
  const src = a.createBufferSource(), g = a.createGain();
  src.buffer = buf; g.gain.value = vol; src.connect(g).connect(a.destination); src.start();
}
// Music: one looping track, started once the player is in a room. M or the button mutes it.
let musicOn = true, musicBuf = null, musicSrc = null, musicGain = null;
try { musicOn = localStorage.getItem('bb-music') !== 'off'; } catch {}
function paintMusicBtn() { const b = $('#musicBtn'); b.textContent = musicOn ? 'Music: on' : 'Music: off'; b.setAttribute('aria-pressed', String(musicOn)); }
function startMusic() {
  const a = audio(); if (!a || !musicOn) return;
  if (!musicBuf) {
    if (startMusic.loading) return;
    startMusic.loading = true;
    fetch('/sfx/music.wav').then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => a.decodeAudioData(b)).then(buf => { musicBuf = buf; startMusic(); }).catch(() => {});
    return;
  }
  if (musicSrc) return;
  musicSrc = a.createBufferSource(); musicGain = a.createGain();
  musicSrc.buffer = musicBuf; musicSrc.loop = true; musicGain.gain.value = 0.32;
  musicSrc.connect(musicGain).connect(a.destination); musicSrc.start();
}
function stopMusic() { if (musicSrc) { try { musicSrc.stop(); } catch {} musicSrc = null; } }
function toggleMusic() {
  musicOn = !musicOn;
  try { localStorage.setItem('bb-music', musicOn ? 'on' : 'off'); } catch {}
  if (musicOn && view !== 'title' && view !== 'join') startMusic(); else stopMusic();
  paintMusicBtn();
}
$('#musicBtn').onclick = toggleMusic;
paintMusicBtn();
let lastBoom = 0;
function boom() {
  const a = audio(); if (!a || a.currentTime - lastBoom < 0.08) return;
  lastBoom = a.currentTime;
  const len = 0.45, buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.5);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0.35;
  src.connect(f).connect(g).connect(a.destination); src.start();
}

// ---------- drawing: original pixel art ----------
// The floor, blocks, bombs and blasts are drawn at 32px tiles on a small "world"
// canvas, then blown up 2x. Team characters are 64px sprite sheets drawn on top.
const canvas = $('#canvas'), ctx = canvas.getContext('2d');
const T = 32, Z = 2, INK = '#12151c';
const world = document.createElement('canvas');
const wctx = world.getContext('2d');
function setBoard(w, h) {
  W = w; H = h;
  world.width = W * T; world.height = H * T;
  canvas.width = W * T * Z; canvas.height = H * T * Z;
}
setBoard(W, H);
// Cells of the ring `ring` steps in from the outer wall (the part of the big floor that closes next).
function ringCells(ring) {
  const out = [], x0 = 1 + ring, y0 = 1 + ring, x1 = W - 2 - ring, y1 = H - 2 - ring;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || y === y0 || y === y1) out.push(y * W + x);
  return out;
}
function resize() {
  const st = $('#stage');
  const fit = Math.min(st.clientWidth / canvas.width, st.clientHeight / canvas.height, 1);
  canvas.style.width = Math.floor(canvas.width * fit) + 'px';
  canvas.style.height = Math.floor(canvas.height * fit) + 'px';
  canvas.style.imageRendering = fit === 1 || fit === 0.5 ? 'pixelated' : 'auto';
}
addEventListener('resize', () => { if (view === 'game') resize(); });

const R = (c, x, y, w, h) => { wctx.fillStyle = c; wctx.fillRect(x, y, w, h); };
function sprite(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  fn((col, x, y, ww, hh) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); });
  return c;
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const ch = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + amt))));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
const disc = (r, col, cx, cy, rad) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (Math.hypot(x - cx, y - cy) <= rad) r(col, x, y, 1, 1); };

const FLOOR = [0, 1].map(k => sprite(T, T, r => {
  r(k ? '#3f9d8f' : '#3a9486', 0, 0, T, T);
  for (const [x, y] of [[5, 6], [21, 4], [13, 15], [27, 19], [8, 25], [19, 27]]) r(k ? '#4aab9c' : '#33887b', x, y, 2, 2);
}));
const WALL = sprite(T, T, r => {
  r('#2c3448', 0, 0, T, T);
  for (let row = 0; row < 4; row++) for (let x = row % 2 ? -8 : 0; x < T; x += 16) {
    r('#57637f', x + 1, row * 8 + 1, 14, 6); r('#7380a0', x + 1, row * 8 + 1, 14, 1); r('#465170', x + 1, row * 8 + 6, 14, 1);
  }
});
const CABINET = sprite(T, T, r => {
  r(INK, 0, 0, T, T);
  r('#8493a8', 1, 1, 30, 30); r('#bcc7d6', 1, 1, 30, 2); r('#5b697e', 1, 27, 30, 4);
  for (const y of [5, 16]) {
    r('#4d5a6e', 4, y, 24, 9); r('#73829a', 5, y + 1, 22, 7); r('#9aa8bc', 5, y + 1, 22, 1);
    r(INK, 11, y + 3, 10, 3); r('#e6ebf2', 12, y + 3, 8, 2);
  }
});
const BOX = sprite(T, T, r => {
  r('#4a2f12', 1, 1, 30, 30);
  r('#c88d47', 2, 2, 28, 28); r('#e2b06c', 2, 2, 28, 3); r('#e2b06c', 2, 2, 3, 28);
  r('#9c692d', 2, 27, 28, 3); r('#9c692d', 27, 2, 3, 28);
  r('#f1dcae', 13, 2, 6, 28); r('#d9c08c', 13, 2, 1, 28); r('#d9c08c', 18, 2, 1, 28);
  r('#9c692d', 2, 12, 11, 1); r('#9c692d', 19, 12, 11, 1);
});
// Conveyor belt: 8 animation frames per direction
const BELT = {};
for (const dir of ['up', 'down', 'left', 'right']) {
  BELT[dir] = Array.from({ length: 8 }, (_, f) => sprite(T, T, r => {
    r('#3b4150', 0, 0, T, T);
    const horiz = dir === 'left' || dir === 'right', fwd = dir === 'right' || dir === 'down';
    for (let k = -1; k < 5; k++) {
      const pos = k * 8 + (fwd ? f : 7 - f);
      if (horiz) { r('#596177', pos, 4, 3, 24); r('#7a8399', pos + (fwd ? 2 : 0), 13, 2, 6); }
      else { r('#596177', 4, pos, 24, 3); r('#7a8399', 13, pos + (fwd ? 2 : 0), 6, 2); }
    }
    if (horiz) { r('#1f232e', 0, 0, T, 4); r('#1f232e', 0, 28, T, 4); r('#f5a524', 0, 3, T, 1); r('#f5a524', 0, 28, T, 1); }
    else { r('#1f232e', 0, 0, 4, T); r('#1f232e', 28, 0, 4, T); r('#f5a524', 3, 0, 1, T); r('#f5a524', 28, 0, 1, T); }
  }));
}
const PAD = [0, 1].map(k => sprite(T, T, r => {
  r('#0b3d4a', 3, 3, 26, 26); r(k ? '#39e0ff' : '#1fb5d6', 5, 5, 22, 22); r('#0b3d4a', 8, 8, 16, 16);
  r(k ? '#bff6ff' : '#39e0ff', 12, 12, 8, 8); r('#ffffff', 14, 14, 4, 4);
}));
function bombSprite(rad, hot, kind) {
  return sprite(T, T, r => {
    const cx = 15.5, cy = 18.5;
    const body = kind & 1 ? (hot ? '#c2255c' : '#8a1c4a') : hot ? '#96303c' : '#2a3142';
    const rim = kind & 1 ? '#4d0f2a' : hot ? '#5e1a24' : '#171b26';
    if (kind & 1) for (const [x, y, w, h] of [[14, 4, 4, 5], [14, 28, 4, 4], [2, 17, 5, 4], [25, 17, 5, 4]]) { r('#0a0c12', x - 1, y - 1, w + 2, h + 2); r('#e6ebf2', x, y, w, h); }
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= rad + 1.2) r(d > rad ? '#0a0c12' : d > rad - 2 && y > cy ? rim : body, x, y, 1, 1);
    }
    r('#ffffff', 10, 12, 3, 2); r('#ffffff', 9, 14, 2, 3);
    if (kind & 2) { r('#0a0c12', 20, 1, 4, 9); r('#9aa8bc', 21, 2, 2, 8); }
    else { r('#7a5526', 18, 6, 3, 4); r('#b98a4a', 20, 4, 3, 3); r('#b98a4a', 22, 2, 2, 3); }
  });
}
const BOMB = [0, 1, 2, 3].map(kind => [bombSprite(10, false, kind), bombSprite(11, false, kind), bombSprite(10, true, kind), bombSprite(11, true, kind)]);
const ITEM_COL = { b: '#3e63dd', r: '#e5484d', s: '#30a46c', F: '#ff5a1f', k: '#d98a00', p: '#b5179e', d: '#0e8fa3', h: '#5b8def', x: '#4b1d78', g: '#6f6e77', u: '#12a594' };
const ITEM = {};
for (const type in ITEM_COL) {
  const col = ITEM_COL[type];
  ITEM[type] = sprite(T, T, r => {
    r(INK, 3, 3, 26, 26); r(type === 'x' || type === 'g' ? '#c9ccd6' : '#f4f6fa', 4, 4, 24, 24); r(col, 6, 6, 20, 20); r(shade(col, -0.25), 6, 23, 20, 3);
    const w = '#ffffff', y2 = '#ffe24a';
    if (type === 'b') { disc(r, w, 14.5, 17.5, 5.2); r(w, 18, 10, 2, 3); r(w, 20, 8, 2, 3); }
    else if (type === 'r') { r(w, 12, 14, 8, 9); r(w, 14, 10, 4, 4); r(y2, 14, 8, 4, 2); r(col, 14, 17, 4, 3); }
    else if (type === 's') { r(w, 10, 14, 10, 8); r(w, 11, 22, 8, 1); r(w, 20, 15, 3, 1); r(w, 22, 16, 1, 4); r(w, 20, 20, 3, 1); r(w, 12, 9, 1, 3); r(w, 15, 8, 1, 4); r(w, 18, 9, 1, 3); }
    else if (type === 'F') { r(y2, 13, 8, 6, 15); r(y2, 10, 13, 12, 9); r(y2, 11, 22, 10, 1); r(w, 14, 14, 4, 8); }
    else if (type === 'k') { r(w, 11, 8, 6, 12); r(w, 11, 18, 12, 5); r(shade(col, -0.4), 11, 22, 12, 1); r(y2, 11, 10, 6, 1); }
    else if (type === 'p') { disc(r, w, 15.5, 16.5, 4.6); r(w, 15, 8, 2, 4); r(w, 15, 21, 2, 4); r(w, 7, 16, 4, 2); r(w, 21, 16, 4, 2); }
    else if (type === 'd') { r(w, 10, 14, 12, 9); r(col, 13, 17, 3, 3); r(col, 17, 17, 3, 1); r(col, 17, 19, 3, 1); r(w, 19, 8, 2, 6); r(y2, 18, 7, 4, 2); }
    else if (type === 'h') { r(w, 10, 9, 12, 8); r(w, 11, 17, 10, 3); r(w, 13, 20, 6, 2); r(w, 15, 22, 2, 1); r(col, 15, 11, 2, 8); r(col, 12, 13, 8, 2); }
    else if (type === 'x') { r(w, 9, 11, 14, 6); r(w, 11, 9, 6, 3); r(w, 16, 8, 5, 3); r(y2, 15, 17, 3, 3); r(y2, 13, 20, 3, 3); }
    else if (type === 'u') { r(w, 10, 11, 11, 10); r(w, 21, 14, 3, 6); r(w, 12, 21, 8, 3); r(col, 13, 11, 1, 5); r(col, 16, 11, 1, 5); r(col, 19, 11, 1, 5); }
    else if (type === 'g') { r(w, 9, 15, 14, 8); r(w, 12, 11, 8, 4); r(col, 14, 12, 4, 2); r(col, 13, 18, 6, 2); }
  });
}

// Shelving roof: drawn over anyone walking underneath
const SHELF = sprite(T, T, r => {
  r(INK, 0, 0, T, T); r('#6b4a2b', 1, 1, 30, 30); r('#8a6238', 1, 1, 30, 3);
  for (const y of [5, 14, 23]) {
    r('#3d2a17', 2, y, 28, 8);
    for (let x = 3; x < 28; x += 5) r(['#e5484d', '#3e63dd', '#f4f6fa', '#30a46c', '#f5a524'][(x + y) % 5], x, y + 1, 4, 6);
  }
});

// ----- fallback characters (bots, or anyone who uploads their own photo) -----
const heads = new Map();
const HS = 24;
function inHead(x, y) {
  if (x < 1 || x > 22 || y < 1 || y > 22) return false;
  const cx = Math.max(8, Math.min(15, x)), cy = Math.max(8, Math.min(15, y));
  return Math.hypot(x - cx, y - cy) <= 7.3;
}
function makeHead(img, info, back) {
  const c = document.createElement('canvas'); c.width = c.height = HS;
  const g = c.getContext('2d'), out = g.createImageData(HS, HS);
  let src = null, hair = [70, 50, 40];
  if (img) {
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = 22;
    const tg = tmp.getContext('2d'); tg.imageSmoothingQuality = 'high';
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, z = 0.8;
    tg.drawImage(img, iw * (1 - z) / 2, ih * (1 - z) * 0.4, iw * z, ih * z, 0, 0, 22, 22);
    src = tg.getImageData(0, 0, 22, 22).data;
    const lum = [];
    for (let i = 0; i < src.length; i += 4) lum.push(src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11);
    lum.sort((a, b) => a - b);
    const lo = lum[Math.floor(lum.length * 0.03)], hi = lum[Math.floor(lum.length * 0.97)];
    const gain = Math.min(2.2, 235 / Math.max(60, hi - lo));
    for (let i = 0; i < src.length; i += 4) for (let c2 = 0; c2 < 3; c2++) src[i + c2] = Math.max(0, Math.min(255, (src[i + c2] - lo * 0.7) * gain));
    let n = 0; hair = [0, 0, 0];
    for (let y = 1; y < 5; y++) for (let x = 6; x < 16; x++) { const i = (y * 22 + x) * 4; hair[0] += src[i]; hair[1] += src[i + 1]; hair[2] += src[i + 2]; n++; }
    hair = hair.map(v => v / n);
  } else if (info) {
    const n = parseInt(info.color.slice(1), 16);
    hair = [(n >> 16 & 255) * 0.55, (n >> 8 & 255) * 0.55, (n & 255) * 0.55];
  }
  const post = v => Math.min(255, Math.round(v / 28) * 28);
  for (let y = 0; y < HS; y++) for (let x = 0; x < HS; x++) {
    const o = (y * HS + x) * 4;
    let rgb = null;
    if (inHead(x, y)) {
      if (back) rgb = hair.map(v => v * (y > 15 ? 0.82 : 1));
      else if (src) { const i = ((y - 1) * 22 + (x - 1)) * 4; rgb = [post(src[i]), post(src[i + 1]), post(src[i + 2])]; }
      else {
        rgb = y <= 7 ? hair : [241, 207, 168];
        if ((x === 8 || x === 9 || x === 14 || x === 15) && y >= 11 && y <= 13) rgb = [18, 21, 28];
        if (x >= 10 && x <= 13 && y === 17) rgb = [150, 80, 70];
      }
    } else if (inHead(x - 1, y) || inHead(x + 1, y) || inHead(x, y - 1) || inHead(x, y + 1)) rgb = [18, 21, 28];
    if (rgb) { out.data[o] = rgb[0]; out.data[o + 1] = rgb[1]; out.data[o + 2] = rgb[2]; out.data[o + 3] = 255; }
  }
  g.putImageData(out, 0, 0);
  return c;
}
function headFor(id, info) {
  const av = avatars.get(id), ready = !!(av && av.img.complete && av.img.naturalWidth);
  const key = (ready ? av.src.length + av.src.slice(-32) : 'none') + (info ? info.color : '');
  let h = heads.get(id);
  if (!h || h.key !== key) {
    const img = ready ? av.img : null;
    h = { key, front: makeHead(img, info, false), back: makeHead(img, info, true) };
    heads.set(id, h);
  }
  return h;
}
function drawBlockyPlayer(row, info, t, px, py) {
  const moving = row[5], f = moving ? Math.floor(t * 9) % 2 : 0, face = row[4];
  const color = info ? info.color : '#888888', dark = shade(color, -0.3);
  const a = moving ? (f ? 1 : -1) : 0;
  R(INK, px + 8, py + 23 - (a > 0 ? 2 : 0), 7, 7); R(INK, px + 17, py + 23 - (a < 0 ? 2 : 0), 7, 7);
  R('#3a4254', px + 9, py + 24 - (a > 0 ? 2 : 0), 5, 3); R('#3a4254', px + 18, py + 24 - (a < 0 ? 2 : 0), 5, 3);
  R(INK, px + 2, py + 13 + Math.max(a, 0), 5, 10); R(dark, px + 3, py + 14 + Math.max(a, 0), 3, 8);
  R(INK, px + 25, py + 13 + Math.max(-a, 0), 5, 10); R(dark, px + 26, py + 14 + Math.max(-a, 0), 3, 8);
  R(INK, px + 6, py + 11, 20, 14); R(color, px + 7, py + 12, 18, 12); R(dark, px + 7, py + 21, 18, 3);
  if (face !== 'up') { R(INK, px + 13, py + 15, 6, 6); R('#ffffff', px + 14, py + 16, 4, 4); }
  const h = headFor(row[0], info);
  wctx.drawImage(face === 'up' ? h.back : h.front, px + 4, py - 11 + (f ? 1 : 0));
}

// ----- team characters: generated sprite sheets -----
const sheets = new Map();   // slug -> Image
const SHEET_ROW = { down: 0, left: 1, right: 2, up: 3 };
function sheetFor(info) {
  if (!info || !info.char) return null;
  let img = sheets.get(info.char);
  if (!img) { img = new Image(); img.src = `/chars/${info.char}/sheet.png`; sheets.set(info.char, img); }
  return img.complete && img.naturalWidth ? img : null;
}
const ghostSheets = new Map();
function ghostFor(info) {
  if (!info || !info.char) return null;
  let img = ghostSheets.get(info.char);
  if (!img) { img = new Image(); img.src = `/chars/${info.char}/ghost.png`; ghostSheets.set(info.char, img); }
  return img.complete && img.naturalWidth ? img : null;
}
const C = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };

function drawPlayer(row, info, t) {
  const id = row[0], s = smooth.get(id);
  const px = Math.round(s.x * T), py = Math.round(s.y * T);
  if (row[7].includes('i') && Math.floor(t * 14) % 2) return;       // blinking after a shield pops
  const color = info ? info.color : '#888888';
  // coloured ring on the floor so everyone can tell who is who
  R(INK, px + 5, py + 26, 22, 6); R(color, px + 6, py + 27, 20, 4); R('rgba(0,0,0,.35)', px + 9, py + 28, 14, 2);
  const sheet = sheetFor(info);
  if (!sheet) { drawBlockyPlayer(row, info, t, px, py); return null; }
  return { sheet, x: Math.round(s.x * T * Z) - 16, y: Math.round(s.y * T * Z) - 34, col: row[5] ? 1 + Math.floor(t * 10) % 6 : 0, rowIdx: SHEET_ROW[row[4]] || 0 };
}
function drawPlayerOverlay(row, t) {
  const id = row[0], s = smooth.get(id);
  const x = Math.round(s.x * T * Z), y = Math.round(s.y * T * Z);
  if (row[7].includes('h')) {          // shield bubble
    ctx.strokeStyle = Math.floor(t * 6) % 2 ? '#bfe0ff' : '#5b8def'; ctx.lineWidth = 4;
    ctx.strokeRect(x + 2, y - 26, 60, 88);
  }
  if (row[6]) {                        // cursed: a little storm cloud overhead
    const b = Math.floor(t * 5) % 2 * 2;
    C(INK, x + 16, y - 38 + b, 32, 16); C('#7b3fc4', x + 18, y - 36 + b, 28, 12); C('#b78cf0', x + 22, y - 36 + b, 10, 4);
    if (Math.floor(t * 8) % 2) C('#ffe24a', x + 30, y - 22 + b, 4, 8);
  }
  if (id === myId) {
    const b = Math.floor(t * 3) % 2 * 2;
    C(INK, x + 20, y - 54 + b, 24, 10); C(INK, x + 26, y - 44 + b, 12, 6);
    C('#ffd23f', x + 22, y - 52 + b, 20, 6); C('#ffd23f', x + 28, y - 46 + b, 8, 4);
  }
}
function drawFlames(fset, t) {
  const flick = Math.floor(t * 14) % 2 ? 0 : 2;
  for (const [col, size] of [['#c92a12', 28], ['#ff7a1a', 22 - flick], ['#ffd23f', 14 - flick], ['#ffffff', 6]]) {
    wctx.fillStyle = col;
    for (const i of fset) {
      const px = (i % W) * T, py = Math.floor(i / W) * T, m = (T - size) / 2;
      wctx.fillRect(px + m, py + m, size, size);
      if (fset.has(i - 1)) wctx.fillRect(px, py + m, T / 2, size);
      if (fset.has(i + 1)) wctx.fillRect(px + T / 2, py + m, T / 2, size);
      if (fset.has(i - W)) wctx.fillRect(px + m, py, size, T / 2);
      if (fset.has(i + W)) wctx.fillRect(px + m, py + T / 2, size, T / 2);
    }
  }
}

// ----- short animations: knock-outs, breaking boxes, pickups, warps -----
const fx = [];
function addFx(type, x, y, extra) { fx.push({ type, x, y, t0: performance.now() / 1000, ...extra }); }
function drawFx(t) {
  for (let n = fx.length - 1; n >= 0; n--) {
    const e = fx[n], age = t - e.t0, cx = (e.x + 0.5) * T * Z, cy = (e.y + 0.5) * T * Z;
    if (e.type === 'box') {            // cardboard scraps flying outward
      if (age > 0.45) { fx.splice(n, 1); continue; }
      for (let k = 0; k < 6; k++) {
        const ang = k * 1.05 + e.x, d = age * 130;
        C(k % 2 ? '#c88d47' : '#e2b06c', cx + Math.cos(ang) * d - 5, cy + Math.sin(ang) * d - 5 + age * age * 160, 10, 10);
      }
    } else if (e.type === 'ko') {      // character spins, flashes and shrinks away
      if (age > 0.9) { fx.splice(n, 1); continue; }
      const k = 1 - age / 0.9, size = Math.round(96 * k);
      if (e.sheet) {
        ctx.globalAlpha = Math.floor(age * 20) % 2 ? 0.45 : 1;
        ctx.drawImage(e.sheet, 0, (Math.floor(age * 12) % 4) * 64, 64, 64, cx - size / 2, cy + 28 - size - age * 30, size, size);
        ctx.globalAlpha = 1;
      }
      for (let j = 0; j < 8; j++) {
        const ang = j * Math.PI / 4, d = 14 + age * 90;
        C(j % 2 ? '#ffffff' : '#ffd23f', cx + Math.cos(ang) * d - 4, cy + Math.sin(ang) * d - 4, 8, 8);
      }
    } else if (e.type === 'pick' || e.type === 'shield') {   // ring of sparkles rising
      if (age > 0.5) { fx.splice(n, 1); continue; }
      for (let j = 0; j < 6; j++) {
        const ang = j * Math.PI / 3 + age * 6, d = 22 + age * 30;
        C(e.type === 'shield' ? '#bfe0ff' : e.col || '#ffffff', cx + Math.cos(ang) * d - 3, cy - 10 + Math.sin(ang) * d * 0.6 - age * 40, 6, 6);
      }
    } else if (e.type === 'warp') {    // shrinking squares at both pads
      if (age > 0.4) { fx.splice(n, 1); continue; }
      const sz = Math.round((1 - age / 0.4) * 80);
      ctx.strokeStyle = '#bff6ff'; ctx.lineWidth = 4; ctx.strokeRect(cx - sz / 2, cy - sz / 2, sz, sz);
    } else fx.splice(n, 1);
  }
}

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  if (view !== 'game' || !snap) return;
  const t = now / 1000, g = snap.g;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = g[i];
    if (c === '1') { wctx.drawImage(x === 0 || y === 0 || x === W - 1 || y === H - 1 ? WALL : CABINET, x * T, y * T); continue; }
    const belt = layout.belts.get(i);
    if (belt) wctx.drawImage(BELT[belt][Math.floor(t * 13) % 8], x * T, y * T);
    else wctx.drawImage(FLOOR[(x + y) % 2], x * T, y * T);
    if (layout.pads.has(i)) wctx.drawImage(PAD[Math.floor(t * 4) % 2], x * T, y * T);
    if (g[(y - 1) * W + x] !== '0') R('rgba(0,0,0,.22)', x * T, y * T, T, 5);   // shadow under the block above
    if (c === '2') wctx.drawImage(BOX, x * T, y * T);
  }
  if (snap.z) {   // the ring about to close: flashing red floor, faster as the countdown runs out
    const pulse = 0.22 + 0.2 * Math.abs(Math.sin(t * (snap.z[1] > 3 ? 4 : 9)));
    for (const i of ringCells(snap.z[0])) if (g[i] !== '1') {
      const x = (i % W) * T, y = Math.floor(i / W) * T;
      R(`rgba(255,48,48,${pulse})`, x, y, T, T);
      R('rgba(255,220,90,.75)', x + 13, y + 6, 6, 12); R('rgba(255,220,90,.75)', x + 13, y + 21, 6, 5);
    }
  }
  for (const [i, type] of snap.i) if (ITEM[type]) wctx.drawImage(ITEM[type], (i % W) * T, Math.floor(i / W) * T - Math.floor(t * 3 + i) % 2);
  for (const b of snap.b) {
    const lift = Math.round((b[4] || 0) * 26);
    const bx = Math.round(b[0] * T), kind = b[3] || 0;
    let by = Math.round(b[1] * T);
    const hot = b[2] < 0.8, pulse = Math.floor(t * (hot ? 12 : 5)) % 2;
    R('rgba(0,0,0,.28)', bx + 6 + (lift >> 3), by + 28, 20 - (lift >> 2), 3);
    by -= lift;
    wctx.drawImage(BOMB[kind][(hot && pulse ? 2 : 0) + pulse], bx, by);
    if (kind & 2) R(Math.floor(t * 6) % 2 ? '#39e0ff' : '#e5484d', bx + 20, by, 4, 3);   // remote: blinking antenna light
    else { R(Math.floor(t * 16) % 2 ? '#ffd23f' : '#ff5a1f', bx + 22, by, 4, 4); R('#ffffff', bx + 23, by + 1, 2, 2); }
  }
  drawFlames(new Set(snap.f), t);

  const k = Math.min(1, dt * 22);
  const rows = snap.p.filter(r => r[3]).sort((a, b) => a[2] - b[2]);
  const spritesToDraw = [];
  for (const r of rows) {
    let s = smooth.get(r[0]);
    if (!s || Math.abs(s.x - r[1]) + Math.abs(s.y - r[2]) > 2) { s = { x: r[1], y: r[2] }; smooth.set(r[0], s); }
    s.x += (r[1] - s.x) * k; s.y += (r[2] - s.y) * k;
    const sp = drawPlayer(r, lobby && lobby.players.find(p => p.id === r[0]), t);
    if (sp) spritesToDraw.push(sp);
  }
  for (const i of layout.tunnels) if (g[i] !== '1') wctx.drawImage(SHELF, (i % W) * T, Math.floor(i / W) * T);
  // Knocked-out players haunting the outer wall
  const ghosts = [];
  for (const r of snap.p) {
    if (r[3] || !r[10]) continue;
    const info = lobby && lobby.players.find(p => p.id === r[0]);
    let s = smooth.get('g' + r[0]);
    if (!s) { s = { x: r[10][0], y: r[10][1] }; smooth.set('g' + r[0], s); }
    s.x += (r[10][0] - s.x) * k; s.y += (r[10][1] - s.y) * k;
    const px = Math.round(s.x * T), py = Math.round(s.y * T), color = info ? info.color : '#888888';
    const gs = ghostFor(info);
    if (gs) {      // team characters float along the wall as ghosts, facing into the room
      const gx = r[10][0], gy = r[10][1];
      const row = gy === 0 ? 0 : gy === H - 1 ? 3 : gx === 0 ? 2 : 1;
      ghosts.push({ sheet: gs, row, col: Math.floor(t * 6) % 4, x: Math.round(s.x * T * Z), y: Math.round(s.y * T * Z) + Math.round(Math.sin(t * 3 + parseInt(String(r[0]).replace(/\D/g, '') || 0))) });
      continue;
    }
    // bots and guests ride a mail cart instead
    R(INK, px + 3, py + 16, 26, 14); R(color, px + 4, py + 17, 24, 11); R(shade(color, -0.3), px + 4, py + 25, 24, 3);
    R(INK, px + 5, py + 28, 6, 4); R(INK, px + 21, py + 28, 6, 4);
    wctx.drawImage(headFor(r[0], info).front, px + 4, py - 6);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(world, 0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.92;
  for (const gh of ghosts) ctx.drawImage(gh.sheet, gh.col * 64, gh.row * 64, 64, 64, gh.x, gh.y, 64, 64);   // exactly one wall tile, so ghosts never cover the playing area
  ctx.globalAlpha = 1;
  drawItemLabels();
  for (const sp of spritesToDraw) ctx.drawImage(sp.sheet, sp.col * 64, sp.rowIdx * 64, 64, 64, sp.x, sp.y, 96, 96);   // 1.5x so they match the blocky characters
  for (const i of layout.tunnels) if (g[i] !== '1') ctx.drawImage(SHELF, (i % W) * T * Z, Math.floor(i / W) * T * Z, T * Z, T * Z);
  for (const r of rows) drawPlayerOverlay(r, t);
  drawFx(t);
}
// Short names shown under each pickup on the floor.
const ITEM_LABEL = { b: 'BOMB', r: 'BLAST', s: 'SPEED', F: 'FULL', k: 'KICK', u: 'PUNCH', p: 'PIERCE', d: 'REMOTE', h: 'SHIELD', x: 'CURSE', g: 'SLOW' };
const itemLabels = {};
function drawItemLabels() {
  for (const [i, type] of snap.i) {
    const text = ITEM_LABEL[type]; if (!text || layout.tunnels.has(i)) continue;
    const lab = itemLabels[type] || (itemLabels[type] = pxText(text, 1, type === 'x' || type === 'g' ? '#ff9d94' : '#fff1e8'));
    const w = lab.width * 2 + 4, x = (i % W) * T * Z + Math.round((T * Z - w) / 2), y = Math.floor(i / W) * T * Z + T * Z - 14;
    ctx.fillStyle = '#12151c'; ctx.fillRect(x, y, w, 20);
    ctx.drawImage(lab, x + 3, y + 3, lab.width * 2, lab.height * 2);
  }
}
requestAnimationFrame(frame);

// ---------- menu screens: title, character preview, map cards, results ----------
// Title logo: two lines of banded pixel lettering.
(function drawLogo() {
  const top = pxText('BREAKROOM', 1, ['#ffffff', '#e8f6ff', '#bfe0ff', '#8fc4ff', '#5b8def', '#3e63dd', '#2a3a9c'], true);
  const bot = pxText('BLAST!', 1, ['#fff8d0', '#ffe24a', '#ffd23f', '#ff9a1f', '#ff5a1f', '#e5484d', '#b0202c'], true);
  const c = $('#logo'), k = 2;                       // bottom line is drawn twice as big
  c.width = Math.max(top.width, bot.width * k) + 2; c.height = top.height + bot.height * k + 2;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  g.drawImage(top, Math.floor((c.width - top.width) / 2), 0);
  g.drawImage(bot, Math.floor((c.width - bot.width * k) / 2), top.height + 1, bot.width * k, bot.height * k);
})();

function startMenu() { if (view !== 'title') return; audio(); sfx('select', 0.4); show('join'); $('#name').focus(); }
$('#pressStart').onclick = startMenu;
addEventListener('keydown', e => { if (view === 'title' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); startMenu(); } });

// Item legend uses the real in-game icons.
const ITEM_NAMES = { b: 'Extra bomb', r: 'Longer blast', s: 'Speed up', F: 'Full blast', k: 'Kick bombs', u: 'Punch glove', p: 'Piercing bombs', d: 'Remote bombs', h: 'Shield', x: 'Curse (it spreads)', g: 'Slow down' };
for (const type in ITEM_NAMES) {
  const li = document.createElement('li'), img = new Image();
  img.src = ITEM[type].toDataURL(); img.alt = '';
  li.append(img, ITEM_NAMES[type]); $('#legend').appendChild(li);
}

// Small picture of each stage for the lobby cards (4px per tile).
const mapThumbs = {};
function mapThumb(id) {
  if (mapThumbs[id]) return mapThumbs[id];
  const W = 17, H = 13;   // stage cards always show the standard floor
  const c = document.createElement('canvas'); c.width = W * 4; c.height = H * 4;
  const g = c.getContext('2d'), put = (col, x, y) => { g.fillStyle = col; g.fillRect(x * 4, y * 4, 4, 4); };
  const shelf = (x, y) => ((y === 3 || y === 9) && x >= 5 && x <= 11) || ((x === 5 || x === 11) && y >= 5 && y <= 7);
  const belt = (x, y) => ((y === 3 || y === 9) && x >= 3 && x <= 13) || ((x === 3 || x === 13) && y >= 3 && y <= 9);
  const pad = (x, y) => (x === 5 || x === 11) && (y === 3 || y === 9);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1, pillar = x % 2 === 0 && y % 2 === 0;
    const corner = (x < 3 || x > W - 4) && (y < 3 || y > H - 4), hash = (x * 7 + y * 13 + x * y) % 10;
    let col = (x + y) % 2 ? '#3f9d8f' : '#3a9486';
    if (edge) col = '#57637f'; else if (pillar) col = '#9aa8bc';
    else if (id === 'random') col = (x + y) % 2 ? '#2a3a70' : '#24326a';
    else if (id === 'mailroom' && belt(x, y)) col = (x + y) % 2 ? '#596177' : '#3b4150';
    else if (id === 'servers' && pad(x, y)) col = '#39e0ff';
    else if (id === 'archive' && shelf(x, y)) col = '#8a6238';
    else if (!corner && hash < (id === 'power' ? 2 : 6)) col = '#c88d47';
    put(col, x, y);
  }
  if (id === 'random') { const q = pxText('?', 1, GOLD, true); g.imageSmoothingEnabled = false; g.drawImage(q, 20, 8, q.width * 4, q.height * 4); }
  return (mapThumbs[id] = c);
}

// Animated character on a small stage: used on the select screen and the results screen.
function drawPreview(cv, info, t, celebrate) {
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, 96, 96);
  const sheet = sheetFor(info);
  if (sheet) {
    const dir = celebrate ? 0 : Math.floor(t / 1.6) % 4, hop = celebrate ? Math.round(Math.abs(Math.sin(t * 7)) * -8) : 0;
    g.drawImage(sheet, (1 + Math.floor(t * 9) % 6) * 64, dir * 64, 64, 64, 0, hop, 96, 96);
  } else if (info && info.img && info.img.complete && info.img.naturalWidth) {
    const hop = celebrate ? Math.round(Math.abs(Math.sin(t * 7)) * -8) : 0;
    g.fillStyle = '#12151c'; g.fillRect(14, 10 + hop, 68, 68);
    g.fillStyle = info.color || '#888'; g.fillRect(17, 13 + hop, 62, 62);
    const tmp = drawPreview.tmp || (drawPreview.tmp = document.createElement('canvas')); tmp.width = tmp.height = 28;
    tmp.getContext('2d').drawImage(info.img, 0, 0, 28, 28);
    g.drawImage(tmp, 20, 16 + hop, 56, 56);
  } else if (info && info.id) {      // bots: the same blocky head they have in the game
    const hop = celebrate ? Math.round(Math.abs(Math.sin(t * 7)) * -8) : 0;
    g.drawImage(headFor(info.id, info).front, 12, 12 + hop, 72, 72);
  } else {
    const q = pxText('?', 1, GOLD, true); g.drawImage(q, 30, 20, q.width * 5, q.height * 5);
  }
}

// Results panel shown between rounds.
let resultInfo = null;
function showResults(winnerId) {
  banner('');
  const players = lobby ? lobby.players.map(p => ({ ...p, wins: p.wins + (p.id === winnerId ? 1 : 0) })) : [];
  const w = players.find(p => p.id === winnerId);
  pxInto($('#resTitle'), w ? 'WINNER!' : 'DRAW!', 5, GOLD, true);
  pxInto($('#resName'), w ? w.name : 'NOBODY', 3);
  const av = w && avatars.get(w.id);
  resultInfo = w ? { id: w.id, char: w.char, color: w.color, img: av && av.img } : null;
  const list = $('#standings'); list.textContent = '';
  players.sort((a, b) => b.wins - a.wins).slice(0, 8).forEach(p => {
    const li = document.createElement('li'); if (p.id === winnerId) li.className = 'top';
    const who = document.createElement('span'); who.className = 'who'; who.textContent = p.name;
    const wins = document.createElement('span'); wins.className = 'wins'; wins.textContent = p.wins ? '★'.repeat(Math.min(p.wins, 5)) + (p.wins > 5 ? ' ' + p.wins : '') : '';
    li.append(faceEl(p), who, wins); list.appendChild(li);
  });
  $('#results').hidden = false;
}

// Backdrop behind the menus: a slowly scrolling office floor, plus a parade on the title screen.
const bg = $('#bg'), bgx = bg.getContext('2d');
let teamList = [];
const previewImg = new Image();
function menuFrame(now) {
  requestAnimationFrame(menuFrame);
  const t = now / 1000;
  if (view === 'game') { if (!$('#results').hidden) drawPreview($('#winSprite'), resultInfo, t, true); return; }
  const bw = Math.ceil(innerWidth / 2), bh = Math.ceil(innerHeight / 2);
  if (bg.width !== bw || bg.height !== bh) { bg.width = bw; bg.height = bh; }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, off = still ? 0 : Math.floor(t * 10) % 64;
  for (let y = -64; y < bh + 64; y += 32) for (let x = -64; x < bw + 64; x += 32) bgx.drawImage(FLOOR[((x + y) / 32) & 1], x + off, y + off);
  bgx.fillStyle = 'rgba(10,16,40,.5)'; bgx.fillRect(0, 0, bw, bh);
  if (view === 'title') {
    const walkers = teamList.filter(m => m.char), gap = 56, span = Math.max(bw + 96, walkers.length * gap + 96), y = bh - 76;
    bgx.fillStyle = 'rgba(0,0,0,.35)'; bgx.fillRect(0, bh - 22, bw, 22);
    walkers.forEach((m, n) => {
      const sheet = sheetFor(m); if (!sheet) return;
      const x = ((n * gap + (still ? 40 : t * 26)) % span) - 80;
      bgx.drawImage(sheet, (1 + Math.floor(t * 9 + n) % 6) * 64, 2 * 64, 64, 64, Math.round(x), y, 64, 64);
    });
  } else if (view === 'join') {
    if (profile.avatar && previewImg.src !== profile.avatar) previewImg.src = profile.avatar;
    drawPreview($('#preview'), { char: profile.char, color: profile.color, img: profile.avatar ? previewImg : null }, t, false);
  }
}
requestAnimationFrame(menuFrame);
