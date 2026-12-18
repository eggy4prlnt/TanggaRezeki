// client.test.mjs — ClientSession lewat transport memori + jam palsu: gabung, REJECT/END, urutan seq,
// dan pemulihan saat host refresh (host_reconnecting → connected di kursi yang sama, atau ended setelah 60 detik).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession } from '../src/net/host.js';
import { ClientSession, CLIENT, clientKey } from '../src/net/client.js';
import { MSG, hostPeerId } from '../src/net/protocol.js';
import { PEER_PREFIX } from '../src/config.js';
import { chooseAction } from '../src/core/bot.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock, memStorage } from './net-helpers.mjs';

const CODE = 'ABCDEF';

// Lingkungan: satu net memori, satu host, jam dan storage bersama (klien dan host memakai storage terpisah).
function setup({ settings } = {}) {
  const net = createMemoryNet(), clock = fakeClock();
  const hostStorage = memStorage();
  const host = new HostSession({ transport: net.hostTransport, storage: hostStorage, clock, rand: makeRand(1),
    botDelayMs: 0, hostPlayer: { name: 'Host', avatar: '😎' }, code: CODE });
  if (settings) host.setSettings(settings);
  const env = { net, clock, hostStorage, host, attempts: [], conns: [], hostDown: false };
  // connect yang dicatat; saat hostDown, gagal seperti PeerJS 'peer-unavailable'.
  env.connector = who => ({ code, hostGen }) => {
    env.attempts.push({ who, at: clock.now(), code, hostGen });
    if (env.hostDown) throw new Error('peer-unavailable');
    const conn = net.connect();
    env.conns.push({ who, conn });
    return conn;
  };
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

// Host "refresh": tab ditutup (semua koneksi putus), lalu dipulihkan dari simpanan setelah `downMs`.
function crashHost(env) {
  env.host.dispose();
  env.hostDown = true;
  env.net.dropAll();
}
function restoreHost(env) {
  env.hostDown = false;
  env.host = HostSession.restore({ transport: env.net.hostTransport, storage: env.hostStorage, clock: env.clock,
    rand: makeRand(9), botDelayMs: 0 });
  assert.ok(env.host, 'host restored');
}

test('hostPeerId format', () => {
  assert.equal(hostPeerId('ABCDEF', 0), PEER_PREFIX + 'ABCDEF-0');
  assert.equal(hostPeerId('XYZ234', 3), 'tangga-rezeki-v1-XYZ234-3');
});

test('join: connected, seat and token stored, lobby received, answers PING', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.deepEqual(ani.statuses, ['connecting', 'connected']);
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
  const saved = ani.storage.get(clientKey(CODE));
  assert.equal(clientKey(CODE), 'tr.client.v1.ABCDEF');
  assert.equal(typeof saved.token, 'string');
  assert.equal(saved.token, env.host.snapshot().tokens[1]);
  assert.deepEqual(ani.lobbies.at(-1).seats.map(s => s.name), ['Host', 'Ani']);
  assert.equal(env.attempts[0].hostGen, 0);
  // PONG: host tidak memutus klien yang diam (batas host 20 detik).
  env.clock.advance(45_000);
  assert.equal(ani.c.status, 'connected');
  assert.equal(env.host.lobby.seats[1].online, true);
  // intent/chat sampai ke host.
  ani.c.chat('halo');
  assert.deepEqual(ani.chats.at(-1), { type: MSG.CHAT, seat: 1, text: 'halo' });
  env.host.start();
  assert.equal(ani.states.length, 1);
  assert.equal(ani.c.state.players.length, 2);
});

test('REJECT is forwarded to on(reject) and the session ends', () => {
  const env = setup({ settings: { password: 'kunci' } });
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱', password: 'salah' });
  assert.deepEqual(ani.rejects, [{ type: MSG.REJECT, reason: 'password_salah' }]);
  assert.equal(ani.c.status, 'ended');
  assert.equal(ani.storage.get(clientKey(CODE)), null);
  env.clock.advance(70_000);
  assert.equal(env.attempts.length, 1, 'no retries after a reject');
  // Bisa mencoba lagi dengan password benar.
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱', password: 'kunci' });
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
});

test('host refresh: host_reconnecting, retry every 3 s, back to connected on the same seat', () => {
  const env = setup();
  const ani = newClient(env), budi = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  budi.c.join({ code: CODE, name: 'Budi', avatar: '🐶' });
  env.host.start();
  const seqBefore = budi.c.state && budi.states.at(-1).seq;
  const nAttempts = env.attempts.length;

  crashHost(env);
  assert.equal(ani.c.status, 'host_reconnecting');
  assert.equal(budi.c.status, 'host_reconnecting');
  env.clock.advance(10_000);
  const aniWho = env.attempts[0].who;
  const tries = env.attempts.slice(nAttempts).filter(a => a.who === aniWho).map(a => a.at);
  assert.ok(tries.length >= 3, `retries happened (${tries.length})`);
  for (let i = 1; i < tries.length; i++) assert.equal(tries[i] - tries[i - 1], CLIENT.retryMs);
  assert.equal(CLIENT.retryMs, 3000);
  assert.ok(env.attempts.slice(nAttempts).every(a => a.code === CODE && a.hostGen === 0));

  restoreHost(env);
  env.clock.advance(3_000);
  assert.equal(ani.c.status, 'connected');
  assert.equal(budi.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
  assert.equal(budi.c.seat, 2);
  assert.deepEqual(ani.statuses, ['connecting', 'connected', 'host_reconnecting', 'connected']);
  assert.ok(budi.states.at(-1).seq > seqBefore, 'fresh STATE after reconnect');
  assert.deepEqual(budi.states.at(-1).online, [true, true, true]);
  // Masih bermain: aksi klien diterima host baru. Host memainkan pendingnya sampai giliran jatuh ke klien.
  const trand = makeRand(3);
  for (let i = 0; i < 50 && env.host.state.pending.p === 0; i++) env.host.localIntent(chooseAction(env.host.state, 0, trand));
  const p = env.host.state.pending.p;
  assert.ok(p === 1 || p === 2, 'pending belongs to a client');
  const who = [null, ani, budi][p];
  const before = structuredClone(env.host.state.pending), seqB = who.c.lastSeq;
  assert.equal(who.c.intent(chooseAction(env.host.state, p, trand)), true);
  assert.notDeepEqual(env.host.state.pending, before, 'host applied the client intent');
  assert.ok(who.c.lastSeq > seqB, 'client received the resulting STATE');
  // Tidak ada percobaan lagi setelah tersambung.
  const n = env.attempts.length;
  env.clock.advance(70_000);
  assert.equal(env.attempts.length, n);
  assert.equal(ani.c.status, 'connected');
});

test('host refresh where the old id still answers but nobody replies: attempt times out and retries', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.host.start();
  env.host.dispose();          // host mati tapi transport memori masih menerima koneksi (tak ada WELCOME)
  env.net.dropAll();
  assert.equal(ani.c.status, 'host_reconnecting');
  env.clock.advance(CLIENT.welcomeMs + CLIENT.retryMs + 1);
  assert.ok(env.attempts.length >= 3, 'stuck attempt abandoned and retried');
  restoreHost(env);
  env.clock.advance(CLIENT.welcomeMs + CLIENT.retryMs + 1);
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
  // Koneksi yang macet ditutup klien; hanya koneksi terakhir yang hidup, dan host melihat satu koneksi untuk kursi 1.
  const mine = env.conns.filter(c => c.who === env.attempts[0].who).map(c => c.conn);
  assert.ok(mine.length >= 3);
  assert.deepEqual(mine.map(c => c.open), [...mine.slice(0, -1).map(() => false), true]);
  const live = [...env.host.conns].filter(c => c.seat === env.host.seats[1] && !c.dead && c.conn.open);
  assert.equal(live.length, 1);
});

test('host never comes back: ended 60 s after the last host message, no more retries', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.host.start();
  env.clock.advance(1_000);    // PING terakhir bisa sedikit sebelum host mati
  const last = ani.c.lastMsgAt;
  crashHost(env);
  assert.ok(env.clock.now() > last, 'crash happens after the last message');
  env.clock.advance(last + 59_999 - env.clock.now());
  assert.equal(ani.c.status, 'host_reconnecting');
  env.clock.advance(1);
  assert.equal(ani.c.status, 'ended');
  assert.deepEqual(ani.ends, [{ reason: 'host_hilang' }]);
  assert.equal(CLIENT.giveUpMs, 60_000);
  const n = env.attempts.length;
  env.clock.advance(60_000);
  assert.equal(env.attempts.length, n);
  ani.c.intent({ type: 'ROLL', p: 1 }); // tidak melempar walau sudah berakhir
});

test('silent host (no PING for 10 s) is treated as disconnected', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.host.start();
  env.host.dispose();          // berhenti mengirim PING; koneksi tidak ditutup (WebRTC sering begitu)
  env.hostDown = true;
  env.clock.advance(CLIENT.silenceMs - 2_000);
  assert.equal(ani.c.status, 'connected');
  env.clock.advance(4_000);
  assert.equal(ani.c.status, 'host_reconnecting');
});

test('R10: silent host — the 60 s window counts from the last message, not from detection', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.host.start();
  env.host.dispose();
  env.hostDown = true;
  const last = ani.c.lastMsgAt;
  env.clock.advance(CLIENT.silenceMs + CLIENT.checkMs);
  assert.equal(ani.c.status, 'host_reconnecting');
  env.clock.advance(last + CLIENT.giveUpMs - 1 - env.clock.now());
  assert.equal(ani.c.status, 'host_reconnecting');
  env.clock.advance(1);
  assert.equal(ani.c.status, 'ended', 'ended exactly 60 s after the last host message');
  assert.deepEqual(ani.ends, [{ reason: 'host_hilang' }]);
});

test('slow connect (longer than direct + relay timeouts) still succeeds within the window', async () => {
  const env = setup();
  const SLOW = 25_000;         // > 2 × PeerJS connectMs (10 s): langsung gagal, relay berhasil
  const connect = args => new Promise(resolve => env.clock.setTimeout(() => resolve(env.connector('slow')(args)), SLOW));
  const ani = newClient(env, memStorage(), connect);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.clock.advance(SLOW - 1);
  await new Promise(r => setImmediate(r));
  assert.equal(ani.c.status, 'connecting');
  env.clock.advance(1);
  await new Promise(r => setImmediate(r));
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 1);
  assert.equal(env.attempts.length, 1, 'no competing attempt while the first is still opening');
  assert.equal(env.conns[0].conn.open, true);
});

test('client page refresh: a new session with the same storage reclaims its seat mid-game', () => {
  const env = setup();
  const storage = memStorage();
  const ani = newClient(env, storage);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.host.start();
  ani.c.leave();
  assert.equal(ani.c.status, 'ended');
  const again = newClient(env, storage);
  again.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.equal(again.c.status, 'connected');
  assert.equal(again.c.seat, 1);
  assert.equal(again.rejects.length, 0);
  assert.equal(again.c.state.players[1].name, 'Ani');
});

test('END from host: end event, status ended, token forgotten, no reconnect', () => {
  const env = setup();
  const ani = newClient(env);
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  env.host.removeSeat(1);
  assert.deepEqual(ani.ends, [{ reason: 'dikeluarkan' }]);
  assert.equal(ani.c.status, 'ended');
  assert.equal(ani.storage.get(clientKey(CODE)), null);
  const n = env.attempts.length;
  env.clock.advance(10_000);
  assert.equal(env.attempts.length, n);
});

// Host tiruan untuk mengatur seq/hostGen/over secara langsung.
function fakeHost(net) {
  const h = { conns: [], msgs: [] };
  net.hostTransport.onConnection(conn => {
    h.conns.push(conn);
    conn.onMessage(m => h.msgs.push(m));
  });
  h.send = m => h.conns.at(-1).send(m);
  return h;
}

test('STATE ordering: older or equal seq ignored, newer hostGen resets seq; over = game end but still connected', () => {
  const net = createMemoryNet(), clock = fakeClock();
  const h = fakeHost(net);
  const ani = newClient({ clock }, memStorage(), () => net.connect());
  ani.c.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.equal(h.msgs[0].type, MSG.HELLO);
  assert.equal(h.msgs[0].name, 'Ani');
  assert.equal(h.msgs[0].token, undefined);
  h.send({ type: MSG.WELCOME, seat: 1, token: 'TOK', code: CODE });
  const st = (seq, hostGen = 0, over = false) => ({ type: MSG.STATE, seq, hostGen, succession: [1], timerMs: null,
    online: [true, true], events: [], state: { over, result: over ? { reason: 'finish', ranking: [1, 0] } : null, n: seq } });
  h.send(st(5));
  h.send(st(3));
  h.send(st(5));
  h.send(st(7));
  assert.deepEqual(ani.states.map(m => m.seq), [5, 7]);
  h.send(st(1, 1));            // host baru (Task 10b): seq mulai ulang
  h.send(st(99, 0));           // host lama yang basi
  h.send(st(2, 1));
  assert.deepEqual(ani.states.map(m => [m.hostGen, m.seq]), [[0, 5], [0, 7], [1, 1], [1, 2]]);
  assert.equal(ani.c.hostGen, 1);
  assert.equal(ani.storage.get(clientKey(CODE)).hostGen, 1, 'hostGen remembered for page refresh');
  h.send({ type: MSG.PING });
  assert.equal(h.msgs.at(-1).type, MSG.PONG);
  h.send(st(3, 1, true));
  assert.equal(ani.c.status, 'connected', 'results stay visible');
  assert.deepEqual(ani.ends, [{ reason: 'over', result: { reason: 'finish', ranking: [1, 0] } }]);
  h.send(st(4, 1, true));
  assert.equal(ani.ends.length, 1);
  // Setelah game selesai, putusnya host tidak memicu penyambungan ulang.
  h.conns.at(-1).close();
  assert.equal(ani.c.status, 'ended');
  clock.advance(10_000);
  assert.ok(!ani.statuses.includes('host_reconnecting'));
});

test('async connect (Promise) works and hostGen from storage is used on rejoin', async () => {
  const net = createMemoryNet(), clock = fakeClock();
  const h = fakeHost(net), storage = memStorage(), calls = [];
  storage.set(clientKey(CODE), { token: 'TOK', seat: 2, hostGen: 1 });
  const ani = newClient({ clock }, storage, args => { calls.push(args); return Promise.resolve(net.connect()); });
  ani.c.join({ code: 'abcdef', name: 'Ani', avatar: '🐱' });
  assert.equal(ani.c.status, 'connecting');
  await new Promise(r => setImmediate(r));
  assert.deepEqual(calls[0], { code: CODE, hostGen: 1 });
  assert.equal(h.msgs[0].token, 'TOK');
  h.send({ type: MSG.WELCOME, seat: 2, token: 'TOK', code: CODE });
  assert.equal(ani.c.status, 'connected');
  assert.equal(ani.c.seat, 2);
});

test('initial join to a room that does not exist gives up', () => {
  const env = setup();
  env.hostDown = true;
  const ani = newClient(env);
  ani.c.join({ code: 'ZZZZZZ', name: 'Ani', avatar: '🐱' });
  assert.equal(ani.c.status, 'connecting');
  assert.equal(CLIENT.joinGiveUpMs, 30_000);   // R9
  env.clock.advance(CLIENT.joinGiveUpMs - 1);
  assert.equal(ani.c.status, 'connecting');
  env.clock.advance(1);
  assert.equal(ani.c.status, 'ended');
  assert.deepEqual(ani.ends, [{ reason: 'tidak_terhubung' }]);
});
