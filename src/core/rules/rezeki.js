// rules/rezeki.js — ekonomi koin. Semua fungsi memutasi `state` (salinan milik engine) dan menambah event ke `ev`.
// Saat Rezeki mati (settings.rezeki === false) semuanya tidak melakukan apa-apa.
import { BAL } from '../balance.js';
import { phaseOf } from '../boards.js';
import { boardOf } from '../state.js';
import { stepBack } from './move.js';

export const rezekiOn = state => !!state.settings.rezeki;

// Ular dengan judul ini menambah utang pinjol (data-driven: judul dari papan, bukan nomor petak).
export const PINJOL_TITLE = 'Kena Pinjol';
export const isPinjolSnake = sn => sn.debt === true || sn.title === PINJOL_TITLE;

export function gain(state, p, amount, reason, ev) {
  if (!rezekiOn(state) || !(amount > 0)) return;
  state.players[p].coins += amount;
  ev.push({ type: 'coins', p, delta: amount, reason });
}

// Bayar `amount`. Koin tidak pernah negatif; kekurangan → mundur min(maks, ceil(kurang / per)) petak,
// tanpa memicu petak baru (stepBack saja).
export function pay(state, p, amount, reason, ev) {
  if (!rezekiOn(state) || !(amount > 0)) return;
  const pl = state.players[p];
  const paid = Math.min(pl.coins, amount), short = amount - paid;
  if (paid > 0) {
    pl.coins -= paid;
    ev.push({ type: 'coins', p, delta: -paid, reason });
  }
  if (short > 0) stepBack(state, p, Math.min(BAL.shortfallMaxTiles, Math.ceil(short / BAL.shortfallTilesPer)), ev);
}

// Gaji sekali per fase per generasi (seenPhases direset saat generasi baru).
export function paySalary(state, p, ev) {
  if (!rezekiOn(state)) return;
  const pl = state.players[p], id = phaseOf(boardOf(state), pl.pos).id;
  if (pl.seenPhases.includes(id)) return;
  pl.seenPhases.push(id);
  gain(state, p, BAL.salary, 'gaji', ev);
}

// Dana Pensiun: di awal giliran sendiri, bidak di fase terakhir (Pensiun) dapat BAL.pension koin.
export function payPension(state, p, ev) {
  if (!rezekiOn(state)) return;
  const pl = state.players[p], phases = boardOf(state).phases;
  if (pl.pos >= phases[phases.length - 1].from && pl.pos < state.size) gain(state, p, BAL.pension, 'pensiun', ev);
}

export function addDebt(state, p, amount) {
  if (!rezekiOn(state)) return;
  const pl = state.players[p];
  pl.debt += amount;
  pl.stats.debtMax = Math.max(pl.stats.debtMax, pl.debt);
}

// Dipanggil di awal giliran sendiri: tiap BAL.debtEvery giliran bayar cicilan lewat pay().
export function tickDebt(state, p, ev) {
  if (!rezekiOn(state)) return;
  const pl = state.players[p];
  if (pl.debt <= 0) return;
  if (++pl.debtTick < BAL.debtEvery) return;
  pl.debtTick = 0;
  const amount = Math.min(BAL.debtPay, pl.debt);
  pl.debt -= amount;
  pay(state, p, amount, 'cicilan', ev);
}

export const sogokCost = (from, to) => BAL.sogokBase + BAL.sogokPerTile * (from - to);
