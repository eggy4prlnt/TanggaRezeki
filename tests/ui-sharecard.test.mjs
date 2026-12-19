// ui-sharecard.test.mjs — tata letak gambar papan peringkat (src/ui/sharecard.js shareLayout, murni).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASIC } from './helpers.mjs';
import { shareLayout, shareFileName, fitText, approxMeasure, presetOf, presetLabel, MAX_AWARDS, CARD_W, CARD_H,
  shareImage } from '../src/ui/sharecard.js';
import { PRESETS } from '../src/core/settings.js';
import { standings } from '../src/core/score.js';

const COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe'];
const mkPlayers = n => Array.from({ length: n }, (_, i) => ({ name: `Pemain ${i + 1}`, avatar: '🙂', color: COLORS[i] }));
const date = new Date(2026, 11, 19, 9, 5);

test('ranking order is kept, medals only for the top 3, first row highlighted', () => {
  const players = mkPlayers(5);
  const ranking = [{ p: 3, total: 900 }, { p: 0, total: 700 }, { p: 4, total: 650 }, { p: 1, total: 100 }, { p: 2, total: 50 }];
  const L = shareLayout({ ranking, awards: [], players, settings: PRESETS.normal, date, link: 'https://x.id/' });
  assert.deepEqual(L.rows.map(r => r.p), [3, 0, 4, 1, 2]);
  assert.deepEqual(L.rows.map(r => r.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(L.rows.map(r => r.medal), ['🥇', '🥈', '🥉', null, null]);
  assert.equal(L.rows[0].name, 'Pemain 4');
  assert.equal(L.rows[0].totalText, '900 poin');
  assert.equal(L.rows[0].color, COLORS[3]);
  assert.deepEqual(L.rows.map(r => r.highlight), [true, false, false, false, false]);
  for (let i = 1; i < L.rows.length; i++) assert.ok(L.rows[i].y > L.rows[i - 1].y, 'rows go down the card');
});

test('at most 4 awards, laid out 2×2 inside the card', () => {
  const players = mkPlayers(4);
  const awards = Array.from({ length: 6 }, (_, i) => ({ p: i % 4, title: `Gelar ${i}`, why: `alasan ${i}` }));
  const L = shareLayout({ ranking: players.map((_, p) => ({ p, total: 10 - p })), awards, players, settings: BASIC, date });
  assert.equal(L.awards.length, MAX_AWARDS);
  assert.deepEqual(L.awards.map(a => a.title), ['Gelar 0', 'Gelar 1', 'Gelar 2', 'Gelar 3']);
  assert.equal(L.awards[0].y, L.awards[1].y);
  assert.ok(L.awards[2].y > L.awards[0].y);
  assert.ok(L.awards[1].x > L.awards[0].x);
  for (const a of L.awards) {
    assert.ok(a.x >= L.card.x && a.x + a.w <= L.card.x + L.card.w);
    assert.ok(a.y + a.h < L.footer.y, 'awards end above the footer link');
  }
  assert.match(L.awards[0].line, /^Pemain 1 · alasan 0$/);
  const none = shareLayout({ ranking: [{ p: 0, total: 1 }], awards: [], players, date });
  assert.equal(none.awards.length, 0);
  assert.equal(none.awardsHeader, null);
});

test('long names are truncated with an ellipsis and fit their space', () => {
  const players = mkPlayers(3);
  players[1].name = 'Namanya Panjang Sekali Banget Pokoknya Tidak Muat Di Baris Ini Ya';
  const L = shareLayout({ ranking: [{ p: 1, total: 12345 }, { p: 0, total: 3 }, { p: 2, total: 1 }], players, date });
  const r = L.rows[0];
  assert.ok(r.name.endsWith('…'), r.name);
  assert.ok(r.name.length < players[1].name.length);
  const avail = r.totalX - approxMeasure(r.totalText, r.px) - 28 - r.nameX;
  assert.ok(approxMeasure(r.name, r.px) <= avail, 'truncated name fits');
  assert.equal(L.rows[1].name, 'Pemain 1', 'short names unchanged');
  assert.equal(fitText('abc', 1000, 20), 'abc');
  assert.equal(fitText('abcdefghij', approxMeasure('abc…', 20), 20), 'abc…');
});

test('10 players and 4 awards all fit on the 1080×1350 card without overlap', () => {
  const players = mkPlayers(10).map(p => ({ ...p, name: p.name + ' Wkwkwkwkwkwk' }));
  const ranking = players.map((_, p) => ({ p, total: 5000 - p * 37 }));
  const awards = [0, 1, 2, 3].map(p => ({ p, title: 'Korban Pinjol Sejati', why: 'kena pinjol 9x' }));
  const L = shareLayout({ ranking, awards, players, settings: PRESETS.seumur, date, link: 'https://contoh.github.io/tangga-rezeki/' });
  assert.equal(L.W, CARD_W); assert.equal(L.H, CARD_H);
  assert.equal(L.rows.length, 10);
  const last = L.rows.at(-1);
  assert.ok(L.rows[0].y > L.rankHeader.y);
  assert.ok(last.y + last.h < L.awardsHeader.y - 20, 'ranking ends above the awards');
  assert.ok(L.rows[0].h >= 40, 'rows stay readable');
  assert.ok(L.rows[0].px >= 22);
  for (const r of L.rows) {
    assert.ok(r.y >= L.card.y && r.y + r.h <= L.card.y + L.card.h);
    assert.ok(r.nameX + approxMeasure(r.name, r.px) <= r.totalX - approxMeasure(r.totalText, r.px));
  }
  assert.ok(L.footer.y < L.card.y + L.card.h, 'footer link inside the card');
  assert.equal(L.footer.text, 'https://contoh.github.io/tangga-rezeki/');
  assert.match(L.subtitle.text, /Seumur Hidup · Papan 200 · 19 Des 2026/);
});

test('file name, preset detection', () => {
  assert.equal(shareFileName(date), 'tangga-rezeki-20261219-0905.png');
  assert.equal(shareFileName(new Date(2027, 0, 2, 23, 59)), 'tangga-rezeki-20270102-2359.png');
  assert.equal(presetOf({ ...PRESETS.normal, seats: 4, password: 'x' }), 'normal');
  assert.equal(presetOf(BASIC), null, 'R51: tidak ada preset Kilat lagi');
  assert.equal(presetLabel(BASIC), '⚙️ Pengaturan sendiri');
  assert.equal(presetOf({ ...PRESETS.normal, turnSec: 60 }), null);
  assert.equal(presetLabel(PRESETS.seumur), '🏠 Seumur Hidup');
  assert.equal(presetLabel({ ...PRESETS.seumur, size: 100 }), '⚙️ Pengaturan sendiri');
});

test('shareImage uses Web Share with files when supported, else falls back (no download in Node: canShare path only)', async () => {
  const shared = [];
  const nav = { canShare: o => Array.isArray(o.files) && o.files.length === 1, share: async o => { shared.push(o); } };
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
  const r = await shareImage({ blob, name: 'a.png', link: 'https://x.id/', nav });
  assert.equal(r, 'shared');
  assert.equal(shared[0].files[0].name, 'a.png');
  assert.equal(shared[0].files[0].type, 'image/png');
  const cancel = await shareImage({ blob, name: 'a.png', link: 'L', nav: { canShare: () => true,
    share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } } });
  assert.equal(cancel, 'cancelled');
});

test('R45: end screen and share image agree — the first finisher is #1 on both, tag line fits the ending', async () => {
  const { apply } = await import('../src/core/engine.js');
  const { game, seqRand } = await import('./helpers.mjs');
  const { shareData, endHeadline } = await import('../src/ui/endscreen.js');
  globalThis.location ??= { origin: 'https://x.id', pathname: '/main.html', href: 'https://x.id/main.html' };
  const s = game({ settings: { generations: 1, rezeki: 'sedang', retire: 'ringan' },
    players: [{ pos: 98, married: true, name: 'Ani' }, { pos: 20, coins: 5000, name: 'Budi' }] });
  const { state } = apply(s, { type: 'ROLL', p: 0 }, seqRand([1, 99]));
  assert.ok(state.over);
  const d = shareData(state, date);
  const L = shareLayout({ ...d, players: mkPlayers(2) });
  assert.equal(L.rows[0].p, 0, 'share image #1 = retiree');
  assert.equal(L.rows[0].highlight, true);
  const h = endHeadline(state);
  assert.match(h.title, /Ani menang/);
  assert.equal(h.tag, 'Pensiun duluan dengan tenang.');
  // Banyak generasi: yang finis tetap di depan walau skor generasi lalu lawan lebih tinggi (R45 menggantikan R20).
  const m = game({ settings: { generations: 2, rezeki: 'sedang', retire: 'ringan' },
    players: [{ pos: 98, married: true, gen: 2, name: 'Ani' }, { pos: 20, gen: 2, genScores: [500], name: 'Budi' }] });
  const r2 = apply(m, { type: 'ROLL', p: 0 }, seqRand([1, 99])).state;
  assert.equal(shareData(r2, date).ranking[0].p, 0);
  assert.match(endHeadline(r2).title, /Ani menang/);
  // 4 pemain, 3 finis: kalimat menyebut juara 2 dan 3.
  const four = game({ settings: { generations: 1 }, players: [{ pos: 98, name: 'Ani' }, { pos: 100, name: 'Budi' },
    { pos: 100, name: 'Cici' }, { pos: 5, name: 'Dodi' }], finishers: [2, 1] });
  const r3 = apply(four, { type: 'ROLL', p: 0 }, seqRand([1, 99])).state;
  assert.ok(r3.over);
  assert.deepEqual(shareData(r3, date).ranking.map(x => x.p), [2, 1, 0, 3]);
  assert.match(endHeadline(r3).title, /Cici menang/);
  assert.match(endHeadline(r3).tag, /Juara 2 Budi, juara 3 Ani/);
  // Waktu habis tanpa yang finis.
  const t = apply(game(), { type: 'TIME_UP' }, seqRand([])).state;
  assert.equal(endHeadline(t).tag, 'Batas waktu habis, pemenang dari skor.');
  // Waktu habis setelah ada yang finis: dia tetap juara 1.
  const t2 = apply(game({ players: [{ pos: 30, coins: 9000 }, { pos: 100, name: 'Budi' }, { pos: 40 }], finishers: [1] }),
    { type: 'TIME_UP' }, seqRand([])).state;
  assert.equal(standings(t2).ranking[0].p, 1);
  assert.match(endHeadline(t2).tag, /Waktu habis/);
});
