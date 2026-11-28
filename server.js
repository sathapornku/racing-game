// Wi-Fi racing game server. No dependencies: run with `node server.js`.
// Phones on the same Wi-Fi open http://<this computer's IP>:8080
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT) || 8080;
const LAPS = 5;
const TRACK_COUNT = 21;
let track = 0;
const COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#f06292'];
// the game page: public/index.html, or index.html next to this file (works even if the folder got flattened on upload)
const INDEX = [path.join(__dirname, 'public', 'index.html'), path.join(__dirname, 'index.html')].find(f => fs.existsSync(f)) || path.join(__dirname, 'public', 'index.html');

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ips: lanIps(), port: PORT }));
  }
  if (url === '/' || url === '/index.html') {
    fs.readFile(INDEX, (err, data) => {
      if (err) { res.writeHead(500); return res.end('error'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  } else {
    res.writeHead(404); res.end('not found');
  }
});

// ---------- minimal WebSocket ----------
const clients = new Map();
let nextId = 1;

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (req.url !== '/ws' || !key) { sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  sock.setNoDelay(true);
  const c = { id: nextId++, sock, buf: Buffer.alloc(0), frag: [], player: null };
  clients.set(c.id, c);
  sock.on('data', d => { c.buf = Buffer.concat([c.buf, d]); parse(c); });
  const drop = () => { if (!clients.has(c.id)) return; clients.delete(c.id); onLeave(c); };
  sock.on('close', drop); sock.on('error', drop); sock.on('end', drop);
  send(c, { t: 'hello', id: c.id, now: Date.now(), laps: LAPS, phase, track, mix: mixMode, startAt });
  sendLobby();
});

function parse(c) {
  for (;;) {
    const b = c.buf;
    if (b.length < 2) return;
    const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80;
    let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > 1e6) { c.sock.destroy(); return; }
    const ml = masked ? 4 : 0;
    if (b.length < off + ml + len) return;
    let payload = Buffer.from(b.subarray(off + ml, off + ml + len));
    if (masked) { const m = b.subarray(off, off + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
    c.buf = b.subarray(off + ml + len);
    if (op === 8) { try { c.sock.end(Buffer.from([0x88, 0])); } catch (e) {} return; }
    if (op === 9) { rawSend(c, payload, 0xA); continue; }
    if (op === 0xA) continue;
    c.frag.push(payload);
    if (fin) {
      const s = Buffer.concat(c.frag).toString('utf8'); c.frag = [];
      let m; try { m = JSON.parse(s); } catch (e) { continue; }
      if (m && typeof m === 'object') onMsg(c, m);
    }
  }
}

function rawSend(c, payload, op = 1) {
  const len = payload.length; let h;
  if (len < 126) h = Buffer.from([0x80 | op, len]);
  else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
  try { c.sock.write(Buffer.concat([h, payload])); } catch (e) {}
}
const send = (c, o) => rawSend(c, Buffer.from(JSON.stringify(o)));
function broadcast(o) { const p = Buffer.from(JSON.stringify(o)); for (const c of clients.values()) rawSend(c, p); }

// ---------- game ----------
let phase = 'lobby'; // lobby | race | results
let startAt = 0, firstFinish = 0;

const players = () => [...clients.values()].filter(c => c.player).map(c => c.player);
// computer cars: simulated on one player's phone (botOwner) and shared through the server like real players
const BOT_NAMES = ['Piggy Bot', 'TomYum Bot', 'SomTam Bot', 'Turbo Turtle', 'Rocket Bot'];
let botCount = 4, bots = [], botOwner = 0, mixMode = 0;
const racers = () => players().filter(p => p.racing).concat(bots);
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
const cleanName = n => String(n || '').replace(/[<>&"]/g, '').trim().slice(0, 12);

function sendLobby() {
  broadcast({ t: 'lobby', phase, bots: botCount, mix: mixMode, players: players().map(p => ({ id: p.id, name: p.name, color: p.color, racing: p.racing }))
    .concat(bots.map(b => ({ id: b.id, name: b.name, color: b.color, racing: true, bot: true }))) });
}

function onMsg(c, m) {
  const p = c.player;
  switch (m.t) {
    case 'join': {
      if (p) { p.name = cleanName(m.name) || p.name; sendLobby(); break; }
      const used = new Set(players().map(q => q.color));
      c.player = {
        id: c.id, name: cleanName(m.name) || 'Player ' + c.id,
        color: COLORS.find(x => !used.has(x)) || COLORS[c.id % COLORS.length],
        x: 0, y: 0, a: 0, s: 0, dist: -1e9, finished: false, ftime: 0, racing: false,
      };
      sendLobby();
      break;
    }
    case 'start':
      if (phase !== 'race' && p) startRace(c);
      break;
    case 'mode':
      if (p && phase !== 'race') { mixMode = Math.max(0, Math.min(6, Math.round(num(m.mix)))); sendLobby(); }
      break;
    case 'bots':
      if (p && phase !== 'race') { botCount = Math.max(0, Math.min(5, Math.round(num(m.n)))); sendLobby(); }
      break;
    case 'bst': {
      const b = bots.find(q => q.id === m.id);
      if (b && c.id === botOwner && phase === 'race') { b.x = num(m.x); b.y = num(m.y); b.a = num(m.a); b.s = num(m.s); b.dist = num(m.d); b.f = num(m.f) & 255; }
      break;
    }
    case 'bfin': {
      const b = bots.find(q => q.id === m.id);
      if (b && c.id === botOwner && !b.finished && phase === 'race' && Date.now() > startAt) {
        b.finished = true; b.ftime = Date.now() - startAt;
        if (!firstFinish) firstFinish = Date.now();
        checkEnd();
      }
      break;
    }
    case 'st':
      if (p && p.racing && phase === 'race') { p.x = num(m.x); p.y = num(m.y); p.a = num(m.a); p.s = num(m.s); p.dist = num(m.d); p.f = num(m.f) & 255; }
      break;
    case 'fin':
      if (p && p.racing && !p.finished && phase === 'race' && Date.now() > startAt) {
        p.finished = true; p.ftime = Date.now() - startAt;
        if (!firstFinish) firstFinish = Date.now();
        checkEnd();
      }
      break;
    case 'hit': {
      // a hit on a bot goes to the phone that drives the bots; a bot hitting a player comes from that phone
      const isBot = bots.some(b => b.id === Number(m.to)), target = clients.get(isBot ? botOwner : Number(m.to));
      const from = bots.some(b => b.id === m.from) && c.id === botOwner ? m.from : c.id;
      if (p && phase === 'race' && target && (target !== c || isBot))
        send(target, { t: 'hit', from, to: Number(m.to), ix: Math.max(-2000, Math.min(2000, num(m.ix))), iy: Math.max(-2000, Math.min(2000, num(m.iy))) });
      break;
    }
    case 'fx': {
      // items and taunts: pass a cleaned copy on to everyone else in the race
      if (!p || phase !== 'race' || !['missile', 'mboom', 'mgone', 'oil', 'oilgone', 'emo', 'ink', 'magnet', 'dance', 'rdance', 'lap', 'rlap'].includes(m.k)) break;
      const byBot = c.id === botOwner && bots.some(b => b.id === m.bot);
      if (!p.racing && !byBot) break;
      const out = { t: 'fx', from: byBot ? m.bot : c.id, k: m.k, id: num(m.id), x: num(m.x), y: num(m.y), a: num(m.a), target: num(m.target), to: num(m.to) };
      if (m.k === 'emo') out.text = String(m.text || '').slice(0, 40);
      if (m.k === 'magnet' && Array.isArray(m.list)) out.list = m.list.slice(0, 8).map(num);
      const data = Buffer.from(JSON.stringify(out));
      for (const o of clients.values()) if (o !== c && o.player) rawSend(o, data);
      break;
    }
    case 'lobby':
      if (phase === 'results') { phase = 'lobby'; sendLobby(); }
      break;
  }
}

function startRace(starter) {
  const ps = players();
  ps.forEach(p => { p.racing = true; p.finished = false; p.ftime = 0; p.dist = -1e9; });
  const used = new Set(ps.map(p => p.color));
  bots = []; botOwner = starter.id;
  for (let k = 0; k < Math.min(botCount, 8 - ps.length); k++) {
    const color = COLORS.find(x => !used.has(x)) || COLORS[k]; used.add(color);
    bots.push({ id: 1000 + k, name: BOT_NAMES[k], color, x: 0, y: 0, a: 0, s: 0, dist: -1e9, f: 0, finished: false, ftime: 0, bot: true });
  }
  phase = 'race';
  // random track each race, never the same one twice in a row
  let next; do { next = Math.floor(Math.random() * TRACK_COUNT); } while (next === track && TRACK_COUNT > 1);
  track = next;
  startAt = Date.now() + 4000;
  firstFinish = 0;
  sendLobby();
  // bots start at the back of the grid
  broadcast({ t: 'start', startAt, now: Date.now(), laps: LAPS, track, mix: mixMode, grid: ps.map(p => p.id).concat(bots.map(b => b.id)), botOwner });
  console.log('Race started on track ' + track + ' with ' + ps.length + ' player(s)');
}

function results() {
  return racers().sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return a.finished ? a.ftime - b.ftime : b.dist - a.dist;
  }).map(p => ({ id: p.id, name: p.name, color: p.color, finished: p.finished, ftime: p.ftime }));
}

function checkEnd() {
  if (phase !== 'race') return;
  const rs = racers(), humans = rs.filter(p => !p.bot);
  const allDone = humans.length === 0 || humans.every(p => p.finished);   // do not wait for bots
  const timeout = firstFinish && Date.now() - firstFinish > 30000;
  if (allDone || timeout) {
    phase = 'results';
    broadcast({ t: 'results', list: results() });
    setTimeout(() => { if (phase === 'results') { phase = 'lobby'; sendLobby(); } }, 45000);
    players().forEach(p => { p.racing = false; });
    bots = []; botOwner = 0;
    sendLobby();
  }
}

function onLeave(c) {
  if (c.player) console.log(c.player.name + ' left');
  if (c.id === botOwner && bots.length) {
    // hand the bots to another player who is racing
    const next = [...clients.values()].find(q => q.player && q.player.racing);
    botOwner = next ? next.id : 0;
    if (next) broadcast({ t: 'botown', owner: botOwner });
  }
  if (!players().length) phase = 'lobby';
  sendLobby();
  checkEnd();
}

setInterval(() => {
  if (phase !== 'race') return;
  broadcast({
    t: 'snap',
    p: racers().map(p => [p.id, Math.round(p.x), Math.round(p.y), Math.round(p.a * 100) / 100, Math.round(p.s), Math.round(p.dist * 10) / 10, p.finished ? p.ftime : 0, p.f || 0]),
  });
  checkEnd();
}, 50);

function lanIps() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal) ips.push(a.address);
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanIps();
  console.log('\n  Racing game is ready! On phones (same Wi-Fi) open:\n');
  for (const ip of ips) console.log('    http://' + ip + ':' + PORT);
  if (!ips.length) console.log('    http://localhost:' + PORT);
  console.log('\n  (Press Ctrl+C to stop)\n');
});
