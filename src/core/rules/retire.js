// rules/retire.js — syarat pensiun. Dipanggil saat bidak tepat di petak akhir. Task 7 memperluas retireOrReject
// (generasi, skor); di sini hanya cek syarat dan tolak.
import { BAL } from '../balance.js';
import { boardOf } from '../state.js';
import { reachEnd } from './move.js';
import { checkMarried } from './property.js';

// mati: selalu ok. ringan: harus menikah. lengkap: menikah + rumah + koin >= tabungan minimum.
export function canRetire(state, p) {
  const pl = state.players[p], mode = state.settings.retire, missing = [];
  if (mode !== 'mati' && !pl.married) missing.push('nikah');
  if (mode === 'lengkap') {
    if (!pl.house) missing.push('rumah');
    if (pl.coins < BAL.savingsMin) missing.push('tabungan');
  }
  return { ok: missing.length === 0, missing };
}

// Awal fase tepat sebelum Pensiun (fase terakhir).
export function preRetireTile(state) {
  const ph = boardOf(state).phases;
  return ph[Math.max(0, ph.length - 2)].from;
}

// Syarat terpenuhi → pensiun (reachEnd). Tidak → bidak kembali ke awal fase sebelum Pensiun, TANPA meresolusi
// petak itu (seperti mundur karena kekurangan koin); giliran lanjut seperti biasa. Mengembalikan true bila pensiun.
export function retireOrReject(state, p, rand, ev) {
  const { ok, missing } = canRetire(state, p);
  if (ok) { reachEnd(state, p, ev); return true; }
  const pl = state.players[p], from = pl.pos, to = preRetireTile(state);
  ev.push({ type: 'retire_reject', p, from, to, missing });
  pl.pos = to;
  ev.push({ type: 'move', p, path: [to] });
  checkMarried(state, p, ev); // masuk fase Nikah lewat penolakan tetap dihitung menikah (tanpa resolusi petak)
  return false;
}
