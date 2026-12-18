// engine.js — apply(state, action, rand) → { state, events }. Fungsi murni: input tidak dimutasi.
// Engine hanya memvalidasi aksi terhadap `pending`, mengatur giliran, dan memanggil aturan di rules/.
import { RuleError, turnPending } from './state.js';
import { PAUSED, rollAndMove, resolveTile, reachEnd } from './rules/move.js';

export { RuleError };

// Satu handler per jenis aksi. Task berikutnya menambah: PLAY_CARD/DEFEND (Task 4),
// DECIDE (Task 5/6 → resume(s, s.pending.then, ...)), TIMEOUT/TIME_UP (Task 7/9).
const HANDLERS = {
  ROLL(s, a, rand, ev) {
    expectPending(s, a, 'turn');
    afterResolve(s, a.p, rollAndMove(s, a.p, rand, ev), ev);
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
  afterResolve(s, then.p, resolveTile(s, then.p, rand, ev, then.depth, then.step), ev);
}

// Setelah efek petak selesai: tunggu keputusan, atau cek petak akhir, lalu giliran berikutnya.
function afterResolve(s, p, result, ev) {
  if (result === PAUSED) return;
  if (s.players[p].pos === s.size) {
    reachEnd(s, p, ev);
    if (s.over) return;
  }
  nextTurn(s, ev);
}

// Giliran pindah ke kursi berikutnya; pemain dengan skip > 0 dilewati (skip berkurang 1).
// Ronde bertambah setiap kali urutan kembali ke kursi 0.
export function nextTurn(s, ev) {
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
}
