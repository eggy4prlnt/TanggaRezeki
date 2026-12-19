// rules/casino.js — Kasino 🎰: rolet Amerika opsional (Ruling R48), dibuka lewat tombol JUDI di giliran sendiri sebelum
// melempar dadu, sekali per giliran (Ruling R50; tidak ada lagi petak Kasino). Hanya saat Rezeki menyala dan pengaturan
// Kasino nyala. Putaran memakai rand engine (server: crypto), jadi hasilnya sama untuk semua yang menonton.
// Semua fungsi memutasi `state` (salinan milik engine) dan menambah event ke `ev`.
import { RuleError } from '../state.js';
import { POCKETS, affordableStakes, isBet, settle } from '../roulette.js';
import { rezekiOn, gain, pay } from './rezeki.js';

export const casinoOn = state => rezekiOn(state) && state.settings.kasino !== false;

// Boleh menekan JUDI sekarang? Pending 'turn' milik p (= sebelum melempar dadu), belum berjudi giliran ini, dan koin
// cukup untuk taruhan minimal.
export function canGamble(state, p) {
  const pend = state.pending;
  return !!pend && pend.kind === 'turn' && pend.p === p && !pend.gambled && casinoOn(state)
    && affordableStakes(state.players[p]?.coins ?? 0).length > 0;
}

// Aksi GAMBLE: giliran dijeda di meja rolet. `then` = pending 'turn' yang dilanjutkan sesudahnya, sudah ditandai
// gambled (membuka meja memakai jatah sekali per giliran walau akhirnya tidak bertaruh).
export function openCasino(state, p, ev) {
  if (!canGamble(state, p)) throw new RuleError('bad_action');
  const stakes = affordableStakes(state.players[p].coins);
  state.pending = { kind: 'casino', p, round: state.round, stakes, then: { ...state.pending, gambled: true } };
  ev.push({ type: 'gamble', p });
}

// Aksi BET {stake, bet}: putar roda, bayar/terima, catat statistik.
export function placeBet(state, a, rand, ev) {
  const pend = state.pending, pl = state.players[pend.p];
  if (!pend.stakes.includes(a.stake) || pl.coins < a.stake || !isBet(a.bet)) throw new RuleError('bad_action');
  const n = rand(POCKETS);
  const { win, net, capped } = settle(a.bet, a.stake, n);   // R52: untung bersih maks 200
  ev.push({ type: 'roulette', p: pend.p, bet: a.bet, stake: a.stake, n, win, net, ...(capped ? { capped: true } : {}) });
  pl.stats.judi = (pl.stats.judi ?? 0) + net;
  pl.stats.judiMain = (pl.stats.judiMain ?? 0) + 1;
  if (win) gain(state, pend.p, net, 'kasino', ev); else pay(state, pend.p, a.stake, 'kasino', ev);
}
