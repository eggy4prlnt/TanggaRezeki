// view.test.mjs — penyaringan state dan event per penerima (info tersembunyi tidak bocor).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewFor, eventsFor } from '../src/core/view.js';
import { game } from './helpers.mjs';

const sample = () => game({
  players: [{ cards: ['SANTET', 'ORDAL'] }, { cards: ['BEGAL'] }, { cards: [] }],
  settings: { password: 'rahasia' },
  discard: ['TILANG', 'PINJOL'],
});

test('viewFor: opponent hands hidden, own hand intact, piles become counts', () => {
  const s = sample();
  const deckLen = s.deck.length;
  const v = viewFor(s, 0);
  assert.deepEqual(v.players[0].cards, ['SANTET', 'ORDAL']);
  assert.deepEqual(v.players[1].cards, { count: 1 });
  assert.deepEqual(v.players[2].cards, { count: 0 });
  assert.equal(v.deck, deckLen);
  assert.equal(v.discard, 2);
  assert.equal(v.settings.password, '', 'room password never leaves the host');
  // Tidak ada nama kartu lawan / isi tumpukan di mana pun dalam hasil.
  const json = JSON.stringify(v);
  assert.ok(!json.includes('BEGAL'));
  assert.ok(!json.includes('rahasia'));
});

test('viewFor: input state is not mutated; other fields preserved', () => {
  const s = sample();
  const before = structuredClone(s);
  const v = viewFor(s, 1);
  assert.deepEqual(s, before);
  assert.deepEqual(v.players[1].cards, ['BEGAL']);
  assert.deepEqual(v.players[0].cards, { count: 2 });
  assert.equal(v.players[0].pos, s.players[0].pos);
  assert.deepEqual(v.pending, s.pending);
});

test('viewFor: spectator (null seat) sees no hand', () => {
  const v = viewFor(sample(), null);
  assert.ok(v.players.every(p => typeof p.cards.count === 'number'));
});

test('eventsFor: card_gain hidden from everyone except the owner', () => {
  const ev = [{ type: 'card_gain', p: 1, card: 'SANTET', reason: 'nasib' }, { type: 'dice', p: 1, n: 4 }];
  assert.equal(eventsFor(ev, 1)[0].card, 'SANTET');
  assert.equal(eventsFor(ev, 0)[0].card, null);
  assert.equal(eventsFor(ev, 0)[0].reason, 'nasib');
  assert.deepEqual(eventsFor(ev, 0)[1], ev[1]);
  assert.equal(ev[0].card, 'SANTET', 'input not mutated');
});

test('eventsFor: begal stolen card visible only to thief and victim', () => {
  const ev = [{ type: 'effect', p: 2, kind: 'begal', by: 0, card: 'ORDAL' },
    { type: 'effect', p: 2, kind: 'reverse', by: 0, card: 'SALAH' }];
  assert.equal(eventsFor(ev, 0)[0].card, 'ORDAL');
  assert.equal(eventsFor(ev, 2)[0].card, 'ORDAL');
  assert.equal(eventsFor(ev, 1)[0].card, null);
  assert.equal(eventsFor(ev, 1)[1].card, 'SALAH', 'played cards are public');
});
