// ui-queue.test.mjs — antrean batch pemutar events (src/ui/queue.js): galat tidak menghentikan antrean,
// whenIdle saat tab tersembunyi, dan pembersihan timer pengaman.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASIC } from './helpers.mjs';
import { BatchQueue } from '../src/ui/queue.js';
import { describe, meTag } from '../src/ui/describe.js';
import { createGame } from '../src/core/state.js';
import { PRESETS } from '../src/core/settings.js';
import { getBoard } from '../src/core/boards.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock } from './net-helpers.mjs';

const quiet = () => {};
const tick = () => new Promise(r => setImmediate(r));

test('a throwing batch (e.g. onDone) does not block the next batch; idle waiters still fire', async () => {
  const q = new BatchQueue({ warn: quiet });
  const ran = [];
  q.push(async () => { ran.push(1); throw new Error('onDone boom'); });
  q.push(() => { ran.push(2); throw new Error('sync boom'); });
  const third = q.push(async () => { ran.push(3); });
  let idle = 0;
  q.whenIdle(() => idle++);
  assert.equal(idle, 0, 'not idle while batches are pending');
  await third;
  await tick();
  assert.deepEqual(ran, [1, 2, 3]);
  assert.equal(q.backlog, 0);
  assert.equal(q.busy, false);
  assert.equal(idle, 1, 'waiter released once the queue drained');
  q.whenIdle(() => idle++);
  assert.equal(idle, 2, 'idle queue → immediate');
});

test('batches run strictly in order, one at a time', async () => {
  const q = new BatchQueue({ warn: quiet });
  const log = [];
  let release;
  q.push(() => new Promise(r => { log.push('a-start'); release = () => { log.push('a-end'); r(); }; }));
  const b = q.push(async () => { log.push('b'); });
  await tick();
  assert.deepEqual(log, ['a-start']);
  assert.equal(q.backlog, 2);
  release();
  await b; await tick();
  assert.deepEqual(log, ['a-start', 'a-end', 'b']);
});

test('hidden tab: whenIdle is immediate even while busy, and hidden() releases queued waiters', async () => {
  let hidden = false;
  const q = new BatchQueue({ warn: quiet, isHidden: () => hidden });
  q.push(() => new Promise(() => {}));   // animasi yang tidak pernah selesai (rAF berhenti)
  await tick();
  const calls = [];
  q.whenIdle(() => calls.push('queued'));
  assert.deepEqual(calls, []);
  hidden = true;
  q.whenIdle(() => calls.push('immediate'));
  assert.deepEqual(calls, ['immediate']);
  q.hidden();
  assert.deepEqual(calls, ['immediate', 'queued']);
  assert.equal(q.waiters.length, 0);
});

test('safety cap: a waiter fires after capMs once, its timer is cleared and it leaves the list', async () => {
  const clock = fakeClock();
  const cleared = [];
  const q = new BatchQueue({ warn: quiet, capMs: 20000, setTimeout: clock.setTimeout,
    clearTimeout: id => { cleared.push(id); clock.clearTimeout(id); } });
  q.push(() => new Promise(() => {}));
  await tick();
  let n = 0;
  q.whenIdle(() => n++);
  q.whenIdle(() => n++);
  assert.equal(q.waiters.length, 2);
  clock.advance(19999);
  assert.equal(n, 0);
  clock.advance(1);
  assert.equal(n, 2);
  assert.equal(q.waiters.length, 0, 'no leak: fired waiters are spliced out');
  q.flush(true);
  assert.equal(n, 2, 'never called twice');
});

test('released waiter clears its cap timer (no stray timers left)', async () => {
  const clock = fakeClock();
  const live = new Set();
  const q = new BatchQueue({ warn: quiet, setTimeout: (f, ms) => { const id = clock.setTimeout(f, ms); live.add(id); return id; },
    clearTimeout: id => { live.delete(id); clock.clearTimeout(id); } });
  let done;
  q.push(() => new Promise(r => { done = r; }));
  await tick();
  let n = 0;
  q.whenIdle(() => n++);
  assert.equal(live.size, 1);
  done(); await tick(); await tick();
  assert.equal(n, 1);
  assert.equal(live.size, 0);
  clock.advance(30000);
  assert.equal(n, 1);
});

test('describe turn uses "Giliranmu." for me; meTag avoids "Kamu (kamu)"', () => {
  const st = createGame(BASIC, [{ id: 'a', name: 'Ani' }, { id: 'b', name: 'Budi' }], makeRand(1));
  const ctx = { state: st, me: 0, board: getBoard(100) };
  assert.equal(describe({ type: 'turn', p: 0 }, ctx).log, 'Giliranmu.');
  assert.equal(describe({ type: 'turn', p: 1 }, ctx).log, 'Giliran Budi.');
  assert.equal(meTag('Kamu'), '');
  assert.equal(meTag(' kamu '), '');
  assert.equal(meTag('Yuyun'), ' (kamu)');
});
