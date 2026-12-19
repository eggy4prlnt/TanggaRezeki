// rules/retire.js — syarat pensiun, pergantian generasi, dan akhir game. Dipanggil saat bidak tepat di petak akhir.
import { BAL } from '../balance.js';
import { boardOf } from '../state.js';
import { phaseOf } from '../boards.js';
import { finalRanking, genProgress } from '../score.js';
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

// Akhiri game. `finisher` = yang pensiun dan mengakhiri game (null bila waktu habis). Pemenang = peringkat 1 dari
// finalRanking: game 1 generasi → finisher di depan (Ruling R20); selain itu menurut skor.
export function endGame(state, reason, ev, finisher = null) {
  const r = finalRanking(state, finisher);
  state.over = true;
  state.pending = null;
  state.result = { reason, ranking: r, winner: r[0].p, finisher };
  ev.push({ type: 'over', reason, ranking: r });
}

// Generasi berikutnya: kembali ke petak 1, koin diwariskan sebagian, nikah dan gaji diulang.
// Rumah, properti, kartu, dan utang turun-temurun.
function newGeneration(state, p, ev) {
  const pl = state.players[p];
  pl.gen++;
  pl.pos = 1; pl.reverse = false; pl.married = false;
  pl.coins = Math.floor(pl.coins * BAL.inheritCoins);
  pl.seenPhases = state.settings.rezeki ? [phaseOf(boardOf(state), 1).id] : [];
  ev.push({ type: 'newgen', p, gen: pl.gen, coins: pl.coins });
}

// Syarat terpenuhi → pensiun: generasi terakhir mengakhiri game, selain itu generasi baru dimulai.
// Tidak → (Ruling R7) bidak kembali ke petak pertama fase 'Nikah & Keluarga', langsung menikah, TANPA meresolusi
// petak itu; seenPhases fase itu dan sesudahnya dihapus supaya gaji cair lagi ("kerja lagi").
// Mengembalikan true bila pensiun.
export function retireOrReject(state, p, rand, ev) {
  const { ok, missing } = canRetire(state, p);
  const pl = state.players[p];
  if (ok) {
    const g = genProgress(state, p), score = g.tiles + g.retire + g.reqs;
    ev.push({ type: 'retire', p, gen: pl.gen, score });
    if (pl.gen >= state.settings.generations) {
      endGame(state, 'finish', ev, p);
    } else {
      pl.genScores.push(score);
      newGeneration(state, p, ev);
    }
    return true;
  }
  const from = pl.pos, phases = boardOf(state).phases;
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
