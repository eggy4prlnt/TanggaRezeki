// rules/jurus.js — memainkan kartu Jurus, dialog tangkis, dan efek serangan.
// Semua fungsi memutasi `state` (salinan milik engine) dan menambah event ke `ev`.
import { JURUS, effectValues } from '../cards.js';
import { MAX_HAND, RuleError, boardOf } from '../state.js';
import { stepBack, followLink } from './move.js';
import { startAudit } from './audit.js';

// Sasaran sah untuk kartu `card` yang dimainkan pemain `p` → daftar indeks kursi.
export function validTargets(state, p, card) {
  const me = state.players[p], kind = JURUS[card]?.kind;
  if (kind === 'self') return (card === 'DADU' ? me.parity : me.smart) ? [] : [p];
  if (kind !== 'attack') return [];
  const out = [];
  state.players.forEach((q, i) => {
    if (i === p || q.pos >= state.size) return;
    if (card === 'BEGAL' && !q.cards.length) return;
    if (card === 'TUKAR' && q.pos === me.pos) return;
    if (card === 'SALAH' && (q.reverse || q.pos <= 1)) return;
    if (card === 'AUDIT' && q.pos <= 1) return;     // mundur dari petak 1 tidak mungkin
    out.push(i);
  });
  return out;
}

export const PARITIES = ['genap', 'ganjil'];

const removeCard = (hand, card) => hand.splice(hand.indexOf(card), 1);

// Aksi PLAY_CARD. Pemanggil (engine) sudah memastikan pending 'turn' milik `action.p`.
export function playCard(state, action, rand, ev) {
  const { p, card } = action, pend = state.pending, me = state.players[p];
  if (pend.cardUsed) throw new RuleError('bad_action', 'Maksimal 1 kartu Jurus per giliran');
  const kind = JURUS[card]?.kind;
  if (!me.cards.includes(card) || (kind !== 'attack' && kind !== 'self')) throw new RuleError('bad_card');
  const target = kind === 'self' ? p : action.target;
  if (!Number.isInteger(target) || !validTargets(state, p, card).includes(target)) throw new RuleError('bad_target');
  if (card === 'DADU' && !PARITIES.includes(action.choice)) throw new RuleError('bad_action', 'Pilih genap atau ganjil');

  removeCard(me.cards, card);
  state.discard.push(card);
  pend.cardUsed = true;
  ev.push({ type: 'card_play', p, card, target });

  if (card === 'DADU') { // Dadu Pilihan: lemparan berikutnya genap/ganjil (lihat move.rollAndMove)
    me.parity = action.choice;
    ev.push({ type: 'effect', p, kind: 'parity', by: p, card, choice: action.choice });
    return;
  }
  if (kind === 'self') { // Putar Balik: lemparan berikutnya pilih arah terbaik (lihat move.rollAndMove)
    me.smart = true;
    ev.push({ type: 'effect', p, kind: 'smart', by: p, card });
    return;
  }
  me.stats.attacksSent++;
  const tgt = state.players[target];
  if (tgt.cards.some(c => JURUS[c].kind === 'defense')) {
    // Tunggu tangkisan; semua yang dibutuhkan untuk melanjutkan ada di data pending.
    state.pending = { kind: 'defend', p: target, attacker: p, card, target, ret: pend, then: null };
    return;
  }
  applyAttack(state, p, target, card, rand, ev);
}

// Aksi DEFEND (atau TIMEOUT dari host → card null). action.card: 'ORDAL' | 'RUQYAH' | null.
export function resolveDefense(state, action, rand, ev) {
  const pend = state.pending, { attacker, target, card, ret } = pend;
  const def = action.card ?? null, tgt = state.players[target];
  if (def !== null) {
    if (!tgt.cards.includes(def) || JURUS[def]?.kind !== 'defense') throw new RuleError('bad_card');
    removeCard(tgt.cards, def);
    state.discard.push(def);
    tgt.stats.blocks++;
  }
  state.pending = ret; // giliran penyerang berlanjut (cardUsed sudah true)
  if (def === 'ORDAL') { ev.push({ type: 'defend', p: target, card: def, result: 'cancel' }); return; }
  if (def === 'RUQYAH') {
    ev.push({ type: 'defend', p: target, card: def, result: 'reflect' });
    applyAttack(state, target, attacker, card, rand, ev); // target jadi pengirim, penyerang jadi korban
    return;
  }
  applyAttack(state, attacker, target, card, rand, ev);
}

// `src` mengenai `tgt` dengan `card`. Event effect: p = korban, by = pengirim efek.
function applyAttack(state, src, tgt, card, rand, ev) {
  const S = state.players[src], T = state.players[tgt], fx = effectValues(state.settings.intensity);
  T.stats.attacksTaken++;
  if (card === 'SANTET') {
    const from = T.pos;
    stepBack(state, tgt, fx.santet, ev);
    ev.push({ type: 'effect', p: tgt, kind: 'santet', by: src, from, to: T.pos });
    followLink(state, tgt, ev, rand);
  } else if (card === 'TILANG') {
    T.skip++;
    ev.push({ type: 'effect', p: tgt, kind: 'tilang', by: src });
  } else if (card === 'TUKAR') {
    const from = T.pos, to = S.pos;
    T.pos = to; S.pos = from;
    ev.push({ type: 'effect', p: tgt, kind: 'swap', by: src, from, to });
  } else if (card === 'BEGAL') {
    if (!T.cards.length) return; // gagal diam-diam; kartu tetap terpakai
    const got = T.cards.splice(rand(T.cards.length), 1)[0];
    if (S.cards.length < MAX_HAND) S.cards.push(got); else state.discard.push(got);
    ev.push({ type: 'effect', p: tgt, kind: 'begal', by: src, card: got });
  } else if (card === 'SALAH') {
    T.reverse = true;
    ev.push({ type: 'effect', p: tgt, kind: 'reverse', by: src, card });
  } else if (card === 'AUDIT') {
    startAudit(state, src, tgt, rand, ev);     // pending 'audit' milik korban (Ruling R49)
  } else if (card === 'PINJOL') {
    const board = boardOf(state), cand = [];
    for (let t = T.pos + 1; t <= T.pos + 6 && t < state.size; t++) {
      if (state.traps[t] == null && !board.ladders.some(l => l.from === t) && !board.snakes.some(s => s.from === t)) cand.push(t);
    }
    if (!cand.length) return;
    const tile = cand[rand(cand.length)];
    state.traps[tile] = src;
    ev.push({ type: 'effect', p: tgt, kind: 'trap_set', by: src, tile });
  }
}
