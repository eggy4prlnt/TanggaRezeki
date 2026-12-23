// bot.js — keputusan bot: chooseAction(state, p, rand) → Action untuk pending milik kursi `p`.
// Murni: hanya membaca state. Keacakan lewat rand(n) → 0..n-1 (host: crypto; tes/simulasi: ber-seed).
import { JURUS } from './cards.js';
import { boardOf } from './state.js';
import { validTargets } from './rules/jurus.js';
import { landingAfter } from './rules/move.js';
import { BAL } from './balance.js';
import { BETS } from './roulette.js';
import { botAnswer, gameById } from './audit/index.js';
import { canGamble } from './rules/casino.js';

// Ambang keputusan (koin sisa minimum setelah membayar, dll.).
export const BOT = {
  defendPct: 75,     // tangkis bila punya kartu tangkis
  cardSpare: 20,     // beli kartu bila koin ≥ harga + 20
  propKeep: 30,      // beli properti bila sisa koin setelah membayar ≥ 30 (Ruling R38: tidak menahan cadangan Syarat Lengkap)
  sogokSpare: 20,    // sogok bila koin ≥ biaya + 20 ...
  sogokMinDrop: 15,  // ... dan ular menurunkan ≥ 15 petak
  putarPct: 70,      // Putar Balik bila ada ular di depan / tangga di belakang
  daduGain: 3,       // Dadu Pilihan bila rata-rata petak akhir paritas terbaik ≥ 3 petak di atas dadu biasa
  attackPct: 55,     // peluang menyerang (seperti botPlan di preview)
  tukarMinGap: 8,    // Tukar Nasib hanya ke lawan yang ≥ 8 petak di depan
  leaderPct: 70,     // kebanyakan menyerang yang memimpin
  casinoRich: 50,    // Kasino (R48/R50): tekan JUDI hanya bila koin di atas cadangan ≥ 50 ...
  casinoPct: 10,     // ... di ≈10% giliran (sebelum melempar dadu)
  casinoBigPct: 15,  // taruhan 50 (sisanya 25)
};
const SIMPLE_BETS = ['red', 'black', 'even', 'odd', 'low', 'high'];

const pick = (arr, rand) => arr[rand(arr.length)];

export function chooseAction(state, p, rand) {
  const pend = state.pending;
  if (!pend || pend.p !== p) throw new Error(`Bot ${p} tidak punya pending`);
  const me = state.players[p];
  switch (pend.kind) {
    case 'turn': {
      if (wantsGamble(state, p, rand)) return { type: 'GAMBLE', p };
      const plan = pend.cardUsed ? null : planCard(state, p, rand);
      return plan ? { type: 'PLAY_CARD', p, ...plan } : { type: 'ROLL', p };
    }
    case 'defend': {
      const defs = me.cards.filter(c => JURUS[c]?.kind === 'defense');
      const card = defs.length && rand(100) < BOT.defendPct ? pick(defs, rand) : null;
      return { type: 'DEFEND', p, card };
    }
    case 'ack': return { type: 'ACK', p };
    case 'casino': return planBet(state, p, rand);
    case 'audit': {
      // Bot menjawab benar sesuai peluang minigame (65–80%). Tanpa kunci jawaban (state tersaring, mode otomatis UI):
      // jawaban sah acak.
      const g = gameById(pend.game);
      if (pend.ans !== undefined) return { type: 'ANSWER', p, answer: botAnswer(pend.game, pend.q, pend.ans, rand) };
      const n = g.answer === 'order' ? pend.q.amounts.length : (pend.q.options ?? pend.q.receipts ?? pend.q.docs).length;
      return { type: 'ANSWER', p, answer: g.answer === 'order' ? Array.from({ length: n }, (_, i) => i) : rand(n) };
    }
    case 'buy_card': return decide(p, me.coins - reserve(state, p) >= pend.price + BOT.cardSpare);
    case 'buy_prop': return decide(p, me.coins - pend.price >= BOT.propKeep);
    case 'sogok': {
      const sn = boardOf(state).snakes.find(s => s.from === pend.tile);
      const drop = sn ? sn.from - sn.to : 0;
      return decide(p, drop >= BOT.sogokMinDrop && me.coins - reserve(state, p) >= pend.cost + BOT.sogokSpare);
    }
    default: throw new Error(`Pending tidak dikenal: ${pend.kind}`);
  }
}

const decide = (p, yes) => ({ type: 'DECIDE', p, yes });

// Kasino (Ruling R50): bot menekan JUDI sebelum melempar dadu di ≈10% giliran saat koin cadangannya ≥ 50, sekali per
// giliran. Autopilot / kursi manusia yang putus tidak pernah berjudi dengan koin pemiliknya.
function wantsGamble(state, p, rand) {
  const me = state.players[p];
  if (!me.bot || state.pending.cardUsed || !canGamble(state, p) || me.coins - reserve(state, p) < BOT.casinoRich) return false;
  return rand(100) < BOT.casinoPct;
}

// Di meja: bot bertaruh, kebanyakan 25 koin dengan taruhan sederhana. Manusia (autopilot) = tidak main.
function planBet(state, p, rand) {
  const me = state.players[p], pend = state.pending;
  const spare = me.coins - reserve(state, p);
  if (!me.bot) return decide(p, false);
  const stake = pend.stakes.includes(50) && spare >= 50 + BOT.casinoRich && rand(100) < BOT.casinoBigPct ? 50 : 25;
  const r = rand(100);
  const bet = r < 70 ? pick(SIMPLE_BETS, rand) : r < 90 ? pick(['dz:1', 'dz:2', 'dz:3', 'col:1', 'col:2', 'col:3'], rand)
    : `n:${rand(38)}`;
  return BETS.has(bet) ? { type: 'BET', p, stake, bet } : decide(p, false);
}

// Tabungan yang dijaga bot (Syarat pensiun Lengkap): tabungan minimum.
// Kartu dan sogok hanya dibeli dari koin di atas cadangan ini (properti tidak: Ruling R38).
export function reserve(state, p) {
  return state.settings.retire === 'lengkap' ? BAL.savingsMin : 0;
}

// Sama dengan botPlan di preview: Putar Balik bila ular di depan / tangga di belakang (70%);
// selain itu 55% menyerang dengan kartu serang acak, kebanyakan ke pemain terdepan.
function planCard(state, p, rand) {
  const me = state.players[p], board = boardOf(state);
  if (me.cards.includes('PUTAR') && validTargets(state, p, 'PUTAR').length) {
    const snakeAhead = board.snakes.some(s => s.from > me.pos && s.from <= me.pos + 6);
    const ladderBehind = board.ladders.some(l => l.from < me.pos && l.from >= me.pos - 6);
    if ((snakeAhead || ladderBehind || me.reverse) && rand(100) < BOT.putarPct) return { card: 'PUTAR', target: p };
  }
  if (me.cards.includes('DADU') && validTargets(state, p, 'DADU').length) {
    // Dadu Pilihan: pilih paritas dengan rata-rata petak akhir terbaik; pakai bila jelas lebih untung dari dadu biasa.
    const back = me.reverse;
    const avg = ns => ns.reduce((a, n) => a + landingAfter(state, me.pos, n, back), 0) / ns.length;
    const all = avg([1, 2, 3, 4, 5, 6]), even = avg([2, 4, 6]), odd = avg([1, 3, 5]);
    const choice = even >= odd ? 'genap' : 'ganjil', best = Math.max(even, odd);
    if (best - all >= BOT.daduGain && rand(100) < BOT.putarPct) return { card: 'DADU', target: p, choice };
  }
  const attacks = me.cards.filter(c => JURUS[c]?.kind === 'attack');
  if (!attacks.length || rand(100) > BOT.attackPct) return null;
  const card = pick(attacks, rand);
  let ts = validTargets(state, p, card);
  if (card === 'TUKAR') ts = ts.filter(i => state.players[i].pos >= me.pos + BOT.tukarMinGap);
  if (!ts.length) return null;
  ts.sort((a, b) => state.players[b].pos - state.players[a].pos);
  const target = rand(100) < BOT.leaderPct ? ts[0] : pick(ts, rand);
  return { card, target };
}
