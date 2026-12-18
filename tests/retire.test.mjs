import { test } from 'node:test'; import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { canRetire } from '../src/core/rules/retire.js';
import { BAL } from '../src/core/balance.js';
import { seqRand as seqExact, game, types, ofType } from './helpers.mjs';

const ROLL = p => ({ type: 'ROLL', p });
const seqRand = values => seqExact([...values, 99]);
const G = (retire, pl = {}, settings = {}) => game({ settings: { retire, rezeki: retire === 'lengkap' ? 'sedang' : false, ...settings }, players: [{ pos: 98, ...pl }, {}] });

test('retire mati: finishing retires immediately', () => {
  const r = apply(G('mati'), ROLL(0), seqRand([1]));
  assert.ok(r.state.over); assert.equal(ofType(r.events, 'retire').length, 1);
});

test('retire ringan rejects unmarried', () => {
  const r = apply(G('ringan'), ROLL(0), seqRand([1]));
  assert.ok(!r.state.over);
  assert.deepEqual(ofType(r.events, 'retire_reject')[0], { type: 'retire_reject', p: 0, from: 100, to: 66, missing: ['nikah'] });
  assert.equal(r.state.players[0].pos, 66);
  assert.equal(r.state.turn, 1);
  assert.ok(!types(r.events).includes('retire'));
  assert.equal(r.state.players[0].married, true); // diseret masuk fase Nikah → menikah, jadi bisa pensiun nanti
});

test('retire ringan accepts married', () => {
  const r = apply(G('ringan', { married: true }), ROLL(0), seqRand([1]));
  assert.ok(r.state.over); assert.equal(ofType(r.events, 'retire').length, 1);
});

test('canRetire lists what is missing (lengkap)', () => {
  const s = G('lengkap', { coins: BAL.savingsMin - 1 });
  assert.deepEqual(canRetire(s, 0), { ok: false, missing: ['nikah', 'rumah', 'tabungan'] });
  s.players[0].married = true;
  assert.deepEqual(canRetire(s, 0).missing, ['rumah', 'tabungan']);
  s.players[0].house = true;
  assert.deepEqual(canRetire(s, 0).missing, ['tabungan']);
  s.players[0].coins = BAL.savingsMin;
  assert.deepEqual(canRetire(s, 0), { ok: true, missing: [] });
  assert.deepEqual(canRetire(G('mati'), 0), { ok: true, missing: [] });
  assert.deepEqual(canRetire(G('ringan', { married: true }), 0), { ok: true, missing: [] });
});

test('retire lengkap rejected with missing list, accepted when complete', () => {
  let r = apply(G('lengkap', { married: true, coins: 50, seenPhases: ['bayi', 'sekolah', 'kuliah', 'kerja', 'nikah', 'pensiun'] }), ROLL(0), seqRand([1]));
  assert.deepEqual(ofType(r.events, 'retire_reject')[0].missing, ['rumah', 'tabungan']);
  assert.equal(r.state.players[0].pos, 66);
  r = apply(G('lengkap', { married: true, house: true, coins: 100, seenPhases: ['bayi', 'sekolah', 'kuliah', 'kerja', 'nikah', 'pensiun'] }), ROLL(0), seqRand([1]));
  assert.ok(r.state.over);
});

test('rejected piece is not resolved at the destination (tile 66 area)', () => {
  const r = apply(G('ringan'), ROLL(0), seqRand([1]));
  assert.ok(!types(r.events).includes('snake') && !types(r.events).includes('ladder'));
});
