// helpers.mjs — alat bantu tes aturan inti.
import { apply } from '../src/core/engine.js';
import { createGame } from '../src/core/state.js';
import { BOARD_PREVIEW } from './fixtures/board-preview.mjs';
import { DEFAULTS } from '../src/core/settings.js';

// Pengaturan dasar (papan 100, tanpa Rezeki, giliran 15 detik) = isi preset Kilat dulu; preset itu dihapus (Ruling R51),
// tapi tes tetap butuh game tanpa mekanik panjang.
export const BASIC = { ...DEFAULTS, turnSec: 15 };

// rand berurutan: tiap panggilan mengambil nilai berikutnya (% n). Habis → error, supaya
// tarikan acak yang tidak diduga langsung ketahuan.
export function seqRand(values) {
  let i = 0;
  const r = n => {
    if (i >= values.length) throw new Error(`seqRand habis setelah ${i} nilai (diminta rand(${n}))`);
    return values[i++] % n;
  };
  return r;
}

// State kecil yang mudah diatur. Bawaan: 2 pemain di petak 1, tangan kosong, papan fixture preview,
// Rezeki mati. `players[i]` menimpa field pemain ke-i; `turn` memindah giliran;
// `boardOverride` mengganti papan; field lain menimpa state langsung.
export function game(o = {}) {
  const { players = [{}, {}], settings = {}, boardOverride, turn = 0, ...rest } = o;
  const seats = players.map((_, i) => ({ id: 'p' + i, name: 'P' + i, bot: false, color: '#888888', avatar: '🙂' }));
  const s = createGame(settings, seats, () => 0);
  for (const pl of s.players) s.deck.push(...pl.cards); // kartu awal dikembalikan; tangan mulai kosong
  s.players = s.players.map((pl, i) => ({ ...pl, cards: [], ...players[i] }));
  s.customBoard = structuredClone(boardOverride ?? BOARD_PREVIEW);
  s.turn = turn;
  s.pending = { kind: 'turn', p: turn, cardUsed: false, then: null };
  return Object.assign(s, rest);
}

export const types = events => events.map(e => e.type);
export const ofType = (events, t) => events.filter(e => e.type === t);

// Ruling R46: giliran yang memberi kartu Jurus / Nasib berhenti di pending 'ack' sampai pemainnya menutup kartu.
// settle(state) menjalankan ACK itu (rand tanpa kejar-kejaran) supaya tes bisa memeriksa giliran berikutnya.
export function settle(state) {
  if (state.pending?.kind !== 'ack') return state;
  return apply(state, { type: 'ACK', p: state.pending.p }, n => n - 1).state;
}
