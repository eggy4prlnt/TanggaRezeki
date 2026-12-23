// rules/audit.js — kartu Jurus Audit 🧾 (Ruling R49/R49b): sasaran memainkan satu minigame acak (tidak sama dengan
// minigame terakhir di room ini). Salah / waktu habis → mundur sesuai intensitas; benar → aman.
// Soal dibuat dari seed rand engine; jawaban benar (pending.ans) disaring view.js sampai hasilnya keluar.
// Batas waktu dijaga host (timer → TIMEOUT); engine hanya memvalidasi bentuk jawaban.
import { RuleError } from '../state.js';
import { effectValues } from '../cards.js';
import { pickGame, makeAudit, validAnswer, isCorrect } from '../audit/index.js';
import { stepBack, followLink } from './move.js';

// Dipanggil dari applyAttack: `src` mengaudit `tgt`. Pending sekarang (giliran penyerang) disimpan di `ret`.
export function startAudit(state, src, tgt, rand, ev) {
  const game = state.auditNext ?? pickGame(rand, state.lastAudit ?? null);
  delete state.auditNext;                  // hanya alat uji (TR_DEV_HOOKS)
  const seed = rand(2 ** 31);
  const { q, ans } = makeAudit(game, seed);
  state.lastAudit = game;
  ev.push({ type: 'audit', p: tgt, by: src, game, q });
  state.pending = { kind: 'audit', p: tgt, by: src, game, q, ans, ret: state.pending, then: null };
}

// Aksi ANSWER {answer} (given) atau TIMEOUT dari host (given = null).
export function resolveAudit(state, given, ev, rand) {
  const pend = state.pending, { p, by, game, q, ans } = pend;
  if (given !== null && !validAnswer(game, q, given)) throw new RuleError('bad_action');
  const ok = given !== null && isCorrect(ans, given);
  const pl = state.players[p];
  state.pending = pend.ret;                // giliran penyerang berlanjut (kartu sudah terpakai)
  const back = effectValues(state.settings.intensity).audit;
  const from = pl.pos;
  ev.push({ type: 'audit_result', p, by, game, given, ans, ok, timeout: given === null, from,
    to: ok ? from : Math.max(1, from - back) });
  if (ok) pl.stats.auditLolos = (pl.stats.auditLolos ?? 0) + 1;
  else { pl.stats.auditGagal = (pl.stats.auditGagal ?? 0) + 1; stepBack(state, p, back, ev); followLink(state, p, ev, rand); }
}
