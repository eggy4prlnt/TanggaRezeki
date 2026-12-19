// rules/casino.js — petak Kasino 🎰 (Ruling R48): rolet Amerika opsional saat mendarat dengan koin ≥ 25.
// Hanya saat Rezeki menyala dan pengaturan Kasino nyala. Putaran memakai rand engine (server: crypto), jadi hasilnya
// sama untuk semua yang menonton. Semua fungsi memutasi `state` (salinan milik engine) dan menambah event ke `ev`.
import { RuleError, boardOf } from '../state.js';
import { POCKETS, affordableStakes, isBet, settle } from '../roulette.js';
import { rezekiOn, gain, pay } from './rezeki.js';
import { pause } from './move.js';

export const casinoOn = state => rezekiOn(state) && state.settings.kasino !== false;
export const isKasinoTile = (state, tile) => (boardOf(state).kasino ?? []).includes(tile);

// Mendarat di petak Kasino: tawarkan rolet bila mampu taruhan minimal. Mengembalikan PAUSED atau undefined.
export function onKasinoTile(state, p, tile, ev, then) {
  if (!casinoOn(state) || !isKasinoTile(state, tile)) return undefined;
  const stakes = affordableStakes(state.players[p].coins);
  if (!stakes.length) return undefined;
  return pause(state, { kind: 'casino', p, tile, stakes }, then);
}

// Aksi BET {stake, bet}: putar roda, bayar/terima, catat statistik. Giliran menunggu pemainnya menutup hasil
// (Ruling R46, turnReveal.casino). Mengembalikan kelanjutan `then` untuk engine.resume.
export function placeBet(state, a, rand, ev) {
  const pend = state.pending, pl = state.players[pend.p];
  if (!pend.stakes.includes(a.stake) || pl.coins < a.stake || !isBet(a.bet)) throw new RuleError('bad_action');
  const n = rand(POCKETS);
  const { win, net, capped } = settle(a.bet, a.stake, n);   // R52: untung bersih maks 200
  ev.push({ type: 'roulette', p: pend.p, tile: pend.tile, bet: a.bet, stake: a.stake, n, win, net, ...(capped ? { capped: true } : {}) });
  pl.stats.judi = (pl.stats.judi ?? 0) + net;
  pl.stats.judiMain = (pl.stats.judiMain ?? 0) + 1;
  if (win) gain(state, pend.p, net, 'kasino', ev); else pay(state, pend.p, a.stake, 'kasino', ev);
  state.turnReveal = { ...state.turnReveal, casino: true };
  return pend.then;
}
