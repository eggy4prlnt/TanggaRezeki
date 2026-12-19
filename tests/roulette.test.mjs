// roulette.test.mjs — Kasino (Ruling R48): meja rolet Amerika, bayaran tiap jenis taruhan, batas taruhan, putaran di
// engine (rand server), R46 (giliran menunggu penjudi selesai), bot berjudi. Ruling R50: dibuka lewat tombol JUDI
// (aksi GAMBLE) di giliran sendiri sebelum melempar dadu, sekali per giliran; tidak ada petak Kasino.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BETS, BET_TYPES, DOUBLE_ZERO, STAKES, RED, WIN_CAP, winNet, settle, affordableStakes, isBet, betText, WHEEL, colorOf } from '../src/core/roulette.js';
import { apply } from '../src/core/engine.js';
import { chooseAction, BOT } from '../src/core/bot.js';
import { getBoard } from '../src/core/boards.js';
import { canGamble } from '../src/core/rules/casino.js';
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

test('R50: tidak ada petak Kasino di papan mana pun', () => {
  for (const size of [100, 150, 200]) assert.equal(getBoard(size).kasino, undefined);
});

const casinoGame = (o = {}) =>
  game({ settings: { rezeki: 'sedang', ...(o.settings ?? {}) }, players: o.players ?? [{ coins: 120 }, { coins: 40 }] });
const gamble = (s, p = s.pending.p) => apply(s, { type: 'GAMBLE', p }, seqRand([0]));

test('R50: JUDI hanya di giliran sendiri sebelum melempar dadu, koin ≥ 25, Rezeki + Kasino nyala', () => {
  const s = casinoGame();
  assert.ok(canGamble(s, 0));
  const r = gamble(s);
  assert.deepEqual(ofType(r.events, 'gamble'), [{ type: 'gamble', p: 0 }]);
  assert.deepEqual(r.state.pending, { kind: 'casino', p: 0, round: s.round, stakes: [25, 50, 100],
    then: { kind: 'turn', p: 0, cardUsed: false, then: null, gambled: true } });
  assert.throws(() => apply(s, { type: 'GAMBLE', p: 1 }, seqRand([0])), /not_your_turn/, 'bukan gilirannya');
  const poor = casinoGame({ players: [{ coins: 24 }, {}] });
  assert.throws(() => gamble(poor), /bad_action/, 'koin < 25');
  assert.throws(() => gamble(casinoGame({ settings: { kasino: false } })), /bad_action/, 'Kasino mati');
  const noRezeki = casinoGame(); noRezeki.settings.rezeki = false;
  assert.throws(() => gamble(noRezeki), /bad_action/, 'Rezeki mati');
  // Sesudah melempar dadu pending 'turn' pemain ini sudah tidak ada: JUDI ditolak.
  const rolled = apply(s, { type: 'ROLL', p: 0 }, seqRand([2, 99])).state;
  assert.ok(!(rolled.pending.kind === 'turn' && rolled.pending.p === 0));
  assert.throws(() => apply(rolled, { type: 'GAMBLE', p: 0 }, seqRand([0])), /not_your_turn|bad_action/);
  // Di tengah meja tidak bisa melempar dadu.
  assert.throws(() => apply(r.state, { type: 'ROLL', p: 0 }, seqRand([0])), /bad_action/);
});

test('R50: BET memutar dengan rand engine, bayar/terima, statistik; OKE (ACK) → giliran yang sama, lalu lempar dadu', () => {
  const s = gamble(casinoGame()).state;
  const win = apply(s, { type: 'BET', p: 0, stake: 50, bet: 'red' }, seqRand([32]));   // 32 merah
  const ev = ofType(win.events, 'roulette')[0];
  assert.deepEqual(ev, { type: 'roulette', p: 0, bet: 'red', stake: 50, n: 32, win: true, net: 50 });
  assert.equal(win.state.players[0].coins, 170);
  assert.equal(win.state.players[0].stats.judi, 50);
  assert.equal(win.state.players[0].stats.judiMain, 1);
  assert.equal(win.state.pending.kind, 'ack');
  assert.equal(win.state.pending.casino, true);
  assert.throws(() => apply(win.state, { type: 'ROLL', p: 0 }, seqRand([0])), /bad_action/, 'tutup hasil dulu');
  assert.throws(() => apply(win.state, { type: 'ROLL', p: 1 }, seqRand([0])), /not_your_turn/, 'pemain lain menunggu');
  for (const a of [{ type: 'ACK', p: 0 }, { type: 'TIMEOUT', p: 0 }]) {
    const back = apply(win.state, a, n => n - 1).state;
    assert.deepEqual(back.pending, { kind: 'turn', p: 0, cardUsed: false, then: null, gambled: true });
    assert.equal(back.turn, 0);
    assert.throws(() => apply(back, { type: 'GAMBLE', p: 0 }, seqRand([0])), /bad_action/, 'sekali per giliran');
    const rolled = apply(back, { type: 'ROLL', p: 0 }, seqRand([2, 99]));
    assert.ok(rolled.events.some(e => e.type === 'dice'), 'dadu dilempar');
  }
  const lose = apply(s, { type: 'BET', p: 0, stake: 100, bet: 'n:17' }, seqRand([DOUBLE_ZERO]));
  assert.equal(lose.state.players[0].coins, 20);
  assert.equal(lose.state.players[0].stats.judi, -100);
  assert.equal(ofType(lose.events, 'roulette')[0].n, DOUBLE_ZERO);
});

test('R50: Jurus lalu JUDI di giliran yang sama; batas waktu room di tengah meja mengakhiri game sesudah meja', () => {
  const s = casinoGame();
  s.pending.cardUsed = true;
  const back = apply(gamble(s).state, { type: 'DECIDE', p: 0, yes: false }, seqRand([0])).state;
  assert.deepEqual(back.pending, { kind: 'turn', p: 0, cardUsed: true, then: null, gambled: true });
  const t = apply(gamble(casinoGame()).state, { type: 'TIME_UP', p: null }, seqRand([0])).state;
  assert.equal(t.over, false, 'meja tetap selesai dulu');
  const end = apply(t, { type: 'TIMEOUT', p: 0 }, seqRand([0])).state;
  assert.equal(end.over, true);
});

test('kasino: taruhan tidak sah ditolak; tidak main / timeout = tanpa taruhan, giliran sama tanpa JUDI lagi', () => {
  const s = gamble(casinoGame({ players: [{ coins: 60 }, {}] })).state;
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
    assert.deepEqual(r.state.pending, { kind: 'turn', p: 0, cardUsed: false, then: null, gambled: true });
    assert.ok(!canGamble(r.state, 0));
  }
});

test('R50 bot: ≈10% giliran saat cadangan ≥ 50; miskin / autopilot manusia tidak pernah; di meja kebanyakan 25 sederhana', () => {
  const st = (coins, bot = true) => casinoGame({ players: [{ coins, bot }, {}] });
  const r = makeRand(3);
  let g = 0;
  for (let i = 0; i < 2000; i++) {
    assert.notEqual(chooseAction(st(BOT.casinoRich - 1), 0, r).type, 'GAMBLE');
    assert.notEqual(chooseAction(st(500, false), 0, r).type, 'GAMBLE', 'autopilot = tidak berjudi');
    if (chooseAction(st(200), 0, r).type === 'GAMBLE') g++;
  }
  assert.ok(g > 120 && g < 280, `≈10% giliran (${g}/2000)`);
  const gambled = st(200); gambled.pending.gambled = true;
  for (let i = 0; i < 200; i++) assert.notEqual(chooseAction(gambled, 0, r).type, 'GAMBLE', 'sekali per giliran');
  assert.deepEqual(chooseAction(gamble(st(500, false)).state, 0, () => 0), { type: 'DECIDE', p: 0, yes: false }, 'autopilot di meja');
  const table = gamble(st(200)).state, seen = { play: 0, s25: 0, simple: 0 };
  for (let i = 0; i < 2000; i++) {
    const a = chooseAction(table, 0, r);
    if (a.type !== 'BET') continue;
    seen.play++;
    assert.ok(isBet(a.bet) && [25, 50].includes(a.stake));
    if (a.stake === 25) seen.s25++;
    if (['red', 'black', 'even', 'odd', 'low', 'high'].includes(a.bet)) seen.simple++;
  }
  assert.ok(seen.play > 1900, 'bot yang menekan JUDI bertaruh');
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
