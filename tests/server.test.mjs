// server.test.mjs — integrasi server (Ruling R42): server sungguhan di port acak + SQLite di folder sementara, klien
// ClientSession sungguhan lewat WebSocket global Node (transport-ws.js) dan jam sungguhan.
// Alur: buat room → gabung (satu dengan password) → pemilik menambah bot → mulai → main pengaturan dasar (papan 100) sampai selesai lewat
// intent, dengan socket putus + kembali lewat token dan server restart di tengah game. Juga: kepemilikan pindah,
// statis/healthz, penolakan, batas laju, kedaluwarsa room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASIC } from './helpers.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server/main.mjs';
import { openDb } from '../server/db.mjs';
import { ClientSession } from '../src/net/client.js';
import { wsConnect } from '../src/net/transport-ws.js';
import { MSG } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { PRESETS } from '../src/core/settings.js';
import { chooseAction } from '../src/core/bot.js';
import { viewForTargets } from '../src/ui/describe.js';
import { makeRand } from '../sim/rng.mjs';
import { memStorage } from './net-helpers.mjs';

const realClock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 20_000, what = 'condition') {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return; await sleep(20); }
  throw new Error('timeout waiting for ' + what);
}

function tmpDb(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tr-srv-'));
  t.after(() => { try { rmSync(dir, { recursive: true, force: true }); } catch {} });
  return join(dir, 'rooms.db');
}

const start = (dbPath, port = 0, extra = {}) =>
  createServer({ port, host: '127.0.0.1', dbPath, botDelayMs: 5, log: () => {}, ...extra });

// Pemain: ClientSession yang memainkan kursinya sendiri (pilihan bot) tiap ada STATE.
const live = new Set();
test.afterEach(() => { for (const p of live) p.c._stop(); live.clear(); });

function player(srvRef, name, seed) {
  const storage = memStorage(), rand = makeRand(seed);
  const c = new ClientSession({ connect: () => wsConnect(`ws://127.0.0.1:${srvRef.port}/ws`, { timeoutMs: 3000 }), storage, clock: realClock });
  const p = { c, name, storage, states: [], lobbies: [], ends: [], rejects: [], statuses: [], notices: [], auto: true };
  c.on('state', m => {
    p.states.push(m);
    const st = m.state;
    if (p.auto && !st.over && st.pending.p === c.seat) {
      // Sedikit jeda seperti manusia; aksi basi ditolak server tanpa masalah.
      setTimeout(() => { if (c.state === st) c.intent(chooseAction(viewForTargets(st), c.seat, rand)); }, 1);
    }
  });
  c.on('lobby', m => p.lobbies.push(m));
  c.on('end', m => p.ends.push(m));
  c.on('reject', m => p.rejects.push(m));
  c.on('status', s => p.statuses.push(s));
  c.on('notice', m => p.notices.push(m));
  live.add(p);
  return p;
}

test('full online game: create, join with password, bots, socket drop + resume, server restart, play to the end', async t => {
  const db = tmpDb(t);
  const ref = { port: 0 };
  let srv = await start(db);
  ref.port = srv.port;
  t.after(() => srv.close());

  const owner = player(ref, 'Yuyun', 1);
  owner.c.create({ name: 'Yuyun', avatar: '😎' });
  await until(() => owner.c.status === 'connected', 5000, 'owner connected');
  const code = owner.c.code;
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(owner.c.isOwner, true);
  owner.c.owner('settings', { patch: { ...BASIC, password: 'kunci' } });
  await until(() => owner.lobbies.at(-1)?.hasPassword, 5000, 'password set');

  const ani = player(ref, 'Ani', 2), budi = player(ref, 'Budi', 3);
  ani.c.join({ code, name: 'Ani', avatar: '🐱', password: 'salah' });
  await until(() => ani.rejects.length, 5000, 'reject');
  assert.equal(ani.rejects[0].reason, 'password_salah');
  ani.c.join({ code, name: 'Ani', avatar: '🐱', password: 'kunci' });
  budi.c.join({ code, name: 'Budi', avatar: '🐶', password: 'kunci' });
  await until(() => ani.c.status === 'connected' && budi.c.status === 'connected', 5000, 'joined');
  assert.deepEqual([ani.c.seat, budi.c.seat], [1, 2]);

  // Bukan pemilik: perintah diabaikan. Pemilik: 2 bot, lalu mulai.
  ani.c.owner('add_bot');
  owner.c.owner('add_bot');
  owner.c.owner('add_bot');
  await until(() => owner.lobbies.at(-1)?.seats.length === 5, 5000, 'bots added');
  assert.deepEqual(owner.lobbies.at(-1).seats.map(s => s.name), ['Yuyun', 'Ani', 'Budi', 'Bot 1', 'Bot 2']);
  assert.equal(owner.lobbies.at(-1).settings.size, BASIC.size);
  owner.c.owner('start');
  await until(() => budi.states.length > 0, 5000, 'game started');
  const room = () => srv.rooms.get(code);

  // Ani: socket putus di tengah game → menyambung lagi sendiri ke kursi yang sama.
  await until(() => room().state.round >= 3, 30_000, 'round 3');
  ani.c.conn.close();
  await until(() => ani.statuses.at(-1) === 'reconnecting', 3000, 'ani reconnecting');
  await until(() => ani.c.status === 'connected', 10_000, 'ani back');
  assert.equal(ani.c.seat, 1);
  assert.equal(ani.rejects.length, 1, 'only the earlier wrong-password reject');

  // Server restart di tengah game: state yang dimuat = state saat dimatikan; semua kembali dan game lanjut.
  await until(() => room().state.round >= 6, 30_000, 'round 6');
  for (const p of [owner, ani, budi]) p.auto = false;     // diam sebentar supaya state stabil saat dimatikan
  await sleep(150);
  const before = structuredClone(room().state);
  const seqBefore = budi.c.lastSeq;
  await srv.close();
  await until(() => [owner, ani, budi].every(p => p.c.status === 'reconnecting'), 15_000, 'all reconnecting');
  srv = await start(db, ref.port);
  const loaded = srv.rooms.get(code).state;
  assert.deepEqual({ ...loaded, elapsedMs: 0 }, { ...before, elapsedMs: 0 }, 'same game state after restart');
  for (const p of [owner, ani, budi]) p.auto = true;
  await until(() => [owner, ani, budi].every(p => p.c.status === 'connected'), 15_000, 'all reconnected');
  assert.deepEqual([owner.c.seat, ani.c.seat, budi.c.seat], [0, 1, 2]);
  assert.equal(owner.c.isOwner, true, 'owner still owns the room');
  // Pemain yang gilirannya sekarang bermain lagi dari STATE segar.
  for (const p of [owner, ani, budi]) {
    const st = p.c.state;
    if (!st.over && st.pending.p === p.c.seat) p.c.intent(chooseAction(viewForTargets(st), p.c.seat, makeRand(9)));
  }
  await until(() => budi.c.lastSeq > seqBefore, 10_000, 'game continues');

  // Main sampai selesai → hasil akhir untuk semua.
  await until(() => [owner, ani, budi].every(p => p.ends.some(e => e.reason === 'over')), 120_000, 'game over');
  const res = owner.ends.find(e => e.reason === 'over').result;
  assert.ok(res && Array.isArray(res.ranking) && res.ranking.length === 5);
  assert.ok(budi.c.state.over);

  // Main Lagi: pemilik membuka lobby yang sama.
  owner.c.owner('again');
  await until(() => ani.lobbies.length && ani.c.lobby && !ani.c.over, 5000, 'lobby again');
  assert.deepEqual(ani.c.lobby.seats.map(s => s.name), ['Yuyun', 'Ani', 'Budi', 'Bot 1', 'Bot 2']);
  for (const p of [owner, ani, budi]) p.c.leave();
  await until(() => !srv.rooms.get(code), 5000, 'empty room closed');
  const left = openDb(db);
  assert.equal(left.has(code), false, 'closed room removed from SQLite');
  left.close();
});

test('owner leaves → next human becomes owner (lobby and mid-game)', async t => {
  const srv = await start(tmpDb(t));
  t.after(() => srv.close());
  const ref = { port: srv.port };
  const owner = player(ref, 'A', 1), b = player(ref, 'B', 2), c = player(ref, 'C', 3);
  owner.c.create({ name: 'A', avatar: '😎' });
  await until(() => owner.c.status === 'connected', 5000, 'owner');
  b.c.join({ code: owner.c.code, name: 'B', avatar: '🐱' });
  c.c.join({ code: owner.c.code, name: 'C', avatar: '🐶' });
  await until(() => b.c.status === 'connected' && c.c.status === 'connected', 5000, 'joined');
  owner.c.leave();
  await until(() => b.c.isOwner, 5000, 'B owner in lobby');
  assert.deepEqual(b.c.lobby.seats.map(s => s.name), ['B', 'C']);
  assert.equal(c.c.isOwner, false);
  b.c.owner('add_bot');
  b.c.owner('start');
  await until(() => c.c.state, 5000, 'started');
  assert.equal(c.c.state.players.length, 3);
  b.auto = false;
  b.c.leave();
  await until(() => c.c.isOwner, 5000, 'C owner mid-game');
  assert.equal(c.states.at(-1).hostSeat, 1);
});

test('server hardening: static files, healthz, bad first message, unknown room, rate limit, expiry', async t => {
  const db = tmpDb(t);
  const srv = await start(db, 0, { roomLimits: { lobbyIdleMs: 300, sweepMs: 100 } });
  t.after(() => srv.close());
  const base = `http://127.0.0.1:${srv.port}`;
  const h = await (await fetch(base + '/healthz')).json();
  assert.equal(h.ok, true);
  assert.equal(h.version, VERSION);
  for (const [p, st, type] of [['/', 200, 'text/html'], ['/main.html', 200, 'text/html'], ['/src/net/host.js', 200, 'text/javascript'],
    ['/style.css', 200, 'text/css'], ['/package.json', 404], ['/server/main.mjs', 404], ['/tests/server.test.mjs', 404],
    ['/src/%2e%2e/package.json', 404], ['/src/..%2fpackage.json', 404], ['/.git/HEAD', 404], ['/src/', 404]]) {
    const r = await fetch(base + p);
    assert.equal(r.status, st, p);
    if (type) assert.ok(r.headers.get('content-type').startsWith(type), p);
    await r.arrayBuffer();
  }

  const raw = async () => {
    const msgs = [];
    const conn = await wsConnect(`ws://127.0.0.1:${srv.port}/ws`);
    let closed = false;
    conn.onMessage(m => msgs.push(m));
    conn.onClose(() => { closed = true; });
    return { conn, msgs, closed: () => closed };
  };
  const a = await raw();
  a.conn.send({ type: MSG.INTENT, action: { type: 'ROLL' } });
  await until(a.closed, 3000, 'bad first message closes');
  assert.equal(a.msgs[0]?.reason, 'pesan_salah');
  const b = await raw();
  b.conn.send({ type: MSG.HELLO, version: VERSION, code: 'ZZZZZZ', name: 'X' });
  await until(b.closed, 3000, 'unknown room closes');
  assert.equal(b.msgs[0].reason, 'room_tidak_ada');
  const c = await raw();
  c.conn.send({ type: MSG.CREATE, version: VERSION, name: 'Spam' });
  for (let i = 0; i < 200; i++) c.conn.send({ type: MSG.CHAT, text: 'x' + i });
  await until(c.closed, 3000, 'rate limit closes the socket');
  // Room tanpa pemain tersambung kedaluwarsa (lobby 300 ms di tes ini) dan hilang dari SQLite.
  await until(() => srv.rooms.size === 0, 5000, 'expired');
  const d = openDb(db);
  assert.equal(d.loadAll().length, 0);
  d.close();
});
