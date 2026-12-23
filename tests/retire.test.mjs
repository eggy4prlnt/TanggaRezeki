import { test } from 'node:test'; import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { canRetire } from '../src/core/rules/retire.js';
import { getBoard } from '../src/core/boards.js';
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
  assert.deepEqual(canRetire(s, 0), { ok: false, missing: ['nikah', 'tabungan'] });
  s.players[0].married = true;
  assert.deepEqual(canRetire(s, 0).missing, ['tabungan']);
  s.players[0].coins = BAL.savingsMin;
  assert.deepEqual(canRetire(s, 0), { ok: true, missing: [] });
  assert.deepEqual(canRetire(G('mati'), 0), { ok: true, missing: [] });
  assert.deepEqual(canRetire(G('ringan', { married: true }), 0), { ok: true, missing: [] });
});

test('retire lengkap rejected with missing list, accepted when complete', () => {
  let r = apply(G('lengkap', { married: true, coins: BAL.savingsMin - 1, seenPhases: ['bayi', 'sekolah', 'kuliah', 'kerja', 'nikah', 'pensiun'] }), ROLL(0), seqRand([1]));
  assert.deepEqual(ofType(r.events, 'retire_reject')[0].missing, ['tabungan']);
  // sudah menikah, cuma kurang tabungan: mundur BAL.rejectBack petak dan kerja serabutan, tidak balik ke fase Nikah
  assert.equal(r.state.players[0].pos, 100 - BAL.rejectBack);
  assert.equal(r.state.players[0].coins, BAL.savingsMin - 1 + BAL.rejectWage);
  assert.deepEqual(ofType(r.events, 'coins').at(-1), { type: 'coins', p: 0, delta: BAL.rejectWage, reason: 'serabutan' });
  assert.ok(r.state.players[0].seenPhases.includes('nikah'), 'gaji tidak diulang');
  r = apply(G('lengkap', { married: true, coins: BAL.savingsMin, seenPhases: ['bayi', 'sekolah', 'kuliah', 'kerja', 'nikah', 'pensiun'] }), ROLL(0), seqRand([1]));
  assert.ok(r.state.over);
});

test('rejected piece is not resolved at the destination', () => {
  const r = apply(G('ringan'), ROLL(0), seqRand([1]));
  const i = types(r.events).indexOf('retire_reject');
  assert.deepEqual(types(r.events).slice(i), ['retire_reject', 'move', 'married', 'turn']);
});

// Ruling R7 di papan 200: fase sebelum Pensiun ('Punya Cucu') berbeda dari Nikah.
test('R7: reject goes to Nikah start, marries, clears seenPhases from Nikah on (board 200)', () => {
  const b = getBoard(200), nikah = b.phases.find(x => x.name === 'Nikah & Keluarga');
  const seen = b.phases.map(x => x.id);
  const s = game({ boardOverride: b, size: 200, settings: { retire: 'ringan', rezeki: 'sedang', size: 200 },
    players: [{ pos: 198, seenPhases: seen, coins: 5 }, {}] });
  const r = apply(s, ROLL(0), seqRand([1]));
  const pl = r.state.players[0];
  assert.deepEqual(ofType(r.events, 'retire_reject')[0], { type: 'retire_reject', p: 0, from: 200, to: nikah.from, missing: ['nikah'] });
  assert.equal(pl.pos, nikah.from); assert.equal(pl.married, true);
  assert.deepEqual(pl.seenPhases, seen.slice(0, seen.indexOf('nikah')));
  assert.equal(pl.coins, 5); // tidak ada gaji saat ditolak
  // masuk fase sesudahnya lagi: gaji cair
  const s2 = structuredClone(r.state); s2.turn = 0; s2.pending = { kind: 'turn', p: 0, cardUsed: false, then: null };
  s2.players[0].pos = nikah.from + 5; s2.players[0].seenPhases = seen.slice(0, seen.indexOf('nikah'));
  const r2 = apply(s2, ROLL(0), seqRand([0, 0, 0]));
  assert.ok(ofType(r2.events, 'coins').some(e => e.reason === 'gaji'));
});
