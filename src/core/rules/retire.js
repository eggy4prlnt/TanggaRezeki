// rules/retire.js — syarat pensiun. Dipanggil saat bidak tepat di petak akhir. Task 7 memperluas retireOrReject
// (generasi, skor); di sini hanya cek syarat dan tolak.
import { BAL } from '../balance.js';
import { boardOf } from '../state.js';
import { reachEnd } from './move.js';
import { checkMarried, NIKAH_PHASE } from './property.js';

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

// Syarat terpenuhi → pensiun (reachEnd). Tidak → (Ruling R7) bidak kembali ke petak pertama fase 'Nikah & Keluarga',
// langsung menikah, TANPA meresolusi petak itu; seenPhases fase itu dan semua fase sesudahnya dihapus supaya gaji
// cair lagi ("kerja lagi"). Giliran lanjut seperti biasa. Mengembalikan true bila pensiun.
export function retireOrReject(state, p, rand, ev) {
  const { ok, missing } = canRetire(state, p);
  if (ok) { reachEnd(state, p, ev); return true; }
  const pl = state.players[p], from = pl.pos, phases = boardOf(state).phases;
  const at = phases.findIndex(ph => ph.name === NIKAH_PHASE);
  const to = phases[at].from;
  ev.push({ type: 'retire_reject', p, from, to, missing });
  pl.pos = to;
  ev.push({ type: 'move', p, path: [to] });
  checkMarried(state, p, ev);
  const redo = phases.slice(at).map(ph => ph.id);
  pl.seenPhases = pl.seenPhases.filter(id => !redo.includes(id));
  return false;
}
