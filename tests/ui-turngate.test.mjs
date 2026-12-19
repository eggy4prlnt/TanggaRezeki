// ui-turngate.test.mjs — tombol dadu/kartu tidak aktif selama animasi atau setelah aksi terkirim (final review #4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TurnGate, ACT_RETRY_MS } from '../src/ui/turngate.js';

const turnOf = (p, extra = {}) => ({ over: false, pending: { kind: 'turn', p, cardUsed: false, ...extra } });

test('disabled while a batch is still animating, even if the display state says it is my turn', () => {
  const g = new TurnGate(() => 0);
  g.reset(turnOf(0), 1);
  assert.equal(g.canAct(0), true);
  g.batchStart();                       // STATE seq 2 masuk: animasi berjalan
  assert.equal(g.canAct(0), false);
  g.batchDone(turnOf(0), 2);
  assert.equal(g.canAct(0), true);
});

test('stray click during my own animation cannot become the next roll when the turn comes straight back', () => {
  let t = 0;
  const g = new TurnGate(() => t);
  g.reset(turnOf(0), 5);
  assert.equal(g.canAct(0), true);
  g.acted();                            // klik LEMPAR DADU
  assert.equal(g.canAct(0), false, 'no second click on the same state');
  g.batchStart();                       // hasil lemparan sedang dianimasikan
  t = 300;
  assert.equal(g.canAct(0), false, 'disabled during own animation');
  g.batchDone(turnOf(0), 6);            // lawan kena tilang: giliran langsung kembali ke saya
  assert.equal(g.canAct(0), true, 'new authoritative turn → enabled again');
});

test('queued batches: only enabled when the queue is fully idle', () => {
  const g = new TurnGate(() => 0);
  g.reset(turnOf(1), 1);
  g.batchStart(); g.batchStart();
  g.batchDone(turnOf(0), 2);
  assert.equal(g.canAct(0), false, 'second batch still pending');
  g.batchDone(turnOf(0), 3);
  assert.equal(g.canAct(0), true);
});

test('not my turn / decision pending / game over → disabled', () => {
  const g = new TurnGate(() => 0);
  g.reset(turnOf(1), 1); assert.equal(g.canAct(0), false);
  g.reset({ over: false, pending: { kind: 'defend', p: 0 } }, 1); assert.equal(g.canAct(0), false);
  g.reset({ over: true, pending: null }, 1); assert.equal(g.canAct(0), false);
  g.reset(null, null); assert.equal(g.canAct(0), false);
});

test('lost action (no new STATE) re-enables after a retry window', () => {
  let t = 0;
  const g = new TurnGate(() => t);
  g.reset(turnOf(0), 1);
  g.acted();
  t = ACT_RETRY_MS - 1; assert.equal(g.canAct(0), false);
  t = ACT_RETRY_MS; assert.equal(g.canAct(0), true);
});
