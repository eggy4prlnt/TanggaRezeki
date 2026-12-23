import { test } from 'node:test'; import assert from 'node:assert/strict';
import { apply } from '../src/core/engine.js';
import { BAL } from '../src/core/balance.js';
import { NASIB, NASIB_NO_REZEKI } from '../src/core/cards.js';
import { pay, gain, paySalary, tickDebt } from '../src/core/rules/rezeki.js';
import { seqRand as seqExact, game, types, ofType, settle } from './helpers.mjs';

const ROLL = p => ({ type: 'ROLL', p });
const DECIDE = (p, yes) => ({ type: 'DECIDE', p, yes });
const TIMEOUT = p => ({ type: 'TIMEOUT', p });
// ekor 99 = catch-up awal giliran tidak terpicu
const seqRand = values => seqExact([...values, 99]);
// Pemain dianggap sudah memasuki semua fase sampai petaknya (kecuali seenPhases diberikan), supaya gaji tidak mengganggu.
const R = (o = {}) => {
  const s = game({ settings: { rezeki: 'sedang' }, ...o });
  for (const pl of s.players) {
    if (!(o.players ?? []).some(x => x.seenPhases) || !pl.seenPhases.length) {
      pl.seenPhases = s.customBoard.phases.filter(ph => ph.from <= pl.pos).map(ph => ph.id);
    }
  }
  return s;
};

// Kartu berjudul fase hanya diundi di fasenya (Ruling R37). Tes kartu koin memakai kartu fase Punya Usaha, jadi
// fase petak 8–11 papan uji diberi id 'usaha' dan kumpulan kartunya = kartu umum + kartu Punya Usaha.
const POOL = NASIB.filter(c => !c.phase || c.phase === 'usaha');
const usaha = s => {
  const ph = s.customBoard.phases.find(p => p.from <= 11 && p.to >= 11), old = ph.id;
  ph.id = 'usaha';
  for (const pl of s.players) pl.seenPhases = pl.seenPhases.map(x => (x === old ? 'usaha' : x));
  return s;
};
const U = o => usaha(R(o));

test('start coins', () => {
  assert.equal(R().players[0].coins, BAL.startCoins.sedang);
  assert.equal(game({ settings: { rezeki: 'banyak' } }).players[1].coins, BAL.startCoins.banyak);
  assert.equal(game().players[0].coins, 0);
});

test('rezeki off: all coin effects ignored', () => {
  // petak Jurus 7: kartu gratis, tanpa pending
  let r = apply(game({ players: [{ pos: 5 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].cards.length, 1);
  assert.equal(r.state.pending.kind, 'ack');
  assert.equal(r.state.players[0].coins, 0);
  // ular: tanpa sogok
  r = apply(game({ players: [{ pos: 24 }, {}] }), ROLL(0), seqRand([1]));
  assert.ok(types(r.events).includes('snake'));
  assert.ok(!types(r.events).includes('coins'));
  // pinjol: tanpa utang
  r = apply(game({ players: [{ pos: 86 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].pos, 68);
  assert.equal(r.state.players[0].debt, 0);
  // fungsi koin = no-op
  const s = game(), ev = [];
  gain(s, 0, 10, 'x', ev); pay(s, 0, 10, 'x', ev); paySalary(s, 0, ev);
  assert.equal(s.players[0].coins, 0); assert.equal(ev.length, 0); assert.equal(s.players[0].pos, 1);
  // nasib coins diabaikan (Rezeki mati: kartu diundi dari NASIB_NO_REZEKI)
  const idx = NASIB_NO_REZEKI.findIndex(c => c.rows.some(([, , , fx]) => fx.coins === 20));
  const card = NASIB_NO_REZEKI[idx], row = card.rows.find(([, , , fx]) => fx.coins === 20);
  r = apply(game({ players: [{ pos: 9 }, {}] }), ROLL(0), seqRand([1, idx, row[0] - 1, 0, 0, 0]));
  assert.deepEqual(ofType(r.events, 'nasib')[0], { type: 'nasib', p: 0, title: card.title, roll: row[0], text: row[2] });
  assert.equal(r.state.players[0].coins, 0);
  assert.ok(!types(r.events).includes('coins'));
});

test('salary once per phase per generation', () => {
  const s0 = R({ settings: { rezeki: 'banyak' }, players: [{ pos: 1 }, {}] });
  const start = s0.players[0].coins;
  // 1 + 3 = tangga 4 -> 25 (sekolah): bonus tangga + gaji
  let r = apply(s0, ROLL(0), seqRand([2]));
  assert.equal(r.state.players[0].pos, 25);
  assert.equal(r.state.players[0].coins, start + BAL.ladderBonus + BAL.salary);
  assert.deepEqual(ofType(r.events, 'coins'), [{ type: 'coins', p: 0, delta: BAL.ladderBonus, reason: 'tangga' }, { type: 'coins', p: 0, delta: BAL.salary, reason: 'gaji' }]);
  // turun lewat ular 26 -> 6 (koin banyak + gaji >= biaya sogok -> tawaran sogok; tolak)
  assert.ok(r.state.players[0].coins >= BAL.sogokBase + BAL.sogokPerTile * 20);
  let s = r.state; s.turn = 0; s.pending = { kind: 'turn', p: 0, cardUsed: false, then: null };
  r = apply(s, ROLL(0), seqRand([0]));
  assert.equal(r.state.pending.kind, 'sogok');
  r = apply(r.state, DECIDE(0, false), seqRand([]));
  assert.equal(r.state.players[0].pos, 6);
  // naik lagi ke sekolah: tidak dibayar lagi
  s = r.state; s.turn = 0; s.pending = { kind: 'turn', p: 0, cardUsed: false, then: null };
  s.players[0].pos = 14; const c = s.players[0].coins;
  r = apply(s, ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].pos, 16);
  assert.equal(r.state.players[0].coins, c);
  assert.deepEqual(r.state.players[0].seenPhases, ['bayi', 'sekolah']);
});

test('jurus tile becomes purchase', () => {
  const mk = coins => R({ players: [{ pos: 5, coins }, {}] });
  let r = apply(mk(40), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'buy_card');
  assert.equal(r.state.pending.p, 0);
  assert.equal(r.state.pending.price, BAL.cardPrice);
  assert.equal(r.state.players[0].cards.length, 0);
  const yes = apply(r.state, DECIDE(0, true), seqRand([]));
  assert.equal(yes.state.players[0].coins, 40 - BAL.cardPrice);
  assert.equal(yes.state.players[0].cards.length, 1);
  assert.deepEqual(ofType(yes.events, 'buy'), [{ type: 'buy', p: 0, what: 'card', price: BAL.cardPrice }]);
  assert.equal(yes.state.pending.kind, 'ack');
  assert.equal(settle(yes.state).turn, 1);
  for (const act of [DECIDE(0, false), TIMEOUT(0)]) {
    const no = apply(r.state, act, seqRand([]));
    assert.equal(no.state.players[0].coins, 40);
    assert.equal(no.state.players[0].cards.length, 0);
    assert.equal(no.state.turn, 1);
  }
  r = apply(mk(BAL.cardPrice - 1), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'turn');
  assert.equal(r.state.turn, 1);
  assert.equal(r.state.players[0].cards.length, 0);
  assert.equal(apply(mk(BAL.cardPrice), ROLL(0), seqRand([1])).state.pending.kind, 'buy_card');
});

test('decision guards', () => {
  const r = apply(R({ players: [{ pos: 5 }, {}] }), ROLL(0), seqRand([1]));
  assert.throws(() => apply(r.state, DECIDE(1, true), seqRand([])), e => e.code === 'not_your_turn');
  assert.throws(() => apply(r.state, ROLL(0), seqRand([0])), e => e.code === 'bad_action');
  assert.throws(() => apply(R(), DECIDE(0, true), seqRand([])), e => e.code === 'bad_action');
});

test('snake offers sogok', () => {
  const cost = BAL.sogokBase + BAL.sogokPerTile * 20, coins = cost + 10;
  let r = apply(R({ players: [{ pos: 24, coins }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'sogok');
  assert.equal(r.state.pending.cost, cost);
  assert.equal(r.state.pending.tile, 26);
  assert.equal(r.state.players[0].pos, 26);
  assert.ok(!types(r.events).includes('snake'));
  const yes = apply(r.state, DECIDE(0, true), seqRand([]));
  assert.equal(yes.state.players[0].pos, 26);
  assert.equal(yes.state.players[0].coins, coins - cost);
  assert.deepEqual(ofType(yes.events, 'sogok'), [{ type: 'sogok', p: 0, tile: 26, cost }]);
  assert.ok(!types(yes.events).includes('snake'));
  assert.equal(yes.state.players[0].stats.snakes, 0);
  assert.equal(yes.state.turn, 1);
  for (const act of [DECIDE(0, false), TIMEOUT(0)]) {
    const no = apply(r.state, act, seqRand([]));
    assert.equal(no.state.players[0].pos, 6);
    assert.equal(no.state.players[0].coins, coins);
    assert.equal(no.state.players[0].stats.snakes, 1);
    assert.equal(no.state.players[0].cards.length, 1); // kartu hiburan
    assert.equal(settle(no.state).turn, 1);
  }
  // koin kurang: tidak ada tawaran
  r = apply(R({ players: [{ pos: 24, coins: cost - 1 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].pos, 6);
  assert.equal(r.state.pending.kind, 'ack');   // kartu hiburan → R46
});

test('declining sogok continues the tile chain', () => {
  // ular 54 -> 33, petak 33 bukan khusus; pakai ular 30 -> 10: lanjut ke tile 10 (tanpa efek) lalu giliran berikutnya
  const r = apply(R({ players: [{ pos: 28, coins: 100 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'sogok');
  const no = apply(r.state, DECIDE(0, false), seqRand([]));
  assert.equal(no.state.players[0].pos, 10);
  assert.equal(settle(no.state).turn, 1);
});

test('ladder gives BAL.ladderBonus coins only with Rezeki on', () => {
  // 1 + 3 = tangga 4 -> 25
  const on = apply(R({ settings: { rezeki: 'sedang' }, players: [{ pos: 1 }, {}] }), ROLL(0), seqRand([2]));
  assert.deepEqual(ofType(on.events, 'coins')[0], { type: 'coins', p: 0, delta: BAL.ladderBonus, reason: 'tangga' });
  const off = apply(R({ settings: { rezeki: false }, players: [{ pos: 1 }, {}] }), ROLL(0), seqRand([2]));
  assert.equal(off.state.players[0].pos, 25); assert.equal(ofType(off.events, 'coins').length, 0);
});

test('Dana Pensiun: +BAL.pension di awal giliran sendiri selama di fase Pensiun', () => {
  // papan fixture 100: fase Pensiun 86..100. Pemain 1 di 90 dapat dana pensiun saat gilirannya mulai.
  const s = R({ settings: { rezeki: 'sedang' }, players: [{ pos: 12 }, { pos: 90, coins: 0 }] });
  const r = apply(s, ROLL(0), seqRand([0]));
  assert.equal(r.state.turn, 1);
  assert.deepEqual(ofType(r.events, 'coins').at(-1), { type: 'coins', p: 1, delta: BAL.pension, reason: 'pensiun' });
  assert.equal(r.state.players[1].coins, BAL.pension);
  // di luar fase Pensiun atau Rezeki mati: tidak ada
  const s2 = R({ settings: { rezeki: 'sedang' }, players: [{ pos: 12 }, { pos: 85, coins: 0 }] });
  assert.equal(apply(s2, ROLL(0), seqRand([0])).state.players[1].coins, 0);
  const s3 = R({ settings: { rezeki: false }, players: [{ pos: 12 }, { pos: 90 }] });
  assert.ok(!ofType(apply(s3, ROLL(0), seqRand([0])).events, 'coins').length);
});

test('pinjol adds debt', () => {
  // ular Kena Pinjol 88 -> 68, koin 10 (< biaya sogok)
  let r = apply(R({ players: [{ pos: 86, coins: 10 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].pos, 68);
  assert.equal(r.state.players[0].debt, BAL.pinjolDebt);
  assert.equal(r.state.players[0].stats.debtMax, BAL.pinjolDebt);
  // via sogok ditolak
  r = apply(R({ players: [{ pos: 86, coins: 100 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'sogok');
  assert.equal(r.state.players[0].debt, 0);
  const no = apply(r.state, DECIDE(0, false), seqRand([]));
  assert.equal(no.state.players[0].debt, BAL.pinjolDebt);
  const yes = apply(r.state, DECIDE(0, true), seqRand([]));
  assert.equal(yes.state.players[0].debt, 0);
  // jebakan Pinjol di petak 10
  const s = R({ players: [{ pos: 8, coins: 10 }, {}], traps: { 10: 1 } });
  r = apply(s, ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].debt, BAL.pinjolDebt);
  // stats.debtMax naik hanya bila lebih tinggi
  const s2 = R({ players: [{ pos: 8, coins: 10, debt: 30, stats: { ...R().players[0].stats, debtMax: 50 } }, {}], traps: { 10: 1 } });
  r = apply(s2, ROLL(0), seqRand([1]));
  assert.equal(r.state.players[0].debt, 60);
  assert.equal(r.state.players[0].stats.debtMax, 60);
});

test('debt installment every third own turn via pay', () => {
  const s = R({ players: [{ debt: 30, coins: 40, pos: 20 }, { pos: 50 }] });
  const ev = [];
  tickDebt(s, 0, ev); tickDebt(s, 0, ev);
  assert.equal(s.players[0].coins, 40); assert.equal(s.players[0].debtTick, 2);
  tickDebt(s, 0, ev);
  assert.equal(s.players[0].coins, 40 - BAL.debtPay);
  assert.equal(s.players[0].debt, 30 - BAL.debtPay);
  assert.equal(s.players[0].debtTick, 0);
  assert.deepEqual(ofType(ev, 'coins'), [{ type: 'coins', p: 0, delta: -BAL.debtPay, reason: 'cicilan' }]);
  // tanpa utang: tidak menghitung
  const t = R();
  tickDebt(t, 0, []); assert.equal(t.players[0].debtTick, 0);
  // lewat engine: giliran sendiri ke-3
  let st = R({ players: [{ debt: 30, pos: 36 }, { pos: 60 }] });
  const log = [];
  for (let i = 0; i < 6; i++) {
    const p = st.turn;
    const r = apply(st, ROLL(p), seqRand([0]));
    st = r.state; log.push(st.players[0].coins);
    if (st.pending.kind !== 'turn') throw new Error('unexpected ' + st.pending.kind);
  }
  assert.equal(st.players[0].coins, 40 - BAL.debtPay);
  assert.equal(st.players[0].debtTick, 0);
});

test('shortfall moves back', () => {
  const s = R({ players: [{ pos: 20, coins: 3 }, {}] });
  const ev = [];
  pay(s, 0, 10, 'tes', ev);
  assert.equal(s.players[0].coins, 0);
  assert.equal(s.players[0].pos, 18);
  assert.deepEqual(ofType(ev, 'coins'), [{ type: 'coins', p: 0, delta: -3, reason: 'tes' }]);
  assert.deepEqual(ofType(ev, 'move'), [{ type: 'move', p: 0, path: [19, 18] }]);
  // maksimum mundur
  const t = R({ players: [{ pos: 40, coins: 0 }, {}] });
  pay(t, 0, 500, 'tes', []);
  assert.equal(t.players[0].pos, 40 - BAL.shortfallMaxTiles);
  assert.equal(t.players[0].coins, 0);
  // cukup: tidak mundur
  const u = R({ players: [{ pos: 40, coins: 10 }, {}] });
  pay(u, 0, 10, 'tes', []); assert.equal(u.players[0].coins, 0); assert.equal(u.players[0].pos, 40);
});

test('nasib coins', () => {
  const idx = POOL.findIndex(c => c.rows.some(([, , , fx]) => fx.coins === 20 && !fx.move));
  assert.ok(idx >= 0);
  const row = POOL[idx].rows.find(([, , , fx]) => fx.coins === 20 && !fx.move);
  const r = apply(U({ players: [{ pos: 9 }, {}] }), ROLL(0), seqRand([1, idx, row[0] - 1, 0, 0, 0]));
  assert.equal(r.state.players[0].coins, 40 + 20);
  assert.ok(ofType(r.events, 'coins').some(e => e.delta === 20 && e.p === 0));
  // negatif
  const ni = POOL.findIndex(c => c.rows.some(([, , , fx]) => fx.coins < 0 && !fx.move));
  const nrow = POOL[ni].rows.find(([, , , fx]) => fx.coins < 0 && !fx.move);
  const n = apply(U({ players: [{ pos: 9 }, {}] }), ROLL(0), seqRand([1, ni, nrow[0] - 1, 0, 0, 0]));
  assert.equal(n.state.players[0].coins, 40 + nrow[3].coins);
});

test('nasib shortfall does not trigger a new tile', () => {
  const ni = POOL.findIndex(c => c.rows.some(([, , , fx]) => fx.coins < 0 && !fx.move));
  const nrow = POOL[ni].rows.find(([, , , fx]) => fx.coins < 0 && !fx.move);
  const r = apply(U({ players: [{ pos: 9, coins: 0 }, {}] }), ROLL(0), seqRand([1, ni, nrow[0] - 1]));
  const lost = Math.min(BAL.shortfallMaxTiles, Math.ceil(-nrow[3].coins / BAL.shortfallTilesPer));
  assert.equal(r.state.players[0].pos, 11 - lost);
  assert.equal(r.state.players[0].coins, 0);
  assert.equal(ofType(r.events, 'nasib').length, 1);
});

test('continuation survives JSON', () => {
  const r = apply(R({ players: [{ pos: 24, coins: 100 }, {}] }), ROLL(0), seqRand([1]));
  assert.equal(r.state.pending.kind, 'sogok');
  for (const yes of [true, false]) {
    const a = apply(r.state, DECIDE(0, yes), seqRand([]));
    const b = apply(JSON.parse(JSON.stringify(r.state)), DECIDE(0, yes), seqRand([]));
    assert.deepEqual(b, a);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(r.state)), r.state);
});

// Rezeki mati: kartu Nasib yang semua hasilnya hanya koin (atau kosong) tidak ikut diundi.
test('Rezeki mati: kartu Nasib khusus koin dilewati', () => {
  const live = POOL.filter(c => c.rows.some(([, , , fx]) => fx.move || fx.card || fx.skip));
  assert.ok(live.length < POOL.length);
  const titles = new Set();
  for (let k = 0; k < live.length; k++) {
    // dadu 3 (8→11 Nasib), kartu ke-k dari kumpulan yang berlaku, dadu nasib 1
    const r = apply(usaha(game({ players: [{ pos: 8 }, {}] })), ROLL(0), seqRand([2, k, 0, 0, 0, 0, 0]));
    titles.add(ofType(r.events, 'nasib')[0].title);
  }
  assert.deepEqual([...titles].sort(), live.map(c => c.title).sort());
  // Rezeki menyala: semua kartu tetap bisa keluar, termasuk yang dilewati saat Rezeki mati
  const last = POOL.length - 1;
  const r = apply(U({ players: [{ pos: 8 }, {}] }), ROLL(0), seqRand([2, last, 0, 0, 0, 0, 0]));
  assert.equal(ofType(r.events, 'nasib')[0].title, POOL[last].title);
  const excluded = POOL.filter(c => !live.includes(c));
  assert.deepEqual(excluded.map(c => c.title), ['Punya Usaha: Pajak Datang']);
  const xi = POOL.indexOf(excluded[0]);
  const rx = apply(U({ players: [{ pos: 8, coins: 40 }, {}] }), ROLL(0), seqRand([2, xi, 0, 0, 0, 0, 0]));
  assert.equal(ofType(rx.events, 'nasib')[0].title, 'Punya Usaha: Pajak Datang');
  assert.deepEqual(ofType(rx.events, 'coins'), [{ type: 'coins', p: 0, delta: -20, reason: 'nasib' }]);
});

// Ruling R37: kartu Nasib berjudul fase (Remaja:, Merantau:, Punya Usaha:, Punya Cucu:) hanya untuk pemain di fase itu.
test('R37: phase-titled Nasib cards are drawn only in their own phase', () => {
  const titlesAt = (mk, n) => {
    const t = new Set();
    for (let k = 0; k < n + 3; k++) t.add(ofType(apply(mk(), ROLL(0), seqRand([2, k, 0, 0, 0, 0, 0])).events, 'nasib')[0].title);
    return t;
  };
  const general = NASIB.filter(c => !c.phase).map(c => c.title);
  // fase Bayi (papan uji): hanya kartu umum
  const bayi = titlesAt(() => R({ players: [{ pos: 8 }, {}] }), NASIB.length);
  assert.deepEqual([...bayi].sort(), [...general].sort());
  // fase Punya Usaha: kartu umum + kartu Punya Usaha saja
  const us = titlesAt(() => U({ players: [{ pos: 8 }, {}] }), NASIB.length);
  assert.deepEqual([...us].sort(), POOL.map(c => c.title).sort());
  for (const t of us) assert.ok(!/^(Remaja|Merantau|Punya Cucu):/.test(t), t);
  // setiap kartu berjudul fase membawa id fase yang ada di papan 200
  for (const c of NASIB) if (/^(Remaja|Merantau|Punya Usaha|Punya Cucu):/.test(c.title)) assert.ok(c.phase, c.title);
});
