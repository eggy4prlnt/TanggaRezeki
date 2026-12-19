// roulette.test.mjs — Kasino (Ruling R48): meja rolet Amerika, bayaran tiap jenis taruhan, batas taruhan, putaran di
// engine (rand server), R46 (giliran menunggu penjudi selesai), bot berjudi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BETS, BET_TYPES, DOUBLE_ZERO, STAKES, RED, WIN_CAP, winNet, settle, affordableStakes, isBet, betText, WHEEL, colorOf } from '../src/core/roulette.js';
import { apply } from '../src/core/engine.js';
import { chooseAction, BOT } from '../src/core/bot.js';
import { getBoard } from '../src/core/boards.js';
import { playGame } from '../sim/play.mjs';
import { makeRand } from '../sim/rng.mjs';
import { game, seqRand, ofType } from './helpers.mjs';

const ALL = [...Array(37).keys(), DOUBLE_ZERO];
const covered = k => BETS.get(k).nums;

test('roulette: 38 kantong, roda berisi semua angka sekali, 18 merah', () => {
  assert.equal(WHEEL.length, 38);
  assert.deepEqual([...WHEEL].sort((a, b) => a - b), ALL);
  assert.equal(RED.size, 18);
  assert.equal(colorOf(0), 'green'); assert.equal(colorOf(DOUBLE_ZERO), 'green');
  assert.equal(colorOf(1), 'red'); assert.equal(colorOf(2), 'black');
});

test('roulette: 12 jenis taruhan dengan bayaran standar', () => {
  assert.equal(Object.keys(BET_TYPES).length, 12);
  const pays = Object.fromEntries(Object.entries(BET_TYPES).map(([k, v]) => [k, v.pay]));
  assert.deepEqual(pays, { n: 35, sp: 17, st: 11, c: 8, f: 6, sx: 5, dz: 2, col: 2, low: 1, high: 1, clr: 1, par: 1 });
  // jumlah angka yang ditutup tiap jenis sesuai namanya
  const size = { n: 1, sp: 2, st: 3, c: 4, f: 5, sx: 6, dz: 12, col: 12, low: 18, high: 18, clr: 18, par: 18 };
  for (const b of BETS.values()) assert.equal(b.nums.length, size[b.t], b.key);
  const count = t => [...BETS.values()].filter(b => b.t === t).length;
  assert.equal(count('n'), 38);
  assert.equal(count('sp'), 57 + 5, '57 split angka + 0-00, 0-1, 0-2, 00-2, 00-3');
  assert.equal(count('st'), 12 + 2);
  assert.equal(count('c'), 22);
  assert.equal(count('sx'), 11);
});

test('roulette: tiap taruhan menang tepat di angka yang ditutupnya, bayaran bersih min(stake × pay, 200), kalah −stake', () => {
  assert.equal(WIN_CAP, 200);
  for (const stake of STAKES) for (const b of BETS.values()) {
    for (const n of ALL) {
      const r = settle(b.key, stake, n), win = b.nums.includes(n);
      assert.equal(r.win, win, `${b.key} @ ${n}`);
      assert.equal(r.net, win ? Math.min(stake * b.pay, 200) : -stake);
      assert.equal(r.capped, win && stake * b.pay > 200);
    }
    assert.equal(winNet(b.key, stake), Math.min(stake * b.pay, 200));
  }
});

test('R52: untung bersih per putaran maksimal 200 (taruhan kembali + 200)', () => {
  assert.deepEqual(settle('n:17', 25, 17), { win: true, net: 200, capped: true });     // 875 → 200
  assert.deepEqual(settle('n:17', 100, 17), { win: true, net: 200, capped: true });    // 3500 → 200
  assert.deepEqual(settle('c:17-18-20-21', 25, 17), { win: true, net: 200, capped: false });   // tepat 200
  assert.deepEqual(settle('st:16-17-18', 25, 17), { win: true, net: 200, capped: true });      // 275 → 200
  assert.deepEqual(settle('red', 100, 32), { win: true, net: 100, capped: false });
  assert.deepEqual(settle('dz:2', 100, 13), { win: true, net: 200, capped: false });
  assert.deepEqual(settle('n:17', 100, 18), { win: false, net: -100, capped: false });
});

test('roulette: 0 dan 00 kalah di semua taruhan luar; menang di straight / split / five-line', () => {
  for (const k of ['red', 'black', 'even', 'odd', 'low', 'high', 'dz:1', 'dz:2', 'dz:3', 'col:1', 'col:2', 'col:3']) {
    assert.equal(settle(k, 50, 0).net, -50, k);
    assert.equal(settle(k, 50, DOUBLE_ZERO).net, -50, k);
  }
  assert.equal(settle('n:0', 25, 0).net, 200);
  assert.equal(settle('n:37', 25, DOUBLE_ZERO).net, 200);
  assert.equal(settle('sp:0-37', 25, DOUBLE_ZERO).net, 200);
  assert.equal(settle('f:0-1-2-3-37', 25, 0).net, 150);
  assert.equal(settle('f:0-1-2-3-37', 100, 0).net, 200);
  assert.equal(settle('f:0-1-2-3-37', 100, 4).net, -100);
});

test('roulette: contoh bayaran tiap jenis', () => {
  const cases = [['n:17', 17, 35], ['sp:17-20', 20, 17], ['st:16-17-18', 18, 11], ['c:17-18-20-21', 21, 8],
    ['sx:31-32-33-34-35-36', 36, 5], ['dz:2', 13, 2], ['col:3', 36, 2], ['low', 18, 1], ['high', 19, 1],
    ['red', 32, 1], ['black', 33, 1], ['even', 36, 1], ['odd', 35, 1], ['st:0-1-2', 2, 11], ['st:2-3-37', DOUBLE_ZERO, 11]];
  for (const [k, n, pay] of cases) assert.equal(settle(k, 25, n).net, Math.min(25 * pay, 200), k);
  assert.deepEqual(covered('col:1'), [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34]);
  assert.deepEqual(covered('dz:3'), Array.from({ length: 12 }, (_, i) => 25 + i));
  assert.ok(!isBet('sp:1-5') && !isBet('c:3-4-6-7') && !isBet('x') && !isBet(null));
  assert.equal(betText('red'), 'Merah'); assert.equal(betText('n:37'), 'Angka 00');
});

test('roulette: pilihan taruhan hanya yang terjangkau (min 25)', () => {
  assert.deepEqual(STAKES, [25, 50, 100]);
  assert.deepEqual(affordableStakes(24), []);
  assert.deepEqual(affordableStakes(25), [25]);
  assert.deepEqual(affordableStakes(99), [25, 50]);
  assert.deepEqual(affordableStakes(100), [25, 50, 100]);
});

test('kasino: petak polos 2/3/4, tidak bertabrakan dengan petak lain', () => {
  for (const [size, n] of [[100, 2], [150, 3], [200, 4]]) {
    const b = getBoard(size);
    assert.equal(b.kasino.length, n);
    const used = new Set([1, size, ...b.jurus, ...b.nasib, ...b.kpr, ...b.properties.map(p => p.tile),
      ...b.ladders.flatMap(l => [l.from, l.to]), ...b.snakes.flatMap(s => [s.from, s.to]), ...b.phases.map(p => p.from)]);
    for (const t of b.kasino) assert.ok(!used.has(t), `petak ${t} papan ${size}`);
  }
});

// Papan uji: petak 5 = Kasino (preview fixture tanpa kasino).
const casinoGame = (o = {}) => {
  const s = game({ settings: { rezeki: 'sedang', ...(o.settings ?? {}) }, players: o.players ?? [{ coins: 120 }, { coins: 40 }] });
  s.customBoard.kasino = [5];
  s.customBoard.ladders = s.customBoard.ladders.filter(l => l.from !== 5);
  s.customBoard.snakes = s.customBoard.snakes.filter(x => x.from !== 5);
  s.customBoard.jurus = s.customBoard.jurus.filter(t => t !== 5);
  s.customBoard.nasib = s.customBoard.nasib.filter(t => t !== 5);
  return s;
};
const roll4 = s => apply(s, { type: 'ROLL', p: s.pending.p }, seqRand([3, 99]));   // 99: tanpa kartu kejar-kejaran   // dadu 4: petak 1 → 5

test('kasino: mendarat dengan koin ≥ 25 → pending casino dengan taruhan yang terjangkau', () => {
  const r = roll4(casinoGame());
  assert.deepEqual(r.state.pending, { kind: 'casino', p: 0, tile: 5, stakes: [25, 50, 100], then: { step: 'senggol', p: 0, depth: 0 } });
  const poor = roll4(casinoGame({ players: [{ coins: 24 }, {}] }));
  assert.equal(poor.state.pending.kind, 'turn', 'koin < 25: tidak ditawari');
  assert.equal(poor.state.turn, 1);
  const off = roll4(casinoGame({ settings: { kasino: false } }));
  assert.equal(off.state.pending.kind, 'turn', 'Kasino mati');
  const noRezeki = casinoGame(); noRezeki.settings.rezeki = false;
  assert.equal(roll4(noRezeki).state.pending.kind, 'turn', 'Rezeki mati: tidak ada Kasino');
});

test('kasino: BET memutar dengan rand engine, bayar/terima, statistik, lalu menunggu ACK (R46)', () => {
  let s = roll4(casinoGame()).state;
  const win = apply(s, { type: 'BET', p: 0, stake: 50, bet: 'red' }, seqRand([32]));   // 32 merah
  const ev = ofType(win.events, 'roulette')[0];
  assert.deepEqual(ev, { type: 'roulette', p: 0, tile: 5, bet: 'red', stake: 50, n: 32, win: true, net: 50 });
  assert.equal(win.state.players[0].coins, 170);
  assert.equal(win.state.players[0].stats.judi, 50);
  assert.equal(win.state.players[0].stats.judiMain, 1);
  assert.deepEqual(win.state.pending, { kind: 'ack', p: 0, nasib: false, casino: true, then: null });
  assert.throws(() => apply(win.state, { type: 'ROLL', p: 1 }, seqRand([0])), /not_your_turn/, 'pemain lain menunggu');
  const next = apply(win.state, { type: 'ACK', p: 0 }, n => n - 1).state;
  assert.equal(next.turn, 1);

  const lose = apply(s, { type: 'BET', p: 0, stake: 100, bet: 'n:17' }, seqRand([DOUBLE_ZERO]));
  assert.equal(lose.state.players[0].coins, 20);
  assert.equal(lose.state.players[0].stats.judi, -100);
  assert.equal(ofType(lose.events, 'roulette')[0].n, DOUBLE_ZERO);
});

test('kasino: taruhan tidak sah ditolak; tidak main / timeout = tanpa taruhan dan giliran langsung pindah', () => {
  const s = roll4(casinoGame({ players: [{ coins: 60 }, {}] })).state;
  assert.deepEqual(s.pending.stakes, [25, 50]);
  assert.throws(() => apply(s, { type: 'BET', p: 0, stake: 100, bet: 'red' }, seqRand([1])), /bad_action/, 'tidak terjangkau');
  assert.throws(() => apply(s, { type: 'BET', p: 0, stake: 30, bet: 'red' }, seqRand([1])), /bad_action/);
  assert.throws(() => apply(s, { type: 'BET', p: 0, stake: 25, bet: 'sp:1-5' }, seqRand([1])), /bad_action/);
  assert.throws(() => apply(s, { type: 'BET', p: 1, stake: 25, bet: 'red' }, seqRand([1])), /not_your_turn/);
  assert.throws(() => apply(s, { type: 'DECIDE', p: 0, yes: true }, seqRand([1])), /bad_action/);
  for (const a of [{ type: 'DECIDE', p: 0, yes: false }, { type: 'TIMEOUT', p: 0 }]) {
    const r = apply(s, a, n => n - 1);
    assert.equal(ofType(r.events, 'roulette').length, 0);
    assert.equal(r.state.players[0].coins, 60);
    assert.equal(r.state.pending.kind, 'turn'); assert.equal(r.state.turn, 1);
  }
});

test('kasino bot: miskin / autopilot manusia tidak main; kaya kadang main 25 dengan taruhan sederhana', () => {
  const pend = { kind: 'casino', p: 0, tile: 5, stakes: [25, 50, 100], then: { step: 'senggol', p: 0, depth: 0 } };
  const st = (coins, bot = true) => { const s = casinoGame({ players: [{ coins, bot }, {}] }); s.pending = structuredClone(pend); return s; };
  assert.deepEqual(chooseAction(st(BOT.casinoRich - 1), 0, () => 0), { type: 'DECIDE', p: 0, yes: false });
  assert.deepEqual(chooseAction(st(500, false), 0, () => 0), { type: 'DECIDE', p: 0, yes: false }, 'autopilot = tidak main');
  const r = makeRand(3), seen = { play: 0, s25: 0, simple: 0 };
  for (let i = 0; i < 2000; i++) {
    const a = chooseAction(st(200), 0, r);
    if (a.type !== 'BET') continue;
    seen.play++;
    assert.ok(isBet(a.bet) && [25, 50].includes(a.stake));
    if (a.stake === 25) seen.s25++;
    if (['red', 'black', 'even', 'odd', 'low', 'high'].includes(a.bet)) seen.simple++;
  }
  assert.ok(seen.play > 600 && seen.play < 1000, `kadang main (${seen.play}/2000)`);
  assert.ok(seen.s25 / seen.play > 0.8, 'kebanyakan 25');
  assert.ok(seen.simple / seen.play > 0.6, 'kebanyakan taruhan sederhana');
});

test('kasino: game bot Normal tetap selesai, koin tidak meledak', () => {
  let plays = 0, maxCoins = 0;
  for (let g = 0; g < 40; g++) {
    const res = playGame({ preset: 'normal', players: 6, rand: makeRand(700 + g), maxActions: 20000 });
    assert.ok(res.state.over);
    plays += res.events.roulette ?? 0;
    for (const p of res.state.players) maxCoins = Math.max(maxCoins, p.coins);
  }
  assert.ok(plays > 0, 'bot berjudi di game Normal');
  assert.ok(maxCoins < 1000, `koin maksimum ${maxCoins}`);
});
