import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { validTargets } from '../src/core/rules/jurus.js';
import { game, seqRand, ofType, types } from './helpers.mjs';

const play = (s, card, target, rand = seqRand([]), p = s.turn) => apply(s, { type: 'PLAY_CARD', p, card, target }, rand);
const reject = (fn, code) => assert.throws(fn, e => e.code === code);

test('santet mundur 6 (normal) dan 4 (santai)', () => {
  let s = game({ players: [{ cards: ['SANTET'] }, { pos: 30 }] });
  let r = play(s, 'SANTET', 1);
  assert.equal(r.state.players[1].pos, 24);
  assert.deepEqual(ofType(r.events, 'effect')[0], { type: 'effect', p: 1, kind: 'santet', by: 0, from: 30, to: 24 });
  s = game({ settings: { intensity: 'santai' }, players: [{ cards: ['SANTET'] }, { pos: 30 }] });
  // santai: 30 - 4 = 26 = kepala ular 26→6 → ikut turun (kedorong mundur ke ular)
  r = play(s, 'SANTET', 1, seqRand([0, 0]));
  assert.equal(r.state.players[1].pos, 6);
  assert.deepEqual(ofType(r.events, 'snake')[0], { type: 'snake', p: 1, from: 26, to: 6 });
});

test('santet ke kaki tangga: ikut naik tangganya', () => {
  // 19 - 6 = 13 = kaki tangga 13→32
  const r = play(game({ players: [{ cards: ['SANTET'] }, { pos: 19 }] }), 'SANTET', 1);
  assert.equal(r.state.players[1].pos, 32);
  assert.deepEqual(ofType(r.events, 'ladder')[0], { type: 'ladder', p: 1, from: 13, to: 32 });
});

test('Dadu Pilihan: genap → 2/4/6, ganjil → 1/3/5; sekali per lemparan', () => {
  const s = game({ players: [{ pos: 2, cards: ['DADU', 'DADU'] }, {}] });
  assert.throws(() => play(s, 'DADU', 0), e => e.code === 'bad_action', 'tanpa pilihan ditolak');
  let r = apply(s, { type: 'PLAY_CARD', p: 0, card: 'DADU', target: 0, choice: 'genap' }, seqRand([]));
  assert.equal(r.state.players[0].parity, 'genap');
  assert.deepEqual(validTargets(r.state, 0, 'DADU'), [], 'sudah aktif');
  r = apply(r.state, { type: 'ROLL', p: 0 }, seqRand([2, 99, 99, 99]));
  assert.equal(ofType(r.events, 'dice')[0].n, 6); assert.equal(r.state.players[0].pos, 8);
  assert.equal(r.state.players[0].parity, null);
  const g = apply(s, { type: 'PLAY_CARD', p: 0, card: 'DADU', target: 0, choice: 'ganjil' }, seqRand([]));
  for (const [k, n] of [[0, 1], [1, 3], [2, 5]]) assert.equal(ofType(apply(g.state, { type: 'ROLL', p: 0 }, seqRand([k, 99, 99, 99])).events, 'dice')[0].n, n);
});

test('santet tidak turun di bawah petak 1', () => {
  const s = game({ players: [{ cards: ['SANTET'] }, { pos: 3 }] });
  assert.equal(play(s, 'SANTET', 1).state.players[1].pos, 1);
});

test('kartu dimainkan: ke discard, cardUsed true, giliran berlanjut, statistik', () => {
  const s = game({ players: [{ cards: ['SANTET', 'ORDAL'] }, { pos: 30 }] });
  const r = play(s, 'SANTET', 1);
  assert.deepEqual(r.state.players[0].cards, ['ORDAL']);
  assert.deepEqual(r.state.discard, ['SANTET']);
  assert.equal(r.state.pending.kind, 'turn');
  assert.equal(r.state.pending.cardUsed, true);
  assert.equal(r.state.players[0].stats.attacksSent, 1);
  assert.equal(r.state.players[1].stats.attacksTaken, 1);
  assert.deepEqual(ofType(r.events, 'card_play'), [{ type: 'card_play', p: 0, card: 'SANTET', target: 1 }]);
  const r2 = apply(r.state, { type: 'ROLL', p: 0 }, seqRand([0]));
  assert.equal(r2.state.pending.p, 1);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(r.state)));
});

test('tilang skip+1', () => {
  const s = game({ players: [{ cards: ['TILANG'] }, { pos: 5 }] });
  const r = play(s, 'TILANG', 1);
  assert.equal(r.state.players[1].skip, 1);
  assert.equal(ofType(r.events, 'effect')[0].kind, 'tilang');
});

test('tukar menukar pos', () => {
  const s = game({ players: [{ cards: ['TUKAR'], pos: 5 }, { pos: 40 }] });
  const r = play(s, 'TUKAR', 1);
  assert.equal(r.state.players[0].pos, 40);
  assert.equal(r.state.players[1].pos, 5);
  assert.deepEqual(ofType(r.events, 'effect')[0], { type: 'effect', p: 1, kind: 'swap', by: 0, from: 40, to: 5 });
});

test('begal memindah 1 kartu acak', () => {
  const s = game({ players: [{ cards: ['BEGAL'] }, { cards: ['SANTET', 'TILANG'] }] });
  const r = play(s, 'BEGAL', 1, seqRand([1]));
  assert.deepEqual(r.state.players[0].cards, ['TILANG']);
  assert.deepEqual(r.state.players[1].cards, ['SANTET']);
  assert.equal(ofType(r.events, 'effect')[0].kind, 'begal');
});

test('begal: tangan penyerang penuh, kartu rampasan ke discard', () => {
  const s = game({ players: [{ cards: ['BEGAL', 'SANTET', 'TILANG'] }, { cards: ['TUKAR'] }] });
  s.players[0].cards.push('PUTAR'); // 3 sisa setelah BEGAL dimainkan
  const r = play(s, 'BEGAL', 1, seqRand([0]));
  assert.equal(r.state.players[0].cards.length, 3);
  assert.deepEqual(r.state.discard, ['BEGAL', 'TUKAR']);
});

test('begal gagal diam-diam bila target kosong saat diterapkan (kartu tetap terpakai)', () => {
  // Target kosong tidak sah dipilih, tapi bisa kosong lagi setelah pantulan: penyerang dibegal balik.
  const s = game({ players: [{ cards: ['BEGAL'] }, { cards: ['RUQYAH'] }] });
  let r = play(s, 'BEGAL', 1);
  assert.equal(r.state.pending.kind, 'defend');
  r = apply(r.state, { type: 'DEFEND', p: 1, card: 'RUQYAH' }, seqRand([]));
  assert.equal(ofType(r.events, 'effect').length, 0); // penyerang tak punya kartu → gagal diam-diam
  assert.deepEqual(r.state.discard, ['BEGAL', 'RUQYAH']);
  assert.equal(r.state.pending.cardUsed, true);
});

test('pinjol memasang jebakan 1-6 petak depan target, bukan di tangga/ular/100', () => {
  // target di 1: kandidat 2,3,5,6,7 (4 = tangga)
  const s = game({ players: [{ cards: ['PINJOL'] }, { pos: 1 }] });
  const r = play(s, 'PINJOL', 1, seqRand([2]));
  assert.deepEqual(r.state.traps, { 5: 0 });
  assert.deepEqual(ofType(r.events, 'effect')[0], { type: 'effect', p: 1, kind: 'trap_set', by: 0, tile: 5 });
  // target di 94: 95 & 97 ular, 100 tidak → kandidat 96, 98, 99
  for (const [k, want] of [[0, 96], [1, 98], [2, 99]]) {
    const s2 = game({ players: [{ cards: ['PINJOL'] }, { pos: 94 }] });
    const t = Number(Object.keys(play(s2, 'PINJOL', 1, seqRand([k])).state.traps)[0]);
    assert.equal(t, want);
  }
});

test('pinjol tidak menumpuk di jebakan yang sudah ada', () => {
  const s = game({ players: [{ cards: ['PINJOL'] }, { pos: 94 }], traps: { 96: 1, 97: 1, 98: 1 } });
  assert.deepEqual(Object.keys(play(s, 'PINJOL', 1, seqRand([0])).state.traps).sort(), ['96', '97', '98', '99']);
});

test('salah jalan: reverse target; tidak sah bila sudah reverse atau di petak 1', () => {
  const s = game({ players: [{ cards: ['SALAH'] }, { pos: 9 }, { pos: 1 }, { pos: 20, reverse: true }] });
  assert.deepEqual(validTargets(s, 0, 'SALAH'), [1]);
  assert.equal(play(s, 'SALAH', 1).state.players[1].reverse, true);
  reject(() => play(s, 'SALAH', 2), 'bad_target');
  reject(() => play(s, 'SALAH', 3), 'bad_target');
});

test('putar balik: arah pintar untuk diri sendiri, tidak bisa dobel', () => {
  const s = game({ players: [{ cards: ['PUTAR'] }, {}] });
  const r = play(s, 'PUTAR', undefined);
  assert.equal(r.state.players[0].smart, true);
  assert.equal(r.state.pending.cardUsed, true);
  assert.deepEqual(r.state.discard, ['PUTAR']);
  const s2 = game({ players: [{ cards: ['PUTAR'], smart: true }, {}] });
  reject(() => play(s2, 'PUTAR', 0), 'bad_target');
  const s3 = game({ players: [{ cards: ['PUTAR'], reverse: true }, {}] });   // menangkal Salah Jalan
  assert.equal(play(s3, 'PUTAR', 0).state.players[0].smart, true);
});

test('validTargets: tidak diri sendiri, tidak yang sudah selesai, begal butuh kartu, tukar beda petak', () => {
  const s = game({ players: [{ pos: 10 }, { pos: 10, cards: ['SANTET'] }, { pos: 100 }, { pos: 50 }] });
  assert.deepEqual(validTargets(s, 0, 'SANTET'), [1, 3]);
  assert.deepEqual(validTargets(s, 0, 'BEGAL'), [1]);
  assert.deepEqual(validTargets(s, 0, 'TUKAR'), [3]);
  assert.deepEqual(validTargets(s, 0, 'PUTAR'), [0]);
  assert.deepEqual(validTargets(s, 0, 'ORDAL'), []);
});

test('defend pending when target holds defense', () => {
  const s = game({ players: [{ cards: ['SANTET'] }, { pos: 30, cards: ['ORDAL'] }] });
  const r = play(s, 'SANTET', 1);
  const pd = r.state.pending;
  assert.equal(pd.kind, 'defend');
  assert.equal(pd.p, 1);
  assert.equal(pd.attacker, 0);
  assert.equal(pd.card, 'SANTET');
  assert.equal(r.state.players[1].pos, 30); // efek belum terjadi
  assert.equal(ofType(r.events, 'effect').length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(r.state)), r.state);
  reject(() => apply(r.state, { type: 'ROLL', p: 0 }, seqRand([0])), 'not_your_turn');
  reject(() => apply(r.state, { type: 'DEFEND', p: 0, card: null }, seqRand([])), 'not_your_turn');
});

test('ORDAL cancels', () => {
  const s = game({ players: [{ cards: ['SANTET'] }, { pos: 30, cards: ['ORDAL'] }] });
  const d = play(s, 'SANTET', 1).state;
  const r = apply(d, { type: 'DEFEND', p: 1, card: 'ORDAL' }, seqRand([]));
  assert.equal(r.state.players[1].pos, 30);
  assert.deepEqual(r.state.players[1].cards, []);
  assert.deepEqual(r.state.discard, ['SANTET', 'ORDAL']);
  assert.deepEqual(ofType(r.events, 'defend'), [{ type: 'defend', p: 1, card: 'ORDAL', result: 'cancel' }]);
  assert.equal(r.state.players[1].stats.blocks, 1);
  assert.equal(r.state.players[1].stats.attacksTaken, 0);
  assert.equal(r.state.pending.kind, 'turn');
  assert.equal(r.state.pending.p, 0);
  assert.equal(r.state.pending.cardUsed, true);
});

test('RUQYAH reflects to attacker', () => {
  const s = game({ players: [{ cards: ['SANTET'], pos: 20 }, { pos: 30, cards: ['RUQYAH'] }] });
  const r = apply(play(s, 'SANTET', 1).state, { type: 'DEFEND', p: 1, card: 'RUQYAH' }, seqRand([]));
  assert.equal(r.state.players[0].pos, 14);
  assert.equal(r.state.players[1].pos, 30);
  assert.deepEqual(ofType(r.events, 'defend'), [{ type: 'defend', p: 1, card: 'RUQYAH', result: 'reflect' }]);
  assert.equal(ofType(r.events, 'effect')[0].p, 0);
  assert.equal(ofType(r.events, 'effect')[0].by, 1);
  assert.equal(r.state.players[0].stats.attacksTaken, 1);
  assert.equal(r.state.players[1].stats.blocks, 1);
  assert.equal(r.state.pending.p, 0);
});

test('RUQYAH: tukar yang dipantulkan tetap menukar', () => {
  const s = game({ players: [{ cards: ['TUKAR'], pos: 5 }, { pos: 40, cards: ['RUQYAH'] }] });
  const r = apply(play(s, 'TUKAR', 1).state, { type: 'DEFEND', p: 1, card: 'RUQYAH' }, seqRand([]));
  assert.equal(r.state.players[0].pos, 40);
  assert.equal(r.state.players[1].pos, 5);
});

test('RUQYAH: begal yang dipantulkan = target membegal penyerang', () => {
  const s = game({ players: [{ cards: ['BEGAL', 'SANTET'] }, { cards: ['RUQYAH', 'TILANG'] }] });
  const r = apply(play(s, 'BEGAL', 1).state, { type: 'DEFEND', p: 1, card: 'RUQYAH' }, seqRand([0]));
  assert.deepEqual(r.state.players[0].cards, []);
  assert.deepEqual(r.state.players[1].cards, ['TILANG', 'SANTET']);
});

test('defend dengan null = terima nasib', () => {
  const s = game({ players: [{ cards: ['TILANG'] }, { cards: ['ORDAL'] }] });
  const r = apply(play(s, 'TILANG', 1).state, { type: 'DEFEND', p: 1, card: null }, seqRand([]));
  assert.equal(r.state.players[1].skip, 1);
  assert.deepEqual(r.state.players[1].cards, ['ORDAL']);
  assert.equal(ofType(r.events, 'defend').length, 0);
});

test('defend dengan kartu yang tidak dimiliki / bukan tangkisan ditolak', () => {
  const s = game({ players: [{ cards: ['TILANG'] }, { cards: ['ORDAL', 'SANTET'] }] });
  const d = play(s, 'TILANG', 1).state;
  reject(() => apply(d, { type: 'DEFEND', p: 1, card: 'RUQYAH' }, seqRand([])), 'bad_card');
  reject(() => apply(d, { type: 'DEFEND', p: 1, card: 'SANTET' }, seqRand([])), 'bad_card');
});

test('defend timeout = no defense', () => {
  const s = game({ players: [{ cards: ['SANTET'] }, { pos: 30, cards: ['ORDAL'] }] });
  const d = play(s, 'SANTET', 1).state;
  const r = apply(d, { type: 'TIMEOUT', p: 1 }, seqRand([]));
  assert.equal(r.state.players[1].pos, 24);
  assert.deepEqual(r.state.players[1].cards, ['ORDAL']);
  assert.equal(r.state.pending.p, 0);
  reject(() => apply(s, { type: 'TIMEOUT', p: 0 }, seqRand([])), 'bad_action');
});

test('second card same turn rejected', () => {
  const s = game({ players: [{ cards: ['SANTET', 'TILANG'] }, { pos: 30 }] });
  const r = play(s, 'SANTET', 1);
  reject(() => play(r.state, 'TILANG', 1), 'bad_action');
});

test('card not in hand rejected', () => {
  const s = game({ players: [{ cards: ['SANTET'] }, {}] });
  reject(() => play(s, 'TILANG', 1), 'bad_card');
  reject(() => play(s, 'ORDAL', 1), 'bad_card'); // tangkisan tidak bisa dimainkan
  reject(() => play(s, 'NGAWUR', 1), 'bad_card');
});

test('invalid target rejected', () => {
  const s = game({ players: [{ cards: ['SANTET', 'BEGAL'] }, { pos: 100 }] });
  reject(() => play(s, 'SANTET', 0), 'bad_target');
  reject(() => play(s, 'SANTET', 7), 'bad_target');
  reject(() => play(s, 'SANTET', undefined), 'bad_target');
  reject(() => play(s, 'BEGAL', 1), 'bad_target');
  assert.equal(s.players[0].cards.length, 2); // tak ada yang berubah
});

test('PLAY_CARD hanya pada giliran sendiri', () => {
  const s = game({ players: [{}, { cards: ['SANTET'] }] });
  reject(() => play(s, 'SANTET', 0, undefined, 1), 'not_your_turn');
});

test('trap triggers once for others, not owner, and disappears', () => {
  // pemain 0 memasang jebakan di 5 (depan pemain 1 di petak 1)
  const s = game({ players: [{ cards: ['PINJOL'], pos: 1 }, { pos: 1 }] });
  let r = play(s, 'PINJOL', 1, seqRand([2]));
  assert.deepEqual(r.state.traps, { 5: 0 });
  // pemilik mendarat di 5: aman, jebakan tetap
  r = apply(r.state, { type: 'ROLL', p: 0 }, seqRand([3, 99])); // 1+4=5; 99 = catch-up gagal
  assert.equal(r.state.players[0].pos, 5);
  assert.deepEqual(r.state.traps, { 5: 0 });
  // lawan mendarat di 5: mundur 10 → petak 1, jebakan hilang
  r = apply(r.state, { type: 'ROLL', p: 1 }, seqRand([3]));
  assert.equal(r.state.players[1].pos, 1);
  assert.deepEqual(r.state.traps, {});
  assert.equal(ofType(r.events, 'trap').length, 1);
});

test('catch-up: pemain paling belakang (tanpa seri) berhenti tangan kosong dapat kartu', () => {
  // pemain 0 maju ke 8; giliran pemain 1 (pos 1, paling belakang, tangan kosong)
  const mk = () => game({ deck: ['SANTET', 'TILANG'], players: [{ pos: 3 }, { pos: 1 }, { pos: 20 }], turn: 0 });
  // ROLL 3 (rand 2): pemain 0 3→6. rand berikutnya untuk catch-up: 49 < 50 → dapat
  let r = apply(mk(), { type: 'ROLL', p: 0 }, seqRand([2, 49]));
  assert.equal(r.state.turn, 1);
  assert.deepEqual(r.state.players[1].cards, ['TILANG']);
  assert.deepEqual(ofType(r.events, 'card_gain')[0], { type: 'card_gain', p: 1, card: 'TILANG', reason: 'jurus' });
  assert.deepEqual(types(r.events).slice(-2), ['turn', 'card_gain']);
  // 50 → tidak dapat
  r = apply(mk(), { type: 'ROLL', p: 0 }, seqRand([2, 50]));
  assert.deepEqual(r.state.players[1].cards, []);
});

test('catch-up: tidak berlaku bila seri terendah, tangan berisi, atau bukan yang terakhir', () => {
  // seqRand([2]) hanya cukup untuk dadu; panggilan rand ekstra akan melempar error.
  // pemain 1 & 2 seri di petak 1 → tanpa catch-up
  let s = game({ players: [{ pos: 3 }, { pos: 1 }, { pos: 1 }] });
  assert.doesNotThrow(() => apply(s, { type: 'ROLL', p: 0 }, seqRand([2])));
  // pemain 1 paling belakang tapi tangan berisi
  s = game({ players: [{ pos: 3 }, { pos: 1, cards: ['SANTET'] }, { pos: 20 }] });
  assert.doesNotThrow(() => apply(s, { type: 'ROLL', p: 0 }, seqRand([2])));
  // pemain 1 bukan yang paling belakang
  s = game({ players: [{ pos: 3 }, { pos: 10 }, { pos: 20 }] });
  assert.doesNotThrow(() => apply(s, { type: 'ROLL', p: 0 }, seqRand([2])));
});
