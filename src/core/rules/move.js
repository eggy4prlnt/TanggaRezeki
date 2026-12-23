// rules/move.js — dadu, langkah, dan efek petak. Semua fungsi memutasi `state` (salinan milik engine)
// dan menambah event ke `ev` sesuai urutan animasi.
import { NASIB, NASIB_NO_REZEKI, effectValues } from '../cards.js';
import { MAX_HAND, boardOf, drawCard } from '../state.js';
import { BAL } from '../balance.js';
import { phaseOf } from '../boards.js';
import { onPropertyTile, checkMarried } from './property.js';
import { rezekiOn, paySalary, gain, pay, addDebt, isPinjolSnake, sogokCost } from './rezeki.js';

export const MAX_DEPTH = 4;      // depth 0..4 → paling banyak 5 petak berantai dalam satu giliran
export const PAUSED = 'paused';  // resolveTile berhenti menunggu keputusan pemain (pending sudah diisi)
export const SENGGOL_BACK = 2;  // senggolan: bidak lama mundur sejauh ini (tidak berlaku di petak 1)

// Urutan langkah di satu petak. Keputusan pemain menunda resolveTile; kelanjutannya disimpan sebagai
// data `then = { step, p, depth }` lalu dilanjutkan lewat resolveTile(..., then.depth, then.step).
export const STEPS = ['trap', 'ladder', 'snake', 'snakeFall', 'jurus', 'nasib', 'tile', 'senggol'];

// Tunda untuk keputusan: pending = { kind, p, ...data, then }. Dipakai Task 5/6 (sogok, beli kartu/properti).
export function pause(state, decision, then) {
  state.pending = { ...decision, then };
  return PAUSED;
}

export function gainCard(state, p, reason, rand, ev) {
  const pl = state.players[p];
  if (pl.cards.length >= MAX_HAND) return null;
  const card = drawCard(state, rand);
  if (card == null) return null;
  pl.cards.push(card);
  state.turnReveal = { ...state.turnReveal, card: true };   // Ruling R46: ditutup pemain sebelum giliran pindah
  ev.push({ type: 'card_gain', p, card, reason });
  return card;
}

// Maju n langkah; kelebihan dari petak akhir memantul mundur.
export function stepForward(state, p, n, ev) {
  const pl = state.players[p], path = [];
  let pos = pl.pos, dir = 1;
  for (let i = 0; i < n; i++) {
    if (pos === state.size) dir = -1;
    pos += dir; path.push(pos);
  }
  pl.pos = pos;
  if (path.length) ev.push({ type: 'move', p, path });
  if (dir === -1) ev.push({ type: 'bounce', p });
}

// Kedorong mundur (senggol, Santet, gagal Audit) tepat ke kaki tangga / kepala ular → langsung ikut.
// Tanpa tawaran sogok dan tanpa efek petak lain (ujung tangga/ular tidak pernah jadi awal tangga/ular lain).
// `rand` opsional: bila ada, turun ular dapat kartu hiburan seperti biasa.
export function followLink(state, p, ev, rand) {
  const pl = state.players[p], board = boardOf(state), tile = pl.pos;
  const lad = board.ladders.find(l => l.from === tile);
  if (lad) {
    ev.push({ type: 'ladder', p, from: tile, to: lad.to });
    pl.stats.ladders++;
    pl.pos = lad.to;
    gain(state, p, BAL.ladderBonus, 'tangga', ev);
    return;
  }
  const sn = board.snakes.find(s => s.from === tile);
  if (sn) {
    ev.push({ type: 'snake', p, from: tile, to: sn.to });
    pl.stats.snakes++;
    pl.pos = sn.to;
    if (rand) gainCard(state, p, 'hiburan', rand, ev);
    if (isPinjolSnake(sn)) { pl.stats.pinjol++; addDebt(state, p, BAL.pinjolDebt); }
  }
}

// Mundur n langkah, tidak pernah di bawah petak 1.
export function stepBack(state, p, n, ev) {
  const pl = state.players[p], path = [];
  for (let pos = pl.pos, i = 0; i < n && pos > 1; i++) path.push(--pos);
  if (!path.length) return;
  pl.pos = path[path.length - 1];
  ev.push({ type: 'move', p, path });
}

// Petak akhir kira-kira setelah satu tangga/ular (untuk Putar Balik).
function landing(board, t) {
  const l = board.ladders.find(x => x.from === t); if (l) return l.to;
  const s = board.snakes.find(x => x.from === t); return s ? s.to : t;
}
export function landingAfter(state, pos, n, back) {
  const board = boardOf(state);
  if (back) return landing(board, Math.max(1, pos - n));
  let f = pos, dir = 1;
  for (let i = 0; i < n; i++) { if (f === state.size) dir = -1; f += dir; }
  return f === state.size ? f : landing(board, f);
}
export function smartBack(state, pos, n) {
  const board = boardOf(state);
  let f = pos, dir = 1;
  for (let i = 0; i < n; i++) { if (f === state.size) dir = -1; f += dir; }
  const b = Math.max(1, pos - n);
  return b !== pos && landing(board, b) > landing(board, f);
}

export function rollAndMove(state, p, rand, ev) {
  const pl = state.players[p];
  // Dadu Pilihan: genap → 2/4/6, ganjil → 1/3/5 (masing-masing sama peluangnya).
  const n = pl.parity === 'genap' ? 2 * (rand(3) + 1) : pl.parity === 'ganjil' ? 2 * rand(3) + 1 : rand(6) + 1;
  if (pl.parity) { ev.push({ type: 'effect', p, kind: 'parity_go', by: p, choice: pl.parity }); pl.parity = null; }
  ev.push({ type: 'dice', p, n });
  let back = pl.reverse;
  if (pl.smart) {   // Putar Balik: arah dengan petak akhir (setelah tangga/ular) terjauh; seri → maju. Mengalahkan Salah Jalan.
    back = smartBack(state, pl.pos, n);
    pl.smart = false;
    ev.push({ type: 'effect', p, kind: 'smart_go', by: p, back, wasReverse: pl.reverse });
  }
  pl.reverse = false;
  if (back) stepBack(state, p, n, ev);
  else stepForward(state, p, n, ev);
  return resolveTile(state, p, rand, ev, 0);
}

// Efek petak tempat pemain `p` berdiri. Urutan: jebakan → tangga/ular → Jurus → Nasib (rekursif) → [properti] → senggol.
// Efek yang memindahkan pemain memanggil ulang resolveTile (depth+1) di petak baru; semua panggilan ulang ada di
// posisi ekor, jadi PAUSED dari kedalaman mana pun langsung naik ke engine dan kelanjutan `then` cukup satu.
// `from` = langkah pertama yang dijalankan (untuk melanjutkan setelah keputusan). Mengembalikan PAUSED atau undefined.
export function resolveTile(state, p, rand, ev, depth = 0, from = 'trap') {
  const at = STEPS.indexOf(from);
  if (at < 0) throw new Error(`Langkah resolveTile tidak dikenal: ${from}`);
  const runs = step => STEPS.indexOf(step) >= at;
  const pl = state.players[p], board = boardOf(state), tile = pl.pos;
  if (depth > MAX_DEPTH || tile === state.size) return;

  if (runs('trap')) checkMarried(state, p, ev);
  if (runs('trap')) paySalary(state, p, ev); // tiba di petak baru: gaji bila fase baru (Rezeki mati: tidak ada efek)

  if (runs('trap')) {
    const owner = state.traps[tile];
    if (owner != null && owner !== p) {
      delete state.traps[tile];
      pl.stats.pinjol++;
      const to = Math.max(1, tile - effectValues(state.settings.intensity).pinjol);
      ev.push({ type: 'trap', p, tile, from: tile, to });
      pl.pos = to;
      addDebt(state, p, BAL.pinjolDebt); // Rezeki menyala: kena Pinjol juga menambah utang
      return resolveTile(state, p, rand, ev, depth + 1);
    }
  }

  if (runs('ladder')) {
    const lad = board.ladders.find(l => l.from === tile);
    if (lad) {
      ev.push({ type: 'ladder', p, from: tile, to: lad.to });
      pl.stats.ladders++;
      gain(state, p, BAL.ladderBonus, 'tangga', ev);   // Rezeki mati: gain tidak melakukan apa-apa
      pl.pos = lad.to;
      return resolveTile(state, p, rand, ev, depth + 1);
    }
  }

  const sn = board.snakes.find(s => s.from === tile);
  if (sn && runs('snake')) {
    // Rezeki menyala dan koin cukup: tawarkan sogok. DECIDE ya → tetap di kepala ular, lanjut dari 'jurus';
    // tidak/TIMEOUT → lanjut dari `then` (snakeFall). Lihat engine.decide.
    const cost = sogokCost(sn.from, sn.to);
    if (rezekiOn(state) && pl.coins >= cost) {
      return pause(state, { kind: 'sogok', p, tile, cost }, { step: 'snakeFall', p, depth });
    }
  }
  if (sn && runs('snakeFall')) {
    ev.push({ type: 'snake', p, from: tile, to: sn.to });
    pl.stats.snakes++;
    pl.pos = sn.to;
    gainCard(state, p, 'hiburan', rand, ev);
    if (isPinjolSnake(sn)) { pl.stats.pinjol++; addDebt(state, p, BAL.pinjolDebt); }
    return resolveTile(state, p, rand, ev, depth + 1);
  }

  if (runs('jurus') && board.jurus.includes(tile)) {
    // Rezeki menyala: kartu tidak gratis. Tawaran hanya bila koin cukup, tangan belum penuh, dan masih ada kartu.
    // (Petak Jurus dan Nasib tidak pernah sama, jadi lanjut dari 'nasib' = lanjut ke senggol.)
    if (!rezekiOn(state)) gainCard(state, p, 'jurus', rand, ev);
    else if (pl.coins >= BAL.cardPrice && pl.cards.length < MAX_HAND && (state.deck.length || state.discard.length)) {
      return pause(state, { kind: 'buy_card', p, price: BAL.cardPrice }, { step: 'nasib', p, depth });
    }
  }

  if (runs('nasib') && board.nasib.includes(tile)) {
    const moved = applyNasib(state, p, rand, ev);
    if (moved) return resolveTile(state, p, rand, ev, depth + 1);
  }

  if (runs('tile')) {
    // Properti kosong → tawaran beli; milik orang lain → sewa. Setelah keputusan lanjut ke senggol.
    const then = { step: 'senggol', p, depth };
    const prop = onPropertyTile(state, p, tile, ev, then);
    if (prop === PAUSED) return PAUSED;
    if (prop === 'moved') return; // mundur karena kurang bayar sewa: petak baru tidak diresolusi, senggol dilewati
  }

  if (runs('senggol')) senggol(state, p, ev, rand);
}

// Kartu Nasib acak, lempar dadu, terapkan baris yang cocok. Mengembalikan true bila bidak pindah karena
// `move` (petak baru harus diresolusi); mundur karena kekurangan koin tidak dihitung.
export function applyNasib(state, p, rand, ev) {
  const pl = state.players[p];
  // Kartu berjudul fase hanya untuk pemain yang sedang di fase itu (Ruling R37).
  const ph = phaseOf(boardOf(state), pl.pos)?.id;
  const pool = (rezekiOn(state) ? NASIB : NASIB_NO_REZEKI).filter(c => !c.phase || c.phase === ph);
  const card = pool[rand(pool.length)];
  const roll = rand(6) + 1;
  const [, , text, fx] = card.rows.find(([lo, hi]) => roll >= lo && roll <= hi);
  ev.push({ type: 'nasib', p, title: card.title, roll, text });
  state.turnReveal = { ...state.turnReveal, nasib: true };
  for (let i = 0; i < (fx.card || 0); i++) gainCard(state, p, 'nasib', rand, ev);
  if (fx.skip) pl.skip += fx.skip;
  const start = pl.pos;
  if (fx.move > 0) stepForward(state, p, fx.move, ev);
  if (fx.move < 0) stepBack(state, p, -fx.move, ev);
  const moved = pl.pos !== start;
  if (fx.coins > 0) gain(state, p, fx.coins, 'nasib', ev);
  if (fx.coins < 0) pay(state, p, -fx.coins, 'nasib', ev);
  return moved;
}

// Mendarat di petak yang sudah ditempati → bidak lama mundur 2 (tidak berlaku di petak 1). Tidak berantai,
// tapi bidak yang terdorong ke kaki tangga / kepala ular ikut tangga/ularnya (followLink).
export function senggol(state, p, ev, rand) {
  const tile = state.players[p].pos;
  if (tile <= 1) return;
  const to = Math.max(1, tile - SENGGOL_BACK);
  state.players.forEach((q, i) => {
    if (i === p || q.pos !== tile) return;
    q.pos = to;
    ev.push({ type: 'senggol', p: i, by: p, from: tile, to });
    followLink(state, i, ev, rand);
  });
}
