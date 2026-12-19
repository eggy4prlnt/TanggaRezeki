// ui-guide.test.mjs — isi Panduan Simbol & keterangan sorot (src/ui/guide.js) mengikuti room yang dimainkan.
// Semua angka harus berasal dari inti (settings/balance/cards/boards), jadi tes ini membandingkan dengan sumbernya.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASIC } from './helpers.mjs';
import { guideTabs, tileTip } from '../src/ui/guide.js';
import { PRESETS, normalize } from '../src/core/settings.js';
import { BAL } from '../src/core/balance.js';
import { JURUS, NASIB, NASIB_NO_REZEKI, effectValues } from '../src/core/cards.js';
import { getBoard } from '../src/core/boards.js';
import { createGame } from '../src/core/state.js';
import { makeRand } from '../sim/rng.mjs';

const keys = tabs => tabs.map(t => t.key);
const text = v => (v == null ? '' : typeof v === 'object' ? Object.values(v).map(text).join(' | ') : String(v));
const tab = (tabs, k) => tabs.find(t => t.key === k);
const room = (preset, extra = {}) => normalize({ ...(PRESETS[preset] ?? BASIC), ...extra }).settings;
const guide = (preset, extra) => { const s = room(preset, extra); return guideTabs(getBoard(s.size), s); };

test('Pengaturan dasar (tanpa mekanik panjang): hanya tab dasar (mekanik panjang mati)', () => {
  assert.deepEqual(keys(guide('dasar')), ['petak', 'ular', 'jurus', 'nasib', 'aturan']);
});

test('Normal: Rezeki + Pensiun aktif, Properti dan Skor tidak', () => {
  assert.deepEqual(keys(guide('normal')), ['petak', 'ular', 'jurus', 'nasib', 'rezeki', 'kasino', 'pensiun', 'aturan']);
});

test('Seumur Hidup: semua tab mekanik tampil', () => {
  assert.deepEqual(keys(guide('seumur')), ['petak', 'ular', 'jurus', 'nasib', 'rezeki', 'kasino', 'properti', 'pensiun', 'skor', 'aturan']);
});

test('Skor tampil bila ada batas waktu; Pensiun & Generasi tampil bila generasi > 1 walau syarat mati', () => {
  assert.ok(keys(guide('dasar', { timeLimitMin: 30 })).includes('skor'));
  const g = keys(guide('dasar', { generations: 2 }));
  assert.ok(g.includes('pensiun') && g.includes('skor'));
});

test('menu (tanpa room): semua tab tampil sebagai panduan umum', () => {
  const t = guideTabs(getBoard(100), null);
  assert.deepEqual(keys(t), ['petak', 'ular', 'jurus', 'nasib', 'rezeki', 'kasino', 'properti', 'pensiun', 'skor', 'aturan']);
  // nilai kartu ditulis untuk ketiga intensitas
  const j = text(tab(t, 'jurus'));
  for (const lvl of ['santai', 'normal', 'brutal']) assert.ok(j.includes(String(effectValues(lvl).santet)));
});

test('ukuran papan, fase, ular dan tangga mengikuti papan room', () => {
  for (const size of [100, 150, 200]) {
    const s = normalize({ size }).settings, b = getBoard(size), t = guideTabs(b, s);
    const petak = text(tab(t, 'petak')), ular = text(tab(t, 'ular'));
    assert.ok(petak.includes(`petak ${size}`), 'ukuran papan');
    for (const ph of b.phases) assert.ok(petak.includes(`${ph.name} (${ph.from}–${ph.to})`), ph.name);
    for (const l of b.ladders) assert.ok(ular.includes(`${l.title} · ${l.from} → ${l.to}`), l.title);
    for (const sn of b.snakes) assert.ok(ular.includes(`${sn.title} · ${sn.from} → ${sn.to}`), sn.title);
    assert.ok(petak.includes(b.jurus.join(', ')));
  }
});

test('kartu Jurus memakai nilai efek sesuai intensitas room', () => {
  for (const lvl of ['santai', 'normal', 'brutal']) {
    const fx = effectValues(lvl), j = tab(guide('dasar', { intensity: lvl }), 'jurus');
    const santet = j.sections.flatMap(s => s.rows).find(r => r.title.includes(JURUS.SANTET.name));
    const pinjol = j.sections.flatMap(s => s.rows).find(r => r.title.includes(JURUS.PINJOL.name));
    assert.match(santet.desc, new RegExp(`mundur ${fx.santet} petak`));
    assert.match(pinjol.desc, new RegExp(`mundur ${fx.pinjol}`));
    const other = lvl === 'brutal' ? effectValues('santai') : effectValues('brutal');
    assert.ok(!santet.desc.includes(`mundur ${other.santet} petak`));
    assert.ok(text(j).includes('Intensitas'), 'intensitas disebut');
  }
});

test('kartu Nasib: Rezeki mati → kartu yang hanya berisi koin tidak ditampilkan', () => {
  const off = text(tab(guide('dasar'), 'nasib')), on = text(tab(guide('normal'), 'nasib'));
  const coinOnly = NASIB.filter(c => !NASIB_NO_REZEKI.includes(c));
  assert.ok(coinOnly.length > 0);
  for (const c of coinOnly) { assert.ok(!off.includes(c.title)); assert.ok(on.includes(c.title)); }
});

test('tab Rezeki: modal awal sesuai pilihan room + angka BAL', () => {
  const r = text(tab(guide('normal', { rezeki: 'banyak' }), 'rezeki'));
  for (const n of [BAL.startCoins.banyak, BAL.salary, BAL.cardPrice, BAL.sogokBase, BAL.sogokPerTile, BAL.pinjolDebt,
    BAL.debtPay, BAL.debtEvery, BAL.shortfallTilesPer, BAL.shortfallMaxTiles]) assert.ok(r.includes(String(n)), String(n));
  assert.ok(!r.includes(`${BAL.startCoins.sedikit} koin`));
});

test('tab Properti: daftar properti papan dengan harga dan sewa', () => {
  const s = room('seumur'), b = getBoard(s.size), p = text(tab(guideTabs(b, s), 'properti'));
  assert.ok(b.properties.length > 0);
  for (const x of b.properties) assert.ok(p.includes(`${x.name} (petak ${x.tile})`) && p.includes(`harga ${x.price}, sewa ${x.rent}`), x.name);
});

test('tab Pensiun: isi mengikuti syarat dan generasi', () => {
  const ringan = text(tab(guide('normal'), 'pensiun'));
  assert.ok(ringan.includes('Ringan') && ringan.includes('Nikah'));
  assert.ok(!ringan.includes('Punya rumah'));
  const lengkap = text(tab(guide('seumur'), 'pensiun'));
  for (const n of [BAL.housePrice, BAL.savingsMin, BAL.inheritCoins * 100]) assert.ok(lengkap.includes(String(n)), String(n));
  assert.ok(lengkap.includes('2 generasi'));
});

test('tab Skor: bobot dari BAL.score', () => {
  const k = text(tab(guide('seumur'), 'skor'));
  for (const n of [BAL.score.retire, BAL.score.req]) assert.ok(k.includes(`+${n}`), String(n));
});

test('tooltip properti: pemilik, harga, sewa; KPR: harga rumah', () => {
  const s = room('seumur'), b = getBoard(s.size);
  const st = createGame(s, [{ id: 'a', name: 'Ani', bot: false, color: '#e6194b', avatar: '🙂' },
    { id: 'b', name: 'Budi', bot: true, color: '#3cb44b', avatar: '🙂' }], makeRand(1));
  const prop = b.properties[0];
  const free = tileTip(b, prop.tile, { settings: s, state: st });
  assert.ok(free.includes(prop.name) && free.includes(`Harga ${prop.price} koin`) && free.includes(`sewa ${prop.rent} koin`));
  st.owners[prop.tile] = 1;
  const owned = tileTip(b, prop.tile, { settings: s, state: st });
  assert.ok(owned.includes('Budi') && owned.includes(`${prop.rent} koin`) && owned.includes(`${prop.price}`));
  const kpr = b.kpr.find(n => !b.properties.some(p => p.tile === n));
  assert.ok(tileTip(b, kpr, { settings: s, state: st }).includes(`${BAL.housePrice} koin`));
  // Pengaturan dasar: tidak ada properti / KPR di tooltip
  const k = room('dasar'), kb = getBoard(100);
  for (const n of kb.kpr) assert.ok(!tileTip(kb, n, { settings: k }).includes('KPR'));
});

test('tooltip petak Jurus menyebut harga kartu hanya saat Rezeki nyala', () => {
  const b = getBoard(150), n = b.jurus[0];
  assert.ok(tileTip(b, n, { settings: room('normal') }).includes(`${BAL.cardPrice} koin`));
  assert.ok(!tileTip(b, n, { settings: normalize({ size: 150 }).settings }).includes('koin'));
});

test('R48/R49/R50: tab Kasino (12 jenis taruhan, tombol JUDI) hanya bila Rezeki + Kasino nyala; minigame Audit di tab Jurus; tidak ada petak Kasino', () => {
  const b = getBoard(150);
  const k = guideTabs(b, PRESETS.normal).find(t => t.key === 'kasino');
  assert.equal(k.sections[0].rows.length, 12);
  assert.match(k.sections[0].note, /JUDI/);
  assert.doesNotMatch(k.sections[0].note, /petak/i);
  assert.ok(!guideTabs(b, { ...PRESETS.normal, kasino: false }).some(t => t.key === 'kasino'));
  assert.ok(!guideTabs(getBoard(100), BASIC).some(t => t.key === 'kasino'), 'Rezeki mati');
  const jur = guideTabs(b, PRESETS.normal).find(t => t.key === 'jurus');
  assert.equal(jur.sections[1].rows.length, 6);
  assert.match(jur.sections[1].note, /mundur 5 petak/);
  for (let n = 1; n <= b.size; n++) assert.doesNotMatch(tileTip(b, n, { settings: PRESETS.normal }), /Kasino/);
  const petak = guideTabs(b, PRESETS.normal).find(t => t.key === 'petak');
  assert.ok(!JSON.stringify(petak).includes('Kasino'));
});
