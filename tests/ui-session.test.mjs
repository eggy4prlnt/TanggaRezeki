// ui-session.test.mjs — GameSession (src/ui/session.js): mode lawan bot, gate animasi, dan R12 (become_host →
// takeOver, superseded → klien, disconnect/close saat keluar) lewat transport memori + jam palsu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameSession, startBotGame } from '../src/ui/session.js';
import { HostSession } from '../src/net/host.js';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { hostPeerId, MSG } from '../src/net/protocol.js';
import { chooseAction } from '../src/core/bot.js';
import { viewForTargets } from '../src/ui/describe.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock, memStorage } from './net-helpers.mjs';

const flush = () => new Promise(r => setImmediate(r));

test('bot game: seat 0 local, 9 bots, plays to the end through intents; states are filtered for seat 0', () => {
  const clock = fakeClock(), rand = makeRand(3), r2 = makeRand(4);
  const states = [], ends = [];
  let sess = null;
  sess = startBotGame({ name: 'Ani', bots: 9, preset: 'kilat', clock, rand, botDelayMs: 50,
    onReady: s => {
      s.on('state', m => {
        states.push(m);
        const st = m.state, pend = st.pending;
        // UI otomatis: kursi 0 bermain lewat intent (seperti tombol/modal di layar).
        if (!st.over && pend.p === 0) s.intent(chooseAction(viewForTargets(st), 0, r2));
      });
      s.on('end', m => ends.push(m));
    } });
  assert.equal(sess.role, 'host');
  assert.equal(sess.mySeat, 0);
  for (let i = 0; i < 200000 && !ends.length; i++) clock.advance(50);
  {
    assert.equal(ends.length, 1);
    assert.equal(ends[0].reason, 'over');
    const first = states[0].state;
    assert.equal(first.players.length, 10);
    assert.equal(first.size, 100, 'preset kilat → board 100');
    assert.ok(first.players.slice(1).every(p => p.bot));
    for (const m of states) {
      assert.ok(Array.isArray(m.state.players[0].cards), 'own hand visible');
      for (const p of m.state.players.slice(1)) assert.equal(typeof p.cards.count, 'number', 'other hands are counts only');
      for (const e of m.events) if (e.type === 'card_gain' && e.p !== 0) assert.equal(e.card, null);
    }
    assert.ok(states.at(-1).state.over);
    sess.leave();
  }
});

test('gate: bot delay starts only when the UI says it is idle; a newer commit cancels a stale start', () => {
  const clock = fakeClock(), rand = makeRand(5);
  const waiting = [];
  const states = [];
  startBotGame({ name: 'Ani', bots: 2, preset: 'kilat', clock, rand, botDelayMs: 100, gate: fn => waiting.push(fn),
    onReady: s => s.on('state', m => states.push(m)) });
  // Kursi 0 (manusia) giliran pertama: timer manusia menunggu gate.
  assert.equal(states.length, 1);
  clock.advance(60_000);
  assert.equal(states.length, 1, 'nothing happens while the gate is closed');
  assert.equal(waiting.length, 1);
  waiting.shift()();
  clock.advance(15_000);                // turnSec kilat = 15
  assert.ok(states.length > 1, 'timer expired after the gate opened');
});

test('gate: stale start from an older commit is ignored', () => {
  const clock = fakeClock(), rand = makeRand(6);
  const waiting = [], states = [];
  const sess = startBotGame({ name: 'Ani', bots: 1, preset: 'kilat', clock, rand, botDelayMs: 100, gate: fn => waiting.push(fn),
    onReady: s => s.on('state', m => states.push(m)) });
  const stale = waiting.shift();
  sess.intent({ type: 'ROLL', p: 0 });   // commit baru → gate baru
  assert.equal(waiting.length, 1);
  stale();                               // basi: tidak memasang timer
  clock.advance(100);
  const n = states.length;
  clock.advance(1000);
  assert.equal(states.length, n, 'stale start armed nothing');
  waiting.shift()();
  clock.advance(100);
  assert.ok(states.length > n, 'fresh start arms the bot');
});

// --- R12 lewat transport memori ---
const CODE = 'ABC234';
const pid = g => hostPeerId(CODE, g);

function world() {
  const net = createMemoryNet(), clock = fakeClock();
  const A = { storage: memStorage() };
  A.transport = net.listen(pid(0));
  A.host = new HostSession({ transport: A.transport, storage: A.storage, clock, rand: makeRand(1), botDelayMs: 900,
    hostPlayer: { name: 'Ani' }, code: CODE });
  A.host.setSettings({ turnSec: 60 });
  return { net, clock, A };
}

test('R12: client GameSession becomes host on become_host (takeOver) and keeps emitting filtered state', async () => {
  const { net, clock, A } = world();
  const disconnects = [];
  const B = new GameSession({ clock, rand: makeRand(2), storage: memStorage(), botDelayMs: 900,
    connect: ({ code, hostGen }) => net.connect(hostPeerId(code, hostGen)), listen: g => net.listen(pid(g)),
    disconnect: () => disconnects.push(1) });
  const roles = [], states = [];
  B.on('role', r => roles.push(r));
  B.on('state', m => states.push(m));
  B.join({ code: CODE, name: 'Budi' });
  assert.equal(B.role, 'client');
  assert.equal(B.mySeat, 1);
  A.host.addBot();
  A.host.start();
  // giliran host (kursi 0) dimainkan sampai pending milik klien atau bot
  const r = makeRand(9);
  for (let i = 0; i < 50 && A.host.state.pending.p === 0; i++) A.host.localIntent(chooseAction(A.host.state, 0, r));
  clock.advance(3000);
  assert.ok(B.client.backup, 'B is a backup');
  A.transport.destroy();                 // tab host ditutup
  clock.advance(25_000);
  await flush();
  assert.equal(B.role, 'host', 'took over');
  assert.equal(B.host.hostGen, 1);
  assert.equal(B.mySeat, 1);
  assert.deepEqual(roles, ['client', 'host']);
  const last = states.at(-1).state;
  assert.ok(Array.isArray(last.players[1].cards));
  assert.equal(typeof last.players[0].cards.count, 'number', 'still filtered after becoming host');
  B.leave();
  assert.equal(B.host.disposed, true, 'leave closes the host');
  assert.equal(disconnects.length >= 1, true, 'peerDisconnect on leave');
});

test('R12: host GameSession that is superseded rejoins as a client of the higher hostGen', () => {
  const { net, clock, A } = world();
  const calls = [];
  const S = new GameSession({ clock, rand: makeRand(2), storage: A.storage,
    connect: ({ code, hostGen }) => { calls.push(hostGen); return net.connect(hostPeerId(code, hostGen)); } });
  S.attachHost(A.host);
  A.host.addBot();
  A.host.start();
  // host baru gen 1 sudah ada (mis. cadangan mengambil alih saat A kehilangan jaringan)
  const snap = A.host.snapshot();
  const t1 = net.listen(pid(1));
  const h1 = HostSession.fromBackup({ snapshot: snap, transport: t1,
    storage: memStorage(), clock, rand: makeRand(3), mySeat: 0, hostGen: 1 });
  assert.ok(h1);
  const roles = [];
  S.on('role', r => roles.push(r));
  A.host.stepDown(1);
  assert.deepEqual(roles, ['client']);
  assert.equal(S.role, 'client');
  assert.ok(calls.includes(1), 'joins hostGen 1');
});

test('R12: client session calls disconnect when the client ends; leave() on a client too', () => {
  const { net, clock, A } = world();
  let n = 0;
  const B = new GameSession({ clock, rand: makeRand(2), storage: memStorage(),
    connect: ({ code, hostGen }) => net.connect(hostPeerId(code, hostGen)), disconnect: () => { n++; } });
  const ends = [];
  B.on('end', m => ends.push(m));
  B.join({ code: CODE, name: 'Budi' });
  A.host.close();                        // END ke klien
  assert.equal(ends[0].reason, 'host_pergi');
  assert.equal(B.client.status, 'ended');
  assert.ok(n >= 1);
  B.leave();
  assert.ok(n >= 2);
});

test('leave() on a host with clients sends END and frees the transport', () => {
  const { net, clock, A } = world();
  const S = new GameSession({ clock, rand: makeRand(2), storage: A.storage });
  S.attachHost(A.host);
  const c = net.connect(pid(0)), got = [];
  c.onMessage(m => got.push(m.type));
  c.send({ type: MSG.HELLO, version: '1.0.0', name: 'Cici' });
  S.leave();
  assert.ok(got.includes(MSG.END));
  assert.deepEqual(net.ids(), [], 'peer id released');
});
