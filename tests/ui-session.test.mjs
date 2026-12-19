// ui-session.test.mjs — GameSession (src/ui/session.js): mode lawan bot (host lokal + klien memori), SEEN dari
// whenIdle (jeda bot menunggu animasi UI), dan keluar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASIC } from './helpers.mjs';
import { startBotGame } from '../src/ui/session.js';
import { chooseAction } from '../src/core/bot.js';
import { viewForTargets } from '../src/ui/describe.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock } from './net-helpers.mjs';

test('bot game: seat 0 local, 9 bots, plays to the end through intents; states are filtered for seat 0', () => {
  const clock = fakeClock(), rand = makeRand(3), r2 = makeRand(4);
  const states = [], ends = [];
  let sess = null;
  sess = startBotGame({ name: 'Ani', bots: 9, settings: BASIC, clock, rand, botDelayMs: 50,
    onReady: s => {
      s.on('state', m => {
        states.push(m);
        const st = m.state, pend = st.pending;
        // UI otomatis: kursi 0 bermain lewat intent (seperti tombol/modal di layar).
        if (!st.over && pend.p === 0) s.intent(chooseAction(viewForTargets(st), 0, r2));
      });
      s.on('end', m => ends.push(m));
    } });
  assert.equal(sess.isOwner, true);
  assert.equal(sess.mySeat, 0);
  for (let i = 0; i < 200000 && !ends.length; i++) clock.advance(50);
  {
    assert.equal(ends.length, 1);
    assert.equal(ends[0].reason, 'over');
    const first = states[0].state;
    assert.equal(first.players.length, 10);
    assert.equal(first.size, 100, 'pengaturan dasar → board 100');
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

test('whenIdle: bot delay starts only after the UI finished animating (SEEN); stale acks do not count', () => {
  const clock = fakeClock(), rand = makeRand(5);
  const waiting = [], states = [];
  const sess = startBotGame({ name: 'Ani', bots: 2, settings: BASIC, clock, rand, botDelayMs: 100, whenIdle: fn => waiting.push(fn),
    onReady: s => s.on('state', m => states.push(m)) });
  assert.equal(states.length, 1);
  assert.equal(waiting.length, 1);
  waiting.shift()();                     // animasi STATE pertama selesai → SEEN
  sess.intent({ type: 'ROLL', p: 0 });   // giliran manusia: dadu dilempar
  const n = states.length;
  assert.ok(n > 1);
  clock.advance(5_000);
  assert.equal(states.length, n, 'nothing happens while the UI is still animating');
  for (const f of waiting.splice(0)) f();
  clock.advance(200);
  assert.ok(states.length > n, 'bot moved after SEEN');
  sess.leave();
});

test('whenIdle cap: a UI that never reports idle cannot stall the bot game', () => {
  const clock = fakeClock(), rand = makeRand(6);
  const states = [];
  let first = true;
  const sess = startBotGame({ name: 'Ani', bots: 1, settings: BASIC, clock, rand, botDelayMs: 100,
    whenIdle: fn => { if (first) { first = false; fn(); } },   // hanya SEEN pertama yang dikirim
    onReady: s => s.on('state', m => states.push(m)) });
  sess.intent({ type: 'ROLL', p: 0 });
  const n = states.length;
  clock.advance(30_000);
  assert.ok(states.length > n, 'host went on after the ack cap');
  sess.leave();
  const m = states.length;
  clock.advance(60_000);
  assert.equal(states.length, m, 'leave() stops the local host');
});
