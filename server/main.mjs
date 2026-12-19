// main.mjs — server Tangga Rezeki (Ruling R42): situs statis + WebSocket /ws di origin yang sama. Server adalah host
// otoritatif permanen: satu HostSession per room (bot dan timer giliran berjalan di sini), simpanan SQLite supaya
// restart server atau refresh browser melanjutkan room.
//
// Env: PORT (bawaan 8080), HOST (0.0.0.0), DB_PATH (./data/tangga-rezeki.db), MAX_ROOMS (500), MAX_CONNS (2000),
//      MAX_CONNS_PER_IP (0 = tanpa batas), TRUST_PROXY (1 = alamat klien dari X-Forwarded-For, untuk batas per-IP),
//      TR_DEV_HOOKS (1 = pesan uji DEV{op:'near_end'|'casino'|'give'|'audit_next'} mengatur state — HANYA untuk alat uji
//      tools/online-check.mjs; jangan pernah dinyalakan di server sungguhan).
// Pengerasan: pesan maks 16 KB, batas laju per koneksi, batas room/koneksi, pesan pertama harus CREATE/HELLO dalam
// 10 detik, ping WebSocket tiap 30 detik (socket mati diputus), semua pesan divalidasi (HostSession).
import { createServer as httpServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDb } from './db.mjs';
import { RoomManager } from './rooms.mjs';
import { serveStatic } from './static.mjs';
import { MSG, REJECT } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { getBoard } from '../src/core/boards.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const LIMITS = {
  maxPayload: 16 * 1024,   // byte per pesan
  rateBurst: 40,           // pesan beruntun
  ratePerSec: 20,          // isi ulang per detik
  helloMs: 10_000,         // pesan pertama harus datang dalam waktu ini
  heartbeatMs: 30_000,     // ping WebSocket; tanpa pong sampai ping berikutnya → diputus
};

const realClock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };
const cryptoRand = n => randomInt(n);
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

// opts: { port, host, dbPath, maxRooms, maxConns, maxConnsPerIp, trustProxy, botDelayMs, ackCapMs, roomLimits, log, clock, rand }
export async function createServer(opts = {}) {
  const log = opts.log ?? ((...a) => console.log(new Date().toISOString(), ...a));
  const clock = opts.clock ?? realClock;
  const db = openDb(opts.dbPath ?? resolve(ROOT, 'data', 'tangga-rezeki.db'));
  const rooms = new RoomManager({ db, clock, rand: opts.rand ?? cryptoRand, maxRooms: opts.maxRooms ?? 500,
    botDelayMs: opts.botDelayMs, ackCapMs: opts.ackCapMs, log, limits: opts.roomLimits });
  const restored = rooms.loadAll();
  const maxConns = opts.maxConns ?? 2000, maxPerIp = opts.maxConnsPerIp ?? 0;
  const perIp = new Map();
  let conns = 0;

  const http = httpServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
      const path = new URL(req.url, 'http://x').pathname;
      if (path === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, version: VERSION, rooms: rooms.size, conns }));
        return;
      }
      if (await serveStatic(ROOT, req, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Tidak ditemukan');
    } catch (e) {
      log('http error', e?.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.maxPayload, perMessageDeflate: false });
  const ipOf = req => (opts.trustProxy && req.headers['x-forwarded-for']
    ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) ?? '?';

  http.on('upgrade', (req, socket, head) => {
    const path = new URL(req.url, 'http://x').pathname;
    const ip = ipOf(req);
    const refuse = code => { socket.write(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    if (path !== '/ws') return refuse('404 Not Found');
    if (conns >= maxConns || (maxPerIp && (perIp.get(ip) ?? 0) >= maxPerIp)) return refuse('503 Service Unavailable');
    wss.handleUpgrade(req, socket, head, ws => onSocket(ws, ip));
  });

  function onSocket(ws, ip) {
    conns++;
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
    let tokens = LIMITS.rateBurst, last = Date.now();
    let routed = null;          // conn yang sudah diserahkan ke HostSession
    let msgCb = null;
    const closeCbs = [];
    let closed = false;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    const helloTimer = setTimeout(() => { if (!routed) ws.close(1008, 'hello'); }, LIMITS.helloMs);
    const send = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const reject = reason => { send({ type: MSG.REJECT, reason }); ws.close(1000); };

    ws.on('message', (data, isBinary) => {
      const now = Date.now();
      tokens = Math.min(LIMITS.rateBurst, tokens + (now - last) / 1000 * LIMITS.ratePerSec);
      last = now;
      if (--tokens < 0) { ws.close(1008, 'rate'); return; }
      if (isBinary) return;
      let m;
      try { m = JSON.parse(data.toString()); } catch { return; }
      if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.type !== 'string') return;
      if (routed) {
        if (opts.devHooks && m.type === 'DEV') return devOp(routed.code, m);
        msgCb?.(m);
        return;
      }
      // Pesan pertama: CREATE (room baru, pengirim jadi pemilik) atau HELLO{code}.
      let code;
      if (m.type === MSG.CREATE) {
        if (m.version !== VERSION) return reject(REJECT.VERSION);
        const host = rooms.create();
        if (!host) return reject(REJECT.BUSY);
        code = host.code;
        log('room dibuat', code);
        m = { ...m, type: MSG.HELLO, token: undefined, password: undefined };
      } else if (m.type === MSG.HELLO) {
        code = typeof m.code === 'string' ? m.code.toUpperCase() : '';
        if (!CODE_RE.test(code)) return reject(REJECT.NOT_FOUND);
        if (!rooms.get(code)) return reject(m.version !== VERSION ? REJECT.VERSION : REJECT.NOT_FOUND);
      } else return reject(REJECT.BAD);
      clearTimeout(helloTimer);
      routed = {
        code,
        send,
        onMessage(cb) { msgCb = cb; },
        onClose(cb) { closeCbs.push(cb); if (closed) cb(); },
        close() { try { ws.close(1000); } catch {} },
      };
      rooms.connect(code, routed);
      msgCb?.(m);
    });
    ws.on('close', () => {
      clearTimeout(helloTimer);
      if (closed) return;
      closed = true;
      conns--;
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
      for (const cb of closeCbs) cb();
    });
    ws.on('error', () => {});
  }

  // Alat uji saja (TR_DEV_HOOKS=1). near_end: semua bidak ke dekat finis supaya game selesai dalam waktu uji.
  // casino: pemain yang sedang giliran (pending 'turn') seolah mendarat di petak Kasino pertama (koin ≥ 150).
  // give {p, card}: tambah kartu Jurus ke tangan kursi p. audit_next {game}: minigame Audit berikutnya.
  function devOp(code, m) {
    const h = rooms.get(code), s = h?.state;
    if (!s || s.over) return;
    if (m.op === 'near_end') s.players.forEach(p => { p.pos = s.size - 3; p.married = true; });
    else if (m.op === 'casino' && s.pending?.kind === 'turn') {
      const p = s.pending.p, tile = getBoard(s.size).kasino[0];
      s.players[p].pos = tile; s.players[p].coins = Math.max(150, s.players[p].coins);
      s.pending = { kind: 'casino', p, tile, stakes: [25, 50, 100], then: { step: 'senggol', p, depth: 0 } };
    } else if (m.op === 'give' && s.players[m.p] && typeof m.card === 'string') {
      const hand = s.players[m.p].cards;
      if (hand.length >= 3) hand.shift();
      hand.push(m.card);
    } else if (m.op === 'audit_next' && typeof m.game === 'string') s.auditNext = m.game;
    else return;
    h._commit([]);
  }

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      try { ws.ping(); } catch {}
    }
  }, LIMITS.heartbeatMs);

  await new Promise((ok, fail) => {
    http.once('error', fail);
    http.listen(opts.port ?? 8080, opts.host ?? '0.0.0.0', () => { http.off('error', fail); ok(); });
  });
  const port = http.address().port;
  log(`Tangga Rezeki ${VERSION} di port ${port} (${restored} room dipulihkan)`);

  let stopped = false;
  return {
    port, rooms, http,
    get conns() { return conns; },
    // Berhenti: simpan semua room, putus semua socket (klien akan menyambung ulang ke server berikutnya).
    async close() {
      if (stopped) return;
      stopped = true;
      clearInterval(beat);
      rooms.shutdown();
      db.close();
      for (const ws of wss.clients) ws.terminate();
      await new Promise(r => { wss.close(() => r()); });
      http.closeAllConnections?.();
      await new Promise(r => http.close(() => r()));
    },
  };
}

// Dijalankan langsung: `node server/main.mjs`.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const srv = await createServer({
    port: Number(env.PORT) || 8080,
    host: env.HOST || '0.0.0.0',
    dbPath: env.DB_PATH || resolve(ROOT, 'data', 'tangga-rezeki.db'),
    maxRooms: Number(env.MAX_ROOMS) || 500,
    maxConns: Number(env.MAX_CONNS) || 2000,
    maxConnsPerIp: Number(env.MAX_CONNS_PER_IP) || 0,
    trustProxy: env.TRUST_PROXY === '1',
    devHooks: env.TR_DEV_HOOKS === '1',
  });
  const stop = async sig => { console.log(`${sig}: menyimpan room dan berhenti…`); await srv.close(); process.exit(0); };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}
