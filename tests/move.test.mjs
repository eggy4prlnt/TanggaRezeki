import { test } from 'node:test'; import assert from 'node:assert/strict';
import { createGame, RuleError } from '../src/core/state.js';
import { apply } from '../src/core/engine.js';
import { resolveTile } from '../src/core/rules/move.js';
import { buildDeck } from '../src/core/cards.js';
import { BOARD_PREVIEW } from './fixtures/board-preview.mjs';
import { seqRand as seqExact, game, types, ofType } from './helpers.mjs';

const ROLL = p => ({ type: 'ROLL', p });
// Sejak Task 4, awal giliran bisa memanggil rand(100) untuk catch-up; ekor 99 = catch-up tidak terpicu
// (nilai ekor hanya terpakai bila dipanggil, jadi tarikan acak lain tetap sesuai urutan).
const seqRand = values => seqExact([...values, 99]);
const pick = (events, t) => events.find(e => e.type === t);
const throwsCode = (fn, code) => assert.throws(fn, e => e instanceof RuleError && e.code === code);

// ───────── Langkah 1 dari brief ─────────
test('roll moves by dice, ladder climbs', () => {
  const { state, events } = apply(game(), ROLL(0), seqRand([2]));
  assert.deepEqual(pick(events, 'dice'), { type: 'dice', p: 0, n: 3 });
  assert.deepEqual(pick(events, 'move'), { type: 'move', p: 0, path: [2, 3, 4] });
  assert.deepEqual(pick(events, 'ladder'), { type: 'ladder', p: 0, from: 4, to: 25 });
  assert.equal(state.players[0].pos, 25);
  assert.equal(state.players[0].stats.ladders, 1);
});

test('snake drops and gives consolation card', () => {
  const { state, events } = apply(game({ players: [{ pos: 24 }, {}] }), ROLL(0), seqRand([1]));
  assert.deepEqual(pick(events, 'snake'), { type: 'snake', p: 0, from: 26, to: 6 });
  const g = pick(events, 'card_gain');
  assert.equal(g.p, 0); assert.equal(g.reason, 'hiburan');
  assert.deepEqual(state.players[0].cards, [g.card]);
  assert.equal(state.players[0].pos, 6);
  assert.equal(state.players[0].stats.snakes, 1);
  assert.ok(types(events).indexOf('snake') < types(events).indexOf('card_gain'));
});

test('bounce at end, then snake at 97', () => {
  const { state, events } = apply(game({ players: [{ pos: 98 }, {}] }), ROLL(0), seqRand([4]));
  assert.deepEqual(pick(events, 'move').path, [99, 100, 99, 98, 97]);
  assert.deepEqual(pick(events, 'bounce'), { type: 'bounce', p: 0 });
  assert.deepEqual(pick(events, 'snake'), { type: 'snake', p: 0, from: 97, to: 77 });
  assert.equal(state.players[0].pos, 77);
  assert.equal(state.over, false);
});

test('exact finish wins (retire mati)', () => {
  const { state, events } = apply(game({ players: [{ pos: 96 }, { pos: 40 }] }), ROLL(0), seqRand([3]));
  assert.equal(state.players[0].pos, 100);
  const r = pick(events, 'retire');
  assert.equal(r.p, 0); assert.equal(r.gen, 1); assert.equal(typeof r.score, 'number');
  const o = pick(events, 'over');
  assert.equal(o.reason, 'finish');
  assert.deepEqual(o.ranking.map(x => x.p), [0, 1]);
  assert.ok(types(events).indexOf('retire') < types(events).indexOf('over'));
  assert.equal(state.over, true);
  assert.deepEqual(state.result, { reason: 'finish', ranking: o.ranking, winner: 0, finisher: 0, finishers: [0] });
  assert.equal(state.pending, null);
  assert.ok(!types(events).includes('turn'));
  throwsCode(() => apply(state, ROLL(1), seqRand([0])), 'game_over');
});

test('senggol ke kaki tangga: yang terdorong ikut naik', () => {
  // pemain 1 di 23 terdorong ke 21 = kaki tangga 21→42
  const s = game({ players: [{ pos: 20 }, { pos: 23 }] });
  const r = apply(s, { type: 'ROLL', p: 0 }, seqRand([2]));
  assert.equal(r.state.players[1].pos, 42);
  assert.deepEqual(r.events.filter(e => e.type === 'ladder')[0], { type: 'ladder', p: 1, from: 21, to: 42 });
});

test('senggol pushes 2, not on tile 1', () => {
  const a = apply(game({ players: [{ pos: 5 }, { pos: 8 }] }), ROLL(0), seqRand([2]));
  assert.deepEqual(pick(a.events, 'senggol'), { type: 'senggol', p: 1, by: 0, from: 8, to: 6 });
  assert.equal(a.state.players[0].pos, 8);
  assert.equal(a.state.players[1].pos, 6);
  // mundur ke petak 1 yang sudah ditempati: tidak ada senggolan
  const b = apply(game({ players: [{ pos: 3, reverse: true }, { pos: 1 }] }), ROLL(0), seqRand([3]));
  assert.equal(b.state.players[0].pos, 1);
  assert.equal(b.state.players[1].pos, 1);
  assert.ok(!types(b.events).includes('senggol'));
});

test('skip consumes turn', () => {
  const { state, events } = apply(game({ players: [{}, { skip: 1 }] }), ROLL(0), seqRand([0]));
  assert.deepEqual(pick(events, 'skip'), { type: 'skip', p: 1 });
  assert.equal(state.players[1].skip, 0);
  assert.equal(state.pending.p, 0);
  assert.equal(state.turn, 0);
  assert.equal(state.round, 2);
  assert.deepEqual(events.at(-1), { type: 'turn', p: 0 });
  assert.ok(types(events).indexOf('skip') < types(events).indexOf('turn'));
});

test('reverse moves backward and clears, not below 1', () => {
  const a = apply(game({ players: [{ pos: 10, reverse: true }, {}] }), ROLL(0), seqRand([3]));
  assert.deepEqual(pick(a.events, 'move').path, [9, 8, 7, 6]);
  assert.equal(a.state.players[0].pos, 6);
  assert.equal(a.state.players[0].reverse, false);
  const b = apply(game({ players: [{ pos: 2, reverse: true }, {}] }), ROLL(0), seqRand([5]));
  assert.deepEqual(pick(b.events, 'move').path, [1]);
  assert.equal(b.state.players[0].pos, 1);
  assert.equal(b.state.players[0].reverse, false);
});

test('jurus tile gives card (max 3)', () => {
  const a = apply(game(), ROLL(0), seqRand([5]));
  assert.equal(a.state.players[0].pos, 7);
  assert.equal(pick(a.events, 'card_gain').reason, 'jurus');
  assert.equal(a.state.players[0].cards.length, 1);
  const full = ['SANTET', 'ORDAL', 'PUTAR'];
  const b = apply(game({ players: [{ cards: full }, {}] }), ROLL(0), seqRand([5]));
  assert.deepEqual(b.state.players[0].cards, full);
  assert.ok(!types(b.events).includes('card_gain'));
});

test('nasib applies row', () => {
  // dadu 3 (8→11 Nasib), kartu indeks 0 = Kondangan, dadu nasib 5 → maju 4 → 15 (petak Jurus)
  const { state, events } = apply(game({ players: [{ pos: 8 }, {}] }), ROLL(0), seqRand([2, 0, 4]));
  assert.deepEqual(pick(events, 'nasib'), { type: 'nasib', p: 0, title: 'Kondangan', roll: 5, text: 'Dapet doorprize kulkas!' });
  assert.equal(state.players[0].pos, 15);
  assert.deepEqual(ofType(events, 'move').map(e => e.path), [[9, 10, 11], [12, 13, 14, 15]]);
  assert.equal(pick(events, 'card_gain').reason, 'jurus');
});

test('nasib skip and card effects', () => {
  // Ikut Demo (indeks 2): dadu 1 → skip 1
  const a = apply(game({ players: [{ pos: 8 }, {}] }), ROLL(0), seqRand([2, 2, 0]));
  assert.equal(a.state.players[0].skip, 1);
  assert.equal(a.state.players[0].pos, 11);
  // Serangan Fajar (indeks 4): kartu
  const b = apply(game({ players: [{ pos: 8 }, {}] }), ROLL(0), seqRand([2, 4, 0]));
  assert.equal(pick(b.events, 'card_gain').reason, 'nasib');
  assert.equal(b.state.players[0].cards.length, 1);
});

test('chain terminates', () => {
  const nasib = Array.from({ length: 98 }, (_, i) => i + 2); // 2..99 semuanya Nasib
  const board = { ...BOARD_PREVIEW, ladders: [], snakes: [], jurus: [], nasib, properties: [] };
  // dadu selalu 6, kartu selalu Kondangan, dadu nasib selalu 6 → maju 4 ke Nasib lain, terus-menerus
  const rand = n => (n === 6 ? 5 : 0);
  const { state, events } = apply(game({ boardOverride: board }), ROLL(0), rand);
  const n = ofType(events, 'nasib').length;
  assert.ok(n >= 1 && n <= 5, `rantai nasib ${n}`);
  const pos = state.players[0].pos;
  assert.ok(pos >= 1 && pos <= 100);
  assert.deepEqual(state.pending, { kind: 'ack', p: 0, nasib: true, then: null });   // R46: tunggu kartu Nasib ditutup
});

test('turn order wraps and round increments', () => {
  let s = game({ players: [{}, {}, {}] });
  const seen = [];
  for (const p of [0, 1, 2]) {
    assert.equal(s.round, 1);
    const r = apply(s, ROLL(p), seqRand([0]));
    s = r.state; seen.push(r.events.at(-1));
  }
  assert.deepEqual(seen, [{ type: 'turn', p: 1 }, { type: 'turn', p: 2 }, { type: 'turn', p: 0 }]);
  assert.equal(s.turn, 0); assert.equal(s.round, 2);
  assert.deepEqual(s.pending, { kind: 'turn', p: 0, cardUsed: false, then: null });
});

// ───────── Kontrak engine dan state ─────────
test('illegal actions throw RuleError', () => {
  const s = game();
  throwsCode(() => apply(s, ROLL(1), seqRand([0])), 'not_your_turn');
  throwsCode(() => apply(s, { type: 'NOPE', p: 0 }, seqRand([0])), 'bad_action');
  throwsCode(() => apply(s, { type: 'DECIDE', p: 0, yes: true }, seqRand([0])), 'bad_action');
});

test('apply does not mutate input and state stays plain JSON', () => {
  const s = game({ players: [{ pos: 24 }, {}] });
  const before = structuredClone(s);
  const { state } = apply(s, ROLL(0), seqRand([1]));
  assert.deepEqual(s, before);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('createGame deals one card each, start coins, first pending', () => {
  const seats = ['A', 'B', 'C'].map((name, i) => ({ id: 'id' + i, name, bot: i > 0, color: '#123456', avatar: '🙂' }));
  let k = 0; const rand = n => (k++ * 7) % n;
  const s = createGame({}, seats, rand);
  assert.equal(s.v, 1); assert.equal(s.size, 100); assert.equal(s.round, 1); assert.equal(s.turn, 0);
  assert.equal(s.settings.rezeki, false); assert.equal(s.settings.retire, 'mati');
  assert.deepEqual(s.pending, { kind: 'turn', p: 0, cardUsed: false, then: null });
  assert.equal(s.over, false); assert.equal(s.result, null);
  assert.deepEqual(s.discard, []); assert.deepEqual(s.traps, {}); assert.deepEqual(s.owners, {});
  assert.equal(s.customBoard, undefined);
  for (const [i, p] of s.players.entries()) {
    assert.equal(p.name, seats[i].name); assert.equal(p.bot, seats[i].bot); assert.equal(p.id, seats[i].id);
    assert.equal(p.pos, 1); assert.equal(p.cards.length, 1); assert.equal(p.coins, 0); assert.equal(p.gen, 1);
    assert.deepEqual(p.stats, { snakes: 0, ladders: 0, attacksSent: 0, attacksTaken: 0, blocks: 0, rentPaid: 0, rentGot: 0, debtMax: 0, pinjol: 0,
    judi: 0, judiMain: 0, auditLolos: 0, auditGagal: 0 });
  }
  const all = [...s.deck, ...s.players.flatMap(p => p.cards)].sort();
  assert.deepEqual(all, buildDeck('normal').sort());
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  const rich = createGame({ rezeki: 'sedang', intensity: 'brutal' }, seats, rand);
  assert.ok(rich.players.every(p => p.coins === 40));
  assert.equal(rich.deck.length + 3, buildDeck('brutal').length);
});

test('empty deck reshuffles discard (R5); both empty gives nothing', () => {
  const a = apply(game({ deck: [], discard: ['TILANG'] }), ROLL(0), seqRand([5, 0]));
  assert.deepEqual(a.state.players[0].cards, ['TILANG']);
  assert.deepEqual(a.state.discard, []); assert.deepEqual(a.state.deck, []);
  const b = apply(game({ deck: [], discard: [] }), ROLL(0), seqRand([5]));
  assert.deepEqual(b.state.players[0].cards, []);
  assert.ok(!types(b.events).includes('card_gain'));
});

test('pinjol trap knocks back and is removed; own trap is harmless', () => {
  const a = apply(game({ players: [{ pos: 15 }, {}], traps: { 18: 1 } }), ROLL(0), seqRand([2]));
  assert.deepEqual(pick(a.events, 'trap'), { type: 'trap', p: 0, tile: 18, from: 18, to: 8 });
  assert.equal(a.state.players[0].pos, 8);
  assert.deepEqual(a.state.traps, {});
  const b = apply(game({ players: [{ pos: 15 }, {}], traps: { 18: 0 } }), ROLL(0), seqRand([2]));
  assert.equal(b.state.players[0].pos, 18);
  assert.deepEqual(b.state.traps, { 18: 0 });
});

test('resolveTile can resume from a later step', () => {
  // di petak 7 (Jurus) dengan pemain lain; mulai dari langkah senggol → tidak dapat kartu, hanya senggol
  const s = game({ players: [{ pos: 7 }, { pos: 7 }] });
  const ev = [];
  resolveTile(s, 0, seqRand([]), ev, 0, 'senggol');
  assert.deepEqual(types(ev), ['senggol']);
  assert.equal(s.players[1].pos, 5);
});

test('putar balik: mundur bila maju kena ular / mundur kena tangga; maju bila sama-sama biasa; menang atas Salah Jalan', async () => {
  const { BOARD_PREVIEW } = await import('./fixtures/board-preview.mjs');
  const board = { ...structuredClone(BOARD_PREVIEW), snakes: [{ from: 24, to: 4 }], ladders: [{ from: 16, to: 40 }] };
  // pos 20, dadu 4: maju → 24 (ular ke 4), mundur → 16 (tangga ke 40) → mundur
  const a = apply(game({ players: [{ pos: 20, smart: true }, {}], boardOverride: board }), ROLL(0), seqRand([3, 0, 0, 0]));
  assert.deepEqual(pick(a.events, 'move').path, [19, 18, 17, 16]);
  assert.equal(pick(a.events, 'ladder').to, 40);
  assert.equal(a.state.players[0].smart, false);
  // pos 30, dadu 4: maju 34 vs mundur 26 → maju, walau kena Salah Jalan
  const b = apply(game({ players: [{ pos: 30, smart: true, reverse: true }, {}], boardOverride: board }), ROLL(0), seqRand([3, 0, 0, 0]));
  assert.deepEqual(pick(b.events, 'move').path, [31, 32, 33, 34]);
  assert.equal(b.state.players[0].reverse, false);
  assert.ok(b.events.some(e => e.type === 'effect' && e.kind === 'smart_go' && e.back === false && e.wasReverse));
});
