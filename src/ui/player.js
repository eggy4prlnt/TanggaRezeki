// player.js — pemutar events: tiap batch event dari sesi dianimasikan berurutan (antrean), lengkap dengan suara,
// toast, balon obrolan bot, kartu terbang, konfeti/asap/guncangan. Hanya tampilan: posisi, koin, jebakan, dan
// pemilik dibaca dari event lalu disamakan dengan state akhir batch. Tidak ada aturan main di sini.
//
// playEvents(events, state, ctx) → Promise (selesai saat batch ini selesai diputar).
//   ctx: { me, board, log(line), onStep?(dispState), onDone?(state) }
// Animasi giliran pemain lain memakai durasi ×0.75. Antrean panjang (klien tertinggal) dipercepat, dan
// tab tersembunyi / antrean sangat panjang / opsi `instant` (khusus dev) menerapkan event seketika.
import * as B from './board3d.js';
import * as SFX from './sfx.js';
import * as PREFS from './prefs.js';
import { describe, esc, fmtDelta } from './describe.js';
import { JURUS, NASIB, cardDesc } from '../core/cards.js';
import { rand } from './runtime.js';
import { BatchQueue } from './queue.js';
import { toastMs, pushToast } from './toastq.js';
import * as CASINO from './casino.js';
import * as AUDIT from './audit.js';

const $ = s => document.querySelector(s);
const pick = arr => arr[rand(arr.length)];

const opts = { auto: false, instant: false, autoFactor: 0.12 };
let factor = 1;               // pengali durasi untuk batch yang sedang diputar
let disp = null;              // state tampilan (salinan state terakhir, diubah per event)
const queue = new BatchQueue({ isHidden: () => document.hidden });
let hiddenWake = null;           // resolve() untuk animasi yang sedang berjalan saat tab disembunyikan
const shown = { traps: new Set(), owners: new Map(), gen: [] };

export function configure(o) { Object.assign(opts, o); }
export const displayState = () => disp;
export const speedFactor = () => factor;

// Mulai game baru / pindah sesi: state awal tanpa animasi.
export function reset(state) {
  disp = structuredClone(state);
  shown.traps.clear(); shown.owners.clear(); shown.gen = [];
  syncBoard(state);
}

const baseFactor = () => (opts.auto ? opts.autoFactor : PREFS.speed());
const sleep = ms => new Promise(r => setTimeout(r, ms * factor));

// Panggil fn saat antrean kosong (dipakai HostSession.gate: jeda bot dan timer giliran mulai setelah animasi).
// Langsung bila tab tersembunyi; pengaman 20 detik (lihat queue.js).
export const whenIdle = fn => queue.whenIdle(fn);

// Tab disembunyikan: rAF berhenti, jadi animasi yang sedang jalan tidak akan selesai. Batch itu diselesaikan
// seketika (sisa event diterapkan tanpa animasi) dan host tidak menunggu. Saat tampil lagi papan disamakan ulang
// (animasi lama yang tertinggal hanya menyentuh salinan tampilan lamanya).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenWake?.(); queue.hidden(); }
  else for (const ms of [300, 1500]) setTimeout(() => { if (disp && queue.idle) syncBoard(disp); }, ms);
});
const whenHidden = () => new Promise(r => { hiddenWake = r; });

export function playEvents(events, state, ctx) {
  return queue.push(() => run(events, state, ctx));
}

async function run(events, state, ctx) {
  const backlog = queue.backlog;
  if (!disp) reset(state);
  const prev = disp, actor = prev.pending?.p ?? prev.turn;
  // instant: true = semua batch seketika; 'others' (mode otomatis) = hanya batch giliran pemain lain seketika.
  let instant = opts.instant === true || (opts.instant === 'others' && actor !== ctx.me) || document.hidden || backlog > 6;
  factor = baseFactor() * (actor === ctx.me ? 1 : 0.75) * (backlog > 2 ? 0.5 : 1);
  B.setSpeed(factor);
  const dctx = {
    get state() { return disp; }, me: ctx.me, board: ctx.board,
    pos: p => disp.players[p].pos, trapOwner: tile => disp.traps[tile],
  };
  try {
    for (const ev of events) {
      const d = describe(ev, dctx);
      if (!d) { console.warn('[player] event tidak dikenal, dilewati:', ev?.type); continue; }
      if (d.log) ctx.log?.(d.log, ev);
      if (instant || document.hidden) { instant = true; apply(ev, ctx); continue; }
      const D = disp;
      let aborted = false;
      try {
        await Promise.race([animate(ev, d, ctx, D), whenHidden().then(() => { aborted = true; })]);
      } catch (e) { console.warn('[player] animasi gagal', ev.type, e); apply(ev, ctx); }
      hiddenWake = null;
      if (aborted) {                     // sisa batch seketika, di salinan baru (animasi yatim tetap di salinan lama)
        instant = true;
        disp = structuredClone(D);
        disp.players.forEach(q => { q.moving = false; });
        if (ev.type !== 'coins') apply(ev, ctx);
        continue;
      }
      ctx.onStep?.(disp);
    }
  } catch (e) { console.warn('[player] batch gagal diputar, langsung ke state akhir', e); }
  // Akhir batch: tampilan selalu disamakan dengan state otoritatif; galat di sini atau di onDone tidak boleh
  // menghentikan antrean (BatchQueue juga menangkapnya).
  disp = structuredClone(state);
  try { syncBoard(state); } catch (e) { console.warn('[player] sync papan gagal', e); }
  factor = baseFactor();
  B.setSpeed(factor);
  try { ctx.onDone?.(state); } catch (e) { console.warn('[player] onDone gagal', e); }
}

// ---------- penerapan seketika (tanpa animasi) ----------

function setPos(p, pos) { disp.players[p].pos = pos; }
function setPosIn(D, p, pos) { D.players[p].pos = pos; }
function apply(ev, ctx) {
  const pl = disp.players[ev.p];
  switch (ev.type) {
    case 'turn': disp.turn = ev.p; break;
    case 'move': setPos(ev.p, ev.path[ev.path.length - 1]); break;
    case 'ladder': case 'snake': case 'senggol': case 'trap': setPos(ev.p, ev.to); if (ev.type === 'trap') delete disp.traps[ev.tile]; break;
    case 'effect':
      if (ev.kind === 'santet') setPos(ev.p, ev.to);
      if (ev.kind === 'swap') { setPos(ev.p, ev.to); setPos(ev.by, ev.from); }
      if (ev.kind === 'trap_set') disp.traps[ev.tile] = ev.by;
      if (ev.kind === 'tilang') pl.skip++;
      if (ev.kind === 'reverse') pl.reverse = true;
      if (ev.kind === 'smart') pl.smart = true;
      if (ev.kind === 'smart_go') { pl.smart = false; pl.reverse = false; }
      if (ev.kind === 'parity') pl.parity = ev.choice;
      if (ev.kind === 'parity_go') pl.parity = null;
      break;
    case 'coins': pl.coins += ev.delta; break;
    case 'buy':
      if (ev.what === 'prop') disp.owners[ev.tile] = ev.p;
      break;
    case 'married': pl.married = true; break;
    case 'roulette': CASINO.spin(ev, disp, ctx.me, 1, true); break;
    case 'audit_result': AUDIT.result(ev, disp, ctx.me, 1, true); break;
    case 'newgen': pl.gen = ev.gen; pl.coins = ev.coins; setPos(ev.p, 1); pl.married = false; break;
    default: break;
  }
  if (pl && ev.type !== 'coins') syncBoard(disp, true);
}

// Samakan papan 3D dengan state: posisi bidak, jebakan, pemilik properti, tanda generasi.
function syncBoard(state, light = false) {
  B.layout(state.players);
  const traps = new Set(Object.keys(state.traps ?? {}).map(Number));
  for (const t of shown.traps) if (!traps.has(t)) { B.setTrap(t, false); shown.traps.delete(t); }
  for (const t of traps) if (!shown.traps.has(t)) { B.setTrap(t, true); shown.traps.add(t); }
  if (light) return;
  const owners = state.owners ?? {};
  for (const [t, c] of shown.owners) {
    const o = owners[t];
    if (o == null || state.players[o].color !== c) { B.setOwner(t, null); shown.owners.delete(t); }
  }
  for (const [t, o] of Object.entries(owners)) {
    const c = state.players[o].color;
    if (shown.owners.get(+t) !== c) { B.setOwner(+t, c); shown.owners.set(+t, c); }
  }
  state.players.forEach((p, i) => { if (shown.gen[i] !== p.gen) { B.setGenMark(i, p.gen); shown.gen[i] = p.gen; } });
}

// ---------- animasi per event ----------

async function animate(ev, d, ctx, D) {
  const p = ev.p, pl = D.players[p], me = ctx.me;
  const mine = p === me || ev.target === me || ev.owner === me;   // banner tentang pemain lokal tidak dibuang
  const toastD = () => d.title && toast(d.title, d.msg, d.kind, mine);
  switch (ev.type) {
    case 'turn':
      D.turn = p;
      B.focus(p);
      if (p === me && !opts.auto) SFX.play('turn');
      return sleep(150);
    case 'skip':
      toastD(); SFX.play('siren');
      return sleep(1400);
    case 'dice': {
      SFX.play('dice');
      await B.rollDice3D(ev.n, p);
      SFX.play('diceLand');
      rollBadge(ev.n);
      return sleep(550);
    }
    case 'move': {
      const to = ev.path[ev.path.length - 1];
      pl.moving = true;
      if (ev.path.length === 1 && Math.abs(to - pl.pos) > 1) await B.knock(p, to);
      else await B.hopPath(p, ev.path, () => SFX.play('hop'));
      pl.moving = false;
      setPosIn(D, p, to); B.layout(D.players);
      return;
    }
    case 'bounce':
      toastD(); SFX.play('bump');
      return sleep(300);
    case 'ladder':
      toastD(); SFX.play('ladder');
      pl.moving = true; await B.climb(p, ev.from, ev.to); pl.moving = false;
      setPosIn(D, p, ev.to); B.layout(D.players);
      SFX.play('good'); B.sparkle(p); miniConfetti(p);
      chatter(p, 'up', 'envy');
      await sleep(250);
      return B.celebrate(p);
    case 'snake': {
      toastD(); SFX.play('snake');
      const idx = ctx.board.snakes.findIndex(s => s.from === ev.from);
      pl.moving = true;
      if (idx >= 0) await B.slide(p, idx); else await B.knock(p, ev.to);
      pl.moving = false;
      setPosIn(D, p, ev.to); B.layout(D.players);
      B.camShake(0.25); SFX.play('bad');
      chatter(p, 'down', 'laugh');
      await B.squash(p);
      return sleep(300);
    }
    case 'sogok':
      toastD(); SFX.play('shield'); B.sparkle(p, 0xF6B51E);
      if (pl.bot && rand(2)) say(p, pick(LINES.sogok));
      return sleep(1000);
    case 'senggol':
      toastD(); SFX.play('bump'); B.camShake(0.15);
      if (pl.bot && rand(2)) say(p, pick(LINES.bumped));
      pl.moving = true; await B.knock(p, ev.to); pl.moving = false;
      setPosIn(D, p, ev.to); B.layout(D.players);
      return;
    case 'card_gain':
      SFX.play('card');
      if (p === me && ev.card) cardDialog({ kind: 'gain', card: ev.card, reason: ev.reason, actor: p, me, D });
      else toastD();
      return sleep(p === me ? 1100 : 700);
    case 'card_play': {
      const J = JURUS[ev.card];
      SFX.play('whoosh');
      if (J) cardDialog({ kind: 'play', card: ev.card, actor: p, target: ev.target, me, D });
      else toastD();
      if (pl.bot && J?.kind === 'attack' && rand(100) < 70) say(p, pick(LINES.attack));
      if (pl.bot && ev.card === 'PUTAR' && rand(2)) say(p, pick(LINES.putar));
      return sleep(1500);
    }
    case 'defend':
      toastD(); SFX.play('shield');
      B.sparkle(p, ev.card === 'RUQYAH' ? 0x14B8C4 : 0x24B988);
      if (pl.bot) say(p, pick(LINES.defend));
      await B.shake(p);
      return sleep(600);
    case 'effect': return animateEffect(ev, d, ctx, D);
    case 'trap':
      toastD();
      B.setTrap(ev.tile, false); shown.traps.delete(ev.tile); delete D.traps[ev.tile];
      SFX.play('trap'); B.camShake(0.3);
      chatter(p, 'down', 'laugh');
      pl.moving = true; await B.knock(p, ev.to); pl.moving = false;
      setPosIn(D, p, ev.to); B.layout(D.players);
      return B.squash(p);
    case 'nasib':
      SFX.play('card');
      toast(`❓ NASIB: ${ev.title}`, `${pl.name} ambil kartu Nasib…`, 'jur', mine);
      await sleep(700);
      SFX.play('dice');
      await B.rollDice3D(ev.roll, p);
      SFX.play('diceLand'); rollBadge(ev.roll);
      cardDialog({ kind: 'nasib', title: ev.title, roll: ev.roll, text: ev.text, actor: p, me, D });
      return sleep(900);
    case 'coins':
      pl.coins += ev.delta;
      floatText(p, `${fmtDelta(ev.delta)} 💰`, ev.delta >= 0 ? 'gain' : 'loss');
      if (d.title) { toastD(); SFX.play('bad'); } else SFX.play(ev.delta >= 0 ? 'pop' : 'bump');
      return sleep(450);
    case 'buy':
      toastD(); SFX.play('good');
      if (ev.what === 'prop') { D.owners[ev.tile] = p; B.setOwner(ev.tile, pl.color); shown.owners.set(ev.tile, pl.color); }
      B.sparkle(p, 0x24B988);
      return sleep(900);
    case 'rent':
      toastD(); SFX.play('bad');
      if (pl.bot && rand(2)) say(p, pick(LINES.rent));
      return sleep(900);
    case 'married':
      pl.married = true;
      toastD(); SFX.play('good'); B.sparkle(p, 0xFF7EB6); miniConfetti(p);
      if (pl.bot && rand(2)) say(p, pick(LINES.married));
      return sleep(1000);
    case 'retire_reject':
      toastD(); SFX.play('bad');
      if (pl.bot) say(p, pick(LINES.down));
      await B.tremble(p, 0xFF4B59);
      return sleep(400);
    case 'retire':
      toastD(); SFX.play('win');
      bigConfetti(80);
      if (pl.bot) say(p, pick(LINES.win));
      await B.celebrate(p);
      return sleep(800);
    case 'newgen':
      pl.gen = ev.gen; pl.coins = ev.coins; pl.married = false;
      toastD(); SFX.play('good');
      B.setGenMark(p, ev.gen); shown.gen[p] = ev.gen;
      pl.moving = true; await B.knock(p, 1); pl.moving = false;
      setPosIn(D, p, 1); B.layout(D.players);
      B.sparkle(p);
      return sleep(600);
    case 'roulette':     // Ruling R48: roda yang sama untuk semua; banner hasil setelah roda berhenti
      await CASINO.spin(ev, D, me, factor);
      if (!CASINO.isOpen()) toastD();   // meja masih terbuka = banner hasil sudah terlihat; toast hanya menutupi roda
      if (pl.bot) say(p, pick(ev.win ? LINES.up : LINES.down));
      return sleep(300);
    case 'audit':        // Ruling R49: overlay minigame dibuka app setelah batch selesai (pending 'audit')
      toastD(); SFX.play('siren');
      if (pl.bot && rand(2)) setTimeout(() => say(p, pick(LINES.attacked)), 500 * factor);
      return sleep(600);
    case 'audit_result':
      await AUDIT.result(ev, D, me, factor);
      toastD();
      if (pl.bot && rand(100) < 70) say(p, pick(ev.ok ? LINES.defend : LINES.down));
      return sleep(200);
    case 'over':
      toastD(); SFX.play('win');
      bigConfetti(200);
      return sleep(1800);
    default:
      return;
  }
}

async function animateEffect(ev, d, ctx, D) {
  const p = ev.p, pl = D.players[p], mine = p === ctx.me || ev.by === ctx.me;
  const toastD = () => d.title && toast(d.title, d.msg, d.kind, mine);
  const attacked = () => { if (pl.bot && rand(100) < 75) setTimeout(() => say(p, pick(LINES.attacked)), 400 * factor); };
  switch (ev.kind) {
    case 'santet':
      toastD(); SFX.play('santet'); B.smoke(p); B.camShake(0.35);
      await B.tremble(p);
      pl.moving = true; await B.knock(p, ev.to); pl.moving = false;
      setPosIn(D, p, ev.to); B.layout(D.players);
      B.smoke(p); attacked();
      return sleep(300);
    case 'tilang':
      pl.skip++;
      toastD(); SFX.play('siren'); attacked();
      await B.tremble(p, 0x2563EB);
      return sleep(300);
    case 'swap': {
      const q = D.players[ev.by];
      toastD(); SFX.play('whoosh');
      pl.moving = q.moving = true;
      await B.swap(p, ev.by);
      pl.moving = q.moving = false;
      setPosIn(D, p, ev.to); setPosIn(D, ev.by, ev.from); B.layout(D.players);
      attacked();
      return sleep(400);
    }
    case 'begal':
      toastD(); SFX.play('bad'); attacked();
      await B.tremble(p, 0x5B5F73);
      return sleep(300);
    case 'trap_set':
      D.traps[ev.tile] = ev.by; B.setTrap(ev.tile, true); shown.traps.add(ev.tile);
      toastD(); SFX.play('pop');
      return sleep(900);
    case 'smart':
      pl.smart = true;
      return sleep(300);
    case 'parity':
      pl.parity = ev.choice;
      return sleep(300);
    case 'parity_go':
      pl.parity = null;
      return;
    case 'smart_go':
      pl.smart = false; pl.reverse = false;
      toastD(); SFX.play(ev.back ? 'pop' : 'tick');
      return sleep(ev.back ? 700 : 300);
    case 'reverse':
      pl.reverse = true;
      if (ev.by === p) return sleep(300);
      toastD(); SFX.play('bad'); attacked();
      await B.tremble(p, 0xB5179E);
      return sleep(300);
    default:
      console.warn('[player] efek tidak dikenal, dilewati:', ev.kind);
  }
}

// ---------- toast: satu banner pada satu waktu (antrean, Ruling R27 di toastq.js) ----------
// Lama tampil mengikuti panjang teks (tidak ikut kecepatan animasi); antrean maks 4, yang dibuang lebih dulu banner
// yang bukan tentang pemain lokal (`mine`). Semua tetap ada di Riwayat.
const toastQ = [];
let toastBusy = false, toastSkip = null;
// urgent: balasan klik pemain (salin link, simpan gambar) — tampil sekarang, banner yang sedang tampil diakhiri.
export function toast(title, msg, kind = '', mine = false, urgent = false) {
  if (opts.instant === true || document.hidden) return;
  pushToast(toastQ, { title, msg, kind, mine: mine || urgent, urgent });
  if (!toastBusy) nextToast();
  else if (urgent) toastSkip?.();
}
// Kosongkan antrean dan akhiri banner yang sedang tampil (mis. saat layar akhir dibuka: banner lama basi).
export function clearToasts() {
  toastQ.length = 0;
  toastSkip?.();
}
async function nextToast() {
  const t = toastQ.shift();
  if (!t) { toastBusy = false; return; }
  toastBusy = true;
  const el = document.createElement('div');
  el.className = 'toast stick ' + (t.kind || '');
  el.setAttribute('role', 'status');
  el.innerHTML = `<b>${esc(t.title)}</b><small>${esc(t.msg)}</small>`;
  $('#toasts').replaceChildren(el);
  await new Promise(r => { const id = setTimeout(r, toastMs(t, toastQ.length > 0)); toastSkip = () => { clearTimeout(id); r(); }; });
  toastSkip = null;
  el.classList.add('out');
  await new Promise(r => setTimeout(r, 220));
  el.remove();
  nextToast();
}

// ---------- efek layar ----------

function rollBadge(n) {
  const sp = B.diceScreenPos(), el = document.createElement('div');
  el.className = 'rollnum'; el.textContent = n;
  el.style.left = sp.x + 'px'; el.style.top = sp.y + 'px';
  $('#labels').appendChild(el); setTimeout(() => el.remove(), 1500);
}
function floatText(i, text, cls) {
  const pos = B.screenPos(i), el = document.createElement('div');
  el.className = 'floaty ' + cls; el.textContent = text;
  el.style.left = pos.x + 'px'; el.style.top = (pos.y - 10) + 'px';
  $('#labels').appendChild(el); setTimeout(() => el.remove(), 1400);
}
// Emoji reaksi di atas bidak kursi i (dari sesi: siapa pun yang mengirim).
export function react(i, emoji) {
  if (!disp?.players[i]) return;
  const pos = B.screenPos(i), el = document.createElement('div');
  el.className = 'react'; el.textContent = emoji;
  el.style.left = (pos.x + 44) + 'px'; el.style.top = pos.y + 'px';   // di samping, tidak menutupi balon obrolan
  $('#labels').appendChild(el); setTimeout(() => el.remove(), 1700);
}

// Reaksi penonton (Ruling R47): tanpa bidak → melayang di tengah atas layar.
export function reactFree(emoji) {
  if (document.hidden) return;
  const el = document.createElement('div');
  el.className = 'react'; el.textContent = emoji;
  el.style.left = `${Math.round(innerWidth / 2 + (rand(200) - 100))}px`; el.style.top = '150px';
  $('#labels').appendChild(el); setTimeout(() => el.remove(), 1700);
}

// Balon obrolan di atas bidak (bot dan chat pemain). force: tetap tampil walau obrolan bot dimatikan.
export function say(i, text, force = false) {
  if ((!PREFS.cfg.chat && !force) || !disp?.players[i] || document.hidden) return;
  const el = document.createElement('div');
  el.className = 'bubble'; el.textContent = text;
  el.style.setProperty('--c', disp.players[i].color);
  $('#labels').appendChild(el);
  const t0 = performance.now(), life = force ? 4000 : 2800;
  (function f() {
    const pos = B.screenPos(i);
    el.style.left = pos.x + 'px'; el.style.top = (pos.y - 30) + 'px';
    if (performance.now() - t0 < life) requestAnimationFrame(f); else el.remove();
  })();
  SFX.play('pop');
}
// Pelaku (bot) dan/atau satu bot penonton berkomentar.
function chatter(p, self, others) {
  const pl = disp.players[p];
  if (pl.bot && rand(100) < 65) say(p, pick(LINES[self]));
  const watchers = disp.players.map((q, i) => i).filter(i => i !== p && disp.players[i].bot);
  if (watchers.length && rand(100) < 55) setTimeout(() => say(pick(watchers), pick(LINES[others])), 700 * factor);
}

// ---------- kartu besar (Ruling R44) ----------
// Jurus dimainkan (siapa pun), Nasib diambil (siapa pun), Jurus didapat (milik sendiri) → satu kartu besar yang TIDAK
// menutup sendiri: OKE, Esc, atau ketuk di luar. Tidak menahan animasi dan tidak menahan pemain lain. Bila beberapa
// menumpuk, yang terbaru menggantikan (yang lama tetap ada di Riwayat). Penutupan memanggil pendengar onCardClose
// (app: kirim ACK bila giliran saya menunggu kartunya ditutup, Ruling R46).
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieHtml = n => `<span class="die" aria-label="dadu ${n}">${Array.from({ length: 9 }, (_, k) =>
  `<i${PIPS[n]?.includes(k) ? '' : ' style="visibility:hidden"'}></i>`).join('')}</span>`;
const GAIN_WHY = { hiburan: 'Hiburan habis kena ular', jurus: 'Dapat dari petak Jurus', nasib: 'Hadiah dari kartu Nasib',
  beli: 'Kamu beli kartu ini', jurus_catchup: 'Bonus kejar-kejaran' };
const cdState = { open: false, stack: 0, closers: [], timer: null };
export const cardDialogOpen = () => cdState.open;
export const onCardClose = fn => { cdState.closers.push(fn); };

export function closeCardDialog() {
  if (!cdState.open) return;
  cdState.open = false; cdState.stack = 0;
  clearTimeout(cdState.timer);
  $('#cardDlg')?.classList.add('hidden');
  for (const fn of cdState.closers) { try { fn(); } catch (e) { console.warn('[kartu]', e); } }
}

function cardDialog(o) {
  const box = $('#cdBox'), root = $('#cardDlg');
  if (!box || !root || opts.instant === true || document.hidden) return;
  const D = o.D, nm = i => (i === o.me ? 'Kamu' : D.players[i]?.name ?? '?'), who = D.players[o.actor];
  const sw = i => `<span class="sw" style="background:${esc(D.players[i]?.color ?? '#999')}"></span>`;
  let card, caption, hint = '';
  if (o.kind === 'nasib') {
    const N = NASIB.find(c => c.title === o.title);
    card = `<div class="cdcard stick"><div class="h" style="background:#F6B51E;color:var(--ink)"><span>❓ KARTU NASIB</span><span>🎲 ${o.roll}</span></div>
      <div class="art" style="background:#fff4cc">${N?.icon ?? '❓'}${dieHtml(o.roll)}</div>
      <div class="tt" id="cdTitle">${esc(o.title)}</div><div class="ds">${esc(N?.text ?? '')}</div>
      <div class="res">🎲 ${o.roll} → ${esc(o.text)}</div></div>`;
    caption = `${sw(o.actor)}${esc(nm(o.actor))} ambil kartu Nasib`;
    if (o.actor === o.me) hint = 'Giliran pindah setelah kamu tekan OKE.';
  } else {
    const J = JURUS[o.card];
    if (!J) return;
    const head = o.kind === 'gain' ? `🃏 KARTU BARU · ${J.tag}` : `JURUS · ${J.tag}`;
    card = `<div class="cdcard stick"><div class="h" style="background:${J.color}"><span>${head}</span></div>
      <div class="art" style="background:${J.bg}">${J.icon}</div>
      <div class="tt" id="cdTitle">${esc(J.name)}</div><div class="ds">${esc(cardDesc(o.card, D.settings?.intensity))}</div></div>`;
    if (o.kind === 'gain') {
      caption = `Kamu dapat kartu Jurus · ${esc(GAIN_WHY[o.reason] ?? 'Kartu baru')}`;
      hint = 'Kartunya masuk ke tanganmu.';
    } else if (o.card === 'DADU') caption = `${sw(o.actor)}${esc(nm(o.actor))} pilih dadu sendiri`;
    else if (J.kind === 'self') caption = `${sw(o.actor)}${esc(nm(o.actor))} siap putar balik`;
    else caption = `${sw(o.actor)}${esc(nm(o.actor))} → ${sw(o.target)}${esc(nm(o.target))}`;
  }
  if (!who) return;
  cdState.stack = cdState.open ? cdState.stack + 1 : 0;
  box.innerHTML = `${card}<div class="cdwho">${caption}</div>${hint ? `<div class="cdhint">${hint}</div>` : ''}
    ${cdState.stack ? `<div class="cdmore">+${cdState.stack} kartu sebelumnya ada di 📜 Riwayat</div>` : ''}
    <button type="button" class="stick big yellow ok" id="cdOk">OKE</button>`;
  cdState.open = true;
  root.classList.remove('hidden');
  box.querySelector('#cdOk').onclick = () => closeCardDialog();
  const prev = document.activeElement;
  if (!prev || prev === document.body || root.contains(prev) || prev.id === 'btnRoll') box.querySelector('#cdOk').focus({ preventScroll: true });
  clearTimeout(cdState.timer);
  if (opts.auto) cdState.timer = setTimeout(closeCardDialog, 400);   // uji otomatis: tutup sendiri
}

// Ketuk di luar kartu / Esc menutup. Esc hanya bila tidak ada modal keputusan di atasnya.
document.addEventListener('pointerdown', e => {
  if (cdState.open && e.target === $('#cardDlg')) closeCardDialog();
});
document.addEventListener('keydown', e => {
  if (!cdState.open || e.key !== 'Escape' || !$('#modal')?.classList.contains('hidden')) return;
  e.preventDefault();
  closeCardDialog();
});

let confettiFn = null;
import('https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/+esm').then(m => { confettiFn = m.default; }).catch(() => {});
function miniConfetti(i) {
  if (!confettiFn || opts.auto) return;
  const p = B.screenPos(i);
  confettiFn({ particleCount: 40, spread: 70, startVelocity: 28, origin: { x: p.x / innerWidth, y: p.y / innerHeight }, scalar: 0.8 });
}
export function bigConfetti(n = 200) {
  if (!confettiFn) return;
  confettiFn({ particleCount: opts.auto ? Math.min(n, 60) : n, spread: 90 });
}

const LINES = {
  down:     ['Yah… 😭', 'Kok gini amat hidupku', 'Sabar, sabar…', 'Astagfirullah 😩', 'Mental breakdown 🫠', 'Ya Allah cobaan apa lagi'],
  laugh:    ['Wkwkwk 🤣', 'Kasian deh lu 😜', 'Rasain!', 'Ngakak 😂', 'Turut berduka 🤭', 'Makanya jangan sombong'],
  up:       ['Rezeki anak soleh 😎', 'Gacor kang! 🔥', 'Alhamdulillah 🙏', 'Ez game', 'Jalur langit ✨', 'Minggir, orang sukses lewat'],
  envy:     ['Curang ih 😤', 'Pasti pake orang dalam', 'Hoki doang 🙄', 'Iri bilang bos', 'Nepotisme nih!'],
  attack:   ['Maaf ya 😈', 'Hehe sorry bos', 'Gak ada yang abadi 😏', 'Rasakan ini!', 'Bisnis ya bisnis', 'Sini kamu!'],
  attacked: ['Awas ya kubales! 😡', 'Dendam kesumat 😤', 'Tega kamu…', 'HEH!', 'Kuingat mukamu 👀', 'Ga ada akhlak!'],
  defend:   ['Ga mempan 😎', 'Orangku banyak 😏', 'Nice try', 'Kebal, bos', 'Wleee 😝'],
  bumped:   ['Woy antri dong!', 'Senggol bacok? 😤', 'Minggir lu!'],
  win:      ['GG semua! 🏖️', 'Pensiun duluan yaa 👋', 'Selamat tinggal kantor!'],
  putar:    ['Mundur selangkah, maju seribu langkah 😎', 'Taktik, bos', 'Ular? Ogah!'],
  sogok:    ['Uang pelicin, bos 😏', 'Damai aja ya, Pak Ular', 'Wani piro? 💸'],
  rent:     ['Mahal amat sewanya 😩', 'Juragan pelit!', 'Bon dulu boleh?'],
  married:  ['Sah! 💍', 'Akhirnya laku juga 🥹', 'Undangan menyusul ya'],
};
