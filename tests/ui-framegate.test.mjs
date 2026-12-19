// ui-framegate.test.mjs — grafis Rendah: render saat perlu, maks. 30 fps, detak pengaman saat diam (R30).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFrameGate } from '../src/ui/framegate.js';

const run = (g, from, to, step = 1000 / 60) => { let n = 0; for (let k = 0, t = from; t < to - 1e-6; t = from + ++k * step) if (g.tick(t)) n++; return n; };

test('default (Sedang/Tinggi): every rAF tick renders', () => {
  const g = makeFrameGate();
  assert.equal(run(g, 0, 1000), 60);
  assert.equal(g.onDemand, false);
});

test('Rendah while idle: only the safety heartbeat renders', () => {
  const g = makeFrameGate();
  g.config({ capFps: 30, idle: 1000 });
  assert.equal(g.tick(0), true);                 // frame pertama setelah ganti mode
  assert.equal(run(g, 16, 3000), 2);             // ±1 dtk sekali
  assert.equal(g.onDemand, true);
});

test('Rendah: invalidate renders the next allowed frame, capped at 30 fps', () => {
  const g = makeFrameGate();
  g.config({ capFps: 30, idle: 1000 });
  g.tick(0);
  g.invalidate(10);
  assert.equal(g.tick(16.7), false);             // masih dalam batas 30 fps
  assert.equal(g.tick(33.4), true);
  assert.equal(g.tick(50), false);               // sudah dirender, tidak kotor lagi
  // animasi yang terus memanggil invalidate tiap rAF → ±30 fps
  let n = 0;
  for (let t = 100; t < 1100; t += 1000 / 60){ g.invalidate(t); if (g.tick(t)) n++; }
  assert.ok(n >= 29 && n <= 31, `rendered ${n}`);
});

test('Rendah: holdMs keeps rendering (camera damping) then goes quiet', () => {
  const g = makeFrameGate();
  g.config({ capFps: 30, idle: 1000 });
  g.tick(0);
  g.invalidate(0, 500);
  const n = run(g, 16, 520);
  assert.ok(n >= 14 && n <= 16, `rendered ${n}`);
  assert.equal(run(g, 520, 990), 0);
});
