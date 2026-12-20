// state.js — bentuk GameState (JSON murni), pembuatan game, dan utilitas bersama aturan inti.
// Aturan: state tidak pernah memuat fungsi, kelas, Map/Set, atau nilai undefined yang bermakna.
import { getBoard, phaseOf } from './boards.js';
import { buildDeck } from './cards.js';
import { BAL } from './balance.js';
import { normalize } from './settings.js';

export const MAX_HAND = 3;

// Aksi tidak sah. `code`: 'not_your_turn' | 'bad_action' | 'bad_card' | 'bad_target' | 'game_over'.
export class RuleError extends Error {
  constructor(code, msg) { super(msg || code); this.name = 'RuleError'; this.code = code; }
}

// Papan yang berlaku untuk state ini. `customBoard` opsional, hanya dipakai tes (Ruling R2).
export const boardOf = state => state.customBoard ?? getBoard(state.size);

export const turnPending = p => ({ kind: 'turn', p, cardUsed: false, then: null });

// Fisher–Yates di tempat, memakai rand(n) → 0..n-1.
export function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Ambil 1 kartu (Ruling R5): dari deck; deck kosong → kocok discard jadi deck; dua-duanya kosong → null.
export function drawCard(state, rand) {
  if (!state.deck.length && state.discard.length) {
    state.deck = shuffle(state.discard, rand);
    state.discard = [];
  }
  return state.deck.length ? state.deck.pop() : null;
}

function newPlayer(seat, coins) {
  return {
    id: seat.id, name: seat.name, bot: !!seat.bot, color: seat.color, avatar: seat.avatar,
    pos: 1, cards: [], skip: 0, reverse: false, smart: false,
    coins, debt: 0, debtTick: 0,
    married: false, house: false, gen: 1, genScores: [],
    seenPhases: [], idleTurns: 0, autopilot: false,
    stats: { snakes: 0, ladders: 0, attacksSent: 0, attacksTaken: 0, blocks: 0, rentPaid: 0, rentGot: 0, debtMax: 0, pinjol: 0,
      judi: 0, judiMain: 0, auditLolos: 0, auditGagal: 0 },   // R48: hasil bersih & jumlah main Kasino; R49: Audit
  };
}

export function createGame(settingsIn, seats, rand) {
  const { settings } = normalize(settingsIn);
  const coins = settings.rezeki ? BAL.startCoins[settings.rezeki] : 0;
  const state = {
    v: 1, settings, size: settings.size,
    round: 1, turn: 0, elapsedMs: 0,
    players: seats.map(s => newPlayer(s, coins)),
    deck: shuffle(buildDeck(settings.intensity), rand), discard: [], traps: {}, owners: {},
    pending: turnPending(0), over: false, result: null,
    finishers: [],      // Ruling R45: kursi yang sudah pensiun di generasi terakhir, urut finis (juara 1, 2, 3…)
    turnReveal: null,   // Ruling R46: { nasib?, card? } yang didapat pemain giliran ini (lihat engine.afterResolve)
  };
  // Fase awal sudah "dimasuki": gaji hanya untuk fase yang benar-benar dimasuki.
  if (settings.rezeki) for (const p of state.players) p.seenPhases.push(phaseOf(getBoard(state.size), 1).id);
  for (const p of state.players) {
    const c = drawCard(state, rand);
    if (c) p.cards.push(c);
  }
  return state;
}
