import { test } from 'node:test'; import assert from 'node:assert/strict';
import { makeRand } from '../sim/rng.mjs';
import { playGame } from '../sim/play.mjs';
import { RuleError } from '../src/core/state.js';
import { buildDeck } from '../src/core/cards.js';
import { PRESETS } from '../src/core/settings.js';
import { chooseAction, reserve, BOT } from '../src/core/bot.js';
import { BAL } from '../src/core/balance.js';
import { game, BASIC } from './helpers.mjs';

const GAMES = 200;
for (const preset of ['dasar', 'normal', 'seumur']) for (const n of [2, 6, 10]) {
  test(`bot: ${preset} × ${n} pemain × ${GAMES} game selesai tanpa pelanggaran`, () => {
    const totalCards = buildDeck((PRESETS[preset] ?? BASIC).intensity).length;
    for (let g = 0; g < GAMES; g++) {
      const seed = 1000 * n + g + (preset === 'dasar' ? 0 : preset === 'normal' ? 1e6 : 2e6);
      const check = st => {
        const cards = st.deck.length + st.discard.length + st.players.reduce((a, q) => a + q.cards.length, 0);
        assert.equal(cards, totalCards, `jumlah kartu berubah (seed ${seed})`);
        for (const q of st.players) {
          assert.ok(q.coins >= 0, `koin negatif (seed ${seed})`);
          assert.ok(Number.isInteger(q.pos) && q.pos >= 1 && q.pos <= st.size, `pos ${q.pos} di luar papan (seed ${seed})`);
        }
      };
      let res;
      try {
        res = playGame({ preset, settings: PRESETS[preset] ? {} : BASIC, players: n, rand: makeRand(seed), maxActions: 5000, onStep: check });
      } catch (e) {
        if (e instanceof RuleError) assert.fail(`RuleError ${e.code} (seed ${seed}): ${e.message}`);
        throw e;
      }
      assert.equal(res.state.over, true);
      assert.ok(res.actions < 5000);
    }
  });
}

// Keputusan bot sesuai ambang di brief.
const R = v => n => v % n; // rand konstan
test('bot: tangkis 75% bila punya kartu tangkis', () => {
  const s = game({ players: [{ cards: ['SANTET'] }, { cards: ['ORDAL'] }] });
  s.pending = { kind: 'defend', p: 1, attacker: 0, card: 'SANTET', target: 1, ret: s.pending, then: null };
  assert.deepEqual(chooseAction(s, 1, R(74)), { type: 'DEFEND', p: 1, card: 'ORDAL' });
  assert.deepEqual(chooseAction(s, 1, R(75)), { type: 'DEFEND', p: 1, card: null });
});
test('bot: ambang beli kartu / properti / rumah / sogok', () => {
  const s = game({ settings: { rezeki: 'sedang', retire: 'ringan', property: true }, players: [{ coins: 30 }, {}] });
  const ask = (pending, coins, extra = {}) => {
    const t = structuredClone(s); t.players[0].coins = coins; Object.assign(t.players[0], extra);
    t.pending = { p: 0, then: { step: 'senggol', p: 0, depth: 0 }, ...pending };
    return chooseAction(t, 0, R(0)).yes;
  };
  assert.equal(ask({ kind: 'buy_card', price: 10 }, 30), true);
  assert.equal(ask({ kind: 'buy_card', price: 10 }, 29), false);
  assert.equal(ask({ kind: 'buy_prop', tile: 33, price: 30 }, 60), true);
  assert.equal(ask({ kind: 'buy_prop', tile: 33, price: 30 }, 59), false);
  // sogok: ular fixture 43→23 (turun 20) dan 64→46 (turun 18), 26→6 (20)
  assert.equal(ask({ kind: 'sogok', tile: 43, cost: 30 }, 50), true);
  assert.equal(ask({ kind: 'sogok', tile: 43, cost: 30 }, 49), false);
});
test('bot: Syarat Lengkap — tabungan dijaga (rumah + tabungan minimum), rumah dibeli di KPR begitu terjangkau', () => {
  const s = game({ settings: { rezeki: 'sedang', retire: 'lengkap', property: false }, players: [{}, {}] });
  const ask = (pending, coins, extra = {}) => {
    const t = structuredClone(s); t.players[0].coins = coins; Object.assign(t.players[0], extra);
    t.pending = { p: 0, then: { step: 'senggol', p: 0, depth: 0 }, ...pending };
    return chooseAction(t, 0, R(0)).yes;
  };
  const need = BAL.housePrice + BAL.savingsMin;
  assert.equal(reserve(s, 0), need);
  assert.equal(ask({ kind: 'buy_card', price: 10 }, need + 30), true);
  assert.equal(ask({ kind: 'buy_card', price: 10 }, need + 29), false);
  assert.equal(ask({ kind: 'buy_card', price: 10 }, 30), false, 'tidak beli kartu dari tabungan rumah');
  assert.equal(ask({ kind: 'buy_card', price: 10 }, BAL.savingsMin + 30, { house: true }), true, 'sudah punya rumah → cadangan = tabungan');
  assert.equal(ask({ kind: 'buy_card', price: 10 }, BAL.savingsMin + 29, { house: true }), false);
  assert.equal(ask({ kind: 'sogok', tile: 43, cost: 30 }, 50), false);
  assert.equal(ask({ kind: 'sogok', tile: 43, cost: 30 }, need + 50), true);
  assert.equal(ask({ kind: 'buy_house', tile: 50, price: BAL.housePrice }, BAL.housePrice), true, 'KPR begitu terjangkau');
  // Ruling R38 (QA play F3): properti tidak menunggu cadangan Lengkap, cukup sisa koin ≥ propKeep setelah membayar.
  assert.equal(ask({ kind: 'buy_prop', tile: 33, price: 30 }, 30 + BOT.propKeep), true, 'properti dibeli walau di bawah cadangan');
  assert.equal(ask({ kind: 'buy_prop', tile: 33, price: 30 }, 30 + BOT.propKeep - 1), false);
  assert.equal(ask({ kind: 'buy_house', tile: 50, price: BAL.housePrice }, 500, { house: true }), false);
  const r = game({ settings: { rezeki: 'sedang', retire: 'ringan' } });
  assert.equal(reserve(r, 0), 0, 'di luar Lengkap tidak ada cadangan');
});

// Finding 2 (final review): Lengkap tanpa Properti dulu berjalan ~1950 ronde. Semua papan × Rezeki × Generasi harus
// selesai jauh di bawah batas aksi.
test('bot: Syarat Lengkap tanpa Properti selalu selesai (papan 100/150/200 × Rezeki × Generasi)', () => {
  for (const size of [100, 150, 200]) for (const rezeki of ['sedikit', 'sedang', 'banyak']) for (const generations of [1, 2, 3]) {
    for (let g = 0; g < 6; g++) {
      const seed = 5000 + size * 10 + g;
      const res = playGame({ preset: 'normal', players: 4, rand: makeRand(seed), maxActions: 15000,
        settings: { size, rezeki, generations, retire: 'lengkap', property: false } });
      assert.equal(res.state.over, true);
      assert.ok(res.rounds <= 500 * generations,   // R45: sampai 3 dari 4 finis; R49 Audit menambah sedikit variasi
         `terlalu lama: ${res.rounds} ronde (papan ${size}, ${rezeki}, gen ${generations}, seed ${seed})`);
    }
  }
});

test('bot: rumah tidak dibeli bila syarat rumah tidak dibutuhkan', () => {
  const s = game({ settings: { rezeki: 'sedang', retire: 'ringan' }, players: [{ coins: 500 }, {}] });
  s.pending = { kind: 'buy_house', p: 0, tile: 50, price: 80, then: { step: 'senggol', p: 0, depth: 0 } };
  assert.equal(chooseAction(s, 0, R(0)).yes, false);
});
test('bot: sogok ditolak bila ular turun < 15 petak', () => {
  const b = structuredClone(game().customBoard);
  b.snakes.push({ from: 61, to: 51, title: 'Pendek', text: '' });
  const s = game({ boardOverride: b, settings: { rezeki: 'sedang' }, players: [{ coins: 500 }, {}] });
  s.pending = { kind: 'sogok', p: 0, tile: 61, cost: 20, then: { step: 'snakeFall', p: 0, depth: 0 } };
  assert.equal(chooseAction(s, 0, R(0)).yes, false);
});
test('bot: giliran → serang yang memimpin, lalu ROLL', () => {
  const s = game({ players: [{ pos: 10, cards: ['SANTET'] }, { pos: 40 }, { pos: 20 }] });
  assert.deepEqual(chooseAction(s, 0, R(0)), { type: 'PLAY_CARD', p: 0, card: 'SANTET', target: 1 });
  s.pending.cardUsed = true;
  assert.deepEqual(chooseAction(s, 0, R(0)), { type: 'ROLL', p: 0 });
  assert.deepEqual(chooseAction(game({ players: [{ cards: ['SANTET'] }, { pos: 40 }] }), 0, R(99)), { type: 'ROLL', p: 0 });
});
