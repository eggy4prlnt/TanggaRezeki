import { test } from 'node:test'; import assert from 'node:assert/strict';
import { getBoard, phaseOf, tileCoord } from '../src/core/boards.js';
for (const size of [100, 150, 200]) test(`board ${size} valid`, () => {
  const b = getBoard(size);
  assert.equal(b.cols * b.rows, size);
  // fase menutup 1..size tanpa celah
  let next = 1; for (const ph of b.phases){ assert.equal(ph.from, next); next = ph.to + 1; } assert.equal(next, size + 1);
  const ends = new Set();
  for (const l of b.ladders){ assert.ok(l.from < l.to && l.to < size && l.from > 1); for (const t of [l.from, l.to]){ assert.ok(!ends.has(t), `dobel ${t}`); ends.add(t); } }
  for (const s of b.snakes){ assert.ok(s.from > s.to && s.from < size && s.to >= 1); for (const t of [s.from, s.to]){ assert.ok(!ends.has(t), `dobel ${t}`); ends.add(t); } }
  const special = [...b.jurus, ...b.nasib, ...b.kpr, ...b.properties.map(p => p.tile)];
  assert.equal(new Set(special).size, special.length);
  for (const t of special){ assert.ok(!ends.has(t) && t > 1 && t < size); }
  assert.ok(b.ladders.length >= Math.round(size * 0.07) && b.snakes.length >= Math.round(size * 0.09));
  assert.ok(b.kpr.length >= 3 && b.properties.length >= Math.round(size * 0.08));
});
test('100 sama dengan preview', () => {
  const b = getBoard(100);
  assert.deepEqual(b.phases.map(p => p.name), ['Bayi & Balita','Sekolah','Kuliah','Kerja','Nikah & Keluarga','Pensiun']);
  assert.deepEqual(b.ladders.map(l => [l.from, l.to]), [[4,25],[13,32],[21,42],[36,57],[50,71],[63,82],[69,91]]);
});
test('fase tambahan', () => {
  assert.deepEqual(getBoard(150).phases.map(p => p.name), ['Bayi & Balita','Sekolah','Remaja','Kuliah','Merantau','Kerja','Nikah & Keluarga','Pensiun']);
  assert.deepEqual(getBoard(200).phases.map(p => p.name), ['Bayi & Balita','Sekolah','Remaja','Kuliah','Merantau','Kerja','Punya Usaha','Nikah & Keluarga','Punya Cucu','Pensiun']);
});
test('koordinat zig-zag', () => {
  const b = getBoard(150);
  assert.deepEqual(tileCoord(b, 1), { col: 0, row: 0 });
  assert.deepEqual(tileCoord(b, b.cols), { col: b.cols - 1, row: 0 });
  assert.deepEqual(tileCoord(b, b.cols + 1), { col: b.cols - 1, row: 1 });
  assert.equal(phaseOf(b, 150).name, 'Pensiun');
});

for (const size of [100, 150, 200]) test(`board ${size} has a KPR tile in Nikah & Keluarga`, () => {
  const b = getBoard(size), ph = b.phases.find(x => x.name === 'Nikah & Keluarga');
  assert.ok(b.kpr.some(t => t >= ph.from && t <= ph.to));
});
