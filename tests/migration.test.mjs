// migration.test.mjs — pindah host otomatis (spec §6.6) lewat transport memori dengan banyak ID peer + jam palsu.
// Pemain: A = host (kursi 0), B = cadangan 1 (kursi 1), C = cadangan 2 (kursi 2), D (kursi 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession, STORAGE_KEY, HOST } from '../src/net/host.js';
import { ClientSession, clientKey } from '../src/net/client.js';
import { takeoverDelayMs, nextHostGen, takeOver, resumeHost, MIGRATION } from '../src/net/migration.js';
import { MSG, hostPeerId } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { chooseAction } from '../src/core/bot.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock, memStorage } from './net-helpers.mjs';

const CODE = 'QWE234';
const pid = g => hostPeerId(CODE, g);
const BOT_MS = 900;

function makeWorld({ clients = ['Budi', 'Cici', 'Dodi'], bots = 0, seed = 1 } = {}) {
  const net = createMemoryNet(), clock = fakeClock();
  const w = { net, clock, people: {}, seed };
  const A = { name: 'Ani', storage: memStorage(), statesSeen: [] };
  A.transport = net.listen(pid(0));
  A.connect = connector(w, A);
  A.host = new HostSession({ transport: A.transport, storage: A.storage, clock, rand: makeRand(seed), botDelayMs: BOT_MS,
    hostPlayer: { name: 'Ani', avatar: '😎' }, code: CODE, connect: A.connect });
  A.host.setSettings({ turnSec: 60 });
  w.A = A;
  w.people.A = A;
  for (const [i, name] of clients.entries()) w.people['BCDEFGH'[i]] = addClient(w, name);
  for (let i = 0; i < bots; i++) A.host.addBot();
  return w;
}

function connector(w, p) {
  p.attempts = [];
  return ({ code, hostGen }) => {
    p.attempts.push({ at: w.clock.now(), hostGen });
    if (p.cut) throw new Error('network down');
    return w.net.connect(hostPeerId(code, hostGen));
  };
}

// Klien dengan UI yang sanggup menjadi host (mendengarkan become_host lalu memanggil takeOver).
function addClient(w, name, { storage = memStorage(), join = true } = {}) {
  const p = { name, storage, statuses: [], states: [], ends: [], becomes: [], host: null };
  p.connect = connector(w, p);
  // Sinyal (server PeerJS) milik pemain ini tersambung selama jaringannya tidak putus.
  p.c = new ClientSession({ connect: p.connect, storage, clock: w.clock, signalingOk: () => !p.cut });
  p.c.on('status', s => p.statuses.push(s));
  p.c.on('state', m => p.states.push(m));
  p.c.on('end', m => p.ends.push(m));
  p.c.on('become_host', ({ snapshot, hostGen }) => {
    p.becomes.push({ at: w.clock.now(), hostGen });
    p.host = takeOver({ snapshot, hostGen, mySeat: p.c.seat, listen: g => w.net.listen(pid(g)), storage,
      clock: w.clock, rand: makeRand(w.seed + 50), botDelayMs: BOT_MS, connect: p.connect, client: p.c });
  });
  if (join) p.c.join({ code: CODE, name, avatar: '🙂' });
  return p;
}

// Mulai game dan mainkan giliran host sendiri sampai pending berupa giliran ('turn') milik klien manusia,
// supaya state tidak berubah sendiri (timer manusia 60 detik) selama skenario.
function startGame(w) {
  w.A.host.start();
  const r = makeRand(7);
  for (let i = 0; i < 200; i++) {
    const s = w.A.host.state, pend = s.pending;
    if (pend.p !== 0 && pend.kind === 'turn' && !s.players[pend.p].bot) break;
    if (pend.p === 0) w.A.host.localIntent(chooseAction(s, 0, r));
    else w.clock.advance(BOT_MS);
  }
  const pend = w.A.host.state.pending;
  assert.ok(pend.p !== 0 && pend.kind === 'turn', 'pending turn belongs to a client');
}

// Tab host ditutup (pagehide): host berhenti lewat onClosing, ID dilepas, lalu koneksi putus satu per satu.
// Simpanan lokal tetap ada.
function closeHostTab(p) {
  p.host.transport.destroy();
  assert.equal(p.host.disposed, true);
}

const strip = st => ({ pos: st.players.map(x => x.pos), turn: st.turn, round: st.round, pending: st.pending,
  traps: st.traps, owners: st.owners });

test('constants: takeover delays and hostGen', () => {
  assert.equal(takeoverDelayMs(0), 20_000);
  assert.equal(takeoverDelayMs(1), 30_000);
  assert.equal(nextHostGen(0), 1);
  assert.equal(nextHostGen(4), 5);
});

test('memory net: one listener per peer id, ids reusable after destroy', () => {
  const net = createMemoryNet();
  const t0 = net.listen('x-0');
  assert.throws(() => net.listen('x-0'), /unavailable-id/);
  assert.throws(() => net.connect('x-1'), /peer-unavailable/);
  const got = [];
  t0.onConnection(c => { got.push(c); c.onMessage(m => c.send({ echo: m.n })); });
  const c = net.connect('x-0');
  const replies = [];
  c.onMessage(m => replies.push(m));
  c.send({ n: 1 });
  assert.deepEqual(replies, [{ echo: 1 }]);
  assert.deepEqual(net.ids(), ['x-0']);
  t0.destroy();
  assert.equal(c.open, false, 'destroy closes its connections');
  assert.deepEqual(net.ids(), []);
  net.listen('x-0');
});

test('takeover after 20s: B becomes host hostGen 1 from the last snapshot, C and D follow on the same seats', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  w.clock.advance(5_000);
  const snapState = structuredClone(A.host.state);
  const lastSeqC = C.c.lastSeq;
  assert.deepEqual(B.c.succession, [1, 2]);
  assert.ok(B.c.backup && C.c.backup && !D.c.backup, 'snapshots only to the 2 backups');

  closeHostTab(A);
  for (const p of [B, C, D]) assert.equal(p.c.status, 'host_reconnecting');
  const last = B.c.lastMsgAt;
  w.clock.advance(last + 20_000 - 1 - w.clock.now());
  assert.equal(B.becomes.length, 0, 'not before 20 s');
  assert.equal(B.c.status, 'host_reconnecting');
  w.clock.advance(1);
  assert.deepEqual(B.becomes, [{ at: last + 20_000, hostGen: 1 }]);
  assert.ok(B.statuses.includes('host_migrating'));
  assert.equal(B.host.hostGen, 1);
  assert.equal(B.host.hostSeat, 1);
  assert.equal(typeof B.host.connect, 'function', 'new host can probe for a higher gen too (R13)');
  assert.deepEqual(w.net.ids(), [pid(1)]);

  w.clock.advance(3_000);
  for (const [p, seat] of [[C, 2], [D, 3]]) {
    assert.equal(p.c.status, 'connected');
    assert.equal(p.c.seat, seat);
    assert.equal(p.c.hostGen, 1);
  }
  const first = C.states.find(m => m.hostGen === 1);
  assert.ok(first.seq > lastSeqC, 'seq keeps increasing across the migration');
  assert.deepEqual(strip(first.state), strip(snapState), 'new host continues from the snapshot');
  assert.equal(first.state.players[0].autopilot, true, 'old host seat on autopilot');
  assert.deepEqual(D.states.at(-1).online, [false, true, true, true]);
  assert.equal(C.storage.get(clientKey(CODE)).hostGen, 1, 'refresh goes to the new host');
  assert.equal(B.storage.get(STORAGE_KEY).hostGen, 1, 'new host saves for its own refresh');
  assert.ok(!C.becomes.length && !D.becomes.length, 'only one takeover');
  // Game lanjut: pemain pending bisa beraksi di host baru.
  const p = B.host.state.pending.p, who = [null, null, C, D][p];
  if (who) {
    const before = who.c.lastSeq;
    assert.equal(who.c.intent({ type: 'ROLL', p }), true);
    assert.ok(who.c.lastSeq > before);
  }
});

test('refresh within 20s keeps original host: A restored at 10 s, everyone back to A, no migration', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  closeHostTab(A);
  w.clock.advance(10_000);
  let host = null, client = null;
  const ctl = resumeHost({ storage: A.storage, clock: w.clock, rand: makeRand(3), botDelayMs: BOT_MS,
    listen: g => w.net.listen(pid(g)), connect: A.connect, onHost: h => { host = h; }, onClient: c => { client = c; } });
  assert.ok(host, 'restored as host');
  assert.equal(client, null);
  assert.equal(ctl.role, 'host');
  assert.equal(host.hostGen, 0);
  assert.ok(A.attempts.some(a => a.hostGen === 1), 'tried hostGen 1 first');
  assert.ok(A.attempts.every(a => a.hostGen >= 1), 'never connects to its own old id');
  w.clock.advance(3_000);
  for (const p of [B, C, D]) { assert.equal(p.c.status, 'connected'); assert.equal(p.c.hostGen, 0); }
  w.clock.advance(60_000);
  for (const p of [B, C, D]) { assert.equal(p.c.status, 'connected'); assert.equal(p.becomes.length, 0); }
  assert.deepEqual(w.net.ids(), [pid(0)]);
  assert.equal(host.state.players[1].autopilot, false);
});

test('second backup takes over at 30 s when A and B are both gone', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  closeHostTab(A);
  B.c.leave();                         // tab B juga ditutup
  const last = C.c.lastMsgAt;
  w.clock.advance(last + 30_000 - 1 - w.clock.now());
  assert.equal(C.becomes.length, 0);
  w.clock.advance(1);
  assert.deepEqual(C.becomes, [{ at: last + 30_000, hostGen: 1 }]);
  assert.equal(C.host.hostSeat, 2);
  w.clock.advance(3_000);
  assert.equal(D.c.status, 'connected');
  assert.equal(D.c.seat, 3);
  assert.equal(D.c.hostGen, 1);
  assert.equal(B.becomes.length, 0);
  assert.equal(C.host.state.players[0].autopilot, true);
});

test('old host returns as player: A tries hostGen 1 first, succeeds, gets its seat back without autopilot', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  closeHostTab(A);
  w.clock.advance(25_000);
  assert.equal(B.host.hostGen, 1);
  assert.equal(B.host.state.players[0].autopilot, true);
  const states = [];
  let host = null, client = null;
  const ctl = resumeHost({ storage: A.storage, clock: w.clock, rand: makeRand(3), botDelayMs: BOT_MS,
    listen: g => w.net.listen(pid(g)), connect: A.connect,
    createClient: () => { const c = new ClientSession({ connect: A.connect, storage: A.storage, clock: w.clock }); c.on('state', m => states.push(m)); return c; },
    onHost: h => { host = h; }, onClient: c => { client = c; } });
  assert.equal(ctl.role, 'client');
  assert.equal(host, null);
  assert.equal(A.attempts[0].hostGen, 1, 'hostGen 1 tried first');
  assert.equal(client.status, 'connected');
  assert.equal(client.seat, 0);
  assert.equal(client.hostGen, 1);
  assert.equal(B.host.state.players[0].autopilot, false, 'autopilot off once A is back');
  assert.equal(states.at(-1).hostGen, 1);
  assert.equal(A.storage.get(STORAGE_KEY), null, 'old host save dropped: A is a player now');
  assert.deepEqual(w.net.ids(), [pid(1)], 'hostGen 0 never reopened');
  w.clock.advance(MIGRATION.probeMs + 60_000);
  assert.deepEqual(w.net.ids(), [pid(1)]);
  assert.equal(client.status, 'connected');
});

test('no double host: clients only take STATE from the highest hostGen; a lower-gen host steps down', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  const dGen = [];
  D.c.on('state', m => dGen.push([m.hostGen, m.seq]));
  closeHostTab(A);
  w.clock.advance(25_000);
  resumeHost({ storage: A.storage, clock: w.clock, rand: makeRand(3), botDelayMs: BOT_MS,
    listen: g => w.net.listen(pid(g)), connect: A.connect });
  w.clock.advance(30_000);
  assert.deepEqual(w.net.ids(), [pid(1)]);
  // D: sesudah STATE gen 1 pertama, tidak ada lagi STATE gen 0, dan seq naik terus.
  const k = dGen.findIndex(([g]) => g === 1);
  assert.ok(k >= 0);
  assert.ok(dGen.slice(k).every(([g]) => g === 1));
  for (let i = 1; i < dGen.length; i++) assert.ok(dGen[i][1] > dGen[i - 1][1] || dGen[i][0] > dGen[i - 1][0]);

  // Host yang tahu ada hostGen lebih tinggi (HELLO dari host baru) mundur: MOVED ke kliennya, simpanan dihapus.
  const w2 = makeWorld();
  startGame(w2);
  const sup = [];
  w2.A.host.on('superseded', e => sup.push(e));
  const probe = w2.net.connect(pid(0));
  probe.send({ type: MSG.HELLO, version: VERSION, hostGen: 1 });
  assert.equal(sup.length, 1);
  assert.equal(sup[0].hostGen, 1);
  assert.equal(sup[0].seat, 0);
  assert.equal(sup[0].token, w2.A.host.seats[0].token);
  assert.equal(w2.A.host.disposed, true);
  assert.equal(w2.A.storage.get(STORAGE_KEY), null);
  for (const p of [w2.people.B, w2.people.C, w2.people.D]) {
    assert.equal(p.c.status, 'host_reconnecting');
    assert.equal(p.c.hostGen, 1, 'MOVED tells clients where the game went');
    assert.equal(p.c.backup, null, 'old backup is void after MOVED');
  }
});

test('partitioned backup (host still alive) never takes over: network errors are not "host gone"; it rejoins A on gen 0', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  B.cut = true;                          // jaringan B putus (galat jaringan, bukan peer-unavailable)
  B.c.conn.close();
  assert.equal(B.c.status, 'host_reconnecting');
  const sup = [];
  A.host.on('superseded', e => sup.push(e));
  w.clock.advance(B.c.lastMsgAt + 45_000 - w.clock.now());   // jauh lewat batas 20 s
  assert.equal(B.becomes.length, 0, 'no takeover without proof the host id is gone');
  assert.equal(B.c.status, 'host_reconnecting');
  const live = structuredClone(A.host.state);
  B.cut = false;                         // jaringan kembali
  w.clock.advance(3_000);
  assert.equal(B.c.status, 'connected');
  assert.equal(B.c.hostGen, 0);
  assert.equal(B.c.seat, 1);
  assert.equal(sup.length, 0, 'healthy host keeps hosting');
  assert.deepEqual(w.net.ids(), [pid(0)]);
  assert.deepEqual(strip(B.c.state), strip(A.host.state), 'B sees the live game');
  assert.ok(A.host.seq >= 1 && strip(A.host.state).round >= strip(live).round, 'no rollback');
  for (const p of [C, D]) { assert.equal(p.c.status, 'connected'); assert.equal(p.c.hostGen, 0); }
  assert.equal(C.becomes.length + D.becomes.length, 0);
});

test('takeover is gated on peer-unavailable: a cut-off first backup waits, the second backup takes over', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  B.cut = true;                          // B tidak bisa memastikan apa pun selama terputus
  closeHostTab(A);                       // host benar-benar pergi: ID-nya tidak terdaftar lagi
  const lastC = C.c.lastMsgAt;
  w.clock.advance(B.c.lastMsgAt + 25_000 - w.clock.now());
  assert.equal(B.becomes.length, 0, 'B only saw network errors');
  w.clock.advance(lastC + 30_000 - w.clock.now());
  assert.deepEqual(C.becomes.map(b => b.hostGen), [1], 'C saw peer-unavailable for gen 0 and took over at 30 s');
  B.cut = false;
  w.clock.advance(4_000);
  assert.equal(B.becomes.length, 0);
  assert.equal(B.c.status, 'connected');
  assert.equal(B.c.hostGen, 1);
  assert.equal(D.c.status, 'connected');
  assert.deepEqual(w.net.ids(), [pid(1)]);
});

test('takeover waits while the gen-g attempt is still in flight (no result yet)', async () => {
  const w = makeWorld();
  const { A, B } = w.people;
  startGame(w);
  // Percobaan B tidak pernah selesai (sinyal lambat): tidak ada bukti host hilang, walau sinyal B sendiri hidup.
  const hang = [];
  B.c.connect = args => new Promise((res, rej) => hang.push({ args, res, rej }));
  closeHostTab(A);
  w.clock.advance(B.c.lastMsgAt + 20_000 - w.clock.now());
  assert.equal(B.becomes.length, 0);
  w.clock.advance(B.c.lastMsgAt + 40_000 - w.clock.now());
  assert.equal(B.becomes.length, 0, 'R13 slow path also needs a finished (timed-out) attempt as evidence');
  assert.equal(hang.length, 1, 'still the first attempt');
  const g0 = hang.find(h => h.args.hostGen === 0);
  g0.rej(Object.assign(new Error('peer-unavailable'), { type: 'peer-unavailable' }));
  await new Promise(r => setImmediate(r));
  assert.equal(B.becomes.length, 1, 'takes over as soon as gen 0 is confirmed gone');
  assert.equal(B.becomes[0].hostGen, 1);
});

test('failed takeover falls back to the still-live gen-g host (targets g, g+1, g+2)', () => {
  const w = makeWorld();
  const { A, B } = w.people;
  startGame(w);
  const snapshot = structuredClone(B.c.backup);
  B.c.leave();
  B.attempts.length = 0;
  const r = takeOver({ snapshot, hostGen: 1, mySeat: 1, storage: B.storage, clock: w.clock, rand: makeRand(4),
    listen: () => { throw Object.assign(new Error('unavailable-id'), { type: 'unavailable-id' }); }, client: B.c });
  assert.equal(r, null);
  assert.deepEqual(B.attempts.map(a => a.hostGen), [0], 'gen 0 tried first and it answered');
  assert.equal(B.c.status, 'connected');
  assert.equal(B.c.hostGen, 0);
  assert.equal(B.c.seat, 1);
  assert.equal(A.host.disposed, false);
});

test('no double apply: host applied an action and sent STATE but died before the BACKUP → rolled back once, applied once', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  const p = A.host.state.pending.p, who = [null, B, C, D][p];
  const before = structuredClone(A.host.state), oldBackup = structuredClone(B.c.backup);
  assert.equal(who.c.intent({ type: 'ROLL', p }), true);
  assert.notDeepEqual(strip(C.c.state), strip(before), 'clients saw the roll');
  B.c.backup = oldBackup;                // host mati di antara STATE dan BACKUP: cadangan masih punya snapshot lama
  closeHostTab(A);
  w.clock.advance(B.c.lastMsgAt + 20_000 - w.clock.now());
  assert.equal(B.host.hostGen, 1);
  assert.deepEqual(strip(B.host.state), strip(before), 'new host resumes from the last snapshot');
  w.clock.advance(3_000);
  assert.deepEqual(strip(C.c.state), strip(before), 'clients accept the rollback (higher hostGen)');
  // Tidak ada yang mengirim ulang aksi lama: pending masih giliran yang sama, belum dilempar.
  assert.deepEqual(B.host.state.pending, before.pending);
  // Aksi dilakukan sekali lagi oleh pemainnya → diterapkan tepat sekali.
  const rolls = [];
  B.host.on('state', m => rolls.push(...m.events.filter(e => e.type === 'dice' && e.p === p)));
  if (who === B) B.host.localIntent({ type: 'ROLL', p }); else assert.equal(who.c.intent({ type: 'ROLL', p }), true);
  assert.equal(rolls.length, 1);
});

test('no humans left: everyone else gone, host leaves → returning clients end after 60 s; host+bots game just ends', () => {
  const w = makeWorld({ bots: 1 });
  const { A, B, C, D } = w.people;
  startGame(w);
  for (const p of [B, C, D]) p.c.leave();     // semua tab pemain lain ditutup
  w.clock.advance(5_000);
  assert.deepEqual(A.host.snapshot().succession, [], 'no human left to back up');
  closeHostTab(A);
  // Pemain membuka tab lagi (token tersimpan): tidak ada host, tidak ada cadangan → berakhir setelah 60 detik.
  const back = [B, C, D].map(p => addClient(w, p.name, { storage: p.storage }));
  w.clock.advance(59_999);
  for (const p of back) { assert.equal(p.c.status, 'connecting'); assert.equal(p.becomes.length, 0); }
  w.clock.advance(1);
  for (const p of back) assert.equal(p.c.status, 'ended');
  assert.deepEqual(w.net.ids(), []);

  // Host + bot saja: tidak ada BACKUP ke siapa pun; host pergi → tidak ada yang bisa melanjutkan, simpanan kedaluwarsa.
  const w2 = makeWorld({ clients: [], bots: 2 });
  w2.A.host.start();
  w2.clock.advance(10_000);
  assert.deepEqual(w2.A.host.snapshot().succession, []);
  closeHostTab(w2.A);
  w2.clock.advance(HOST.staleMs + 1);
  const ctl = resumeHost({ storage: w2.A.storage, clock: w2.clock, rand: makeRand(3), botDelayMs: BOT_MS,
    listen: g => w2.net.listen(pid(g)), connect: w2.A.connect });
  assert.equal(ctl, null, 'game over: nothing to resume');
  assert.equal(w2.A.storage.get(STORAGE_KEY), null);
});

test('finished game: backups do not take over', () => {
  const w = makeWorld();
  const { A, B, C } = w.people;
  startGame(w);
  A.host.state.over = true;
  A.host.state.result = { reason: 'finish', ranking: [1, 0, 2, 3], winner: 1 };
  A.host.state.pending = null;
  A.host._commit([]);
  closeHostTab(A);
  w.clock.advance(70_000);
  assert.equal(B.becomes.length + C.becomes.length, 0);
  assert.equal(B.c.status, 'ended');
  assert.deepEqual(w.net.ids(), []);
});

test('new host picks new backups: C and D receive BACKUP from hostGen 1', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  closeHostTab(A);
  w.clock.advance(25_000);
  assert.equal(C.c.backup.hostGen, 1);
  assert.equal(D.c.backup.hostGen, 1);
  assert.equal(C.c.backup.hostSeat, 1);
  assert.deepEqual(C.c.succession, [2, 3]);
  assert.deepEqual(B.host.snapshot().succession, [2, 3]);
  // B juga pergi: C (cadangan pertama hostGen 1) mengambil alih sebagai hostGen 2, D mengikuti.
  closeHostTab(B);
  w.clock.advance(C.c.lastMsgAt + 20_000 - w.clock.now());
  assert.deepEqual(C.becomes.map(b => b.hostGen), [2]);
  w.clock.advance(3_000);
  assert.equal(D.c.status, 'connected');
  assert.equal(D.c.hostGen, 2);
  assert.deepEqual(w.net.ids(), [pid(2)]);
});

test('WELCOME carries hostGen: a newer host updates the client at once, an older one is refused', () => {
  const net = createMemoryNet(), clock = fakeClock();
  const hosts = {};
  for (const g of [0, 2]) {
    const t = net.listen(pid(g));
    hosts[g] = [];
    t.onConnection(conn => { hosts[g].push(conn); conn.onMessage(m => {
      if (m.type === MSG.HELLO) conn.send({ type: MSG.WELCOME, seat: 1, token: 'TOK', code: CODE, hostGen: g });
    }); });
  }
  const storage = memStorage();
  storage.set(clientKey(CODE), { token: 'TOK', seat: 1, hostGen: 1 });
  const tried = [];
  const c = new ClientSession({ connect: a => { tried.push(a.hostGen); return net.connect(pid(a.hostGen)); }, storage, clock });
  c.join({ code: CODE, name: 'Budi' });
  assert.deepEqual(tried, [1, 2], 'token join: own gen first, then higher');
  assert.equal(c.status, 'connected');
  assert.equal(c.hostGen, 2, 'hostGen known from WELCOME, before any STATE');
  assert.equal(storage.get(clientKey(CODE)).hostGen, 2);

  const c2 = new ClientSession({ connect: () => net.connect(pid(0)), storage: memStorage(), clock });
  c2.join({ code: CODE, name: 'Cici', token: 'TOK', hostGen: 1 });
  assert.equal(c2.status, 'connecting', 'WELCOME from hostGen 0 is not accepted by a client that knows hostGen 1');
  assert.equal(hosts[0].at(-1).open, false);
});

test('a WELCOME from a higher hostGen voids the old BACKUP and succession', () => {
  const net = createMemoryNet(), clock = fakeClock();
  const t0 = net.listen(pid(0));
  t0.onConnection(conn => conn.onMessage(m => {
    if (m.type !== MSG.HELLO) return;
    conn.send({ type: MSG.WELCOME, seat: 1, token: 'TOK', code: CODE, hostGen: 0 });
    conn.send({ type: MSG.STATE, seq: 5, hostGen: 0, succession: [1], state: { over: false }, events: [] });
    conn.send({ type: MSG.BACKUP, snapshot: { hostGen: 0, seq: 5, state: { over: false } } });
  }));
  const c = new ClientSession({ connect: a => net.connect(pid(a.hostGen)), storage: memStorage(), clock });
  c.join({ code: CODE, name: 'Budi', token: 'TOK', hostGen: 0 });
  assert.ok(c.backup);
  assert.deepEqual(c.succession, [1]);
  t0.destroy();
  net.listen(pid(2)).onConnection(conn => conn.onMessage(m => {
    if (m.type === MSG.HELLO) conn.send({ type: MSG.WELCOME, seat: 1, token: 'TOK', code: CODE, hostGen: 2 });
  }));
  clock.advance(21_000);                 // tanpa pendengar become_host: tidak mengambil alih, mencari gen lebih tinggi
  assert.equal(c.status, 'connected');
  assert.equal(c.hostGen, 2);
  assert.equal(c.backup, null);
  assert.deepEqual(c.succession, []);
});

test('closing the host tab: no STATE/BACKUP while its connections drop one by one (backups keep their view)', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  const seqC = C.c.lastSeq, backupSeq = C.c.backup.seq;
  closeHostTab(A);
  assert.equal(C.c.lastSeq, seqC, 'no STATE sent during teardown');
  assert.deepEqual(C.c.succession, [1, 2], 'C still knows it is the second backup');
  assert.equal(C.c.backup.seq, backupSeq);
  w.clock.advance(25_000);
  assert.equal(B.becomes.length, 1);
  assert.equal(C.becomes.length, 0);
  assert.equal(C.c.hostGen, 1);
});

test('two backups that both think they are first: the loser of the ID race joins the winner as a player', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  C.c.succession = [2, 1];                // pandangan basi yang berbeda (mis. STATE terakhir yang terlambat)
  closeHostTab(A);
  w.clock.advance(B.c.lastMsgAt + 20_000 - w.clock.now());
  assert.equal(B.becomes.length, 1);
  assert.equal(C.becomes.length, 1, 'C also tried');
  assert.equal(C.host, null, 'hostGen 1 already taken: no second host');
  assert.equal(C.c.status, 'connected');
  assert.equal(C.c.hostGen, 1);
  assert.equal(C.c.seat, 2);
  assert.deepEqual(w.net.ids(), [pid(1)]);
  w.clock.advance(3_000);
  assert.equal(D.c.status, 'connected');
  assert.deepEqual(B.host.snapshot().succession, [2, 3]);
});

test('a backup without a become_host listener keeps retrying past its takeover time', () => {
  const w = makeWorld();
  const { A, B, C } = w.people;
  startGame(w);
  const plain = new ClientSession({ connect: C.connect, storage: C.storage, clock: w.clock });
  C.c.leave();
  plain.join({ code: CODE, name: 'Cici' });         // C tanpa UI host, tetap cadangan kedua
  w.clock.advance(3_000);
  assert.deepEqual(plain.succession, [1, 2]);
  closeHostTab(A);
  B.c.leave();                                      // tidak ada yang bisa mengambil alih
  w.clock.advance(plain.lastMsgAt + 40_000 - w.clock.now());
  assert.equal(plain.status, 'host_reconnecting');
  resumeHost({ storage: A.storage, clock: w.clock, rand: makeRand(3), botDelayMs: BOT_MS,
    listen: g => w.net.listen(pid(g)), connect: A.connect });   // host kembali di detik 40
  w.clock.advance(4_000);
  assert.equal(plain.status, 'connected', 'still retrying after 30 s');
  assert.equal(plain.hostGen, 0);
});

// Host kehilangan jaringan: ID-nya tetap terdaftar, koneksi lama diam, koneksi baru habis waktu; ia sendiri tidak bisa
// menghubungi siapa pun.
function loseNetwork(w, p, id) { p.cut = true; w.net.setReachable(id, false); }
function regainNetwork(w, p, id) { p.cut = false; w.net.setReachable(id, true); }

test('R13: host loses network (id still registered, connects time out) → first backup takes over at lastMsgAt + 35 s', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  loseNetwork(w, A, pid(0));
  const last = B.c.lastMsgAt;
  w.clock.advance(last + 20_000 - w.clock.now());
  assert.equal(B.c.status, 'host_reconnecting');
  assert.equal(B.becomes.length, 0, 'not at 20 s: no peer-unavailable, only timeouts');
  w.clock.advance(last + 35_000 - 1 - w.clock.now());
  assert.equal(B.becomes.length, 0);
  w.clock.advance(1);
  assert.deepEqual(B.becomes, [{ at: last + 35_000, hostGen: 1 }]);
  w.clock.advance(4_000);
  for (const [p, seat] of [[C, 2], [D, 3]]) {
    assert.equal(p.c.status, 'connected', 'followed before its 60 s deadline');
    assert.equal(p.c.hostGen, 1);
    assert.equal(p.c.seat, seat);
  }
  assert.ok(w.clock.now() < C.c.lastMsgAt + 60_000);
  assert.equal(C.becomes.length + D.becomes.length, 0);
});

test('R13: a backup whose own signaling is down never takes over and ends at 60 s; the second backup takes over at +45 s', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  loseNetwork(w, A, pid(0));
  B.cut = true;                          // jaringan B juga putus
  const lastB = B.c.lastMsgAt, lastC = C.c.lastMsgAt;
  w.clock.advance(lastC + 45_000 - 1 - w.clock.now());
  assert.equal(B.becomes.length + C.becomes.length, 0);
  w.clock.advance(1);
  assert.deepEqual(C.becomes, [{ at: lastC + 45_000, hostGen: 1 }]);
  w.clock.advance(lastB + 60_000 - 1 - w.clock.now());
  assert.equal(B.c.status, 'host_reconnecting');
  w.clock.advance(1);
  assert.equal(B.c.status, 'ended');
  assert.deepEqual(B.ends, [{ reason: 'host_hilang' }]);
  assert.equal(B.becomes.length, 0);
  assert.equal(D.c.status, 'connected');
  assert.equal(D.c.hostGen, 1);
});

test('R13: a host with live client traffic never probes; the old host regaining network finds hostGen+1 and steps down', () => {
  const w = makeWorld();
  const { A, B, C, D } = w.people;
  startGame(w);
  w.clock.advance(40_000);
  assert.equal(A.attempts.length, 0, 'clients answer PINGs: no probing');
  loseNetwork(w, A, pid(0));
  const sup = [];
  A.host.on('superseded', e => sup.push(e));
  w.clock.advance(B.c.lastMsgAt + 40_000 - w.clock.now());
  assert.equal(B.host.hostGen, 1);
  assert.ok(A.attempts.length > 0, 'old host probes hostGen+1 once client traffic stopped');
  assert.ok(A.attempts.every(a => a.hostGen > 0));
  assert.equal(sup.length, 0, 'cannot reach anyone yet');
  regainNetwork(w, A, pid(0));
  w.clock.advance(6_000);
  assert.equal(sup.length, 1, 'found hostGen 1 and stepped down');
  assert.equal(sup[0].hostGen, 1);
  assert.equal(A.host.disposed, true);
  assert.deepEqual(w.net.ids(), [pid(1)], 'one host afterwards');
  assert.equal(A.storage.get(STORAGE_KEY), null);
  // UI 'superseded' → bergabung sebagai pemain dengan token kursinya.
  const back = new ClientSession({ connect: A.connect, storage: A.storage, clock: w.clock });
  back.join({ code: CODE, name: 'Ani', token: sup[0].token, hostGen: sup[0].hostGen });
  assert.equal(back.status, 'connected');
  assert.equal(back.seat, 0);
  assert.equal(back.hostGen, 1);
  assert.equal(B.host.state.players[0].autopilot, false);
  for (const p of [C, D]) assert.equal(p.c.hostGen, 1);
});

test('the very first attempt after the drop counts as evidence (peer-unavailable, later attempts hang)', () => {
  const w = makeWorld();
  const { A, B } = w.people;
  startGame(w);
  const real = B.c.connect;
  let n = 0;
  B.c.connect = args => (n++ === 0 ? real(args) : new Promise(() => {}));
  closeHostTab(A);
  assert.equal(n, 1);
  w.clock.advance(B.c.lastMsgAt + 20_000 - w.clock.now());
  assert.equal(B.becomes.length, 1, 'takeover at 20 s on the first attempt\'s peer-unavailable');
});
