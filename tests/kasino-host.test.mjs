// kasino-host.test.mjs — Kasino lewat server (Ruling R48): putaran dari rand server sama untuk semua (pemain + penonton),
// taruhan yang sedang disusun terlihat langsung (LIVE), giliran menunggu penjudi selesai (R46), timeout = tidak main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession, HOST } from '../src/net/host.js';
import { MSG } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock } from './net-helpers.mjs';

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

// Kursi 0 = Host, 1 = Ani, 2 = bot. Kursi `who` diletakkan di petak Kasino sebagai pending 'casino' (white-box).
function world(who = 1, { coins = 120, turnSec = 15 } = {}) {
  const net = createMemoryNet(), clock = fakeClock();
  const host = new HostSession({ transport: net.hostTransport, clock, rand: makeRand(5), code: 'ABCDEF' });
  const owner = client(net); owner.hello({ name: 'Host' });
  const ani = client(net); ani.hello({ name: 'Ani' });
  host.addBot();
  host.setSettings({ rezeki: 'sedang', turnSec });
  host.start();
  const spec = client(net); spec.hello({ name: 'Nonton' });
  const s = host.state, tile = s.size === 100 ? 35 : 0;   // papan 100: petak Kasino pertama = 35
  s.players.forEach(p => { p.coins = coins; p.cards = []; });
  s.turn = who;
  s.players[who].pos = tile;
  s.pending = { kind: 'casino', p: who, tile, stakes: [25, 50, 100], then: { step: 'senggol', p: who, depth: 0 } };
  host._commit([]);
  return { net, clock, host, owner, ani, spec };
}
const stateEvents = (c, type) => c.all(MSG.STATE).flatMap(m => m.events).filter(e => e.type === type);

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

test('kasino host: satu putaran server, hasil sama untuk pemain dan penonton; giliran menunggu OKE penjudi (R46)', () => {
  const w = world(1);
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
  assert.equal(w.host.state.turn, 2);
});

test('kasino host: waktu habis = tidak main (koin utuh), giliran pindah', () => {
  const w = world(1);
  w.clock.advance(HOST.casinoMinMs - 1);
  assert.equal(w.host.state.pending.kind, 'casino');
  w.clock.advance(1);
  assert.equal(stateEvents(w.spec, 'roulette').length, 0);
  assert.equal(w.host.state.players[1].coins, 120);
  assert.equal(w.host.state.turn, 2);
});

test('kasino host: bot kaya kadang main; putaran terlihat dan bot menunggu jeda baca sebelum giliran pindah', () => {
  let played = 0;
  for (let k = 0; k < 12 && !played; k++) {
    const w = world(2, { coins: 300 });
    w.host.rand = makeRand(100 + k);
    w.clock.advance(HOST.botDelayMs);
    const ev = stateEvents(w.spec, 'roulette');
    if (!ev.length) { assert.equal(w.host.state.turn, 0, 'tidak main → giliran pindah'); continue; }
    played++;
    assert.equal(ev[0].stake, 25);
    assert.equal(w.host.state.pending.kind, 'ack');
    w.clock.advance(HOST.botRevealMs - 1);
    assert.equal(w.host.state.pending.kind, 'ack', 'jeda baca untuk penonton');
    w.clock.advance(1);
    assert.equal(w.host.state.turn, 0);
  }
  assert.ok(played, 'bot main setidaknya sekali dari 12 percobaan');
});
