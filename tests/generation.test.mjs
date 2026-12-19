import { test } from 'node:test'; import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { BAL } from '../src/core/balance.js';
import { phaseOf } from '../src/core/boards.js';
import { standings } from '../src/core/score.js';
import { seqRand as seqExact, game, types, ofType } from './helpers.mjs';

const ROLL = p => ({ type: 'ROLL', p });
const seqRand = v => seqExact([...v, 99]);
const G = (gens, pl = {}, o = {}) => game({ settings: { generations: gens, rezeki: 'sedang', property: true, retire: 'ringan' }, players: [{ pos: 98, married: true, ...pl }, { pos: 20 }], ...o });

test('retire in gen 1 of 2 starts generation 2', () => {
  const s = G(2, { coins: 41, house: true, cards: ['X'], seenPhases: ['a', 'b'] });
  s.owners[7] = 0;
  const r = apply(s, ROLL(0), seqRand([1]));
  const t = types(r.events);
  assert.ok(t.indexOf('retire') < t.indexOf('newgen') && t.indexOf('newgen') < t.indexOf('turn'));
  assert.equal(ofType(r.events, 'retire')[0].gen, 1);
  assert.deepEqual(ofType(r.events, 'newgen')[0], { type: 'newgen', p: 0, gen: 2, coins: Math.floor(41 * BAL.inheritCoins) });
  const pl = r.state.players[0];
  assert.equal(pl.pos, 1); assert.equal(pl.gen, 2); assert.equal(pl.coins, 20);
  assert.equal(pl.married, false); assert.equal(pl.house, true);
  assert.deepEqual(pl.cards, ['X']); assert.equal(r.state.owners[7], 0);
  assert.deepEqual(pl.seenPhases, [phaseOf(r.state.customBoard, 1).id]);
  assert.equal(pl.genScores.length, 1);
  assert.equal(ofType(r.events, 'retire')[0].score, pl.genScores[0]);
  assert.equal(r.state.over, false); assert.equal(r.state.turn, 1);
});

test('retire in the last generation ends the game; winner = rank 1, not auto the retiree', () => {
  const s = G(2, { gen: 2, genScores: [] }, {});
  s.players[1].genScores = [500]; s.players[1].gen = 2;
  const r = apply(s, ROLL(0), seqRand([1]));
  const o = ofType(r.events, 'over')[0];
  assert.equal(o.reason, 'finish'); assert.equal(o.ranking[0].p, 1);
  assert.equal(r.state.result.winner, 1);
  assert.deepEqual(r.state.result, { reason: 'finish', ranking: o.ranking, winner: 1, finisher: 0 });
  assert.ok(r.state.over);
});

test('generations: 1 -> the retiree wins even with a lower score and is ranked #1 everywhere (R20)', () => {
  const s = G(1);
  s.players[1].coins = 5000;
  const r = apply(s, ROLL(0), seqRand([1]));
  const o = ofType(r.events, 'over')[0];
  assert.deepEqual(o.ranking.map(x => x.p), [0, 1], 'retiree first, then by score');
  assert.ok(o.ranking[0].total < o.ranking[1].total);
  assert.equal(r.state.result.winner, 0);
  assert.equal(r.state.result.finisher, 0);
  assert.deepEqual(r.state.result.ranking, o.ranking);
  const st = standings(r.state);
  assert.equal(st.ranking[0].p, 0); assert.equal(st.winner, 0); assert.equal(st.retiredFirst, true);
});

test('standings: 1-gen result saved before R20 (winner != ranking[0]) still puts the winner first', () => {
  const s = G(1);
  s.result = { reason: 'finish', ranking: [{ p: 1, total: 900 }, { p: 0, total: 300 }], winner: 0 };
  const st = standings(s);
  assert.deepEqual(st.ranking.map(x => x.p), [0, 1]);
  assert.equal(st.finisher, 0); assert.equal(st.retiredFirst, true);
});

test('generations > 1: finisher is not moved up; retiredFirst only if #1 is the finisher', () => {
  const s = G(2, { gen: 2 });
  s.players[1].genScores = [500]; s.players[1].gen = 2;
  const r = apply(s, ROLL(0), seqRand([1]));
  const st = standings(r.state);
  assert.equal(st.winner, 1); assert.equal(st.finisher, 0); assert.equal(st.retiredFirst, false);
  const s2 = G(2, { gen: 2 });
  const r2 = apply(s2, ROLL(0), seqRand([1]));
  const st2 = standings(r2.state);
  assert.equal(st2.winner, 0); assert.equal(st2.retiredFirst, true);
});

test('salary works again in the new generation', () => {
  const s = G(2, { seenPhases: ['bayi', 'x'] });
  const r = apply(s, ROLL(0), seqRand([1]));
  assert.deepEqual(r.state.players[0].seenPhases, [phaseOf(r.state.customBoard, 1).id]);
});

test('time up waits for the turn to end', () => {
  const s = game({ players: [{ pos: 10 }, { pos: 20 }], pending: { kind: 'buy_prop', p: 0, tile: 12, price: 5, then: { step: 'senggol', p: 0, depth: 0 } } });
  const a = apply(s, { type: 'TIME_UP' }, seqRand([]));
  assert.equal(a.state.timeUp, true); assert.equal(a.state.over, false);
  assert.equal(a.state.pending.kind, 'buy_prop'); assert.deepEqual(a.events, []);
  const b = apply(a.state, { type: 'DECIDE', p: 0, yes: false }, seqRand([]));
  assert.ok(b.state.over); assert.equal(b.state.pending, null);
  const o = ofType(b.events, 'over')[0];
  assert.equal(o.reason, 'time');
  assert.ok(!types(b.events).includes('turn'));
  assert.deepEqual(b.state.result, { reason: 'time', ranking: o.ranking, winner: o.ranking[0].p, finisher: null });
  assert.equal(standings(b.state).retiredFirst, false);
});

test('time up between actions (pending turn) ends immediately', () => {
  const r = apply(game(), { type: 'TIME_UP' }, seqRand([]));
  assert.ok(r.state.over); assert.equal(ofType(r.events, 'over')[0].reason, 'time');
});

test('time up during a roll ends after the roll resolves, no new turn', () => {
  const s = game({ players: [{ pos: 10 }, { pos: 20 }] });
  const a = apply(s, { type: 'TIME_UP' }, seqRand([]));
  assert.ok(a.state.over);
  const s2 = game({ players: [{ pos: 10 }, { pos: 20 }], timeUp: true });
  const r = apply(s2, ROLL(0), seqRand([1]));
  assert.ok(r.state.over); assert.ok(!types(r.events).includes('turn'));
  assert.equal(ofType(r.events, 'over')[0].reason, 'time');
});
