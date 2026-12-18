// engine.js — apply(state, action, rand) → { state, events }. Fungsi murni: input tidak dimutasi.
// Engine hanya memvalidasi aksi terhadap `pending`, mengatur giliran, dan memanggil aturan di rules/.
import { RuleError, turnPending } from './state.js';
import { BAL } from './balance.js';
import { playCard, resolveDefense } from './rules/jurus.js';
import { PAUSED, gainCard, rollAndMove, resolveTile, reachEnd } from './rules/move.js';

export { RuleError };

// Satu handler per jenis aksi. Task berikutnya menambah: PLAY_CARD/DEFEND (Task 4),
// DECIDE (Task 5/6 → resume(s, s.pending.then, ...)), TIMEOUT/TIME_UP (Task 7/9).
const HANDLERS = {
  ROLL(s, a, rand, ev) {
    expectPending(s, a, 'turn');
    afterResolve(s, a.p, rollAndMove(s, a.p, rand, ev), rand, ev);
  },
  PLAY_CARD(s, a, rand, ev) {
    expectPending(s, a, 'turn');
    playCard(s, a, rand, ev); // pemain tetap boleh ROLL setelahnya
  },
  DEFEND(s, a, rand, ev) {
    expectPending(s, a, 'defend');
    resolveDefense(s, a, rand, ev);
  },
  // Dari host: waktu tangkis habis = tanpa tangkisan. (Pending lain ditangani Task 7.)
  TIMEOUT(s, a, rand, ev) {
    expectPending(s, a, 'defend');
    resolveDefense(s, { ...a, card: null }, rand, ev);
  },
};

export function apply(state, action, rand) {
  if (state.over) throw new RuleError('game_over');
  const handler = Object.hasOwn(HANDLERS, action?.type) ? HANDLERS[action.type] : null;
  if (!handler) throw new RuleError('bad_action');
  const s = structuredClone(state);
  const events = [];
  handler(s, action, rand, events);
  return { state: s, events };
}

function expectPending(s, a, kind) {
  const pend = s.pending;
  if (!pend || a.p !== pend.p) throw new RuleError('not_your_turn');
  if (pend.kind !== kind) throw new RuleError('bad_action');
  return pend;
}

// Melanjutkan resolveTile dari kelanjutan data `then = { step, p, depth }` setelah keputusan pemain.
export function resume(s, then, rand, ev) {
  s.pending = null;
  afterResolve(s, then.p, resolveTile(s, then.p, rand, ev, then.depth, then.step), rand, ev);
}

// Setelah efek petak selesai: tunggu keputusan, atau cek petak akhir, lalu giliran berikutnya.
function afterResolve(s, p, result, rand, ev) {
  if (result === PAUSED) return;
  if (s.players[p].pos === s.size) {
    reachEnd(s, p, ev);
    if (s.over) return;
  }
  nextTurn(s, ev, rand);
}

// Giliran pindah ke kursi berikutnya; pemain dengan skip > 0 dilewati (skip berkurang 1).
// Ronde bertambah setiap kali urutan kembali ke kursi 0.
export function nextTurn(s, ev, rand) {
  let i = s.turn;
  for (;;) {
    i = (i + 1) % s.players.length;
    if (i === 0) s.round++;
    const pl = s.players[i];
    if (pl.skip > 0) { pl.skip--; ev.push({ type: 'skip', p: i }); continue; }
    break;
  }
  s.turn = i;
  s.pending = turnPending(i);
  ev.push({ type: 'turn', p: i });
  catchUp(s, i, rand, ev);
}

// Kejar-kejaran: di awal giliran, pemain paling belakang (tanpa seri) dengan tangan kosong
// berpeluang BAL.catchupChance mendapat 1 kartu.
function catchUp(s, i, rand, ev) {
  const me = s.players[i];
  if (me.cards.length || s.players.some((q, j) => j !== i && q.pos <= me.pos)) return;
  if (rand(100) < BAL.catchupChance * 100) gainCard(s, i, 'jurus', rand, ev);
}
