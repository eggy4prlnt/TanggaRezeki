// rules/retire.js — syarat pensiun, pergantian generasi, dan akhir game. Dipanggil saat bidak tepat di petak akhir.
import { BAL } from '../balance.js';
import { boardOf } from '../state.js';
import { phaseOf } from '../boards.js';
import { finalRanking, genProgress } from '../score.js';
import { checkMarried, NIKAH_PHASE } from './property.js';
import { gain } from './rezeki.js';

// mati: selalu ok. ringan: harus menikah. lengkap: menikah + koin >= tabungan minimum.
export function canRetire(state, p) {
  const pl = state.players[p], mode = state.settings.retire, missing = [];
  if (mode !== 'mati' && !pl.married) missing.push('nikah');
  if (mode === 'lengkap') {
    if (pl.coins < BAL.savingsMin) missing.push('tabungan');
  }
  return { ok: missing.length === 0, missing };
}

// Berapa pemain harus finis sebelum game selesai (Ruling R45): 3, atau semua kecuali satu bila pemainnya lebih sedikit.
export const finishGoal = state => Math.max(1, Math.min(3, state.players.length - 1));

// Akhiri game ('finish' = cukup pemain finis, 'time' = batas waktu). Peringkat (Ruling R45, menggantikan R20):
// yang finis menurut urutan finis, lalu sisanya menurut skor. `finisher` = juara 1 yang finis (null bila belum ada).
export function endGame(state, reason, ev) {
  const r = finalRanking(state);
  const finishers = [...(state.finishers ?? [])];
  state.over = true;
  state.pending = null;
  state.result = { reason, ranking: r, winner: r[0].p, finisher: finishers[0] ?? null, finishers };
  ev.push({ type: 'over', reason, ranking: r });
}

// Generasi berikutnya: kembali ke petak 1, koin diwariskan sebagian, nikah dan gaji diulang.
// Properti, kartu, dan utang turun-temurun.
function newGeneration(state, p, ev) {
  const pl = state.players[p];
  pl.gen++;
  pl.pos = 1; pl.reverse = false; pl.smart = false; pl.parity = null; pl.married = false;
  pl.coins = Math.floor(pl.coins * BAL.inheritCoins);
  pl.seenPhases = state.settings.rezeki ? [phaseOf(boardOf(state), 1).id] : [];
  ev.push({ type: 'newgen', p, gen: pl.gen, coins: pl.coins });
}

// Syarat terpenuhi → pensiun: generasi terakhir = finis (Ruling R45: dapat tempat 1, 2, 3…, keluar dari urutan giliran,
// bidak tetap di petak akhir; game selesai setelah finishGoal pemain finis), selain itu generasi baru dimulai.
// Tidak, belum menikah → (Ruling R7) bidak kembali ke petak pertama fase 'Nikah & Keluarga', langsung menikah, TANPA
// meresolusi petak itu; seenPhases fase itu dan sesudahnya dihapus supaya gaji cair lagi ("kerja lagi").
// Tidak, cuma kurang tabungan → mundur BAL.rejectBack petak (tanpa resolusi) dan kerja serabutan +BAL.rejectWage koin.
// Mengembalikan true bila pensiun.
export function retireOrReject(state, p, rand, ev) {
  const { ok, missing } = canRetire(state, p);
  const pl = state.players[p];
  if (ok) {
    const g = genProgress(state, p), score = g.tiles + g.retire + g.reqs;
    if (pl.gen >= state.settings.generations) {
      state.finishers = [...(state.finishers ?? []), p];
      const place = state.finishers.length;
      ev.push({ type: 'retire', p, gen: pl.gen, score, place });
      if (place >= finishGoal(state)) endGame(state, 'finish', ev);
    } else {
      ev.push({ type: 'retire', p, gen: pl.gen, score });
      pl.genScores.push(score);
      newGeneration(state, p, ev);
    }
    return true;
  }
  const from = pl.pos, phases = boardOf(state).phases;
  if (!missing.includes('nikah')) {
    const to = Math.max(1, from - BAL.rejectBack);
    ev.push({ type: 'retire_reject', p, from, to, missing, wage: BAL.rejectWage });
    pl.pos = to;
    ev.push({ type: 'move', p, path: [to] });
    gain(state, p, BAL.rejectWage, 'serabutan', ev);
    return false;
  }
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
