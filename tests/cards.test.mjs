import { test } from 'node:test'; import assert from 'node:assert/strict';
import { JURUS, NASIB, buildDeck, effectValues } from '../src/core/cards.js';
import { BAL } from '../src/core/balance.js';
const count = (d, ...k) => d.filter(c => k.includes(c)).length;
// R49: + 2 Audit di Normal (jumlahnya sama dengan Begal, kartu Usil lain).
const PREVIEW = ['SANTET','SANTET','SANTET','TILANG','TILANG','TUKAR','BEGAL','BEGAL','AUDIT','AUDIT','PINJOL','PINJOL','ORDAL','ORDAL','ORDAL','RUQYAH','SALAH','SALAH','PUTAR','PUTAR'];
test('normal = tumpukan preview', () => assert.deepEqual([...buildDeck('normal')].sort(), [...PREVIEW].sort()));
test('santai lebih ringan, brutal lebih kejam', () => {
  const [s, n, b] = ['santai', 'normal', 'brutal'].map(buildDeck);
  const atk = d => count(d, 'SANTET', 'PINJOL', 'TILANG'), def = d => count(d, 'ORDAL', 'RUQYAH');
  assert.ok(atk(s) < atk(n) && def(s) > def(n));
  assert.ok(atk(b) > atk(n) && def(b) < def(n));
});
test('semua kartu dek dikenal', () => { for (const i of ['santai', 'normal', 'brutal']) for (const c of buildDeck(i)) assert.ok(JURUS[c], c); });
test('effectValues', () => {
  assert.deepEqual(effectValues('normal'), { santet: 6, pinjol: 10, audit: 5 });
  assert.deepEqual(effectValues('santai'), { santet: 4, pinjol: 6, audit: 3 });
  assert.deepEqual(effectValues('brutal'), { santet: 8, pinjol: 12, audit: 8 });
});
test('JURUS lengkap', () => {
  assert.deepEqual(Object.keys(JURUS).sort(), ['AUDIT','BEGAL','ORDAL','PINJOL','PUTAR','RUQYAH','SALAH','SANTET','TILANG','TUKAR']);
  for (const j of Object.values(JURUS)) for (const k of ['kind','name','icon','color','bg','tag','desc']) assert.ok(j[k], k);
});
test('NASIB: tiap row menutup 1..6 tanpa celah', () => {
  assert.ok(NASIB.length >= 14);
  for (const c of NASIB) {
    assert.ok(c.title && c.text);
    let next = 1;
    for (const [lo, hi, text] of c.rows) { assert.equal(lo, next, c.title); assert.ok(hi >= lo && text); next = hi + 1; }
    assert.equal(next, 7, c.title);
  }
});
test('NASIB punya hasil coins', () => assert.ok(NASIB.flatMap(c => c.rows).filter(r => r[3].coins).length >= 4));
test('BAL', () => {
  assert.deepEqual(BAL.startCoins, { sedikit: 20, sedang: 40, banyak: 70 });
  assert.equal(BAL.housePrice, 60); assert.equal(BAL.catchupChance, 0.5); assert.equal(BAL.score.retire, 100);
});

test('cardDesc: angka Santet/Pinjol mengikuti intensitas; kartu lain sama dengan desc', async () => {
  const { cardDesc, effectValues, JURUS } = await import('../src/core/cards.js');
  for (const lvl of ['santai', 'normal', 'brutal']) {
    const fx = effectValues(lvl);
    assert.match(cardDesc('SANTET', lvl), new RegExp(`mundur ${fx.santet} petak`));
    assert.match(cardDesc('PINJOL', lvl), new RegExp(`mundur ${fx.pinjol}\\.`));
    assert.equal(cardDesc('TILANG', lvl), JURUS.TILANG.desc);
  }
  assert.equal(cardDesc('SANTET'), JURUS.SANTET.desc);   // bawaan = Normal
});
