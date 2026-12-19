import { test } from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, normalize } from '../src/core/settings.js';
const pickKeys = p => ({ size: p.size, rezeki: p.rezeki, retire: p.retire, generations: p.generations, property: p.property, turnSec: p.turnSec });
test('bawaan', () => assert.deepEqual(DEFAULTS, { size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, intensity: 'normal', kasino: true, turnSec: 30, timeLimitMin: 0, seats: 10, password: '' }));
test('kasino: bawaan nyala, hanya false yang mematikan', () => {
  assert.equal(normalize({}).settings.kasino, true);
  assert.equal(normalize({ kasino: false }).settings.kasino, false);
  assert.equal(normalize({ kasino: 'x' }).settings.kasino, true);
  for (const p of Object.values(PRESETS)) assert.equal(p.kasino, true);
});
test('properti menyalakan rezeki', () => {
  const { settings, notes } = normalize({ ...DEFAULTS, property: true });
  assert.equal(settings.rezeki, 'sedang'); assert.equal(notes.length, 1);
});
test('lengkap menyalakan rezeki', () => assert.equal(normalize({ ...DEFAULTS, retire: 'lengkap' }).settings.rezeki, 'sedang'));
test('nilai liar dijepit', () => { const s = normalize({ ...DEFAULTS, seats: 99, turnSec: 7, size: 123 }).settings; assert.deepEqual([s.seats, s.turnSec, s.size], [10, 30, 100]); });
test('preset', () => {
  assert.deepEqual(Object.keys(PRESETS), ['normal', 'seumur'], 'R51: tanpa Kilat');
  assert.deepEqual(pickKeys(PRESETS.normal), { size: 150, rezeki: 'sedang', retire: 'ringan', generations: 1, property: false, turnSec: 30 });
  assert.deepEqual(pickKeys(PRESETS.seumur), { size: 200, rezeki: 'sedang', retire: 'lengkap', generations: 2, property: true, turnSec: 30 });
});
test('preset lolos normalize tanpa catatan', () => {
  for (const p of Object.values(PRESETS)) { const r = normalize(p); assert.deepEqual(r.settings, p); assert.equal(r.notes.length, 0); }
});
test('R51: pengaturan bekas preset Kilat tetap sah sebagai pengaturan sendiri (Rezeki boleh Mati)', () => {
  const old = { size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, turnSec: 15 };
  const { settings, notes } = normalize(old);
  assert.deepEqual(pickKeys(settings), old);
  assert.deepEqual(notes, []);
});
