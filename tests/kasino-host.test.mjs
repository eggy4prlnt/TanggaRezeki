// kasino-host.test.mjs — Kasino lewat server (Ruling R48/R50): tombol JUDI (GAMBLE) sebelum melempar dadu, putaran dari
// rand server sama untuk semua (pemain + penonton), taruhan yang sedang disusun terlihat langsung (LIVE), timer giliran
// berhenti selama meja terbuka dan penuh lagi sesudah OKE penjudi (R46), timeout = tidak main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession, HOST } from '../src/net/host.js';
import { MSG } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock } from './net-helpers.mjs';
import { turnPending } from '../src/core/state.js';

function client(net) {
  const conn = net.connect();
  const c = { conn, msgs: [], seat: null };
  conn.onMessage(m => {
    c.msgs.push(m);
    if (m.type === MSG.WELCOME) c.seat = m.seat;
    if (m.type === MSG.PING) conn.send({ type: MSG.PONG });
  });
  c.hello = (o = {}) => conn.send({ type: MSG.HELLO, version: VERSION, name: 'X', avatar: '🙂', ...o });
  c.all = type => c.msgs.filter(m => m.type === type);
  c.last = type => c.all(type).at(-1);
  c.intent = action => conn.send({ type: MSG.INTENT, action });
  return c;
}

// Kursi 0 = Host, 1 = Ani, 2 = bot. Giliran kursi `who` (pending 'turn', white-box); human `who` menekan JUDI bila gamble.
function world(who = 1, { coins = 120, turnSec = 15, gamble = true } = {}) {
  const net = createMemoryNet(), clock = fakeClock();
  const host = new HostSession({ transport: net.hostTransport, clock, rand: makeRand(5), code: 'ABCDEF' });
  const owner = client(net); owner.hello({ name: 'Host' });
  const ani = client(net); ani.hello({ name: 'Ani' });
  host.addBot();
  host.setSettings({ rezeki: 'sedang', turnSec });
  host.start();
  const spec = client(net); spec.hello({ name: 'Nonton' });
  const s = host.state;
  s.players.forEach(p => { p.coins = coins; p.cards = []; });
  s.turn = who;
  s.pending = turnPending(who);
  host._commit([]);
  const w = { net, clock, host, owner, ani, spec };
  if (gamble && who !== 2) [owner, ani][who].intent({ type: 'GAMBLE', p: who });
  return w;
}
const stateEvents = (c, type) => c.all(MSG.STATE).flatMap(m => m.events).filter(e => e.type === type);

test('R50 host: JUDI hanya dari pemain yang gilirannya, sebelum melempar dadu, sekali per giliran, koin ≥ 25', () => {
  const w = world(1, { gamble: false });
  w.owner.intent({ type: 'GAMBLE', p: 1 });
  w.spec.intent({ type: 'GAMBLE', p: 1 });
  assert.equal(w.host.state.pending.kind, 'turn', 'bukan gilirannya / penonton: ditolak');
  const poor = world(1, { coins: 24 });
  assert.equal(poor.host.state.pending.kind, 'turn', 'koin < 25: ditolak');
  const off = world(1, { gamble: false });
  off.host.state.settings.kasino = false;
  off.ani.intent({ type: 'GAMBLE', p: 1 });
  assert.equal(off.host.state.pending.kind, 'turn', 'Kasino mati: ditolak');
  w.ani.intent({ type: 'GAMBLE', p: 1 });
  assert.equal(w.host.state.pending.kind, 'casino');
  w.ani.intent({ type: 'DECIDE', p: 1, yes: false });
  assert.deepEqual(w.host.state.pending, { kind: 'turn', p: 1, cardUsed: false, then: null, gambled: true });
  w.ani.intent({ type: 'GAMBLE', p: 1 });
  assert.equal(w.host.state.pending.kind, 'turn', 'sekali per giliran');
  const rolled = world(1, { gamble: false });
  rolled.ani.intent({ type: 'ROLL', p: 1 });
  rolled.ani.intent({ type: 'GAMBLE', p: 1 });
  assert.equal(stateEvents(rolled.spec, 'gamble').length, 0, 'sesudah melempar dadu: ditolak');
});

test('kasino host: taruhan disusun terlihat langsung oleh semua; hanya penjudi yang bisa', () => {
  const w = world(1);
  assert.equal(w.ani.last(MSG.STATE).timerMs, HOST.casinoMinMs, 'waktu memilih ≥ 20 detik walau giliran 15 detik');
  w.ani.conn.send({ type: MSG.LIVE, stake: 50, bet: 'red' });
  w.ani.conn.send({ type: MSG.LIVE, stake: 999, bet: 'bogus' });
  w.owner.conn.send({ type: MSG.LIVE, stake: 25, bet: 'black' });          // bukan penjudi: diabaikan
  for (const c of [w.owner, w.spec]) {
    assert.deepEqual(c.all(MSG.LIVE).map(m => [m.seat, m.kind, m.stake, m.bet]), [[1, 'casino', 50, 'red'], [1, 'casino', null, null]]);
  }
  w.owner.intent({ type: 'BET', p: 1, stake: 25, bet: 'red' });
  w.spec.intent({ type: 'BET', p: 1, stake: 25, bet: 'red' });
  assert.equal(w.host.state.pending.kind, 'casino', 'orang lain tidak bisa bertaruh untuk penjudi');
});

test('R50 host: timer giliran berhenti selama meja terbuka; sesudah OKE giliran sama dengan waktu penuh, lalu lempar dadu', () => {
  const w = world(1, { gamble: false });
  w.clock.advance(12_000);                         // 12 dari 15 detik giliran terpakai
  w.ani.intent({ type: 'GAMBLE', p: 1 });
  w.clock.advance(HOST.casinoMinMs - 1000);        // lebih lama dari sisa waktu giliran: meja punya timer sendiri
  assert.equal(w.host.state.pending.kind, 'casino');
  w.ani.intent({ type: 'BET', p: 1, stake: 50, bet: 'dz:2' });
  const results = [w.owner, w.ani, w.spec].map(c => stateEvents(c, 'roulette'));
  for (const r of results) assert.equal(r.length, 1);
  assert.deepEqual(results[0][0], results[1][0]); assert.deepEqual(results[0][0], results[2][0]);
  const ev = results[0][0];
  assert.equal(ev.p, 1); assert.equal(ev.bet, 'dz:2'); assert.equal(ev.stake, 50);
  assert.equal(w.host.state.players[1].coins, 120 + ev.net);
  assert.equal(w.host.state.pending.kind, 'ack');
  assert.equal(w.host.state.pending.casino, true);
  w.clock.advance(14_000);
  assert.equal(w.host.state.pending.kind, 'ack', 'pemain lain menunggu penjudi menutup hasil');
  w.ani.intent({ type: 'ACK', p: 1 });
  assert.equal(w.host.state.pending.kind, 'turn');
  assert.equal(w.host.state.turn, 1, 'giliran yang sama: masih harus melempar dadu');
  assert.equal(w.ani.last(MSG.STATE).timerMs, 15_000, 'waktu giliran penuh lagi');
  w.clock.advance(14_999);
  assert.equal(w.host.state.pending.kind, 'turn');
  assert.equal(w.host.state.players[1].idleTurns, 0);
  w.ani.intent({ type: 'ROLL', p: 1 });
  assert.equal(stateEvents(w.spec, 'dice').at(-1)?.p, 1);
});

test('kasino host: waktu meja habis = tidak main (koin utuh, bukan AFK), giliran sama dengan waktu penuh', () => {
  const w = world(1);
  w.clock.advance(HOST.casinoMinMs - 1);
  assert.equal(w.host.state.pending.kind, 'casino');
  w.clock.advance(1);
  assert.equal(stateEvents(w.spec, 'roulette').length, 0);
  assert.equal(w.host.state.players[1].coins, 120);
  assert.equal(w.host.state.players[1].idleTurns, 0);
  assert.equal(w.host.state.turn, 1);
  assert.equal(w.host.state.pending.kind, 'turn');
  assert.equal(w.ani.last(MSG.STATE).timerMs, 15_000);
});

test('R50 host: bot kaya kadang menekan JUDI; putaran terlihat, jeda baca, lalu bot melempar dadu', () => {
  let played = 0;
  for (let k = 0; k < 60 && !played; k++) {
    const w = world(2, { coins: 300 });
    w.host.rand = makeRand(100 + k);
    w.clock.advance(HOST.botDelayMs);
    if (!stateEvents(w.spec, 'gamble').length) continue;
    played++;
    w.clock.advance(HOST.botDelayMs);
    const ev = stateEvents(w.spec, 'roulette');
    assert.equal(ev.length, 1);
    assert.equal(w.host.state.pending.kind, 'ack');
    w.clock.advance(HOST.botRevealMs - 1);
    assert.equal(w.host.state.pending.kind, 'ack', 'jeda baca untuk penonton');
    w.clock.advance(1);
    assert.deepEqual(w.host.state.pending, { kind: 'turn', p: 2, cardUsed: false, then: null, gambled: true });
    w.clock.advance(HOST.botDelayMs);
    assert.equal(stateEvents(w.spec, 'dice').at(-1)?.p, 2, 'bot melempar dadu sesudah berjudi');
  }
  assert.ok(played, 'bot berjudi setidaknya sekali dari 60 giliran');
});

test('R50 host: kursi autopilot / putus tidak pernah berjudi', () => {
  const w = world(1, { coins: 500, gamble: false });
  w.host.state.players[1].autopilot = true;
  w.host._commit([]);
  w.clock.advance(HOST.botDelayMs * 3);
  assert.equal(stateEvents(w.spec, 'gamble').length, 0);
});
