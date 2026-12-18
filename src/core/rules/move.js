// rules/move.js — dadu, langkah, dan efek petak. Semua fungsi memutasi `state` (salinan milik engine)
// dan menambah event ke `ev` sesuai urutan animasi.
import { NASIB, effectValues } from '../cards.js';
import { MAX_HAND, boardOf, drawCard } from '../state.js';
import { BAL } from '../balance.js';
import { onPropertyTile, onKprTile, checkMarried } from './property.js';
import { rezekiOn, paySalary, gain, pay, addDebt, isPinjolSnake, sogokCost } from './rezeki.js';

export const MAX_DEPTH = 4;      // depth 0..4 → paling banyak 5 petak berantai dalam satu giliran
export const PAUSED = 'paused';  // resolveTile berhenti menunggu keputusan pemain (pending sudah diisi)

// Urutan langkah di satu petak. Keputusan pemain menunda resolveTile; kelanjutannya disimpan sebagai
// data `then = { step, p, depth }` lalu dilanjutkan lewat resolveTile(..., then.depth, then.step).
export const STEPS = ['trap', 'ladder', 'snake', 'snakeFall', 'jurus', 'nasib', 'tile', 'senggol'];

// Tunda untuk keputusan: pending = { kind, p, ...data, then }. Dipakai Task 5/6 (sogok, beli kartu/properti/rumah).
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

// Mundur n langkah, tidak pernah di bawah petak 1.
export function stepBack(state, p, n, ev) {
  const pl = state.players[p], path = [];
  for (let pos = pl.pos, i = 0; i < n && pos > 1; i++) path.push(--pos);
  if (!path.length) return;
  pl.pos = path[path.length - 1];
  ev.push({ type: 'move', p, path });
}

export function rollAndMove(state, p, rand, ev) {
  const pl = state.players[p];
  const n = rand(6) + 1;
  ev.push({ type: 'dice', p, n });
  if (pl.reverse) { pl.reverse = false; stepBack(state, p, n, ev); }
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
    if (isPinjolSnake(sn)) addDebt(state, p, BAL.pinjolDebt);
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
    // Properti kosong → tawaran beli; milik orang lain → sewa; KPR → tawaran rumah. Setelah keputusan lanjut ke senggol.
    const then = { step: 'senggol', p, depth };
    const prop = onPropertyTile(state, p, tile, ev, then);
    if (prop === PAUSED) return PAUSED;
    if (prop === 'moved') return; // mundur karena kurang bayar sewa: petak baru tidak diresolusi, senggol dilewati
    if (onKprTile(state, p, tile, ev, then) === PAUSED) return PAUSED;
  }

  if (runs('senggol')) senggol(state, p, ev);
}

// Kartu Nasib acak, lempar dadu, terapkan baris yang cocok. Mengembalikan true bila bidak pindah karena
// `move` (petak baru harus diresolusi); mundur karena kekurangan koin tidak dihitung.
export function applyNasib(state, p, rand, ev) {
  const pl = state.players[p];
  const card = NASIB[rand(NASIB.length)];
  const roll = rand(6) + 1;
  const [, , text, fx] = card.rows.find(([lo, hi]) => roll >= lo && roll <= hi);
  ev.push({ type: 'nasib', p, title: card.title, roll, text });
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

// Mendarat di petak yang sudah ditempati → bidak lama mundur 2 (tidak berlaku di petak 1). Tidak berantai.
export function senggol(state, p, ev) {
  const tile = state.players[p].pos;
  if (tile <= 1) return;
  const to = Math.max(1, tile - 2);
  state.players.forEach((q, i) => {
    if (i === p || q.pos !== tile) return;
    q.pos = to;
    ev.push({ type: 'senggol', p: i, by: p, from: tile, to });
  });
}

// ───────── Pensiun & akhir game (sementara: Syarat pensiun Mati). Task 7 mengganti blok ini. ─────────
export function scoreOf(state, p) { return state.players[p].pos; }

export function ranking(state) {
  return state.players.map((_, p) => ({ p, score: scoreOf(state, p) }))
    .sort((a, b) => b.score - a.score || a.p - b.p);
}

export function endGame(state, reason, ev) {
  const r = ranking(state);
  state.over = true;
  state.pending = null;
  state.result = { reason, ranking: r };
  ev.push({ type: 'over', reason, ranking: r });
}

// Pemain sampai tepat di petak akhir. Mode 'mati': langsung pensiun dan game selesai.
export function reachEnd(state, p, ev) {
  const pl = state.players[p];
  ev.push({ type: 'retire', p, gen: pl.gen, score: scoreOf(state, p) });
  endGame(state, 'finish', ev);
}
