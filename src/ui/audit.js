// audit.js — overlay minigame kartu Audit (Ruling R49/R49b), ditonton langsung semua pemain dan penonton.
// Pending 'audit' → overlay terbuka untuk semua: judul minigame, siapa mengaudit siapa, hitung mundur, soalnya.
// Hanya sasaran yang bisa menjawab (ANSWER lewat sesi); ketukan Urutkan Nominal dikirim LIVE supaya terlihat langsung.
// Event 'audit_result' (antrean animasi) → jawaban sasaran + jawaban benar + LOLOS/GAGAL, lalu overlay tertutup.
// Renderer tiap minigame di src/ui/audit/<id>.js (render(root, q, api) → kontrol). Menambah minigame: satu renderer +
// satu baris di RENDER. Waktu dan nama dibaca dari core/audit (server yang menjaga batas waktu sebenarnya).
import { gameById, AUDIT_TIME } from '../core/audit/index.js';
import { effectValues } from '../core/cards.js';
import { esc } from './describe.js';
import * as SFX from './sfx.js';
import * as cek from './audit/cek.js';
import * as palsu from './audit/palsu.js';
import * as urut from './audit/urut.js';
import * as stempel from './audit/stempel.js';
import * as koin from './audit/koin.js';
import * as ttd from './audit/ttd.js';

const RENDER = { cek, palsu, urut, stempel, koin, ttd };

const S = { root: null, key: null, closedKey: null, ctl: null, mine: false, start: 0, timer: null, answered: false, game: null,
  seat: null, ctx: null, hooks: { send: () => {}, live: () => {}, auto: null } };
export function configure(h) { Object.assign(S.hooks, h); }
export const isOpen = () => !!S.root && !S.root.classList.contains('hidden');

function ensureRoot() {
  if (S.root) return S.root;
  const r = document.createElement('div');
  r.id = 'audit'; r.className = 'hidden';
  r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'false'); r.setAttribute('aria-labelledby', 'auTitle');
  document.body.appendChild(r);
  addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen() && !S.mine) { e.preventDefault(); close(true); } });
  S.root = r;
  return r;
}

const pkey = p => (p?.kind === 'audit' ? `${p.p}:${p.by}:${p.game}:${JSON.stringify(p.q).length}:${JSON.stringify(p.q).slice(0, 60)}` : null);
const nm = (i, me) => (i === me ? 'Kamu' : S.ctx?.players?.[i]?.name ?? '?');
const sw = i => `<span class="sw" style="background:${esc(S.ctx?.players?.[i]?.color ?? '#999')}"></span>`;

function close(byViewer = false) {
  if (!S.root) return;
  if (byViewer && S.key) S.closedKey = S.key;
  S.root.classList.add('hidden');
  clearInterval(S.timer); S.timer = null;
}

// Dipanggil app tiap batch selesai.
export function sync(view, me) {
  S.ctx = view;
  const pend = view && !view.over ? view.pending : null, key = pkey(pend);
  if (!key) { if (S.key && !S.showingResult) close(); S.key = null; return; }
  if (key === S.key) return;
  open(pend, me, key);
}

function open(pend, me, key) {
  const g = gameById(pend.game), r = ensureRoot();
  S.key = key; S.game = g; S.seat = pend.p; S.mine = pend.p === me && me != null; S.answered = false; S.showingResult = false;
  S.start = Date.now();
  const back = effectValues(S.ctx?.settings?.intensity).audit;
  r.innerHTML = `<div class="au-box stick${S.mine ? ' mine' : ''}">
    <div class="au-head"><span class="au-tag">🧾 AUDIT</span><h3 id="auTitle">${g.icon} ${esc(g.name)}</h3>
      <button type="button" class="stick sm au-x" aria-label="Tutup">✕</button></div>
    <div class="au-who">${sw(pend.by)}${esc(nm(pend.by, me))} mengaudit ${sw(pend.p)}${esc(nm(pend.p, me))}${S.mine ? '!' : ''}</div>
    <p class="au-help">${esc(g.help)} ${S.mine ? `Salah atau kehabisan waktu = mundur ${back} petak.` : '👀 Kamu menonton.'}</p>
    <div class="au-bar"><i></i><span class="au-left"></span></div>
    <div class="au-game"></div><div class="au-res" aria-live="polite"></div></div>`;
  r.querySelector('.au-x').hidden = S.mine;
  r.querySelector('.au-x').onclick = () => close(true);
  const api = {
    interactive: S.mine,
    pick: ans => {
      if (!S.mine || S.answered || phase() !== 'answer') return;
      S.answered = true;
      S.ctl?.enable?.(false);
      S.ctl?.showLive?.(Array.isArray(ans) ? ans : [ans]);
      if (!Array.isArray(ans)) S.hooks.live({ picks: [ans] });
      S.hooks.send({ type: 'ANSWER', answer: ans });
      SFX.play('pop');
      r.querySelector('.au-res').innerHTML = '<b class="au-wait">Jawaban terkirim…</b>';
    },
    live: picks => S.hooks.live({ picks }),
  };
  S.ctl = RENDER[g.id].render(r.querySelector('.au-game'), pend.q, api);
  if (g.memorizeMs) S.ctl.enable?.(false);
  clearInterval(S.timer);
  S.timer = setInterval(tick, 100);
  tick();
  if (S.closedKey !== key) r.classList.remove('hidden');
  SFX.play(S.mine ? 'siren' : 'card');
  if (S.mine && S.hooks.auto) setTimeout(() => { if (S.key === key && !S.answered) { S.answered = true; S.hooks.send(S.hooks.auto()); } }, 300 + g.memorizeMs);
}

function phase() {
  const t = Date.now() - S.start, m = S.game?.memorizeMs ?? 0;
  return t < m ? 'memorize' : t < m + AUDIT_TIME.answerMs ? 'answer' : 'over';
}

let lastSec = null;
function tick() {
  if (!S.root || !S.game) return;
  const t = Date.now() - S.start, m = S.game.memorizeMs, ph = phase();
  const bar = S.root.querySelector('.au-bar i'), left = S.root.querySelector('.au-left');
  if (!bar) return;
  if (ph === 'memorize') {
    bar.style.width = `${100 - (t / m) * 100}%`; bar.parentElement.className = 'au-bar memo';
    left.textContent = `👀 Hafalkan! ${Math.ceil((m - t) / 1000)}`;
    return;
  }
  if (S.root.querySelector('.au-bar.memo')) { S.ctl?.cover?.(); S.ctl?.enable?.(!S.answered); bar.parentElement.className = 'au-bar'; }
  const rest = Math.max(0, m + AUDIT_TIME.answerMs - t), sec = Math.ceil(rest / 1000);
  bar.style.width = `${(rest / AUDIT_TIME.answerMs) * 100}%`;
  bar.parentElement.classList.toggle('low', rest <= 3000);
  left.textContent = ph === 'over' ? '⌛ Waktu habis!' : `⏳ ${sec} detik`;
  if (S.mine && !S.answered && sec <= 3 && sec > 0 && sec !== lastSec) SFX.play('tick');
  lastSec = sec;
  if (ph === 'over') { S.ctl?.enable?.(false); clearInterval(S.timer); S.timer = null; }
}

// LIVE: ketukan sasaran (Urutkan Nominal / pilihan yang baru dikirim).
export function onLive(m) {
  if (m.kind !== 'audit' || m.seat !== S.seat || S.mine || !S.ctl) return;
  S.ctl.showLive?.(m.picks ?? []);
}

// Event 'audit_result' dari antrean animasi: tampilkan hasil ±2,6 detik lalu tutup. Bila overlay belum pernah dibuka
// (mis. state melompat), buka dulu dari data event.
export async function result(ev, D, me, factor = 1, instant = false) {
  S.ctx = D;
  if (instant || document.hidden) { close(); S.key = null; return; }
  const key = S.key;
  if (key && S.closedKey === key) { S.key = null; S.ctl = null; return; }   // penonton sudah menutup tampilannya
  if (!S.ctl || S.seat !== ev.p || S.game?.id !== ev.game) {
    open({ kind: 'audit', p: ev.p, by: ev.by, game: ev.game, q: D.pending?.q ?? ev.q }, me, '__r' + Date.now());
    if (!D.pending?.q && !ev.q) return;
  }
  S.showingResult = true;
  clearInterval(S.timer); S.timer = null;
  S.ctl?.reveal?.(ev.given, ev.ans);
  const r = S.root, back = ev.from - ev.to;
  const who = nm(ev.p, me);
  r.querySelector('.au-bar').className = 'au-bar done';
  r.querySelector('.au-left').textContent = ev.timeout ? '⌛ Waktu habis!' : '✔ Dijawab';
  r.querySelector('.au-res').innerHTML = ev.ok
    ? `<div class="au-out win"><b>✅ LOLOS AUDIT!</b><span>${esc(who)} aman, tidak mundur.</span></div>`
    : `<div class="au-out lose"><b>❌ ${ev.timeout ? 'KEHABISAN WAKTU!' : 'SALAH!'}</b><span>${esc(who)} mundur ${back} petak${back ? ` ke ${ev.to}` : ''}.</span></div>`;
  SFX.play(ev.ok ? 'good' : 'bad');
  await new Promise(res => setTimeout(res, Math.max(1600, 2600 * factor)));
  S.showingResult = false;
  if (S.key === key || key == null) { close(); S.key = null; S.ctl = null; }
}

export function reset() { close(); S.key = null; S.closedKey = null; S.ctl = null; S.showingResult = false; }
