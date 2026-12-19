// score.js — skor, peringkat, dan penghargaan akhir game. Murni: hanya membaca state.
import { BAL } from './balance.js';
import { boardOf } from './state.js';

// Skor generasi berjalan (bagian-bagian) + skor generasi lama (genScores) = total.
// genScores menyimpan kemajuan tiap generasi (petak + pensiun + syarat); koin dan properti turun-temurun,
// jadi dihitung sekali saja dari kondisi sekarang.
export function genProgress(state, p) {
  const pl = state.players[p], w = BAL.score;
  const reqs = state.settings.retire === 'mati' ? 0
    : (pl.married ? 1 : 0) + (pl.house ? 1 : 0) + (pl.coins >= BAL.savingsMin ? 1 : 0);
  return { tiles: pl.pos * w.tile, retire: pl.pos === state.size ? w.retire : 0, reqs: reqs * w.req };
}

export function scoreOf(state, p) {
  const pl = state.players[p], w = BAL.score, g = genProgress(state, p);
  const props = (boardOf(state).properties ?? [])
    .filter(x => state.owners[x.tile] === p).reduce((a, x) => a + x.price, 0) * w.propValue;
  const parts = { tiles: g.tiles, retire: g.retire, coins: pl.coins * w.coin, props, reqs: g.reqs };
  const past = pl.genScores.reduce((a, b) => a + b, 0);
  return { total: past + Object.values(parts).reduce((a, b) => a + b, 0), parts };
}

// Urut turun menurut total; seri: pos lebih jauh, lalu indeks kursi lebih kecil.
export function ranking(state) {
  return state.players.map((pl, p) => ({ p, total: scoreOf(state, p).total, pos: pl.pos }))
    .sort((a, b) => b.total - a.total || b.pos - a.pos || a.p - b.p)
    .map(({ p, total }) => ({ p, total }));
}

// Peringkat akhir (Ruling R20): game 1 generasi yang selesai karena pensiun → yang pensiun (`finisher`) peringkat 1,
// sisanya menurut skor. Banyak generasi atau waktu habis → murni menurut skor.
export function finalRanking(state, finisher = null) {
  const r = ranking(state);
  if (finisher == null || state.settings.generations !== 1) return r;
  return [...r.filter(x => x.p === finisher), ...r.filter(x => x.p !== finisher)];
}

// Hasil akhir untuk semua tampilan (layar akhir, gambar bagikan, toast): satu sumber, UI tidak memutuskan.
// retiredFirst: peringkat 1 adalah orang yang pensiun duluan (yang mengakhiri game).
export function standings(state) {
  const r = state.result;
  if (!r) return { reason: 'finish', ranking: [], winner: null, finisher: null, retiredFirst: false };
  let rk = r.ranking ?? [];
  const winner = r.winner ?? rk[0]?.p ?? null;
  if (winner != null && rk[0]?.p !== winner) rk = [...rk.filter(x => x.p === winner), ...rk.filter(x => x.p !== winner)];
  // Hasil lama tanpa `finisher`: game 1 generasi yang selesai = pemenangnya yang pensiun.
  const finisher = r.finisher !== undefined ? r.finisher
    : (r.reason === 'finish' && state.settings?.generations === 1 ? winner : null);
  return { reason: r.reason, ranking: rk, winner, finisher,
    retiredFirst: r.reason === 'finish' && finisher != null && finisher === winner };
}

const AWARDS = [
  { title: 'Korban Pinjol Sejati', stat: 'pinjol', why: n => `kena pinjol ${n}x` },
  { title: 'Raja Orang Dalam', stat: 'blocks', why: n => `menangkis ${n} serangan` },
  { title: 'Dukun Kampung', stat: 'attacksSent', why: n => `mengirim ${n} serangan` },
  { title: 'Samsak Tetangga', stat: 'attacksTaken', why: n => `kena serang ${n}x` },
  { title: 'Juragan Kos', stat: 'rentGot', need: s => s.settings.property, why: n => `terima sewa ${n} koin` },
  { title: 'Raja Utang', stat: 'debtMax', need: s => s.settings.rezeki, why: n => `utang tertinggi ${n} koin` },
];

// Satu pemenang per penghargaan (nilai tertinggi, seri → kursi lebih kecil); nilai 0 tidak ditampilkan.
export function awards(state) {
  const out = [];
  for (const a of AWARDS) {
    if (a.need && !a.need(state)) continue;
    let best = -1, v = 0;
    state.players.forEach((pl, p) => { const n = pl.stats[a.stat] ?? 0; if (n > v) { v = n; best = p; } });
    if (best >= 0) out.push({ p: best, title: a.title, why: a.why(v) });
  }
  return out;
}
