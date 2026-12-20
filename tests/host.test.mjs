import { DEFAULTS, PRESETS } from '../src/core/settings.js';
// host.test.mjs — HostSession lewat transport memori + jam palsu (deterministik, tanpa timer sungguhan).
// Ruling R42: host tanpa pemain lokal; klien pertama ("Host", kursi 0) adalah pemilik room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession, HOST } from '../src/net/host.js';
import { MSG, newRoomCode } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { viewFor } from '../src/core/view.js';
import { chooseAction } from '../src/core/bot.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock } from './net-helpers.mjs';
import { createHash } from 'node:crypto';

function client(net, { pong = true } = {}) {
  const conn = net.connect();
  const c = { conn, msgs: [], closed: false, seat: null, token: null, pong };
  conn.onMessage(m => {
    c.msgs.push(m);
    if (m.type === MSG.WELCOME) { c.seat = m.seat; c.token = m.token; }
    if (m.type === MSG.PING && c.pong) conn.send({ type: MSG.PONG });
  });
  conn.onClose(() => { c.closed = true; });
  c.hello = (o = {}) => conn.send({ type: MSG.HELLO, version: VERSION, name: 'X', avatar: '🙂', ...o });
  c.all = type => c.msgs.filter(m => m.type === type);
  c.last = type => c.all(type).at(-1);
  c.intent = action => conn.send({ type: MSG.INTENT, action });
  return c;
}

function setup({ settings = DEFAULTS, botDelayMs = 0, seed = 1, names = [], bots = 0 } = {}) {
  const net = createMemoryNet(), clock = fakeClock(), rand = makeRand(seed);
  const host = new HostSession({ transport: net.hostTransport, clock, rand, botDelayMs, code: 'ABCDEF' });
  const owner = client(net);
  owner.hello({ name: 'Host', avatar: '😎' });
  if (settings) host.setSettings(settings);
  const clients = names.map(name => { const c = client(net); c.hello({ name }); return c; });
  for (let i = 0; i < bots; i++) host.addBot();
  const env = { net, clock, rand, host, owner, clients, trand: makeRand(seed + 1000), events: [], saves: 0 };
  host.on('state', m => env.events.push(...m.events));
  host.on('save', () => env.saves++);
  return env;
}

// Pemain host (kursi 0) memainkan semua pending miliknya sekarang juga.
function hostPlay(env) {
  for (let n = 0; n < 50; n++) {
    const s = env.host.state;
    if (s.over || s.pending.p !== 0) return;
    env.owner.intent(chooseAction(s, 0, env.trand));
  }
}

// Majukan jam sedikit demi sedikit; host langsung bermain tiap kali gilirannya.
function run(env, ms, step = 100) {
  for (let t = 0; t < ms; t += step) { hostPlay(env); env.clock.advance(Math.min(step, ms - t)); }
  hostPlay(env);
}

// Majukan sampai pending jatuh ke kursi `p` (host terus bermain).
function untilPendingOf(env, p, kind = 'turn', limitMs = 600_000) {
  for (let t = 0; t < limitMs; t += 100) {
    hostPlay(env);
    const s = env.host.state;
    if (!s.over && s.pending.p === p && s.pending.kind === kind) return;
    env.clock.advance(100);
  }
  throw new Error(`pending ${kind} untuk kursi ${p} tidak muncul`);
}

test('newRoomCode: 6 chars from the unambiguous alphabet', () => {
  const r = makeRand(3);
  for (let i = 0; i < 50; i++) assert.match(newRoomCode(r), /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
});

test('join rejections', () => {
  const env = setup({ settings: { seats: 2 }, names: ['Ani'] });
  const [ani] = env.clients;
  assert.equal(ani.last(MSG.WELCOME).seat, 1);
  assert.equal(ani.last(MSG.WELCOME).code, 'ABCDEF');

  const expectReject = (hello, reason) => {
    const c = client(env.net);
    c.hello(hello);
    assert.equal(c.last(MSG.REJECT)?.reason, reason, JSON.stringify(hello));
    assert.equal(c.all(MSG.WELCOME).length, 0);
    assert.equal(c.closed, true);
  };
  expectReject({ name: 'Budi' }, 'penuh');
  env.host.setSettings({ seats: 4 });
  expectReject({ name: ' ani ' }, 'nama_dipakai');
  expectReject({ name: 'host' }, 'nama_dipakai');
  expectReject({ name: 'Cici', version: '0.0.1' }, 'versi_beda');
  env.host.setSettings({ password: 'kunci' });
  expectReject({ name: 'Cici' }, 'password_salah');
  expectReject({ name: 'Cici', password: 'salah' }, 'password_salah');
  const ok = client(env.net);
  ok.hello({ name: 'Cici', password: 'kunci' });
  assert.equal(ok.last(MSG.WELCOME).seat, 2);
  assert.ok(!JSON.stringify(ok.msgs).includes('kunci'), 'password never sent to clients');
  env.host.start();
  // R47: game sudah mulai → penonton, tapi password tetap wajib.
  expectReject({ name: 'Dodi' }, 'password_salah');
  expectReject({ name: 'Dodi', token: 'palsu' }, 'password_salah');
  const v = client(env.net);
  v.hello({ name: 'Dodi', password: 'kunci' });
  assert.equal(v.last(MSG.WELCOME).seat, null);
  assert.equal(v.last(MSG.WELCOME).spectator, true);
});

test('lobby: bots, settings, removeSeat, kick broadcast LOBBY', () => {
  const env = setup({ names: ['Ani', 'Budi'] });
  const [ani, budi] = env.clients;
  env.host.addBot();
  let lobby = budi.last(MSG.LOBBY);
  assert.deepEqual(lobby.seats.map(s => s.name), ['Host', 'Ani', 'Budi', 'Bot 1']);
  assert.equal(lobby.seats[3].bot, true);
  env.host.setSettings({ property: true });
  lobby = budi.last(MSG.LOBBY);
  assert.equal(lobby.settings.rezeki, 'sedang');
  assert.ok(lobby.notes.length > 0);
  env.host.kick(1);
  assert.equal(ani.closed, true);
  lobby = budi.last(MSG.LOBBY);
  assert.deepEqual(lobby.seats.map(s => s.name), ['Host', 'Budi', 'Bot 1']);
  assert.equal(budi.last(MSG.WELCOME).seat, 1, 'seat index shift re-announced');
  env.host.removeSeat(2);
  assert.deepEqual(budi.last(MSG.LOBBY).seats.map(s => s.name), ['Host', 'Budi']);
  budi.conn.send({ type: MSG.READY, ready: true });
  assert.equal(budi.last(MSG.LOBBY).seats[1].ready, true);
  assert.equal(budi.last(MSG.LOBBY).seats[0].host, true, 'first human is the owner');
  const saved = env.host.snapshot();
  assert.equal(saved.state, null);
  assert.deepEqual(saved.seats.map(s => s.name), ['Host', 'Budi']);
  assert.ok(env.saves > 0, 'lobby changes ask the server to save');
});

test('start broadcasts filtered state', () => {
  const env = setup({ names: ['Ani', 'Budi'], bots: 1 });
  env.host.start();
  const s = env.host.state;
  assert.equal(s.players.length, 4);
  assert.equal(s.players[3].bot, true);
  for (const c of env.clients) {
    const m = c.last(MSG.STATE);
    assert.ok(m, 'STATE received');
    assert.deepEqual(m.state, viewFor(s, c.seat));
    assert.equal(m.hostSeat, 0);
    assert.ok(Array.isArray(m.events));
    for (let i = 0; i < 4; i++) if (i !== c.seat) assert.deepEqual(m.state.players[i].cards, { count: s.players[i].cards.length });
  }
  assert.ok(env.clients[0].last(MSG.STATE).seq >= 1);
});

test('hidden cards never leak through STATE over a whole game', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani', 'Budi'], bots: 3, seed: 9 });
  env.host.start();
  for (let i = 0; i < 400 && !env.host.state.over; i++) env.clock.advance(10_000); // semua jadi autopilot
  let othersGain = 0;
  for (const c of env.clients) {
    for (const m of c.all(MSG.STATE)) {
      m.state.players.forEach((pl, i) => { if (i !== c.seat) assert.ok(!Array.isArray(pl.cards)); });
      assert.equal(typeof m.state.deck, 'number');
      for (const e of m.events) {
        if (e.type === 'card_gain' && e.p !== c.seat) { othersGain++; assert.equal(e.card, null); }
        if (e.type === 'effect' && e.kind === 'begal' && e.p !== c.seat && e.by !== c.seat) assert.equal(e.card, null);
      }
    }
  }
  assert.ok(othersGain > 0, 'scenario produced card gains by others');
});

test('synchronous replies from a client keep STATE seq monotonic for everyone', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani', 'Budi', 'Cici'] });
  const [ani, budi, cici] = env.clients; // Ani (kursi 1) menjawab STATE seketika, di dalam send host
  const trand = makeRand(4);
  ani.conn.onMessage(m => {
    ani.msgs.push(m);
    if (m.type === MSG.STATE && !m.state.over && m.state.pending.p === 1) ani.intent(chooseAction(env.host.state, 1, trand));
  });
  env.host.start();
  run(env, 300_000);
  for (const c of [budi, cici]) {
    const seqs = c.all(MSG.STATE).map(m => m.seq);
    assert.ok(seqs.length > 5);
    for (let i = 1; i < seqs.length; i++) assert.ok(seqs[i] > seqs[i - 1], `seq ${seqs[i - 1]} → ${seqs[i]}`);
    assert.deepEqual(c.last(MSG.STATE).state, viewFor(env.host.state, c.seat));
  }
});

test('chat and react are relayed with the sender seat', () => {
  const env = setup({ names: ['Ani', 'Budi'] });
  const [ani, budi] = env.clients;
  const got = [];
  env.host.on('chat', m => got.push(m));
  ani.conn.send({ type: MSG.CHAT, text: 'halo' });
  ani.conn.send({ type: MSG.REACT, emoji: '😂' });
  assert.deepEqual(budi.last(MSG.CHAT), { type: MSG.CHAT, seat: 1, text: 'halo' });
  assert.deepEqual(budi.last(MSG.REACT), { type: MSG.REACT, seat: 1, emoji: '😂' });
  assert.equal(got[0].text, 'halo');
});

test('intent from wrong seat ignored', () => {
  const env = setup({ names: ['Ani'] });
  const [ani] = env.clients;
  env.host.start();
  const before = structuredClone(env.host.state);
  const n = ani.all(MSG.STATE).length;
  ani.intent({ type: 'ROLL', p: 1 });           // bukan gilirannya
  ani.intent({ type: 'ROLL', p: 0 });           // memalsukan kursi host
  ani.intent({ type: 'TIMEOUT', p: 0 });        // aksi khusus host
  ani.intent({ type: 'TIME_UP' });
  ani.intent(null);
  ani.conn.send({ type: 'NGACO' });
  assert.equal(ani.all(MSG.STATE).length, n);
  assert.deepEqual(env.host.state, before);
  env.owner.intent({ type: 'ROLL', p: 1 });  // kursi host dipaksa, ROLL tetap sah
  assert.equal(ani.all(MSG.STATE).length, n + 1);
});

test('turn timer', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani'] });
  env.host.start();
  untilPendingOf(env, 1);
  const n = env.events.length;
  env.clock.advance(9_999);
  assert.equal(env.events.length, n, 'nothing before turnSec');
  assert.equal(env.host.state.players[1].idleTurns, 0);
  env.clock.advance(1);
  assert.equal(env.host.state.players[1].idleTurns, 1);
  assert.ok(env.events.length > n, 'autopilot acted for the idle seat');
  assert.equal(env.host.state.players[1].autopilot, false, 'one idle turn is not AFK yet');
  run(env, 10_000);
  assert.ok(env.events.slice(n).some(e => e.type === 'dice' && e.p === 1), 'idle seat rolled');
});

test('turn timeout only rolls the dice, never plays a Jurus card (spec §5)', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const env = setup({ settings: { turnSec: 10 }, names: ['Ani'], seed });
    env.host.start();
    untilPendingOf(env, 1);
    env.host.state.players[1].cards = ['BEGAL', 'SANTET', 'TILANG']; // white-box: tangan penuh kartu serang
    const n = env.events.length;
    env.clock.advance(10_000);
    const mine = env.events.slice(n);
    assert.ok(mine.some(e => e.type === 'dice' && e.p === 1), 'idle seat rolled');
    assert.ok(!mine.some(e => e.type === 'card_play' && e.p === 1), `seed ${seed}: no card played on timeout`);
    assert.equal(env.host.state.players[1].cards.length >= 3, true, 'hand untouched');
  }
});

test('decision timer applies TIMEOUT (buy declined)', () => {
  const env = setup({ settings: { size: 100, rezeki: 'banyak', property: true, turnSec: 15 }, names: ['Ani'], seed: 5 });
  env.host.start();
  const [ani] = env.clients;
  // Ani bermain manual sampai mendapat tawaran beli.
  for (let i = 0; i < 3000; i++) {
    hostPlay(env);
    const s = env.host.state;
    if (s.pending.p === 1 && s.pending.kind.startsWith('buy_')) break;
    if (s.pending.p === 1) ani.intent(chooseAction(s, 1, env.trand));
    else env.clock.advance(1);
  }
  const s = env.host.state;
  assert.ok(s.pending.kind.startsWith('buy_') && s.pending.p === 1, 'reached a buy decision');
  const n = env.events.length;
  env.clock.advance(15_000);
  assert.equal(env.host.state.players[1].idleTurns, 1);
  assert.ok(!env.events.slice(n).some(e => e.type === 'buy'), 'timeout = decline');
});

test('AFK autopilot after 2 idle turns', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani'], botDelayMs: 900 });
  const [ani] = env.clients;
  env.host.start();
  for (let k = 1; k <= 2; k++) {
    untilPendingOf(env, 1);
    env.clock.advance(10_000);
    assert.equal(env.host.state.players[1].idleTurns, k);
    run(env, 3_000); // sisa giliran dimainkan autopilot
  }
  assert.equal(env.host.state.players[1].autopilot, true);
  assert.equal(ani.last(MSG.STATE).state.players[1].autopilot, true, 'clients see autopilot');
  untilPendingOf(env, 1);
  const turnSeen = env.events.length;
  // Bot delay 0,9 s; bila kartu Jurus baru saja dimainkan, ditambah jeda baca kartu (botRevealMs, R46).
  env.clock.advance(HOST.botRevealMs + 100);
  assert.ok(env.events.slice(turnSeen).some(e => e.p === 1), 'bot played within the bot delay');
  // Aksi apa pun dari kursi itu mematikan autopilot.
  ani.intent({ type: 'ROLL', p: 1 });
  assert.equal(env.host.state.players[1].autopilot, false);
  assert.equal(env.host.state.players[1].idleTurns, 0);
  assert.equal(ani.last(MSG.STATE).state.players[1].autopilot, false);
});

test('disconnected defender resolves by timeout', () => {
  const env = setup({ names: ['Ani'] });
  const [ani] = env.clients;
  env.host.start();
  const s = env.host.state; // kartu diatur langsung (white-box)
  s.players[0].cards = ['TILANG'];
  s.players[1].cards = ['ORDAL'];
  env.owner.intent({ type: 'PLAY_CARD', p: 0, card: 'TILANG', target: 1 });
  assert.equal(env.host.state.pending.kind, 'defend');
  ani.conn.close();
  env.clock.advance(7_999);
  assert.equal(env.host.state.pending.kind, 'defend');
  env.clock.advance(1);
  const fx = env.events.find(e => e.type === 'effect' && e.kind === 'tilang');
  assert.ok(fx && fx.p === 1, 'attack landed');
  assert.deepEqual(env.host.state.players[1].cards, ['ORDAL'], 'no defense was used');
  assert.equal(env.host.state.players[1].skip, 1);
  assert.deepEqual([env.host.state.pending.kind, env.host.state.pending.p], ['turn', 0], 'attacker turn continues');
  env.owner.intent({ type: 'ROLL', p: 0 });
  assert.ok(env.events.some(e => e.type === 'skip' && e.p === 1));
});

test('reconnect with token keeps seat', () => {
  const env = setup({ names: ['Ani', 'Budi'] });
  const [ani] = env.clients;
  env.host.start();
  ani.conn.close();
  untilPendingOf(env, 1);
  assert.equal(env.host.state.players[1].autopilot, true, 'gone seat → autopilot on its turn');
  const again = client(env.net);
  again.hello({ name: 'Ani', token: ani.token });
  assert.equal(again.last(MSG.WELCOME).seat, 1);
  assert.equal(again.last(MSG.WELCOME).token, ani.token);
  assert.equal(env.host.state.players[1].autopilot, false);
  assert.deepEqual(again.last(MSG.STATE).state, viewFor(env.host.state, 1));
  env.clock.advance(5_000);
  assert.deepEqual([env.host.state.pending.p, env.host.state.pending.kind], [1, 'turn'], 'human timer, bot no longer plays');
  again.intent({ type: 'ROLL', p: 1 });
  assert.ok(env.events.some(e => e.type === 'dice' && e.p === 1));
});

test('saves after every action; snapshot round-trips', () => {
  const env = setup({ names: ['Ani'], bots: 1 });
  env.host.start();
  for (let i = 0; i < 12; i++) {
    const before = env.saves;
    const s = env.host.state;
    if (s.over) break;
    if (s.pending.p === 0) env.owner.intent(chooseAction(s, 0, env.trand));
    else if (s.pending.p === 1) env.clients[0].intent(chooseAction(s, 1, env.trand));
    else { env.clock.advance(0); continue; }
    assert.ok(env.saves > before, 'save requested after an action');
    const saved = env.host.snapshot();
    for (const k of ['code', 'savedAt', 'state', 'seats', 'settings', 'hostSeat', 'seq', 'passHash']) assert.ok(k in saved, k);
    assert.equal(saved.code, 'ABCDEF');
    assert.deepEqual(saved.state, env.host.state);
  }
});

test('restore (server restart) re-issues the pending decision; players come back with their tokens', () => {
  const env = setup({ settings: { size: 100, rezeki: 'banyak', property: true, turnSec: 30 }, names: ['Ani'], seed: 5 });
  const [ani] = env.clients;
  env.host.start();
  let s;
  for (let i = 0; i < 3000; i++) {
    hostPlay(env);
    s = env.host.state;
    if (s.pending.p === 1 && s.pending.kind === 'buy_prop') break;
    if (s.pending.p === 1) ani.intent(chooseAction(s, 1, env.trand));
    else env.clock.advance(1);
  }
  assert.equal(s.pending.kind, 'buy_prop');
  const snap = JSON.parse(JSON.stringify(env.host.snapshot()));   // lewat SQLite sebagai JSON
  env.host.dispose();       // server dimatikan
  env.net.dropAll();
  env.clock.advance(5_000);
  const host2 = new HostSession({ transport: env.net.hostTransport, clock: env.clock, rand: makeRand(77), botDelayMs: 0, snapshot: snap });
  assert.deepEqual(host2.state, snap.state);
  const evs = [];
  host2.on('state', m => evs.push(...m.events));
  env.clock.advance(60_000);
  assert.deepEqual(host2.state.pending, snap.state.pending, 'paused while nobody is connected');

  const again = client(env.net);
  again.hello({ name: 'Ani', token: ani.token });
  assert.equal(again.last(MSG.WELCOME).seat, 1);
  const m = again.last(MSG.STATE);
  assert.deepEqual(m.state.pending, snap.state.pending);
  assert.ok(m.seq > snap.seq, 'seq continues after restore');
  const own = client(env.net);
  own.hello({ name: 'Host', token: env.owner.token });
  assert.equal(own.last(MSG.WELCOME).seat, 0, 'owner back in seat 0');
  assert.equal(own.last(MSG.STATE).hostSeat, 0, 'still the owner');
  env.clock.advance(29_000);
  assert.deepEqual(host2.state.pending, snap.state.pending, 'timer restarted (full turnSec)');
  const tile = snap.state.pending.tile;
  again.intent({ type: 'DECIDE', p: 1, yes: true });
  again.intent({ type: 'DECIDE', p: 1, yes: true });
  assert.equal(evs.filter(e => e.type === 'buy' && e.what === 'prop').length, 1);
  assert.equal(host2.state.owners[tile], 1);
  const bad = client(env.net);
  bad.hello({ name: 'Ani', token: 'PALSU' });
  assert.equal(bad.last(MSG.WELCOME).spectator, true, 'unknown token mid-game → spectator (R47), not a seat');
  assert.equal(host2.seats.length, 2);
});

test('time limit', () => {
  const env = setup({ settings: { timeLimitMin: 30, turnSec: 60 }, bots: 1, botDelayMs: 120_000 });
  env.host.start();
  for (let i = 0; i < 29; i++) env.clock.advance(60_000);
  env.clock.advance(59_000);
  assert.ok(!env.host.state.timeUp && !env.host.state.over, 'not before 30 min');
  env.clock.advance(1_000);
  assert.equal(env.host.state.timeUp, true);
  assert.ok(env.host.state.elapsedMs >= 30 * 60_000);
  for (let i = 0; i < 10 && !env.host.state.over; i++) env.clock.advance(60_000);
  assert.equal(env.host.state.over, true);
  assert.equal(env.host.state.result.reason, 'time');
  assert.ok(env.events.some(e => e.type === 'over' && e.reason === 'time'));
});

test('ping drop', () => {
  const env = setup({ names: ['Ani', 'Budi'] });
  const [ani, budi] = env.clients;
  ani.pong = false;
  env.host.start();
  hostPlay(env);
  env.clock.advance(18_000);
  assert.ok(ani.all(MSG.PING).length >= 8, 'PING every 2 s');
  assert.equal(ani.closed, false);
  env.clock.advance(4_000);
  assert.equal(ani.closed, true, 'silent 20 s → dropped');
  assert.equal(budi.closed, false);
  untilPendingOf(env, 1);
  assert.equal(env.host.state.players[1].autopilot, true);
});

test('close ends the room for everyone and stops timers', () => {
  const env = setup({ names: ['Ani'] });
  const [ani] = env.clients;
  const ends = [];
  env.host.on('end', e => ends.push(e));
  env.host.start();
  const closed = [];
  env.host.on('closed', e => closed.push(e));
  env.host.close('room_ditutup');
  assert.equal(ani.last(MSG.END).reason, 'room_ditutup');
  assert.equal(ani.closed, true);
  assert.deepEqual(closed, [{ reason: 'room_ditutup' }]);
  assert.equal(ends.length, 0);
  const n = env.events.length;
  env.clock.advance(120_000);
  assert.equal(env.events.length, n);
});

test('turn timer is not reset by reconnects, disconnects, kicks or stray intents (final review #5)', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani', 'Budi', 'Cici'] });
  const [ani, budi, cici] = env.clients;
  env.host.start();
  untilPendingOf(env, 1);
  const n = env.events.length;
  assert.equal(ani.last(MSG.STATE).timerMs, 10_000, 'new turn → full time');
  env.clock.advance(6_000);
  budi.conn.close();                                    // putus
  const again = client(env.net);
  again.hello({ name: 'Budi', token: budi.token });     // sambung ulang
  env.host.kick(3);                                     // kick
  again.intent({ type: 'ROLL', p: 2 });                 // aksi nyasar (bukan gilirannya)
  cici.intent({ type: 'ROLL', p: 3 });
  const last = again.last(MSG.STATE);
  assert.ok(last.timerMs <= 4_000 && last.timerMs > 0, `remaining time sent, got ${last.timerMs}`);
  assert.equal(env.events.length, n, 'nothing happened yet');
  env.clock.advance(3_999);
  assert.equal(env.host.state.players[1].idleTurns, 0, 'still inside the original deadline');
  env.clock.advance(1);
  assert.equal(env.host.state.players[1].idleTurns, 1, 'expired at the original deadline, not 10 s after the last event');
});

test('a new turn of the same human after a flagged intent still gets the full timer', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani'] });
  const [ani] = env.clients;
  env.host.start();
  untilPendingOf(env, 1);
  env.clock.advance(2_000);
  ani.intent({ type: 'ROLL', p: 1 });
  untilPendingOf(env, 1);
  assert.equal(ani.last(MSG.STATE).timerMs, 10_000);
});

test('R22/R36: snapshot (SQLite) carries SHA-256 token and password hashes only', () => {
  const net = createMemoryNet(), clock = fakeClock();
  const host = new HostSession({ transport: net.hostTransport, clock, rand: makeRand(4), botDelayMs: 0, code: 'ABCDEF' });
  const own = client(net);
  own.hello({ name: 'Host' });
  host.setSettings({ password: 'rahasia-rt05' });
  const cs = ['Ani', 'Budi', 'Cici'].map(name => { const c = client(net); c.hello({ name, password: 'rahasia-rt05' }); return c; });
  host.start();
  own.intent({ type: 'ROLL', p: 0 });
  const tokens = [own.token, ...cs.map(c => c.token)];
  assert.ok(tokens.every(t => typeof t === 'string' && t.length >= 8));
  const json = JSON.stringify(host.snapshot());
  for (const t of tokens) assert.ok(!json.includes(t), 'no raw token in the snapshot');
  assert.ok(!json.includes('rahasia-rt05'), 'no room password in the snapshot');
  assert.deepEqual(host.snapshot().seats.map(s => s.tokenHash), tokens.map(t => createHash('sha256').update(t).digest('hex')));
  for (const c of [own, ...cs]) assert.ok(!JSON.stringify(c.msgs).includes('rahasia-rt05'), 'password never sent to clients');
});

test('owner ops: only the owner seat may change the room; errors come back as NOTICE', () => {
  const env = setup({ names: ['Ani'] });
  const [ani] = env.clients;
  ani.conn.send({ type: MSG.OWNER, op: 'add_bot' });
  ani.conn.send({ type: MSG.OWNER, op: 'settings', patch: { size: 200 } });
  assert.equal(env.host.seats.length, 2, 'non-owner ignored');
  assert.equal(env.host.settings.size, 100);
  env.owner.conn.send({ type: MSG.OWNER, op: 'settings', patch: { size: 200, junk: 1, seats: 3 } });
  assert.equal(env.host.settings.size, 200);
  assert.equal(env.host.settings.junk, undefined, 'unknown keys dropped');
  env.owner.conn.send({ type: MSG.OWNER, op: 'add_bot' });
  env.owner.conn.send({ type: MSG.OWNER, op: 'remove', seat: 'x' });
  env.owner.conn.send({ type: MSG.OWNER, op: 'remove', seat: 0 });
  assert.equal(env.host.seats.length, 3, 'bad seat / own seat ignored');
  env.owner.conn.send({ type: MSG.OWNER, op: 'remove', seat: 2 });
  assert.equal(env.host.seats.length, 2);
  env.owner.conn.send({ type: MSG.OWNER, op: 'start' });
  assert.ok(env.host.state, 'owner started the game');
  env.owner.conn.send({ type: MSG.OWNER, op: 'start' });
  assert.equal(env.owner.last(MSG.NOTICE).text, 'Game sudah mulai');
  env.owner.conn.send({ type: MSG.OWNER, op: 'nuke' });
});

test('ownership passes on LEAVE (lobby and game) and after a long disconnect', () => {
  const env = setup({ names: ['Ani', 'Budi'], bots: 1 });
  const [ani, budi] = env.clients;
  env.owner.conn.send({ type: MSG.LEAVE });
  let lobby = budi.last(MSG.LOBBY);
  assert.deepEqual(lobby.seats.map(s => s.name), ['Ani', 'Budi', 'Bot 1'], 'owner seat removed in the lobby');
  assert.equal(lobby.seats[0].host, true, 'Ani (next by join order) is the owner');
  assert.equal(ani.last(MSG.WELCOME).seat, 0);
  ani.conn.send({ type: MSG.OWNER, op: 'start' });
  assert.ok(env.host.state);
  // Di tengah game: pemilik putus 30 detik → Budi pemiliknya.
  ani.pong = false;
  ani.conn.close();
  env.clock.advance(29_000);
  assert.equal(env.host.hostSeat, 0);
  env.clock.advance(2_000);
  assert.equal(env.host.hostSeat, 1);
  assert.equal(budi.last(MSG.STATE).hostSeat, 1);
  // Budi keluar: Ani hanya putus (bisa kembali) → room tetap ada; Ani kembali = pemilik lagi.
  const closed = [];
  env.host.on('closed', e => closed.push(e));
  budi.conn.send({ type: MSG.LEAVE });
  assert.deepEqual(closed, []);
  const back = client(env.net);
  back.hello({ name: 'Ani', token: ani.token });
  assert.equal(env.host.hostSeat, 0, 'returning human takes over from a departed owner');
  // Ani juga keluar: tidak ada manusia tersisa → room ditutup.
  back.conn.send({ type: MSG.LEAVE });
  assert.deepEqual(closed, [{ reason: 'kosong' }]);
});

test('SEEN acks: timers start after every acking client finished animating (capped)', () => {
  const env = setup({ settings: { turnSec: 10 }, names: ['Ani'], bots: 1, botDelayMs: 100 });
  const [ani] = env.clients;
  env.host.start();
  ani.conn.send({ type: MSG.SEEN, seq: 0 });    // Ani mengirim SEEN mulai sekarang
  untilPendingOf(env, 2);
  const n = env.events.length, seq = env.host.seq;
  env.clock.advance(5_000);
  assert.equal(env.events.length, n, 'bot waits for Ani to finish animating');
  ani.conn.send({ type: MSG.SEEN, seq });
  env.clock.advance(100);
  assert.ok(env.events.length > n, 'bot acted right after SEEN');
  const seq2 = env.host.seq;
  run(env, 30_000);
  assert.ok(env.host.seq > seq2, 'cap: the game goes on without SEEN');
});

// ---------- Ruling R46: giliran pindah setelah pemain menutup kartu Jurus/Nasib (pending 'ack') ----------

function ackSetup(o = {}) {
  const env = setup({ settings: { turnSec: 30 }, names: ['Ani'], ...o });
  env.host.start();
  const s = env.host._state;
  s.pending = { kind: 'ack', p: 0, nasib: true, then: null };   // seolah kursi 0 baru mengambil Nasib
  env.host._commit([]);
  return env;
}

test('R46: server waits for ACK from the acting seat before the turn passes', () => {
  const env = ackSetup();
  const [ani] = env.clients;
  env.clock.advance(29_000);
  assert.equal(env.host.state.pending.kind, 'ack');
  assert.equal(env.host.state.turn, 0);
  assert.equal(env.owner.last(MSG.STATE).timerMs, 30_000, 'actor sees a turn timer while the dialog is open');
  ani.intent({ type: 'ACK' });                       // kursi lain: diabaikan (p selalu kursi pengirim)
  ani.intent({ type: 'ROLL' });
  assert.equal(env.host.state.pending.kind, 'ack');
  env.owner.intent({ type: 'ACK' });
  assert.equal(env.host.state.turn, 1);
  assert.equal(env.host.state.pending.kind, 'turn');
});

test('R46: without ACK the turn timer expires and the turn passes', () => {
  const env = ackSetup();
  env.clock.advance(29_900);
  assert.equal(env.host.state.pending.kind, 'ack');
  env.clock.advance(200);
  assert.equal(env.host.state.turn, 1);
  assert.equal(env.host.state.players[0].idleTurns, 1);
});

test('R46: a disconnected actor does not block — the ack resolves like a bot (reveal delay), not after the turn timer', () => {
  const env = ackSetup({ botDelayMs: 900 });
  env.owner.conn.close();
  env.clock.advance(2_400);
  assert.equal(env.host.state.pending.kind, 'ack');
  env.clock.advance(200);
  assert.equal(env.host.state.turn, 1, 'passed after ~2.5 s');
});

test('R46: bots wait ~2.5 s after their own Nasib / Jurus play, 0.9 s otherwise', () => {
  const env = setup({ names: [], bots: 1, botDelayMs: 900 });
  env.host.start();
  const s = env.host._state;
  s.turn = 1; s.pending = { kind: 'ack', p: 1, nasib: true, then: null };
  env.host._commit([]);
  env.clock.advance(2_400);
  assert.equal(env.host.state.pending.kind, 'ack');
  env.clock.advance(200);
  assert.equal(env.host.state.turn, 0);
  // kartu yang didapat bot (rahasia, tanpa dialog untuk orang lain): jeda bot biasa
  s.turn = 1;
  const s2 = env.host._state;
  s2.turn = 1; s2.pending = { kind: 'ack', p: 1, nasib: false, then: null };
  env.host._commit([]);
  env.clock.advance(950);
  assert.equal(env.host.state.turn, 0);
  // bot baru memainkan Jurus: lemparan dadunya menunggu 2,5 detik
  const s3 = env.host._state;
  s3.turn = 1; s3.pending = { kind: 'turn', p: 1, cardUsed: true, then: null };
  env.host._commit([{ type: 'card_play', p: 1, card: 'SANTET', target: 0 }]);
  env.clock.advance(2_400);
  assert.equal(env.host.state.turn, 1);
  assert.ok(!env.events.slice(-3).some(e => e.type === 'dice' && e.p === 1));
  env.clock.advance(200);
  assert.ok(env.events.some(e => e.type === 'dice' && e.p === 1));
});

test('R43: SEEN cap grows with long batches (6 hops + ladder + Nasib) and stays bounded', async () => {
  const { animCapMs, HOST } = await import('../src/net/host.js');
  assert.equal(animCapMs([]), HOST.ackCapMs);
  const long = [{ type: 'dice' }, { type: 'move', path: [1, 2, 3, 4, 5, 6] }, { type: 'ladder' },
    { type: 'nasib' }, { type: 'move', path: [7, 8, 9, 10] }, { type: 'snake' }, { type: 'card_gain' }];
  assert.ok(animCapMs(long) > 15_000, `cap ${animCapMs(long)}`);
  assert.equal(animCapMs(Array(100).fill({ type: 'snake' })), HOST.ackCapMaxMs);
});

// ---------- Ruling R47: penonton ----------

test('R47: joining mid-game makes a spectator: gets the filtered state, cannot act, never counted or waited for', () => {
  const env = setup({ settings: { turnSec: 30 }, names: ['Ani'], bots: 1 });
  const [ani] = env.clients;
  env.host.start();
  const v = client(env.net);
  v.hello({ name: 'Vino', avatar: '👀' });
  const w = v.last(MSG.WELCOME);
  assert.equal(w.seat, null); assert.equal(w.spectator, true); assert.ok(w.token);
  const st = v.last(MSG.STATE);
  assert.ok(st, 'spectator receives the current state right away');
  assert.equal(st.state.players.length, 3);
  for (const p of st.state.players) assert.ok(!Array.isArray(p.cards), 'no hand is visible to a spectator');
  assert.equal(typeof st.state.deck, 'number');
  assert.equal(st.spectators, 1);
  assert.equal(env.host.seats.length, 3);
  assert.equal(env.host.state.players.length, 3);
  // tidak bisa bertindak
  const before = env.host.seq;
  v.intent({ type: 'ROLL', p: 0 });
  v.conn.send({ type: MSG.READY, ready: true });
  v.conn.send({ type: MSG.OWNER, op: 'start' });
  assert.equal(env.host.seq, before);
  assert.equal(env.host.state.pending.p, 0);
  // obrolan dan reaksi diteruskan dengan nama penonton
  v.conn.send({ type: MSG.CHAT, text: 'halo' });
  v.conn.send({ type: MSG.REACT, emoji: '🔥' });
  assert.deepEqual(ani.last(MSG.CHAT), { type: MSG.CHAT, seat: null, name: '👀 Vino', text: 'halo' });
  assert.equal(ani.last(MSG.REACT).name, '👀 Vino');
  // STATE berikutnya juga sampai ke penonton; SEEN penonton tidak ditunggu
  v.conn.send({ type: MSG.SEEN, seq: -5 });
  ani.conn.send({ type: MSG.SEEN, seq: 0 });
  env.owner.intent({ type: 'ROLL' });
  assert.ok(v.last(MSG.STATE).seq > st.seq);
  assert.equal(env.host.seats.length, 3);
});

test('R47: spectator resumes with its token; snapshot keeps it; cap of 20 connected spectators', () => {
  const env = setup({ names: ['Ani'] });
  env.host.start();
  const v = client(env.net);
  v.hello({ name: 'Vino' });
  const token = v.last(MSG.WELCOME).token;
  v.conn.close();
  const v2 = client(env.net);
  v2.hello({ name: 'Siapa', token });
  assert.equal(v2.last(MSG.WELCOME).spectator, true);
  assert.equal(env.host.spectators.length, 1, 'same record, no duplicate');
  const snap = JSON.parse(JSON.stringify(env.host.snapshot()));
  assert.equal(snap.spectators.length, 1);
  assert.ok(!JSON.stringify(snap).includes(token), 'only the token hash is stored');
  for (let i = 0; i < 19; i++) client(env.net).hello({ name: 'V' + i });
  const extra = client(env.net);
  extra.hello({ name: 'Telat' });
  assert.equal(extra.last(MSG.REJECT).reason, 'penuh');
});

test('R47: Main Lagi turns spectators into players while seats are free; the rest keep watching', () => {
  const env = setup({ settings: { seats: 3 }, names: ['Ani'] });
  env.host.start();
  const a = client(env.net); a.hello({ name: 'Ani' });   // nama sama dengan pemain: dibedakan saat dapat kursi
  const b = client(env.net); b.hello({ name: 'Budi' });
  env.host._state.over = true;
  env.host._state.pending = null;
  env.host._state.result = { reason: 'finish', ranking: [{ p: 0, total: 1 }, { p: 1, total: 0 }], winner: 0, finisher: 0, finishers: [0] };
  assert.equal(env.host.backToLobby(), true);
  assert.equal(env.host.seats.length, 3);
  assert.equal(a.last(MSG.WELCOME).seat, 2);
  assert.ok(!a.last(MSG.WELCOME).spectator);
  assert.equal(env.host.seats[2].name, 'Ani 2');
  assert.equal(b.last(MSG.WELCOME).spectator, true, 'no free seat: still a spectator');
  assert.equal(b.last(MSG.LOBBY).spectators, 1);
  // kursi baru bisa bermain di game berikutnya dan kembali lewat token yang sama
  a.conn.send({ type: MSG.READY, ready: true });
  assert.equal(env.host.seats[2].ready, true);
});

test('a new room starts with the Normal preset', () => {
  const host = new HostSession({ transport: createMemoryNet().hostTransport, clock: fakeClock(), rand: makeRand(1), code: 'ABCDEF' });
  assert.deepEqual(host.settings, PRESETS.normal);
});
