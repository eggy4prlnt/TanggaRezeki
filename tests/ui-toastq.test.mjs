// ui-toastq.test.mjs — aturan antrean banner (Ruling R27).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toastMs, pushToast, TOAST } from '../src/ui/toastq.js';

test('display time follows text length, clamped 3–6 s, not tied to animation speed', () => {
  assert.equal(toastMs({ title: 'A', msg: '' }), 3000);
  const t = { title: '🎴 KARTU BARU!', msg: 'Budi dapat kartu Santet dari petak Jurus.' };
  const len = [...t.title + t.msg].length;
  assert.equal(toastMs(t), Math.min(6000, Math.max(3000, 2800 + 35 * len)));
  assert.equal(toastMs({ title: 'x'.repeat(200), msg: '' }), 6000);
});

test('queued banners still show at least 2.2 s', () => {
  assert.ok(toastMs({ title: 'A', msg: '' }, true) >= 2200);
  assert.ok(toastMs({ title: 'x'.repeat(200), msg: '' }, true) >= 2200);
  assert.ok(toastMs({ title: 'x'.repeat(200), msg: '' }, true) <= 6000);
});

test('queue cap 4: oldest banner not about the local player is dropped first', () => {
  const q = [];
  pushToast(q, { title: 'kamu dapat kartu', mine: true });
  pushToast(q, { title: 'B naik tangga', mine: false });
  pushToast(q, { title: 'kamu diserang', mine: true });
  pushToast(q, { title: 'C ular', mine: false });
  assert.equal(q.length, TOAST.cap);
  pushToast(q, { title: 'D dadu', mine: false });
  assert.deepEqual(q.map(x => x.title), ['kamu dapat kartu', 'kamu diserang', 'C ular', 'D dadu']);
  pushToast(q, { title: 'giliranmu', mine: true });
  assert.deepEqual(q.map(x => x.title), ['kamu dapat kartu', 'kamu diserang', 'D dadu', 'giliranmu']);
  pushToast(q, { title: 'kamu x', mine: true });
  pushToast(q, { title: 'kamu y', mine: true });
  assert.deepEqual(q.map(x => x.title), ['kamu diserang', 'giliranmu', 'kamu x', 'kamu y']);
  // Semua milik pemain lokal → yang terlama dibuang.
  const all = [];
  for (const k of [1, 2, 3, 4, 5]) pushToast(all, { title: 'm' + k, mine: true });
  assert.deepEqual(all.map(x => x.title), ['m2', 'm3', 'm4', 'm5']);
});

test('urgent banner (reply to a click) goes to the front and is never dropped', () => {
  const q = [];
  for (const k of [1, 2, 3, 4]) pushToast(q, { title: 'x' + k, mine: false });
  pushToast(q, { title: 'Gambar tersimpan', urgent: true, mine: true });
  assert.equal(q[0].title, 'Gambar tersimpan');
  assert.equal(q.length, 4);
  for (const k of [5, 6, 7, 8]) pushToast(q, { title: 'y' + k, mine: false });
  assert.equal(q[0].title, 'Gambar tersimpan');
});
