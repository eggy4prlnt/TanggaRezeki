// ui-describe.test.mjs — teks tampilan murni (src/ui/describe.js) dan perlengkapan runtime (src/ui/runtime.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASIC } from './helpers.mjs';
import { describe, fmtClock, fmtDelta, playerInfo, playerDetail, decisionInfo, viewForTargets } from '../src/ui/describe.js';
import { makeCryptoRand, makeStorage, memoryStorage } from '../src/ui/runtime.js';
import { createGame } from '../src/core/state.js';
import { PRESETS } from '../src/core/settings.js';
import { getBoard } from '../src/core/boards.js';
import { viewFor } from '../src/core/view.js';
import { validTargets } from '../src/core/rules/jurus.js';
import { BAL } from '../src/core/balance.js';
import { makeRand } from '../sim/rng.mjs';

const seats = n => Array.from({ length: n }, (_, i) => ({ id: 's' + i, name: ['Ani', 'Budi', 'Cici', 'Dodi'][i], bot: i > 0, color: '#e6194b', avatar: '🙂' }));
const game = (preset = 'normal', n = 4) => createGame(PRESETS[preset] ?? BASIC, seats(n), makeRand(1));

// Semua jenis event dari Kontrak bersama.
const ALL = [
  { type: 'turn', p: 1 }, { type: 'skip', p: 1 }, { type: 'dice', p: 1, n: 4 }, { type: 'move', p: 1, path: [2, 3] },
  { type: 'bounce', p: 1 }, { type: 'ladder', p: 1, from: 0, to: 0 }, { type: 'snake', p: 1, from: 0, to: 0 },
  { type: 'sogok', p: 1, tile: 0, cost: 30 }, { type: 'senggol', p: 2, by: 1, from: 9, to: 7 },
  { type: 'card_gain', p: 1, card: null, reason: 'hiburan' }, { type: 'card_play', p: 1, card: 'SANTET', target: 2 },
  { type: 'defend', p: 2, card: 'ORDAL', result: 'cancel' }, { type: 'effect', p: 2, kind: 'santet', by: 1, from: 9, to: 3 },
  { type: 'trap', p: 2, tile: 9, from: 9, to: 1 }, { type: 'nasib', p: 1, title: 'Kondangan', roll: 5, text: 'Dapet doorprize kulkas!' },
  { type: 'coins', p: 1, delta: 15, reason: 'gaji' }, { type: 'buy', p: 1, what: 'card', price: 10 }, { type: 'rent', p: 1, owner: 2, tile: 0, amount: 8 },
  { type: 'married', p: 1 }, { type: 'retire_reject', p: 1, from: 150, to: 90, missing: ['nikah'] },
  { type: 'retire', p: 1, gen: 1, score: 190 }, { type: 'newgen', p: 1, gen: 2, coins: 20 }, { type: 'over', reason: 'finish', ranking: [{ p: 1, total: 9 }] },
];

test('describe: every contract event type is known; only display events make a toast', () => {
  const st = game(), board = getBoard(st.size);
  ALL.find(e => e.type === 'ladder').from = board.ladders[0].from;
  ALL.find(e => e.type === 'snake').from = board.snakes[0].from;
  ALL.find(e => e.type === 'sogok').tile = board.snakes[0].from;
  const ctx = { state: st, me: 0, board };
  for (const ev of ALL) {
    const d = describe(ev, ctx);
    assert.ok(d, `known: ${ev.type}`);
    assert.ok('title' in d && 'msg' in d && 'kind' in d && 'log' in d);
  }
  const silent = ALL.filter(e => describe(e, ctx).title === null).map(e => e.type);
  assert.deepEqual(silent, ['turn', 'dice', 'move', 'coins']);
  assert.equal(describe({ type: 'wat', p: 0 }, ctx), null, 'unknown → null (player warns and skips)');
  for (const kind of ['santet', 'tilang', 'swap', 'begal', 'trap_set', 'reverse'])
    assert.ok(describe({ type: 'effect', p: 1, by: 2, kind, from: 5, to: 9, tile: 12 }, ctx), kind);
  assert.equal(describe({ type: 'effect', p: 1, by: 2, kind: 'boom' }, ctx), null);
});

test('describe: names, board titles and numbers come from the event/state/board', () => {
  const st = game(), board = getBoard(st.size), ctx = { state: st, me: 0, board };
  const lad = board.ladders[0];
  const d = describe({ type: 'ladder', p: 1, from: lad.from, to: lad.to }, ctx);
  assert.equal(d.title, `🪜 ${lad.title.toUpperCase()}!`);
  assert.match(d.msg, new RegExp(`Budi naik ke ${lad.to}\\.$`));
  assert.equal(d.kind, 'good');
  assert.match(describe({ type: 'dice', p: 0, n: 6 }, ctx).log, /^Kamu melempar 6\./, 'my seat is "Kamu"');
  assert.equal(describe({ type: 'senggol', p: 2, by: 1, from: 9, to: 7 }, ctx).msg, 'Budi nyerobot tempat. Cici terdorong ke 7.');
  assert.match(describe({ type: 'trap', p: 2, tile: 9, from: 9, to: 1 }, { ...ctx, trapOwner: () => 3 }).msg, /^Jebakan dari Dodi\. Cici mundur ke 1\./);
  assert.match(describe({ type: 'trap', p: 2, tile: 9, from: 9, to: 1 }, ctx).msg, new RegExp(`Utang pinjol \\+${BAL.pinjolDebt}`), 'rezeki on → debt note');
  assert.equal(describe({ type: 'retire_reject', p: 1, from: 150, to: 90, missing: ['nikah', 'rumah', 'tabungan'] }, ctx).msg,
    `Kurang nikah, rumah dan tabungan ${BAL.savingsMin} koin. Budi balik kerja ke petak 90.`);
  assert.equal(describe({ type: 'coins', p: 1, delta: -10, reason: 'cicilan' }, ctx).title, '📉 Cicilan pinjol');
  assert.equal(describe({ type: 'bounce', p: 1 }, { ...ctx, pos: () => 97 }).msg, 'Budi kelebihan langkah, mantul ke 97.');
});

test('describe: hidden cards stay hidden; my own card and begal loot are named only when the event carries them', () => {
  const st = game(), ctx = { state: st, me: 0, board: getBoard(st.size) };
  assert.match(describe({ type: 'card_gain', p: 1, card: null, reason: 'jurus' }, ctx).msg, /kartunya rahasia/);
  assert.match(describe({ type: 'card_gain', p: 0, card: 'ORDAL', reason: 'jurus' }, ctx).msg, /Orang Dalam/);
  assert.doesNotMatch(describe({ type: 'effect', p: 2, by: 1, kind: 'begal', card: null }, ctx).msg, /Kartunya/);
  assert.match(describe({ type: 'effect', p: 0, by: 1, kind: 'begal', card: 'SANTET' }, ctx).msg, /Kartunya: 🪆 Santet/);
});

test('fmtClock / fmtDelta', () => {
  assert.equal(fmtClock(0), '00:00');
  assert.equal(fmtClock(75_000), '01:15');
  assert.equal(fmtClock(3_725_000), '1:02:05');
  assert.equal(fmtClock(-5), '00:00');
  assert.equal(fmtDelta(15), '+15');
  assert.equal(fmtDelta(-7), '−7');
});

test('playerInfo: coins/debt only with Rezeki, requirement icons by retire mode, generation, autopilot/offline flags', () => {
  const dasar = viewFor(game('dasar'), 0);
  let i = playerInfo(dasar, 1);
  assert.equal(i.coins, null);
  assert.deepEqual(i.reqs, []);
  assert.equal(i.gen, null);
  assert.equal(i.cards, 1, 'count from filtered hand');

  const st = game('seumur');
  st.players[1].debt = 30; st.players[1].married = true; st.players[1].autopilot = true; st.players[1].bot = false;
  const v = viewFor(st, 0);
  i = playerInfo(v, 1, [true, false, true, true]);
  assert.equal(i.coins, BAL.startCoins.sedang);
  assert.equal(i.debt, 30);
  assert.deepEqual(i.reqs.map(r => [r.icon, r.ok]), [['💍', true], ['🏠', false], ['💰', false]]);
  assert.equal(i.gen, 'G1/2');
  assert.deepEqual(i.flags.map(f => f.icon), ['🤖', '📴']);
  assert.equal(i.phase, 'Bayi & Balita');

  const normal = viewFor(game('normal'), 0);
  assert.deepEqual(playerInfo(normal, 0).reqs.map(r => r.icon), ['💍'], 'ringan: married only');
});

test('decisionInfo: price and balance always shown', () => {
  const st = game('seumur'), board = getBoard(200), me = 0, coins = st.players[0].coins;
  const prop = board.properties[0], sn = board.snakes[0];
  const cases = [
    { kind: 'buy_card', p: 0, price: 10 }, { kind: 'buy_prop', p: 0, tile: prop.tile, price: prop.price },
    { kind: 'buy_house', p: 0, tile: board.kpr[0], price: 60 }, { kind: 'sogok', p: 0, tile: sn.from, cost: 25 },
  ];
  for (const pend of cases) {
    const d = decisionInfo(st, pend, me), cost = pend.cost ?? pend.price;
    assert.match(d.body, new RegExp(`${cost} koin`), pend.kind);
    assert.equal(d.saldo, `Saldo kamu ${coins} koin → sisa ${coins - cost} koin kalau bayar.`);
    assert.ok(d.yes && d.no);
  }
  assert.match(decisionInfo(st, cases[1], me).title, new RegExp(prop.name));
  assert.match(decisionInfo(st, cases[2], me).body, /syarat pensiun/);
  assert.match(decisionInfo(st, cases[3], me).body, new RegExp(`turun ke petak ${sn.to}`));
});

test('viewForTargets: core validTargets works on a filtered view (Begal needs opponent hand counts)', () => {
  const st = game('dasar');
  st.players[0].cards = ['BEGAL'];
  st.players[1].cards = []; st.players[2].cards = ['ORDAL']; st.players[3].cards = ['SANTET', 'TILANG'];
  st.players.forEach((p, i) => { p.pos = 10 + i; });
  const v = viewFor(st, 0);
  assert.deepEqual(validTargets(viewForTargets(v), 0, 'BEGAL'), validTargets(st, 0, 'BEGAL'));
  assert.deepEqual(validTargets(viewForTargets(v), 0, 'BEGAL'), [2, 3]);
  assert.ok(viewForTargets(v).players[2].cards.every(c => c === null), 'identities stay unknown');
  assert.deepEqual(v.players[2].cards, { count: 1 }, 'input untouched');
});

test('runtime: crypto rand is uniform-range and rejects the biased tail; storage wrappers', () => {
  const seq = [2 ** 32 - 1, 2 ** 32 - 2, 7];  // dua nilai pertama di ekor bias untuk n = 6 (2^32 mod 6 = 4) → ditolak
  let k = 0;
  const r = makeCryptoRand(a => { a[0] = seq[k++]; });
  assert.equal(r(6), 7 % 6);
  assert.equal(k, 3);
  const real = makeCryptoRand();
  const seen = new Set();
  for (let i = 0; i < 600; i++) { const x = real(6); assert.ok(x >= 0 && x < 6 && Number.isInteger(x)); seen.add(x); }
  assert.equal(seen.size, 6);
  assert.equal(real(1), 0);
  assert.throws(() => real(0), RangeError);

  const ls = new Map();
  const fake = { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, v), removeItem: k => ls.delete(k) };
  const s = makeStorage(fake, 'ns:');
  s.set('a', { x: 1 });
  assert.equal(ls.get('ns:a'), '{"x":1}');
  assert.deepEqual(s.get('a'), { x: 1 });
  ls.set('ns:bad', '{oops');
  assert.equal(s.get('bad'), null, 'broken JSON → null');
  s.remove('a');
  assert.equal(s.get('a'), null);
  const m = memoryStorage();
  const o = { y: [1] };
  m.set('k', o); o.y.push(2);
  assert.deepEqual(m.get('k'), { y: [1] }, 'stored as a copy');
});

test('playerInfo reqs carry keys and tabungan have/need from core BAL (wallet, R28)', () => {
  const st = game('seumur');
  st.players[0].coins = BAL.savingsMin - 1;
  const r = playerInfo(viewFor(st, 0), 0).reqs;
  assert.deepEqual(r.map(x => x.key), ['nikah', 'rumah', 'tabungan']);
  assert.deepEqual([r[2].have, r[2].need, r[2].ok], [BAL.savingsMin - 1, BAL.savingsMin, false]);
});

test('playerDetail: public info only — card count, properties with rent, flags in words, stats (R29)', () => {
  const st = game('seumur');
  const board = getBoard(200), prop = board.properties[0];
  st.owners[prop.tile] = 1;
  st.players[1].cards = ['SANTET', 'ORDAL']; st.players[1].skip = 1; st.players[1].reverse = true; st.players[1].debt = 20;
  st.players[1].stats.attacksSent = 3; st.players[1].bot = false;
  const v = viewFor(st, 0);
  const d = playerDetail(v, 1, 0, [true, false, true, true]);
  assert.equal(d.cards, 2);
  assert.ok(!JSON.stringify(d).includes('SANTET') && !JSON.stringify(d).includes('ORDAL'), 'no card ids of others');
  assert.deepEqual(d.props, [{ tile: prop.tile, name: prop.name, rent: prop.rent ?? null }]);
  assert.deepEqual(d.flags, ['Ditilang 1 giliran', 'Lemparan berikutnya mundur']);
  assert.equal(d.status, 'Terputus');
  assert.equal(d.debt, 20); assert.equal(d.me, false); assert.equal(d.gen, '1/2');
  assert.equal(d.stats.find(x => x.label === 'Serangan dikirim').n, 3);
  assert.equal(d.reqs.length, 3);
  const k = playerDetail(viewFor(game('dasar'), 0), 0, 0);
  assert.equal(k.coins, null); assert.deepEqual(k.props, []); assert.deepEqual(k.reqs, []); assert.equal(k.me, true);
  assert.ok(!k.stats.some(x => x.label === 'Kena pinjol'), 'pinjol stat only with Rezeki');
});

test('R50/R52: JUDI dicatat di Riwayat tanpa toast; kemenangan rolet yang kena batas ditandai "(maks)"', () => {
  const st = game(), ctx = { state: st, me: 0, board: getBoard(st.size) };
  const g = describe({ type: 'gamble', p: 1 }, ctx);
  assert.equal(g.title, null);
  assert.match(g.log, /buka meja Kasino/);
  const capped = describe({ type: 'roulette', p: 1, bet: 'n:17', stake: 25, n: 17, win: true, net: 200, capped: true }, ctx);
  assert.match(capped.log, /menang \+200 \(maks\) koin/);
  const plain = describe({ type: 'roulette', p: 1, bet: 'red', stake: 25, n: 32, win: true, net: 25 }, ctx);
  assert.doesNotMatch(plain.log, /maks/);
});
