// audit.test.mjs — kartu Jurus Audit (Ruling R49/R49b): generator minigame (deterministik, tepat satu jawaban benar),
// aturan di engine (benar/salah/timeout, Orang Dalam, Ruqyah, tanpa ulang berturut-turut, jawaban tersembunyi), dan
// host (batas waktu server, penonton hanya menonton, LIVE, bot 2–5 detik, autopilot = timeout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, gameById, makeAudit, validAnswer, isCorrect, botAnswer, pickGame, auditMs, AUDIT_TIME } from '../src/core/audit/index.js';
import { terbilang } from '../src/core/audit/kuitansi-palsu.js';
import { seeded } from '../src/core/audit/rng.js';
import { apply } from '../src/core/engine.js';
import { validTargets } from '../src/core/rules/jurus.js';
import { viewFor } from '../src/core/view.js';
import { chooseAction } from '../src/core/bot.js';
import { JURUS, buildDeck, cardDesc } from '../src/core/cards.js';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession, HOST } from '../src/net/host.js';
import { MSG } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock } from './net-helpers.mjs';
import { game, ofType } from './helpers.mjs';

const IDS = ['cek', 'palsu', 'urut', 'stempel', 'koin', 'ttd'];
const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 13);

// Semua jawaban sah untuk soal (pick: tiap indeks; order: semua permutasi).
function allAnswers(id, q) {
  const n = id === 'palsu' ? q.receipts.length : id === 'stempel' ? q.docs.length : id === 'urut' ? q.amounts.length : q.options.length;
  if (gameById(id).answer !== 'order') return Array.from({ length: n }, (_, i) => i);
  const perms = [], rec = (pre, rest) => { if (!rest.length) perms.push(pre); rest.forEach((x, i) => rec([...pre, x], rest.filter((_, j) => j !== i))); };
  rec([], Array.from({ length: n }, (_, i) => i));
  return perms;
}

// Pemeriksa independen: jawaban benar dihitung ulang dari isi soal (bukan dari `ans`).
const truth = {
  cek: q => q.options.filter(o => o === q.items.reduce((a, x) => a + x.amt, 0)).map(o => q.options.indexOf(o)),
  palsu: q => q.receipts.map((r, i) => [r, i]).filter(([r]) => r.stamp !== 'LUNAS' || r.words !== terbilang(r.amt / 1000)).map(x => x[1]),
  urut: q => [q.amounts.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map(x => x[1])],
  stempel: q => q.docs.map((d, i) => [d, i]).filter(([d]) => d.stamp === 'LUNAS').map(x => x[1]),
  koin: q => q.options.map((o, i) => [o, i]).filter(([o]) => o === q.coins.length).map(x => x[1]),
  ttd: q => q.options.map((o, i) => [o, i]).filter(([o]) => JSON.stringify(o) === JSON.stringify(q.sample)).map(x => x[1]),
};

test('audit: registry berisi 6 minigame dengan modul lengkap', () => {
  assert.deepEqual(GAMES.map(g => g.id), IDS);
  for (const g of GAMES) {
    for (const k of ['id', 'name', 'icon', 'help']) assert.ok(g[k], `${g.id}.${k}`);
    assert.ok(g.botPct >= 65 && g.botPct <= 80, `${g.id} bot ${g.botPct}%`);
    assert.ok(['pick', 'order'].includes(g.answer));
  }
  assert.equal(gameById('stempel').memorizeMs, 2000);
  assert.equal(gameById('koin').memorizeMs, 2000);
  assert.equal(auditMs('cek'), 8000);
  assert.equal(auditMs('koin'), 10000);
});

for (const id of IDS) test(`audit ${id}: deterministik dan tepat satu jawaban benar (300 seed)`, () => {
  for (const seed of SEEDS) {
    const a = makeAudit(id, seed), b = makeAudit(id, seed);
    assert.deepEqual(a, b, 'seed sama → soal sama');
    assert.ok(validAnswer(id, a.q, a.ans), `jawaban benar berbentuk sah (seed ${seed})`);
    const right = allAnswers(id, a.q).filter(x => isCorrect(a.ans, x));
    assert.equal(right.length, 1, `tepat satu jawaban benar (seed ${seed})`);
    const t = truth[id](a.q);
    assert.equal(t.length, 1, `soal hanya punya satu jawaban yang memenuhi (seed ${seed}): ${JSON.stringify(t)}`);
    assert.deepEqual(t[0], a.ans);
    assert.doesNotThrow(() => JSON.stringify(a.q));
  }
  assert.notDeepEqual(makeAudit(id, 1).q, makeAudit(id, 2).q, 'seed beda → soal beda');
});

test('audit: bentuk jawaban divalidasi', () => {
  const { q } = makeAudit('cek', 5);
  assert.ok(!validAnswer('cek', q, 4) && !validAnswer('cek', q, -1) && !validAnswer('cek', q, '1') && !validAnswer('cek', q, [0]));
  const u = makeAudit('urut', 5).q;
  assert.ok(validAnswer('urut', u, [3, 2, 1, 0]));
  assert.ok(!validAnswer('urut', u, [0, 0, 1, 2]) && !validAnswer('urut', u, [0, 1, 2]) && !validAnswer('urut', u, 1));
  assert.equal(terbilang(25), 'dua puluh lima ribu rupiah');
  assert.equal(terbilang(1), 'seribu rupiah');
  assert.equal(terbilang(111), 'seratus sebelas ribu rupiah');
});

test('audit: bot benar 65–80% dan jawaban salahnya tetap sah', () => {
  for (const g of GAMES) {
    const r = makeRand(11);
    let ok = 0;
    for (let i = 0; i < 1000; i++) {
      const { q, ans } = makeAudit(g.id, i + 1);
      const a = botAnswer(g.id, q, ans, r);
      assert.ok(validAnswer(g.id, q, a));
      if (isCorrect(ans, a)) ok++;
    }
    assert.ok(ok >= 600 && ok <= 850, `${g.id}: ${ok}/1000`);
  }
});

test('audit: minigame acak tidak pernah sama dengan sebelumnya, semua muncul', () => {
  const r = makeRand(4), seen = new Set();
  let last = null;
  for (let i = 0; i < 300; i++) { const id = pickGame(r, last); assert.notEqual(id, last); seen.add(id); last = id; }
  assert.equal(seen.size, 6);
});

test('audit: kartu Usil di tumpukan (jumlah seperti Begal), teks sesuai intensitas', () => {
  assert.equal(JURUS.AUDIT.kind, 'attack'); assert.equal(JURUS.AUDIT.tag, 'USIL');
  for (const lvl of ['santai', 'normal', 'brutal']) {
    const d = buildDeck(lvl);
    assert.equal(d.filter(c => c === 'AUDIT').length, d.filter(c => c === 'BEGAL').length, lvl);
  }
  assert.match(cardDesc('AUDIT', 'brutal'), /mundur 8 petak/);
  assert.match(cardDesc('AUDIT', 'santai'), /mundur 3 petak/);
});

// ---------- engine ----------

const PLAY = (p, target) => ({ type: 'PLAY_CARD', p, card: 'AUDIT', target });
const startAudit = (o = {}) => {
  const s = game({ players: [{ pos: 30, cards: ['AUDIT'] }, { pos: 40, ...(o.target ?? {}) }, { pos: 20 }], ...(o.state ?? {}) });
  if (o.settings) Object.assign(s.settings, o.settings);
  if (o.next) s.auditNext = o.next;
  return apply(s, PLAY(0, 1), makeRand(o.seed ?? 1));
};

test('audit engine: sasaran = lawan yang belum finis dan tidak di petak 1', () => {
  const s = game({ players: [{ pos: 30, cards: ['AUDIT'] }, { pos: 40 }, { pos: 1 }, { pos: 100 }] });
  assert.deepEqual(validTargets(s, 0, 'AUDIT'), [1]);
});

test('audit engine: kartu memulai minigame untuk sasaran; jawaban rahasia di view semua orang', () => {
  const { state, events } = startAudit({ next: 'urut' });
  const ev = ofType(events, 'audit')[0];
  assert.equal(ev.p, 1); assert.equal(ev.by, 0); assert.equal(ev.game, 'urut');
  assert.equal(state.pending.kind, 'audit'); assert.equal(state.pending.p, 1);
  assert.equal(state.pending.ret.kind, 'turn'); assert.equal(state.pending.ret.p, 0); assert.equal(state.pending.ret.cardUsed, true);
  assert.equal(state.lastAudit, 'urut');
  assert.ok(state.pending.ans);
  for (const seat of [0, 1, 2, null]) {
    const v = viewFor(state, seat);
    assert.equal(v.pending.ans, undefined, `kursi ${seat}`);
    assert.deepEqual(v.pending.q, state.pending.q);
  }
  assert.equal(state.auditNext, undefined);
});

test('audit engine: benar → aman; salah → mundur sesuai intensitas; giliran penyerang lanjut', () => {
  for (const [lvl, back] of [['santai', 3], ['normal', 5], ['brutal', 8]]) {
    const { state } = startAudit({ settings: { intensity: lvl }, next: 'cek' });
    const ans = state.pending.ans, wrong = (ans + 1) % 4;
    const ok = apply(state, { type: 'ANSWER', p: 1, answer: ans }, makeRand(2));
    const r = ofType(ok.events, 'audit_result')[0];
    assert.equal(r.ok, true); assert.equal(ok.state.players[1].pos, 40); assert.equal(ok.state.players[1].stats.auditLolos, 1);
    assert.equal(ok.state.pending.kind, 'turn'); assert.equal(ok.state.pending.p, 0); assert.equal(ok.state.pending.cardUsed, true);
    const bad = apply(state, { type: 'ANSWER', p: 1, answer: wrong }, makeRand(2));
    const rb = ofType(bad.events, 'audit_result')[0];
    assert.deepEqual([rb.ok, rb.given, rb.ans, rb.from, rb.to], [false, wrong, ans, 40, 40 - back]);
    assert.equal(bad.state.players[1].pos, 40 - back, lvl);
    assert.equal(bad.state.players[1].stats.auditGagal, 1);
    assert.equal(bad.state.pending.p, 0);
  }
});

test('audit engine: TIMEOUT = gagal; jawaban tidak sah / dari orang lain ditolak', () => {
  const { state } = startAudit({ next: 'koin' });
  const t = apply(state, { type: 'TIMEOUT', p: 1 }, makeRand(2));
  const r = ofType(t.events, 'audit_result')[0];
  assert.equal(r.ok, false); assert.equal(r.timeout, true); assert.equal(t.state.players[1].pos, 35);
  assert.throws(() => apply(state, { type: 'ANSWER', p: 0, answer: 0 }, makeRand(2)), /not_your_turn/);
  assert.throws(() => apply(state, { type: 'ANSWER', p: 1, answer: 9 }, makeRand(2)), /bad_action/);
  assert.throws(() => apply(state, { type: 'ANSWER', p: 1 }, makeRand(2)), /bad_action/);
  assert.throws(() => apply(state, { type: 'ROLL', p: 0 }, makeRand(2)), /not_your_turn/, 'penyerang menunggu');
});

test('audit engine: Orang Dalam membatalkan, Ruqyah memantulkan ke pengirim', () => {
  const cancel = startAudit({ target: { cards: ['ORDAL'] } });
  assert.equal(cancel.state.pending.kind, 'defend');
  const c = apply(cancel.state, { type: 'DEFEND', p: 1, card: 'ORDAL' }, makeRand(3));
  assert.equal(ofType(c.events, 'audit').length, 0);
  assert.equal(c.state.pending.kind, 'turn'); assert.equal(c.state.pending.p, 0);
  const withRuqyah = structuredClone(cancel.state);
  withRuqyah.players[1].cards = ['RUQYAH'];
  const refl = apply(withRuqyah, { type: 'DEFEND', p: 1, card: 'RUQYAH' }, makeRand(3));
  assert.equal(refl.state.pending.kind, 'audit');
  assert.equal(refl.state.pending.p, 0, 'penyerang yang main minigame');
  assert.equal(ofType(refl.events, 'audit')[0].by, 1);
});

test('audit engine: game bot memakai Audit dan selesai', () => {
  let audits = 0, results = 0;
  for (let g = 0; g < 10; g++) {
    let s = game({ players: [{}, {}, {}, {}].map(() => ({ bot: true })) });
    s.players.forEach(p => { p.cards = ['AUDIT']; });
    const r = makeRand(50 + g);
    for (let i = 0; i < 6000 && !s.over; i++) {
      const out = apply(s, chooseAction(s, s.pending.p, r), r);
      audits += ofType(out.events, 'audit').length; results += ofType(out.events, 'audit_result').length;
      s = out.state;
    }
    assert.ok(s.over);
  }
  assert.ok(audits > 0); assert.equal(audits, results);
});

// ---------- host (server otoritatif) ----------

function client(net) {
  const conn = net.connect();
  const c = { conn, msgs: [], seat: null };
  conn.onMessage(m => {
    c.msgs.push(m);
    if (m.type === MSG.WELCOME) c.seat = m.seat;
    if (m.type === MSG.PING) conn.send({ type: MSG.PONG });
  });
  c.hello = (o = {}) => conn.send({ type: MSG.HELLO, version: VERSION, name: 'X', avatar: '🙂', ...o });
  c.all = type => c.msgs.filter(m => m.type === type);
  c.last = type => c.all(type).at(-1);
  c.intent = action => conn.send({ type: MSG.INTENT, action });
  return c;
}

// Kursi 0 = Host (manusia), 1 = Ani (manusia), 2 = bot; host langsung memasang kartu & posisi (white-box).
function world({ botDelayMs = HOST.botDelayMs } = {}) {
  const net = createMemoryNet(), clock = fakeClock();
  const host = new HostSession({ transport: net.hostTransport, clock, rand: makeRand(9), botDelayMs, code: 'ABCDEF' });
  const owner = client(net); owner.hello({ name: 'Host' });
  const ani = client(net); ani.hello({ name: 'Ani' });
  host.addBot();
  host.setSettings({ turnSec: 30 });
  host.start();
  const s = host.state;
  s.turn = 0; s.pending = { kind: 'turn', p: 0, cardUsed: false, then: null };
  s.players.forEach((p, i) => { p.pos = 30 + i * 5; p.cards = []; });
  return { net, clock, host, owner, ani };
}

test('audit host: semua (termasuk penonton) melihat soal tanpa kunci; hasil + batas waktu dijaga server', () => {
  const w = world();
  const spec = client(w.net); spec.hello({ name: 'Nonton' });
  w.host.state.players[0].cards = ['AUDIT'];
  w.host.state.auditNext = 'stempel';
  w.owner.intent(PLAY(0, 1));
  const st = w.host.state;
  assert.equal(st.pending.kind, 'audit');
  for (const c of [w.owner, w.ani, spec]) {
    const v = c.last(MSG.STATE).state;
    assert.equal(v.pending.kind, 'audit'); assert.equal(v.pending.game, 'stempel');
    assert.equal(v.pending.ans, undefined, 'kunci jawaban tidak dikirim');
  }
  const ms = auditMs('stempel') + AUDIT_TIME.graceMs;
  assert.equal(w.ani.last(MSG.STATE).timerMs, ms);
  // penonton dan pemain lain tidak bisa menjawab
  spec.intent({ type: 'ANSWER', p: 1, answer: st.pending.ans });
  w.owner.intent({ type: 'ANSWER', p: 1, answer: st.pending.ans });
  assert.equal(w.host.state.pending.kind, 'audit');
  // LIVE: ketukan sasaran diteruskan ke semua; dari orang lain diabaikan
  w.ani.conn.send({ type: MSG.LIVE, picks: [2] });
  w.owner.conn.send({ type: MSG.LIVE, picks: [3] });
  assert.deepEqual(spec.all(MSG.LIVE).map(m => [m.seat, m.kind, m.picks]), [[1, 'audit', [2]]]);
  // waktu habis (setelah animasi: tidak ada klien yang mengirim SEEN di tes ini → mulai langsung)
  w.clock.advance(ms - 1);
  assert.equal(w.host.state.pending.kind, 'audit', 'belum habis');
  w.clock.advance(1);
  assert.equal(w.host.state.pending.kind, 'turn');
  assert.equal(w.host.state.players[1].pos, 30, 'timeout = gagal, mundur 5');
  assert.equal(w.host.state.players[1].idleTurns, 0, 'tidak dihitung AFK');
  const res = spec.all(MSG.STATE).flatMap(m => m.events).find(e => e.type === 'audit_result');
  assert.equal(res.timeout, true);
  // jawaban terlambat ditolak (pending sudah bukan audit)
  w.ani.intent({ type: 'ANSWER', p: 1, answer: 0 });
  assert.equal(w.host.state.players[1].pos, 30);
});

test('audit host: jawaban benar dalam waktu → aman', () => {
  const w = world();
  w.host.state.players[0].cards = ['AUDIT'];
  w.host.state.auditNext = 'urut';
  w.owner.intent(PLAY(0, 1));
  w.clock.advance(3000);
  w.ani.intent({ type: 'ANSWER', p: 1, answer: w.host.state.pending.ans });
  assert.equal(w.host.state.pending.kind, 'turn');
  assert.equal(w.host.state.players[1].pos, 35);
  assert.equal(w.host.state.players[1].stats.auditLolos, 1);
});

test('audit host: bot menjawab setelah 2–5 detik; sasaran manusia autopilot / putus = timeout', () => {
  const w = world();
  w.host.state.players[0].cards = ['AUDIT'];
  w.host.state.auditNext = 'cek';
  w.owner.intent(PLAY(0, 2));
  w.clock.advance(HOST.auditBotMinMs - 1);
  assert.equal(w.host.state.pending.kind, 'audit', 'bot belum menjawab sebelum 2 detik');
  w.clock.advance(HOST.auditBotMaxMs - HOST.auditBotMinMs + 1);
  assert.equal(w.host.state.pending.kind, 'turn', 'bot menjawab paling lama 5 detik');

  const w2 = world();
  w2.host.state.players[0].cards = ['AUDIT'];
  w2.host.state.players[1].autopilot = true;
  w2.host.state.auditNext = 'cek';
  w2.owner.intent(PLAY(0, 1));
  w2.clock.advance(HOST.auditBotMaxMs + 1000);
  assert.equal(w2.host.state.pending.kind, 'audit', 'autopilot tidak menjawab (tidak dimainkan bot)');
  w2.clock.advance(auditMs('cek') + AUDIT_TIME.graceMs);
  assert.equal(w2.host.state.pending.kind, 'turn');
  assert.equal(w2.host.state.players[1].pos, 30);
});
