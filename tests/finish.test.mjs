// R45 (game jalan terus sampai 3 pemain finis) dan R46 (giliran pindah setelah kartu ditutup: pending 'ack').
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { chooseAction } from '../src/core/bot.js';
import { finishGoal } from '../src/core/rules/retire.js';
import { standings, finalRanking } from '../src/core/score.js';
import { seqRand as seqExact, game, types, ofType, BASIC } from './helpers.mjs';
import { playGame } from '../sim/play.mjs';
import { makeRand } from '../sim/rng.mjs';

const ROLL = p => ({ type: 'ROLL', p });
const seqRand = v => seqExact([...v, 99, 99, 99]);
const four = (o = {}) => game({ players: [{ pos: 98 }, { pos: 44 }, { pos: 20 }, { pos: 30 }], ...o });

test('R45: finishGoal = min(3, players - 1)', () => {
  for (const [n, g] of [[2, 1], [3, 2], [4, 3], [10, 3]]) {
    assert.equal(finishGoal(game({ players: Array.from({ length: n }, () => ({})) })), g);
  }
});

test('R45: first finisher gets place 1, game continues, pawn stays at the finish, turn moves on', () => {
  const r = apply(four(), ROLL(0), seqRand([1]));
  assert.equal(r.state.over, false);
  assert.deepEqual(ofType(r.events, 'retire')[0], { type: 'retire', p: 0, gen: 1, score: ofType(r.events, 'retire')[0].score, place: 1 });
  assert.deepEqual(r.state.finishers, [0]);
  assert.equal(r.state.players[0].pos, 100);
  assert.equal(r.state.turn, 1);
  assert.ok(!types(r.events).includes('over'));
});

test('R45: finishers are skipped in the turn rotation (round still counts at seat 0)', () => {
  const s = four({ turn: 3, finishers: [0, 2] });
  s.players[0].pos = 100; s.players[2].pos = 100;
  s.players[3].pos = 40;
  const round = s.round;
  const r = apply(s, ROLL(3), seqRand([0]));        // 40 → 41, tanpa efek
  assert.equal(r.state.turn, 1);
  assert.equal(r.state.round, round + 1);
  const r2 = apply(r.state, ROLL(1), seqRand([0]));
  assert.equal(r2.state.turn, 3, 'seat 2 finished: skipped');
});

test('R45: finished players cannot be attacked', async () => {
  const { validTargets } = await import('../src/core/rules/jurus.js');
  const s = four({ finishers: [0] });
  s.players[0].pos = 100; s.turn = 1; s.pending = { kind: 'turn', p: 1, cardUsed: false, then: null };
  s.players[1].cards = ['SANTET'];
  assert.ok(!validTargets(s, 1, 'SANTET').includes(0));
});

test('R45: game ends when the 3rd player finishes; ranking = finish order, then score', () => {
  const s = four({ finishers: [2, 3] });
  s.players[2].pos = 100; s.players[3].pos = 100;
  s.players[1].coins = 0; s.players[1].pos = 70;    // p1: belum finis, skor petak lebih tinggi dari ... tetap di belakang
  const r = apply(s, ROLL(0), seqRand([1]));
  assert.ok(r.state.over);
  assert.equal(ofType(r.events, 'retire')[0].place, 3);
  assert.deepEqual(r.state.result.ranking.map(x => x.p), [2, 3, 0, 1]);
  assert.deepEqual(r.state.result.finishers, [2, 3, 0]);
  assert.equal(r.state.result.winner, 2);
  assert.equal(standings(r.state).retiredFirst, true);
});

test('R45: non-finishers are ranked by score behind the finishers', () => {
  const s = game({ players: [{ pos: 100 }, { pos: 5 }, { pos: 60 }, { pos: 30 }], finishers: [0] });
  assert.deepEqual(finalRanking(s).map(x => x.p), [0, 2, 3, 1]);
});

test('R45: 10-bot games end with exactly 3 finishers and they lead the ranking', () => {
  for (let g = 0; g < 20; g++) {
    const res = playGame({ preset: 'dasar', settings: BASIC, players: 10, rand: makeRand(900 + g), maxActions: 20000 });
    assert.equal(res.state.result.reason, 'finish');
    const fin = res.state.result.finishers;
    assert.equal(fin.length, 3);
    assert.deepEqual(res.state.result.ranking.slice(0, 3).map(x => x.p), fin);
    for (const p of fin) assert.equal(res.state.players[p].pos, 100);
  }
});

test('R46: a turn with a Nasib card waits for ACK from the actor; others cannot act', () => {
  // petak 11 = Nasib di papan fixture; Kondangan, dadu nasib 3 → tanpa efek
  const r = apply(game({ players: [{ pos: 9 }, {}] }), ROLL(0), seqRand([1, 0, 2]));
  assert.ok(types(r.events).includes('nasib'));
  assert.deepEqual(r.state.pending, { kind: 'ack', p: 0, nasib: true, then: null });
  assert.equal(r.state.turn, 0);
  assert.throws(() => apply(r.state, ROLL(1), seqRand([0])), e => e.code === 'not_your_turn');
  assert.throws(() => apply(r.state, { type: 'ACK', p: 1 }, seqRand([])), e => e.code === 'not_your_turn');
  assert.throws(() => apply(r.state, ROLL(0), seqRand([0])), e => e.code === 'bad_action');
  const a = apply(r.state, { type: 'ACK', p: 0 }, seqRand([]));
  assert.equal(a.state.turn, 1); assert.equal(a.state.pending.kind, 'turn');
  assert.equal(a.state.turnReveal, null);
  const t = apply(r.state, { type: 'TIMEOUT', p: 0 }, seqRand([]));
  assert.equal(t.state.turn, 1);
});

test('R46: gaining a Jurus card also waits (nasib flag false); a plain turn does not', () => {
  const r = apply(game({ players: [{ pos: 5 }, {}] }), ROLL(0), seqRand([1]));   // petak 7 = Jurus
  assert.deepEqual(r.state.pending, { kind: 'ack', p: 0, nasib: false, then: null });
  assert.equal(chooseAction(r.state, 0, () => 0).type, 'ACK');
  const plain = apply(game({ players: [{ pos: 40 }, {}] }), ROLL(0), seqRand([0]));
  assert.equal(plain.state.pending.kind, 'turn'); assert.equal(plain.state.turn, 1);
});

test('R46: ACK is not valid outside an ack pending; TIME_UP during ack ends the game', () => {
  assert.throws(() => apply(game(), { type: 'ACK', p: 0 }, seqRand([])), e => e.code === 'bad_action');
  const r = apply(game({ players: [{ pos: 5 }, {}] }), ROLL(0), seqRand([1]));
  const t = apply(r.state, { type: 'TIME_UP' }, seqRand([]));
  assert.ok(t.state.over); assert.equal(t.state.result.reason, 'time');
});
