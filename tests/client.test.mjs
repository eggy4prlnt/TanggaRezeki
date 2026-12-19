// client.test.mjs — ClientSession lewat transport memori + jam palsu: gabung/buat, REJECT/END, urutan seq,
// dan penyambungan ulang saat koneksi/server putus (reconnecting → connected di kursi yang sama, atau ended).
// R42: server = HostSession tanpa pemain lokal; pemilik room ("Host") adalah klien pertama.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession } from '../src/net/host.js';
import { ClientSession, CLIENT, clientKey } from '../src/net/client.js';
import { MSG } from '../src/net/protocol.js';
import { chooseAction } from '../src/core/bot.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock, memStorage } from './net-helpers.mjs';

const CODE = 'ABCDEF';

// Lingkungan: satu net memori, satu host (server), jam bersama; pemilik room "Host" sudah duduk di kursi 0.
function setup({ settings } = {}) {
  const net = createMemoryNet(), clock = fakeClock();
  const host = new HostSession({ transport: net.hostTransport, clock, rand: makeRand(1), botDelayMs: 0, code: CODE });
  const env = { net, clock, host, attempts: [], conns: [], hostDown: false };
  // connect yang dicatat; saat hostDown, gagal seperti server yang tidak bisa dihubungi.
  env.connector = who => ({ code }) => {
    env.attempts.push({ who, at: clock.now(), code });
    if (env.hostDown) throw new Error('ECONNREFUSED');
    const conn = net.connect();
    env.conns.push({ who, conn });
    return conn;
  };
  env.owner = newClient(env);
  env.owner.c.join({ code: CODE, name: 'Host', avatar: '😎' });
  if (settings) host.setSettings(settings);
  return env;
}

let clientNo = 0;
function newClient(env, storage = memStorage(), connect = env.connector(++clientNo)) {
  const c = new ClientSession({ connect, storage, clock: env.clock });
  const rec = { c, storage, statuses: [], states: [], lobbies: [], rejects: [], ends: [], chats: [] };
  c.on('status', s => rec.statuses.push(s));
  c.on('state', m => rec.states.push(m));
  c.on('lobby', m => rec.lobbies.push(m));
  c.on('reject', m => rec.rejects.push(m));
  c.on('end', m => rec.ends.push(m));
  c.on('chat', m => rec.chats.push(m));
  return rec;
}

// Server mati (semua koneksi putus) lalu dinyalakan lagi dari snapshot (SQLite).
function crashHost(env) {
  env.snap = JSON.parse(JSON.stringify(env.host.snapshot()));
  env.host.dispose();
  env.hostDown = true;
  env.net.dropAll();
}
function restoreHost(env) {
  env.hostDown = false;
  env.host = new HostSession({ transport: env.net.hostTransport, clock: env.clock, rand: makeRand(9), botDelayMs: 0,
    snapshot: env.snap });
}

test('join: connected, seat and token stored, lobby received, answers PING', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.deepEqual(ani.statuses, ['connecting', 'connected']);
  assert.equal(ani.c.seat, 1);
  assert.equal(ani.c.isOwner, false);
  assert.equal(env.owner.c.isOwner, true);
  const saved = ani.storage.get(clientKey(CODE));
  assert.equal(clientKey(CODE), 'tr.client.v1.ABCDEF');
  assert.equal(typeof saved.token, 'string');
  assert.equal(saved.token, ani.c.token);
  assert.deepEqual(ani.lobbies.at(-1).seats.map(s => s.name), ['Host', 'Ani']);
  env.clock.advance(45_000);
  assert.equal(ani.c.status, 'connected', 'PONG keeps the connection');
  assert.equal(env.host.lobby.seats[1].online, true);
  ani.c.chat('halo');
  assert.deepEqual(ani.chats.at(-1), { type: MSG.CHAT, seat: 1, text: 'halo' });
  env.owner.c.owner('start');
  assert.equal(ani.states.length, 1);
  assert.equal(ani.c.state.players.length, 2);
});

test('create(): CREATE goes out first, WELCOME brings the room code', () => {
  const net = createMemoryNet(), clock = fakeClock();
  const got = [];
  net.hostTransport.onConnection(conn => conn.onMessage(m => {
    got.push(m);
    if (m.type === MSG.CREATE) conn.send({ type: MSG.WELCOME, seat: 0, token: 'TOK', code: 'NEW234' });
  }));
  const st = memStorage();
  const c = new ClientSession({ connect: () => net.connect(), storage: st, clock });
  c.create({ name: 'Ani', avatar: '🐱' });
  assert.equal(got[0].type, MSG.CREATE);
  assert.equal(got[0].code, undefined);
  assert.equal(c.status, 'connected');
  assert.equal(c.code, 'NEW234');
  assert.equal(st.get(clientKey('NEW234')).token, 'TOK');
});

test('REJECT is forwarded to on(reject) and the session ends', () => {
  const env = setup({ settings: { password: 'kunci' } });
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱', password: 'salah' });
  assert.deepEqual(ani.rejects, [{ type: MSG.REJECT, reason: 'password_salah' }]);
  assert.equal(ani.c.status, 'ended');
  assert.equal(ani.storage.get(clientKey(CODE)), null);
  const n = env.attempts.length;
  env.clock.advance(70_000);
  assert.equal(env.attempts.length, n, 'no retries after a reject');
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱', password: 'kunci' });
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
});

test('server restart: reconnecting with backoff, back to connected on the same seat, game continues', () => {
  const env = setup();
  const ani = newClient(env), budi = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  budi.c.join({ code: CODE, name: 'Budi', avatar: '🐶' });
  env.owner.c.owner('start');
  const seqBefore = budi.states.at(-1).seq;
  const nAttempts = env.attempts.length;

  crashHost(env);
  assert.equal(ani.c.status, 'reconnecting');
  assert.equal(budi.c.status, 'reconnecting');
  env.clock.advance(20_000);
  const aniWho = env.attempts.find(a => a.at >= 0 && a.who !== env.attempts[0].who).who;
  const tries = env.attempts.slice(nAttempts).filter(a => a.who === aniWho).map(a => a.at);
  assert.ok(tries.length >= 4, `retries happened (${tries.length})`);
  const gaps = tries.slice(1).map((t, i) => t - tries[i]);
  assert.deepEqual(gaps.slice(0, 4), [1000, 2000, 4000, 8000], 'exponential backoff');
  assert.ok(gaps.every(g => g <= CLIENT.retryMaxMs));
  assert.ok(env.attempts.slice(nAttempts).every(a => a.code === CODE));

  restoreHost(env);
  env.clock.advance(CLIENT.retryMaxMs);
  for (const r of [env.owner, ani, budi]) assert.equal(r.c.status, 'connected');
  assert.deepEqual([env.owner.c.seat, ani.c.seat, budi.c.seat], [0, 1, 2]);
  assert.deepEqual(ani.statuses, ['connecting', 'connected', 'reconnecting', 'connected']);
  assert.ok(budi.states.at(-1).seq > seqBefore, 'fresh STATE after reconnect');
  assert.deepEqual(budi.states.at(-1).online, [true, true, true]);
  assert.equal(env.owner.c.isOwner, true, 'owner keeps the room after a restart');
  // Masih bermain: aksi klien diterima server baru.
  const trand = makeRand(3);
  for (let i = 0; i < 50 && env.host.state.pending.p === 0; i++) env.owner.c.intent(chooseAction(env.host.state, 0, trand));
  const p = env.host.state.pending.p;
  const who = [null, ani, budi][p];
  const before = structuredClone(env.host.state.pending), seqB = who.c.lastSeq;
  assert.equal(who.c.intent(chooseAction(env.host.state, p, trand)), true);
  assert.notDeepEqual(env.host.state.pending, before, 'server applied the client intent');
  assert.ok(who.c.lastSeq > seqB, 'client received the resulting STATE');
  const n = env.attempts.length;
  env.clock.advance(70_000);
  assert.equal(env.attempts.length, n, 'no attempts once connected');
});

test('attempt that opens but never gets WELCOME times out and retries', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.owner.c.owner('start');
  env.snap = JSON.parse(JSON.stringify(env.host.snapshot()));
  env.host.dispose();          // server macet: koneksi diterima tapi tidak ada WELCOME
  env.net.dropAll();
  assert.equal(ani.c.status, 'reconnecting');
  env.clock.advance(CLIENT.welcomeMs + CLIENT.retryMaxMs);
  assert.ok(env.attempts.filter(a => a.who === env.conns.at(-1).who).length >= 2, 'stuck attempt abandoned and retried');
  restoreHost(env);
  env.clock.advance(CLIENT.welcomeMs + CLIENT.retryMaxMs);
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
});

test('server never comes back: ended giveUpMs after the last message, no more retries', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.owner.c.owner('start');
  env.clock.advance(1_000);
  const last = ani.c.lastMsgAt;
  crashHost(env);
  env.clock.advance(last + CLIENT.giveUpMs - 1 - env.clock.now());
  assert.equal(ani.c.status, 'reconnecting');
  env.clock.advance(1);
  assert.equal(ani.c.status, 'ended');
  assert.deepEqual(ani.ends, [{ reason: 'server_hilang' }]);
  const n = env.attempts.length;
  env.clock.advance(60_000);
  assert.equal(env.attempts.length, n);
  ani.c.intent({ type: 'ROLL', p: 1 }); // tidak melempar walau sudah berakhir
});

test('silent server (no PING for 10 s) is treated as disconnected', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.owner.c.owner('start');
  env.host.dispose();          // berhenti mengirim PING; koneksi tidak ditutup
  env.hostDown = true;
  env.clock.advance(CLIENT.silenceMs - 2_000);
  assert.equal(ani.c.status, 'connected');
  env.clock.advance(4_000);
  assert.equal(ani.c.status, 'reconnecting');
});

test('client page refresh: a new session with the same storage reclaims its seat mid-game', () => {
  const env = setup();
  const storage = memStorage();
  const ani = newClient(env, storage);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.owner.c.owner('start');
  ani.c.conn.close();          // tab di-refresh
  const again = newClient(env, storage);
  again.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.equal(again.c.status, 'connected');
  assert.equal(again.c.seat, 1);
  assert.equal(again.rejects.length, 0);
  assert.equal(again.c.state.players[1].name, 'Ani');
});

test('leave(): LEAVE reaches the server; mid-game token kept so the link brings you back', () => {
  const env = setup();
  const storage = memStorage();
  const ani = newClient(env, storage);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.owner.c.owner('start');
  ani.c.leave();
  assert.equal(ani.c.status, 'ended');
  assert.equal(env.host.state.players[1].autopilot, true);
  assert.ok(storage.get(clientKey(CODE))?.token, 'token kept during a running game');
  const again = newClient(env, storage);
  again.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.equal(again.c.seat, 1);
  assert.equal(env.host.state.players[1].autopilot, false);
});

test('END from server: end event, status ended, token forgotten, no reconnect', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.owner.c.owner('remove', { seat: 1 });
  assert.deepEqual(ani.ends, [{ reason: 'dikeluarkan' }]);
  assert.equal(ani.c.status, 'ended');
  assert.equal(ani.storage.get(clientKey(CODE)), null);
  const n = env.attempts.length;
  env.clock.advance(10_000);
  assert.equal(env.attempts.length, n);
});

// Server tiruan untuk mengatur seq/over secara langsung.
function fakeHost(net) {
  const h = { conns: [], msgs: [] };
  net.hostTransport.onConnection(conn => {
    h.conns.push(conn);
    conn.onMessage(m => h.msgs.push(m));
  });
  h.send = m => h.conns.at(-1).send(m);
  return h;
}

test('STATE ordering: older or equal seq ignored; over = game end but still connected', () => {
  const net = createMemoryNet(), clock = fakeClock();
  const h = fakeHost(net);
  const ani = newClient({ clock }, memStorage(), () => net.connect());
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.equal(h.msgs[0].type, MSG.HELLO);
  assert.equal(h.msgs[0].code, CODE);
  assert.equal(h.msgs[0].token, undefined);
  h.send({ type: MSG.WELCOME, seat: 1, token: 'TOK', code: CODE });
  const st = (seq, over = false) => ({ type: MSG.STATE, seq, hostSeat: 0, timerMs: null,
    online: [true, true], events: [], state: { over, result: over ? { reason: 'finish', ranking: [1, 0] } : null, n: seq } });
  h.send(st(5));
  h.send(st(3));
  h.send(st(5));
  h.send(st(7));
  assert.deepEqual(ani.states.map(m => m.seq), [5, 7]);
  h.send({ type: MSG.PING });
  assert.equal(h.msgs.at(-1).type, MSG.PONG);
  h.send(st(8, true));
  assert.equal(ani.c.status, 'connected', 'results stay visible');
  assert.deepEqual(ani.ends, [{ reason: 'over', result: { reason: 'finish', ranking: [1, 0] } }]);
  h.send(st(9, true));
  assert.equal(ani.ends.length, 1);
  h.conns.at(-1).close();
  assert.equal(ani.c.status, 'ended', 'no reconnect after the game is over');
  clock.advance(10_000);
  assert.ok(!ani.statuses.includes('reconnecting'));
});

test('async connect (Promise) works and the stored token is used on rejoin', async () => {
  const net = createMemoryNet(), clock = fakeClock();
  const h = fakeHost(net), storage = memStorage(), calls = [];
  storage.set(clientKey(CODE), { token: 'TOK', seat: 2 });
  const ani = newClient({ clock }, storage, args => { calls.push(args); return Promise.resolve(net.connect()); });
  ani.c.join({ code: 'abcdef', name: 'Ani', avatar: '🐱' });
  assert.equal(ani.c.status, 'connecting');
  await new Promise(r => setImmediate(r));
  assert.deepEqual(calls[0], { code: CODE });
  assert.equal(h.msgs[0].token, 'TOK');
  h.send({ type: MSG.WELCOME, seat: 2, token: 'TOK', code: CODE });
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 2);
});

test('initial join while the server is unreachable gives up after joinGiveUpMs', () => {
  const env = setup();
  env.hostDown = true;
  const ani = newClient(env);
  ani.c.join({ code: 'ZZZZZZ', name: 'Ani', avatar: '🐱' });
  assert.equal(ani.c.status, 'connecting');
  env.clock.advance(CLIENT.joinGiveUpMs - 1);
  assert.equal(ani.c.status, 'connecting');
  env.clock.advance(1);
  assert.equal(ani.c.status, 'ended');
  assert.deepEqual(ani.ends, [{ reason: 'tidak_terhubung' }]);
});
