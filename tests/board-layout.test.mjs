// Ruling R15: ular & tangga tidak saling silang, geser kolom ≤ 3, dan ada jarak antarsegmen (pakai titik tengah petak).
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { getBoard, tileCoord } from '../src/core/boards.js';

const MAX_SHIFT = 3, MIN_GAP = 0.8;
const sub = (p, q) => [p[0] - q[0], p[1] - q[1]], dot = (p, q) => p[0] * q[0] + p[1] * q[1], cross = (p, q) => p[0] * q[1] - p[1] * q[0];
// true bila dua segmen berpotongan atau bersentuhan
export function segmentsCross(a, b, c, d){
  const o = (p, q, r) => Math.sign(cross(sub(q, p), sub(r, p)));
  const on = (p, q, r) => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && on(a, b, c)) || (o2 === 0 && on(a, b, d)) || (o3 === 0 && on(c, d, a)) || (o4 === 0 && on(c, d, b));
}
function pointSeg(p, a, b){
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)));
  return Math.hypot(a[0] + ab[0] * t - p[0], a[1] + ab[1] * t - p[1]);
}
const segDist = (a, b, c, d) => segmentsCross(a, b, c, d) ? 0 : Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));

test('alat cek: silang terdeteksi, sejajar tidak', () => {
  assert.equal(segmentsCross([0, 0], [2, 2], [0, 2], [2, 0]), true);
  assert.equal(segmentsCross([0, 0], [0, 2], [1, 0], [1, 2]), false);
  assert.equal(segDist([0, 0], [0, 2], [1, 0], [1, 2]), 1);
});

for (const size of [100, 150, 200]) {
  const b = getBoard(size);
  const P = n => { const c = tileCoord(b, n); return [c.col, c.row]; };
  const items = [...b.ladders.map(x => ({ ...x, kind: 'tangga' })), ...b.snakes.map(x => ({ ...x, kind: 'ular' }))];

  test(`${size}: geser kolom ular/tangga ≤ ${MAX_SHIFT} dan beda baris`, () => {
    for (const it of items) {
      const a = P(it.from), c = P(it.to);
      assert.ok(Math.abs(a[0] - c[0]) <= MAX_SHIFT, `${it.kind} ${it.from}→${it.to} geser ${Math.abs(a[0] - c[0])} kolom`);
      assert.notEqual(a[1], c[1], `${it.kind} ${it.from}→${it.to} mendatar`);
    }
  });

  test(`${size}: tidak ada ular/tangga yang bersilangan, jarak ≥ ${MIN_GAP} petak`, () => {
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const x = items[i], y = items[j];
      const d = segDist(P(x.from), P(x.to), P(y.from), P(y.to));
      assert.ok(d >= MIN_GAP, `${x.kind} ${x.from}→${x.to} dan ${y.kind} ${y.from}→${y.to}: jarak ${d.toFixed(2)}`);
    }
  });
}
