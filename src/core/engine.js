// engine.js — apply(state, action, rand) → { state, events }. Fungsi murni: input tidak dimutasi.
// Engine hanya memvalidasi aksi terhadap `pending`, mengatur giliran, dan memanggil aturan di rules/.
import { RuleError, turnPending } from './state.js';
import { BAL } from './balance.js';
import { playCard, resolveDefense } from './rules/jurus.js';
import { PAUSED, gainCard, rollAndMove, resolveTile } from './rules/move.js';
import { pay, tickDebt } from './rules/rezeki.js';
import { retireOrReject, endGame } from './rules/retire.js';
import { openCasino, placeBet } from './rules/casino.js';
import { resolveAudit } from './rules/audit.js';

export { RuleError };

// Satu handler per jenis aksi. Task berikutnya menambah: PLAY_CARD/DEFEND (Task 4),
// DECIDE (Task 5/6 → resume(s, s.pending.then, ...)), TIMEOUT/TIME_UP (Task 7/9).
const HANDLERS = {
  ROLL(s, a, rand, ev) {
    expectPending(s, a, 'turn');
    afterResolve(s, a.p, rollAndMove(s, a.p, rand, ev), rand, ev);
  },
  // Pemain yang beraksi sudah menutup kartu Jurus/Nasib dari gilirannya sendiri (Ruling R46) → giliran pindah.
  ACK(s, a, rand, ev) {
    afterAck(s, expectPending(s, a, 'ack'), ev, rand);
  },
  PLAY_CARD(s, a, rand, ev) {
    expectPending(s, a, 'turn');
    playCard(s, a, rand, ev); // pemain tetap boleh ROLL setelahnya
  },
  DEFEND(s, a, rand, ev) {
    expectPending(s, a, 'defend');
    resolveDefense(s, a, rand, ev);
  },
  // Kasino (Ruling R50): tombol JUDI di giliran sendiri sebelum melempar dadu, sekali per giliran → meja rolet.
  GAMBLE(s, a, rand, ev) {
    expectPending(s, a, 'turn');
    openCasino(s, a.p, ev);
  },
  // Kasino (Ruling R48): pasang taruhan dan putar. Tidak main = DECIDE {yes:false} / TIMEOUT.
  // Hasil putaran menunggu OKE penjudi (pending 'ack', R46); sesudahnya giliran yang sama berlanjut (R50).
  BET(s, a, rand, ev) {
    const pend = expectPending(s, a, 'casino');
    placeBet(s, a, rand, ev);
    s.pending = { kind: 'ack', p: pend.p, nasib: false, casino: true, then: pend.then };
  },
  // Audit (Ruling R49): jawaban minigame dari pemain yang diaudit.
  ANSWER(s, a, rand, ev) {
    expectPending(s, a, 'audit');
    if (a.answer == null) throw new RuleError('bad_action');
    resolveAudit(s, a.answer, ev);
  },
  DECIDE(s, a, rand, ev) {
    if (!DECISIONS[s.pending?.kind]) throw new RuleError(s.pending ? 'bad_action' : 'not_your_turn');
    decide(s, a, !!a.yes, rand, ev);
  },
  // Dari host: batas waktu room habis. Di antara aksi (pending 'turn') langsung berakhir; selain itu
  // ditandai dan berakhir saat nextTurn akan membuat pending 'turn' berikutnya.
  TIME_UP(s, a, rand, ev) {
    s.timeUp = true;
    if (!s.pending || s.pending.kind === 'turn' || s.pending.kind === 'ack') endGame(s, 'time', ev);
  },
  // Dari host: waktu giliran habis. Tangkis = tanpa tangkisan; keputusan beli/sogok = tidak. (Pending lain ditangani Task 7.)
  TIMEOUT(s, a, rand, ev) {
    if (DECISIONS[s.pending?.kind]) return decide(s, a, false, rand, ev);
    if (s.pending?.kind === 'ack') return afterAck(s, expectPending(s, a, 'ack'), ev, rand);
    if (s.pending?.kind === 'audit') { expectPending(s, a, 'audit'); return resolveAudit(s, null, ev); }   // waktu habis = gagal
    expectPending(s, a, 'defend');
    resolveDefense(s, { ...a, card: null }, rand, ev);
  },
};

// Keputusan pemain pada pending yang menjeda resolveTile. Tiap handler: (s, pend, yes, rand, ev) → langkah
// lanjutan (data `then`) yang dilanjutkan lewat resume.
const DECISIONS = {
  buy_card(s, pend, yes, rand, ev) {
    if (!yes) return pend.then;
    ev.push({ type: 'buy', p: pend.p, what: 'card', price: pend.price });
    pay(s, pend.p, pend.price, 'kartu', ev);
    gainCard(s, pend.p, 'beli', rand, ev);
    return pend.then;
  },
  buy_prop(s, pend, yes, rand, ev) {
    if (!yes) return pend.then;
    ev.push({ type: 'buy', p: pend.p, what: 'prop', tile: pend.tile, price: pend.price });
    pay(s, pend.p, pend.price, 'properti', ev);
    s.owners[pend.tile] = pend.p;
    return pend.then;
  },
  buy_house(s, pend, yes, rand, ev) {
    if (!yes) return pend.then;
    ev.push({ type: 'buy', p: pend.p, what: 'house', price: pend.price });
    pay(s, pend.p, pend.price, 'rumah', ev);
    s.players[pend.p].house = true;
    return pend.then;
  },
  casino(s, pend, yes) {
    if (yes) throw new RuleError('bad_action');   // main = aksi BET (taruhan + jumlah)
    return pend.then;                             // pending 'turn' yang dijeda (R50)
  },
  sogok(s, pend, yes, rand, ev) {
    if (!yes) return pend.then; // snakeFall: ular tetap menjatuhkan
    pay(s, pend.p, pend.cost, 'sogok', ev);
    ev.push({ type: 'sogok', p: pend.p, tile: pend.tile, cost: pend.cost });
    return { step: 'jurus', p: pend.p, depth: pend.then.depth }; // tetap di kepala ular; sisa rantai lanjut
  },
};

function decide(s, a, yes, rand, ev) {
  const pend = expectPending(s, a, s.pending?.kind);
  const then = DECISIONS[pend.kind](s, pend, yes, rand, ev);
  if (then?.kind === 'turn') return backToTurn(s, then, ev);
  resume(s, then, rand, ev);
}

// Ruling R50: setelah meja Kasino (tidak main, atau hasil putaran sudah ditutup) giliran yang sama berlanjut — pemain
// masih harus melempar dadu. Batas waktu room yang habis di tengah meja mengakhiri game seperti di nextTurn.
function backToTurn(s, turnPend, ev) {
  if (s.timeUp) return endGame(s, 'time', ev);
  s.pending = turnPend;
}

function afterAck(s, pend, ev, rand) {
  if (pend.then?.kind === 'turn') return backToTurn(s, pend.then, ev);
  nextTurn(s, ev, rand);
}

export function apply(state, action, rand) {
  if (state.over) throw new RuleError('game_over');
  const handler = Object.hasOwn(HANDLERS, action?.type) ? HANDLERS[action.type] : null;
  if (!handler) throw new RuleError('bad_action');
  const s = structuredClone(state);
  const events = [];
  handler(s, action, rand, events);
  return { state: s, events };
}

function expectPending(s, a, kind) {
  const pend = s.pending;
  if (!pend || a.p !== pend.p) throw new RuleError('not_your_turn');
  if (pend.kind !== kind) throw new RuleError('bad_action');
  return pend;
}

// Melanjutkan resolveTile dari kelanjutan data `then = { step, p, depth }` setelah keputusan pemain.
export function resume(s, then, rand, ev) {
  s.pending = null;
  afterResolve(s, then.p, resolveTile(s, then.p, rand, ev, then.depth, then.step), rand, ev);
}

// Setelah efek petak selesai: tunggu keputusan, atau cek petak akhir, lalu giliran berikutnya.
// Ruling R46: bila di giliran ini pemain mendapat kartu Jurus atau mengambil kartu Nasib (s.turnReveal), giliran baru
// pindah setelah dia menutup kartunya (pending 'ack' → aksi ACK, atau TIMEOUT dari host).
function afterResolve(s, p, result, rand, ev) {
  if (result === PAUSED) return;
  if (s.players[p].pos === s.size) {
    retireOrReject(s, p, rand, ev);
    if (s.over) return;
  }
  if (s.turnReveal) {
    s.pending = { kind: 'ack', p, nasib: !!s.turnReveal.nasib, then: null };
    return;
  }
  nextTurn(s, ev, rand);
}

// Giliran pindah ke kursi berikutnya; pemain dengan skip > 0 dilewati (skip berkurang 1), pemain yang sudah finis
// (Ruling R45, s.finishers) tidak dapat giliran lagi. Ronde bertambah setiap kali urutan kembali ke kursi 0.
export function nextTurn(s, ev, rand) {
  s.turnReveal = null;
  if (s.timeUp) return endGame(s, 'time', ev);
  const done = s.finishers ?? [];
  if (done.length >= s.players.length) return endGame(s, 'finish', ev);   // pengaman: tidak ada yang tersisa
  let i = s.turn;
  for (;;) {
    i = (i + 1) % s.players.length;
    if (i === 0) s.round++;
    if (done.includes(i)) continue;
    const pl = s.players[i];
    if (pl.skip > 0) { pl.skip--; ev.push({ type: 'skip', p: i }); continue; }
    break;
  }
  s.turn = i;
  s.pending = turnPending(i);
  ev.push({ type: 'turn', p: i });
  tickDebt(s, i, ev);
  catchUp(s, i, rand, ev);
}

// Kejar-kejaran: di awal giliran, pemain paling belakang (tanpa seri) dengan tangan kosong
// berpeluang BAL.catchupChance mendapat 1 kartu.
function catchUp(s, i, rand, ev) {
  const me = s.players[i];
  if (me.cards.length || s.players.some((q, j) => j !== i && q.pos <= me.pos)) return;
  if (rand(100) < BAL.catchupChance * 100) gainCard(s, i, 'jurus', rand, ev);
}
