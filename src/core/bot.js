// bot.js — keputusan bot: chooseAction(state, p, rand) → Action untuk pending milik kursi `p`.
// Murni: hanya membaca state. Keacakan lewat rand(n) → 0..n-1 (host: crypto; tes/simulasi: ber-seed).
import { JURUS } from './cards.js';
import { boardOf } from './state.js';
import { validTargets } from './rules/jurus.js';
import { BAL } from './balance.js';

// Ambang keputusan (koin sisa minimum setelah membayar, dll.).
export const BOT = {
  defendPct: 75,     // tangkis bila punya kartu tangkis
  cardSpare: 20,     // beli kartu bila koin ≥ harga + 20
  propKeep: 30,      // beli properti bila sisa koin setelah membayar ≥ 30 (Ruling R38: tidak menahan cadangan Syarat Lengkap)
  houseSpare: 0,     // KPR begitu koin cukup bila rumah dibutuhkan (Syarat Lengkap)
  sogokSpare: 20,    // sogok bila koin ≥ biaya + 20 ...
  sogokMinDrop: 15,  // ... dan ular menurunkan ≥ 15 petak
  putarPct: 70,      // Putar Balik bila ada ular di depan / tangga di belakang
  attackPct: 55,     // peluang menyerang (seperti botPlan di preview)
  tukarMinGap: 8,    // Tukar Nasib hanya ke lawan yang ≥ 8 petak di depan
  leaderPct: 70,     // kebanyakan menyerang yang memimpin
};

const pick = (arr, rand) => arr[rand(arr.length)];

export function chooseAction(state, p, rand) {
  const pend = state.pending;
  if (!pend || pend.p !== p) throw new Error(`Bot ${p} tidak punya pending`);
  const me = state.players[p];
  switch (pend.kind) {
    case 'turn': {
      const plan = pend.cardUsed ? null : planCard(state, p, rand);
      return plan ? { type: 'PLAY_CARD', p, ...plan } : { type: 'ROLL', p };
    }
    case 'defend': {
      const defs = me.cards.filter(c => JURUS[c]?.kind === 'defense');
      const card = defs.length && rand(100) < BOT.defendPct ? pick(defs, rand) : null;
      return { type: 'DEFEND', p, card };
    }
    case 'ack': return { type: 'ACK', p };
    case 'buy_card': return decide(p, me.coins - reserve(state, p) >= pend.price + BOT.cardSpare);
    case 'buy_prop': return decide(p, me.coins - pend.price >= BOT.propKeep);
    case 'buy_house': return decide(p, !me.house && state.settings.retire === 'lengkap' && me.coins >= pend.price + BOT.houseSpare);
    case 'sogok': {
      const sn = boardOf(state).snakes.find(s => s.from === pend.tile);
      const drop = sn ? sn.from - sn.to : 0;
      return decide(p, drop >= BOT.sogokMinDrop && me.coins - reserve(state, p) >= pend.cost + BOT.sogokSpare);
    }
    default: throw new Error(`Pending tidak dikenal: ${pend.kind}`);
  }
}

const decide = (p, yes) => ({ type: 'DECIDE', p, yes });

// Tabungan yang dijaga bot (Syarat pensiun Lengkap): harga rumah bila belum punya + tabungan minimum.
// Kartu dan sogok hanya dibeli dari koin di atas cadangan ini (properti tidak: Ruling R38); rumah dibeli di KPR begitu terjangkau.
export function reserve(state, p) {
  if (state.settings.retire !== 'lengkap') return 0;
  return (state.players[p].house ? 0 : BAL.housePrice) + BAL.savingsMin;
}

// Sama dengan botPlan di preview: Putar Balik bila ular di depan / tangga di belakang (70%);
// selain itu 55% menyerang dengan kartu serang acak, kebanyakan ke pemain terdepan.
function planCard(state, p, rand) {
  const me = state.players[p], board = boardOf(state);
  if (me.cards.includes('PUTAR') && validTargets(state, p, 'PUTAR').length) {
    const snakeAhead = board.snakes.some(s => s.from > me.pos && s.from <= me.pos + 6);
    const ladderBehind = board.ladders.some(l => l.from < me.pos && l.from >= me.pos - 6);
    if ((snakeAhead || ladderBehind) && rand(100) < BOT.putarPct) return { card: 'PUTAR', target: p };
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
