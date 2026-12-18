import { test } from 'node:test'; import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { BAL } from '../src/core/balance.js';
import { seqRand as seqExact, game, types, ofType } from './helpers.mjs';

const ROLL = p => ({ type: 'ROLL', p });
const DECIDE = (p, yes) => ({ type: 'DECIDE', p, yes });
const TIMEOUT = p => ({ type: 'TIMEOUT', p });
const seqRand = values => seqExact([...values, 99]); // ekor 99 = catch-up tidak terpicu
// Pemain dianggap sudah melewati semua fase sampai petaknya (gaji tidak mengganggu).
const P = (o = {}) => {
  const s = game({ settings: { rezeki: 'sedang', property: true }, ...o });
  for (const pl of s.players) pl.seenPhases = s.customBoard.phases.filter(ph => ph.from <= pl.pos).map(ph => ph.id);
  return s;
};

test('empty property with enough coins offers buy_prop; buying sets owner', () => {
  // 33 + 2 = 35 Fotokopi (30)
  let r = apply(P({ players: [{ pos: 33, coins: 50 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'buy_prop');
  assert.equal(r.state.pending.tile, 35); assert.equal(r.state.pending.price, 30);
  r = apply(r.state, DECIDE(0, true), seqRand([]));
  assert.equal(r.state.owners[35], 0);
  assert.equal(r.state.players[0].coins, 20);
  assert.deepEqual(ofType(r.events, 'buy')[0], { type: 'buy', p: 0, what: 'prop', tile: 35, price: 30 });
  assert.equal(r.state.pending.kind, 'turn'); assert.equal(r.state.turn, 1);
});

test('declining or timeout leaves property unowned; too poor = no offer', () => {
  let r = apply(P({ players: [{ pos: 33, coins: 50 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(apply(r.state, DECIDE(0, false), seqRand([])).state.owners[35], undefined);
  const t = apply(r.state, TIMEOUT(0), seqRand([]));
  assert.equal(t.state.owners[35], undefined); assert.equal(t.state.players[0].coins, 50);
  r = apply(P({ players: [{ pos: 33, coins: 29 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'turn'); assert.equal(r.state.turn, 1);
});

test('landing on someone else property pays rent to owner', () => {
  const s = P({ players: [{ pos: 33, coins: 50 }, { coins: 10 }], owners: { 35: 1 } });
  const r = apply(s, ROLL(0), seqRand([1]));
  assert.deepEqual(ofType(r.events, 'rent')[0], { type: 'rent', p: 0, owner: 1, tile: 35, amount: 8 });
  assert.equal(r.state.players[0].coins, 42); assert.equal(r.state.players[1].coins, 18);
  assert.equal(r.state.players[0].stats.rentPaid, 8); assert.equal(r.state.players[1].stats.rentGot, 8);
  assert.equal(r.state.players[0].pos, 35);
});

test('rent shortfall steps back and owner only receives what was paid', () => {
  const s = P({ players: [{ pos: 33, coins: 3 }, { coins: 0 }], owners: { 35: 1 } });
  const r = apply(s, ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].coins, 0);
  assert.equal(r.state.players[1].coins, 3);
  assert.equal(r.state.players[0].pos, 34); // 5 kurang -> 1 petak
});

test('owner landing on own property: nothing happens', () => {
  const s = P({ players: [{ pos: 33, coins: 50 }, {}], owners: { 35: 0 } });
  const r = apply(s, ROLL(0), seqRand([1]));
  assert.ok(!types(r.events).includes('rent')); assert.ok(!types(r.events).includes('buy'));
  assert.equal(r.state.players[0].coins, 50); assert.equal(r.state.turn, 1);
});

test('property:false -> property tiles are ordinary', () => {
  const s = game({ settings: { rezeki: 'sedang' }, players: [{ pos: 33, coins: 50, seenPhases: ['bayi', 'sekolah', 'kuliah'] }, {}] });
  const r = apply(s, ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'turn'); assert.equal(r.state.turn, 1);
  assert.equal(r.state.players[0].coins, 50);
  const s2 = game({ settings: { rezeki: 'sedang' }, players: [{ pos: 33, coins: 50, seenPhases: ['bayi', 'sekolah', 'kuliah'] }, {}], owners: { 35: 1 } });
  assert.ok(!types(apply(s2, ROLL(0), seqRand([1])).events).includes('rent'));
});

test(`KPR tile offers buy_house with coins >= BAL.housePrice (${BAL.housePrice}); buying sets house`, () => {
  // 49 + 2 = 51 (kpr)
  let r = apply(P({ players: [{ pos: 49, coins: BAL.housePrice }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'buy_house'); assert.equal(r.state.pending.price, BAL.housePrice);
  r = apply(r.state, DECIDE(0, true), seqRand([]));
  assert.equal(r.state.players[0].house, true); assert.equal(r.state.players[0].coins, 0);
  assert.deepEqual(ofType(r.events, 'buy')[0], { type: 'buy', p: 0, what: 'house', price: BAL.housePrice });
  assert.equal(r.state.turn, 1);
});

test('KPR: no offer when poor or already has house; decline/timeout keeps no house', () => {
  let r = apply(P({ players: [{ pos: 49, coins: BAL.housePrice - 1 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'turn');
  r = apply(P({ players: [{ pos: 49, coins: 200, house: true }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'turn');
  r = apply(P({ players: [{ pos: 49, coins: 200 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(apply(r.state, TIMEOUT(0), seqRand([])).state.players[0].house, false);
  assert.equal(apply(r.state, DECIDE(0, false), seqRand([])).state.players[0].coins, 200);
});

test('KPR works with property off (rezeki on); off without rezeki', () => {
  const s = game({ settings: { rezeki: 'sedang' }, players: [{ pos: 49, coins: 100, seenPhases: ['bayi', 'sekolah', 'kuliah', 'kerja'] }, {}] });
  assert.equal(apply(s, ROLL(0), seqRand([1])).state.pending.kind, 'buy_house');
  const off = game({ players: [{ pos: 49 }, {}] });
  assert.equal(apply(off, ROLL(0), seqRand([1])).state.pending.kind, 'turn');
});

test('married on first entering Nikah & Keluarga phase', () => {
  // 64 + 3 = 67 (nikah mulai 66)
  const s = P({ players: [{ pos: 64, coins: 5 }, {}] });
  let r = apply(s, ROLL(0), seqRand([2, 0, 0]));
  assert.equal(r.state.players[0].married, true);
  assert.equal(ofType(r.events, 'married').length, 1);
  // sudah menikah: tidak ada event kedua
  const s2 = P({ players: [{ pos: 67, married: true }, {}] });
  assert.equal(ofType(apply(s2, ROLL(0), seqRand([0])).events, 'married').length, 0);
  // rezeki mati pun tetap menikah
  const s3 = game({ players: [{ pos: 64 }, {}] });
  assert.equal(apply(s3, ROLL(0), seqRand([2])).state.players[0].married, true);
});
