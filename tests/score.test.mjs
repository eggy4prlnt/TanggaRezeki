import { test } from 'node:test'; import assert from 'node:assert/strict';
import { scoreOf, ranking, awards } from '../src/core/score.js';
import { BAL } from '../src/core/balance.js';
import { game } from './helpers.mjs';

test('scoreOf uses BAL.score weights', () => {
  const s = game({ settings: { rezeki: 'sedang', property: true, retire: 'ringan' }, players: [{ pos: 40, coins: 12, married: true }, {}] });
  const [t1, t2] = s.customBoard.properties.map(p => p.tile);
  s.owners[t1] = 0; s.owners[t2] = 1;
  const price = s.customBoard.properties.find(p => p.tile === t1).price;
  const w = BAL.score;
  const r = scoreOf(s, 0);
  assert.deepEqual(r.parts, { tiles: 40 * w.tile, retire: 0, coins: 12 * w.coin, props: price * w.propValue, reqs: 1 * w.req });
  assert.equal(r.total, Object.values(r.parts).reduce((a, b) => a + b, 0));
});

test('scoreOf: retire bonus at the final tile; genScores of earlier generations add up', () => {
  const s = game({ players: [{ pos: 100, genScores: [50, 70] }, {}] });
  const r = scoreOf(s, 0);
  assert.equal(r.parts.retire, BAL.score.retire);
  assert.equal(r.total, 120 + 100 * BAL.score.tile + BAL.score.retire);
});

test('ranking: descending, ties broken by pos then seat', () => {
  const s = game({ players: [{ pos: 10 }, { pos: 10 }, { pos: 30 }] });
  assert.deepEqual(ranking(s).map(x => x.p), [2, 0, 1]);
  const t = game({ settings: { rezeki: 'sedang' }, players: [{ pos: 10, coins: 20 }, { pos: 30, coins: 0 }, { pos: 20, coins: 10 }] });
  // total 30, 30, 30 → pos desc
  assert.deepEqual(ranking(t).map(x => x.p), [1, 2, 0]);
  assert.deepEqual(Object.keys(ranking(t)[0]).sort(), ['p', 'total']);
});

const withStats = (settings, stats) => game({ settings, players: stats.map(st => ({ stats: { snakes: 0, ladders: 0, attacksSent: 0, attacksTaken: 0, blocks: 0, rentPaid: 0, rentGot: 0, debtMax: 0, pinjol: 0, ...st } })) });

test('awards: winners by stats, zero values hidden', () => {
  const s = withStats({ rezeki: 'sedang', property: true }, [
    { pinjol: 1, blocks: 3, debtMax: 30 }, { pinjol: 2, attacksSent: 4, attacksTaken: 1, rentGot: 20, debtMax: 60 }, { attacksTaken: 5 }]);
  const a = Object.fromEntries(awards(s).map(x => [x.title, x.p]));
  assert.deepEqual(a, { 'Korban Pinjol Sejati': 1, 'Raja Orang Dalam': 0, 'Dukun Kampung': 1, 'Samsak Tetangga': 2, 'Juragan Kos': 1, 'Raja Utang': 1 });
  assert.ok(awards(s).every(x => typeof x.why === 'string' && x.why));
});

test('awards: nothing for zero; Juragan Kos needs property, Raja Utang needs rezeki', () => {
  assert.deepEqual(awards(withStats({}, [{}, {}])), []);
  const s = withStats({}, [{ rentGot: 9, debtMax: 50 }, {}]);
  assert.deepEqual(awards(s), []);
  const r = withStats({ rezeki: 'sedang' }, [{ rentGot: 9, debtMax: 50 }, {}]);
  assert.deepEqual(awards(r).map(x => x.title), ['Raja Utang']);
});

test('awards R48: Raja Judi = untung judi terbesar, Bandar Ketawa = rugi judi terbesar (Rezeki saja)', () => {
  const s = withStats({ rezeki: 'sedang' }, [{ judi: 70 }, { judi: -125 }, { judi: -25 }]);
  const a = awards(s);
  assert.deepEqual(a.find(x => x.title === 'Raja Judi'), { p: 0, title: 'Raja Judi', why: 'untung judi 70 koin' });
  assert.deepEqual(a.find(x => x.title === 'Bandar Ketawa'), { p: 1, title: 'Bandar Ketawa', why: 'rugi judi 125 koin' });
  assert.deepEqual(awards(withStats({ rezeki: 'sedang' }, [{ judi: -5 }, {}])).map(x => x.title), ['Bandar Ketawa']);
  assert.deepEqual(awards(withStats({}, [{ judi: 50 }, {}])), []);
});
