// hud.js — HUD layar permainan: daftar pemain, tangan kartu, timer giliran, tombol LEMPAR DADU, dan modal
// keputusan (layar akhir: endscreen.js). Semua isi dibaca dari state tersaring sesi; aksi dikirim lewat
// `send(action)` yang disuntikkan app. Kartu lawan tidak pernah ditampilkan (state hanya memuat jumlahnya).
import { JURUS, cardDesc } from '../core/cards.js';
import { validTargets } from '../core/rules/jurus.js';
import { canGamble } from '../core/rules/casino.js';
import { esc, meTag, fmtClock, playerInfo, playerDetail, decisionInfo, viewForTargets } from './describe.js';
import * as SFX from './sfx.js';
import * as PREFS from './prefs.js';
import * as B from './board3d.js';
import { TurnGate, ACT_RETRY_MS } from './turngate.js';

const $ = s => document.querySelector(s);
const DECISIONS = ['defend', 'buy_card', 'buy_prop', 'sogok'];

const H = {
  state: null, me: null, online: null, send: () => {}, deadline: null, timerOwner: null,
  modal: null,          // { kind: 'decision'|'target'|'info', key, resolve }
  onModal: null,        // pengait uji: dipanggil (kind) tiap modal keputusan tampil
  auto: null,           // mode otomatis: (pending) → action untuk diklik
  detail: null,         // kursi yang popover detailnya terbuka (Ruling R29)
};
export function configure(o) { Object.assign(H, o); }

// ---------- daftar pemain + tangan + timer ----------

export function renderHud(state, mySeat, extra = {}) {
  if (!state) return;
  H.state = state; H.me = mySeat;
  if (extra.online) H.online = extra.online;
  const pl = $('#plist');
  const turnP = state.turn;
  const frag = document.createDocumentFragment();
  state.players.forEach((p, i) => {
    const info = playerInfo(state, i, H.online);
    const d = document.createElement('div');
    d.className = 'pc stick' + (i === turnP && !state.over ? ' cur' : '') + (i === mySeat ? ' me' : '') + (p.pos === state.size ? ' win' : '');
    d.style.setProperty('--c', p.color);
    const flags = info.flags.map(f => `<span title="${f.label}">${f.icon}</span>`).join('');
    const money = info.coins != null
      ? `<span class="coin" title="Koin">💰 ${info.coins}</span>${info.debt != null ? `<span class="debt" title="Utang pinjol">🧾${info.debt}</span>` : ''}` : '';
    const reqs = info.reqs.map(r => `<span class="req${r.ok ? ' ok' : ''}" title="${r.label}${r.ok ? ' ✓' : ' (belum)'}">${r.icon}</span>`).join('');
    d.tabIndex = 0; d.setAttribute('role', 'button'); d.dataset.i = i;
    d.setAttribute('aria-label', `Detail ${p.name}`); d.setAttribute('aria-expanded', String(H.detail === i));
    if (H.detail === i) d.classList.add('open');
    d.innerHTML = `<div class="av">${esc(p.avatar)}</div>
      <div class="nm"><span class="nmt">${esc(p.name)}${i === mySeat && meTag(p.name) ? ' <em>(kamu)</em>' : ''}</span>
        <span class="ph">${info.gen ? `<b class="gen">${info.gen}</b> ` : ''}${esc(info.phase)}${flags ? ' ' + flags : ''}</span>
        </div>
      <span class="cards" title="Kartu Jurus"><i></i>${info.cards}</span><span class="pos" title="Petak">${p.pos}</span>
      ${money || reqs ? `<span class="eco">${money}${reqs ? `<span class="reqs">${reqs}</span>` : ''}</span>` : ''}`;
    frag.appendChild(d);
  });
  pl.replaceChildren(frag);
  wirePlist(pl);
  renderWallet(state, mySeat);
  if (H.detail != null) renderDetail(); else $('#pdetail')?.remove();
  const cur = state.players[turnP];
  if (cur && !state.over) {
    $('#turnName').textContent = turnP === mySeat ? 'Giliranmu!' : `Giliran ${cur.name}`;
    $('#turnPill').style.background = cur.color;
    $('#turnPill').style.color = textOn(cur.color);
  }
  state.players.forEach((p, i) => B.showLabel(i, PREFS.cfg.names && (i === turnP || !p.bot)));
  renderHand();
}

// ---------- dompet pemain lokal (Ruling R28) ----------
// Tampil hanya bila Rezeki menyala. Angka dari playerInfo (inti); tidak ada angka aturan di sini.
const REQ_NAME = { nikah: ['💍', 'Nikah'], tabungan: ['🏦', 'Tabungan'] };
let walletCoins = null;
function renderWallet(state, me) {
  const w = $('#wallet');
  if (!w) return;
  const info = me != null && state.players[me] ? playerInfo(state, me, H.online) : null;
  if (!info || info.coins == null) { w.classList.add('hidden'); walletCoins = null; return; }
  w.classList.remove('hidden');
  if (!w.firstChild) {
    w.innerHTML = `<div class="wtop"><span class="wcoin" title="Koin kamu">💰 <b id="walletN"></b> koin</span>
      <span class="wdebt" id="walletDebt" title="Utang pinjol: dicicil otomatis tiap beberapa giliran"></span></div>
      <div class="wreqs" id="walletReqs"></div>`;
  }
  const n = $('#walletN');
  if (walletCoins !== null && info.coins !== walletCoins) {
    n.classList.remove('up', 'down'); void n.offsetWidth;   // mulai ulang animasi
    n.classList.add(info.coins > walletCoins ? 'up' : 'down');
    n.onanimationend = () => n.classList.remove('up', 'down');
  }
  walletCoins = info.coins;
  n.textContent = info.coins;
  const debt = $('#walletDebt');
  debt.textContent = info.debt != null ? `🧾 Utang ${info.debt}` : '';
  debt.hidden = info.debt == null;
  const reqs = info.reqs.map(r => {
    const [icon, name] = REQ_NAME[r.key] ?? [r.icon, r.label];
    const val = r.need != null ? `${r.have}/${r.need}${r.ok ? ' ✓' : ''}` : (r.ok ? '✓' : 'belum');
    const tip = r.key === 'tabungan' ? `Syarat pensiun: koin minimal ${r.need}` : `Syarat pensiun: ${r.label}${r.ok ? ' (sudah)' : ' (belum)'}`;
    return `<span class="wreq${r.ok ? ' ok' : ''}" title="${esc(tip)}">${icon} ${name} ${val}</span>`;
  }).join('');
  const box = $('#walletReqs');
  if (box.innerHTML !== reqs) box.innerHTML = reqs;
  box.hidden = !reqs;
}

// ---------- detail pemain: klik kartu di daftar pemain (Ruling R29) ----------
// Satu popover; tutup dengan klik di luar, Esc, atau klik kartu yang sama. Isi dari playerDetail (data publik saja).
let plistWired = false;
function wirePlist(pl) {
  if (plistWired) return;
  plistWired = true;
  const toggle = el => {
    const i = +el.dataset.i, refocus = el === document.activeElement;
    H.detail = H.detail === i ? null : i;
    renderHud(H.state, H.me);
    if (refocus) document.querySelector(`#plist .pc[data-i="${i}"]`)?.focus({ preventScroll: true });
  };
  pl.addEventListener('click', e => { const el = e.target.closest('.pc'); if (el) toggle(el); });
  pl.addEventListener('keydown', e => {
    const el = e.target.closest('.pc');
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(el); }
  });
  document.addEventListener('pointerdown', e => {
    if (H.detail == null || e.target.closest?.('#plist .pc, #pdetail')) return;
    closeDetail();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && H.detail != null) closeDetail(); });
}
function closeDetail() {
  const i = H.detail;
  H.detail = null;
  $('#pdetail')?.remove();
  if (H.state) renderHud(H.state, H.me);
  document.querySelector(`#plist .pc[data-i="${i}"]`)?.focus({ preventScroll: true });
}
function renderDetail() {
  const s = H.state, i = H.detail;
  if (!s || !s.players[i] || !$('#hud') || $('#hud').classList.contains('hidden')) { H.detail = null; $('#pdetail')?.remove(); return; }
  const d = playerDetail(s, i, H.me, H.online);
  const row = (icon, label, val, cls = '') => `<li class="${cls}"><span>${icon} ${label}</span><b>${val}</b></li>`;
  const rows = [
    row('📍', esc(d.phase), `petak ${d.pos}/${d.size}`),
    row('🃏', 'Kartu Jurus', d.cards),
    ...(d.coins != null ? [row('💰', 'Koin', d.coins)] : []),
    ...(d.debt != null ? [row('🧾', 'Utang', d.debt, 'bad')] : []),
  ].join('');
  const props = d.props.length ? `<h4>Properti</h4><ul>${d.props.map(x => row('🏪', `${esc(x.name)} <small>(petak ${x.tile})</small>`, x.rent != null ? `sewa ${x.rent}` : '')).join('')}</ul>` : '';
  const reqs = d.reqs.length ? `<h4>Syarat pensiun</h4><ul>${d.reqs.map(r => {
    const [icon, name] = REQ_NAME[r.key] ?? [r.icon, r.label];
    return row(icon, name, r.need != null ? `${r.have}/${r.need}${r.ok ? ' ✓' : ''}` : (r.ok ? '✓' : 'belum'), r.ok ? 'ok' : 'no');
  }).join('')}</ul>` : '';
  const stats = d.stats.length ? `<h4>Sejauh ini</h4><ul>${d.stats.map(x => row(x.icon, x.label, x.n)).join('')}</ul>` : '';
  const html = `<div class="pdh"><span class="av" style="--c:${esc(d.color)}">${esc(d.avatar)}</span>
      <div><b>${esc(d.name)}${d.me && meTag(d.name) ? ' <em>(kamu)</em>' : ''}</b>
      <small>${[d.status, d.gen ? `Generasi ${d.gen}` : null].filter(Boolean).map(esc).join(' · ')}</small></div></div>
    ${d.flags.length ? `<p class="pdf">${d.flags.map(esc).join(' · ')}</p>` : ''}
    <ul>${rows}</ul>${props}${reqs}${stats}`;
  let el = $('#pdetail');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pdetail'; el.className = 'pdetail stick'; el.setAttribute('role', 'dialog');
    $('#hud').appendChild(el);
  }
  el.setAttribute('aria-label', `Detail ${d.name}`);
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }   // tanpa kedip bila isi sama
  const card = document.querySelector(`#plist .pc[data-i="${i}"]`);
  if (!card) return;
  const r = card.getBoundingClientRect(), h = el.offsetHeight;
  const bottomLimit = innerHeight - 210;                       // jangan menutupi tangan kartu / tombol dadu
  let top = r.top;
  if (top + h > bottomLimit) top = Math.max(8, Math.min(r.bottom, bottomLimit) - h);   // dekat bawah: balik ke atas
  el.style.left = `${Math.round(r.right + 10)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.maxHeight = `${Math.max(160, bottomLimit - 8)}px`;
}

// Warna teks yang terbaca di atas warna pemain (kuning/hijau muda → tinta gelap).
function textOn(hex) {
  const n = parseInt(String(hex).slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 165 ? '#1d2340' : '#fff';
}

// Tombol dadu/kartu mengikuti state OTORITATIF terakhir dan antrean animasi (turngate.js), bukan state tampilan
// (H.state) yang di tengah animasi masih memuat pending lama. App memanggil gateBatchStart/gateBatchDone per batch.
const gate = new TurnGate();
export const gateReset = (view = null, seq = null) => gate.reset(view, seq);
export const gateBatchStart = () => gate.batchStart();
export const gateIdle = () => gate.idle;   // tidak ada batch yang masih diputar (view = state otoritatif terakhir)
export function gateBatchDone(view, seq) { gate.batchDone(view, seq); if (H.state) renderHand(); }
const myPend = () => gate.turn(H.me);
function myTurn() { return !!myPend(); }
function markActed() {
  gate.acted();
  renderHand();
  setTimeout(() => { if (H.state) renderHand(); }, ACT_RETRY_MS + 50);   // pengaman bila STATE balasan hilang
}

function renderHand() {
  const s = H.state, me = s?.players[H.me], h = $('#hand');
  const cards = Array.isArray(me?.cards) ? me.cards : [];
  const tp = myPend();
  const canPlay = !!tp && !tp.cardUsed && !H.modal && !H.auto;
  h.replaceChildren(...cards.map(c => {
    const J = JURUS[c], b = document.createElement('button');
    b.className = 'card stick' + (J.kind !== 'defense' ? ' usable' : '');
    b.innerHTML = `<div class="h" style="background:${J.color}">JURUS · ${J.tag}</div><div class="art" style="background:${J.bg}">${J.icon}</div>
      <div class="tt">${J.name}</div><div class="ds">${cardDesc(c, s?.settings?.intensity)}</div>`;
    b.setAttribute('aria-label', `Kartu ${J.name}: ${cardDesc(c, s?.settings?.intensity)}`);
    b.disabled = J.kind === 'defense' ? !!H.modal : !canPlay;
    b.onclick = () => onCard(c);
    return b;
  }));
  const rollOn = !!tp && !H.modal && !H.auto;
  $('#btnRoll').disabled = !rollOn;
  // Ruling R50: JUDI hanya di giliran sendiri sebelum melempar dadu, sekali per giliran, Rezeki + Kasino nyala, koin ≥ 25.
  const judiOn = rollOn && canGamble(gate.view, H.me);
  $('#btnJudi').hidden = !judiOn;
  $('#btnJudi').disabled = !judiOn;
  const place = s && H.me != null ? (s.finishers ?? []).indexOf(H.me) : -1;
  $('#handHint').textContent = rollOn
    ? (tp.cardUsed ? 'Jurus sudah dipakai giliran ini. Lempar dadu!'
      : cards.some(c => JURUS[c].kind !== 'defense') ? 'Klik kartu Jurus untuk ngerjain lawan, atau langsung lempar dadu.' : '')
      + (judiOn ? ' 🎰 Mau JUDI dulu sebelum lempar dadu?' : '')
    : place >= 0 && !s.over ? `🏖️ Kamu finis ke-${place + 1}! Tonton sampai game selesai.` : '';
}

export function onJudi() {
  if (!myTurn() || H.modal || !canGamble(gate.view, H.me)) return;
  H.send({ type: 'GAMBLE', p: H.me });
  markActed();
}

export function onRoll() {
  if (!myTurn() || H.modal) return;
  H.send({ type: 'ROLL', p: H.me });
  markActed();
}

async function onCard(card) {
  const J = JURUS[card], s = gate.view ?? H.state;
  if (J.kind === 'defense') {
    await modal('info', `<h3>${J.icon} ${J.name}</h3><p>Kartu tangkisan dipakai saat kamu diserang: nanti muncul pilihan untuk menangkis.</p>`,
      [{ label: 'OKE', value: null }], { esc: null });
    return;
  }
  if (!myTurn() || myPend().cardUsed) return;
  const ts = validTargets(viewForTargets(s), H.me, card);
  let target = null;
  if (J.kind === 'self') {
    if (!ts.length) {
      await modal('info', `<h3>${J.icon} ${J.name}</h3><p>${J.name}-mu sudah aktif untuk lemparan berikutnya.</p>`, [{ label: 'OKE', value: null }], { esc: null });
      return;
    }
    if (card === 'DADU') {
      const choice = await modal('target', `<h3>${J.icon} ${J.name}</h3><p>${cardDesc(card, s.settings?.intensity)} Mau yang mana?</p>`,
        [{ label: 'GENAP (2 · 4 · 6)', value: 'genap' }, { label: 'GANJIL (1 · 3 · 5)', value: 'ganjil' }, { label: 'Batal', value: null }], { esc: null });
      if (choice == null || !myTurn() || myPend().cardUsed) return;
      H.send({ type: 'PLAY_CARD', p: H.me, card, target: H.me, choice });
      markActed();
      return;
    }
    target = await modal('target', `<h3>${J.icon} ${J.name}</h3><p>${cardDesc(card, s.settings?.intensity)}</p>`,
      [{ label: 'PAKAI', value: H.me }, { label: 'Batal', value: null }], { esc: null });
  } else {
    if (!ts.length) {
      await modal('info', `<h3>${J.icon} ${J.name}</h3><p>Tidak ada lawan yang bisa jadi sasaran.</p>`, [{ label: 'OKE', value: null }], { esc: null });
      return;
    }
    const opts = ts.sort((a, b) => s.players[b].pos - s.players[a].pos).map(i => {
      const q = s.players[i], n = Array.isArray(q.cards) ? q.cards.length : q.cards.count;
      return { label: `<span class="sw" style="background:${q.color}"></span>${esc(q.name)}<em>petak ${q.pos} · 🃏${n}</em>`, value: i };
    });
    target = await modal('target', `<h3>${J.icon} ${J.name}</h3><p>${cardDesc(card, s.settings?.intensity)} Pilih korbannya:</p>`,
      opts.concat([{ label: 'Batal', value: null }]), { esc: null });
  }
  if (target == null || !myTurn() || myPend().cardUsed) return;
  H.send({ type: 'PLAY_CARD', p: H.me, card, target });
  markActed();
}

// Timer giliran: dipasang app tiap batch selesai (timerMs dari STATE; null = bot/autopilot, tanpa timer).
export function setTimer(timerMs) {
  const s = H.state;
  H.deadline = timerMs && s && !s.over ? Date.now() + timerMs : null;
  H.timerOwner = s?.pending?.p ?? null;
  tick();
}
let lastTick = null;
export function tick() {
  const el = $('#turnTime');
  if (!H.deadline) { el.textContent = ''; return; }
  const left = Math.max(0, Math.ceil((H.deadline - Date.now()) / 1000));
  el.textContent = left + 's';
  if (H.timerOwner === H.me && left <= 5 && left > 0 && left !== lastTick) SFX.play('tick');
  lastTick = left;
  const m = $('#mbox .mtimer');
  if (m) m.textContent = `⏳ ${left} detik`;
}
export function setClock(text) { $('#clock').textContent = text; }
export { fmtClock };

// ---------- modal ----------

// kind: 'decision' | 'target' | 'info'. opts.esc: nilai saat Esc (undefined = Esc diabaikan); opts.primary: indeks
// tombol yang difokus (bawaan 0); opts.timer: tampilkan hitung mundur dari timer giliran.
export function modal(kind, html, buttons, opts = {}) {
  closeModal(undefined);
  const box = $('#mbox');
  box.innerHTML = html + (opts.timer ? '<div class="mtimer" aria-live="off"></div>' : '')
    + `<div class="${buttons.length > 2 || buttons.some(b => /<em>/.test(b.label)) ? 'opts' : 'row'}"></div>`;
  const wrap = box.lastElementChild;
  const els = buttons.map(b => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'stick' + (b.cls ? ' ' + b.cls : ''); el.innerHTML = b.label;
    if (b.aria) el.setAttribute('aria-label', b.aria);
    el.onclick = () => closeModal(b.value);
    wrap.appendChild(el);
    return el;
  });
  $('#modal').classList.remove('hidden');
  $('#modal').setAttribute('aria-label', box.querySelector('h3')?.textContent ?? 'Pilihan');
  return new Promise(resolve => {
    H.modal = { kind, key: opts.key ?? null, resolve, esc: opts.esc, buttons, els };
    renderHand();
    tick();
    (els[opts.primary ?? 0] ?? els[0])?.focus();
  });
}
export function closeModal(value) {
  const m = H.modal;
  if (!m) return;
  H.modal = null;
  $('#modal').classList.add('hidden');
  renderHand();
  m.resolve(value);
}
export const modalOpen = () => !!H.modal;

addEventListener('keydown', e => {
  const m = H.modal;
  if (!m || e.key !== 'Escape') return;
  e.preventDefault();
  if (m.esc !== undefined) closeModal(m.esc);   // modal keputusan: Esc tidak memilih apa pun
});

// ---------- modal keputusan (pending milik saya) ----------

const pendKey = p => p ? `${p.kind}:${p.p}:${p.tile ?? ''}:${p.attacker ?? ''}:${p.card ?? ''}` : '';

// Dipanggil tiap batch selesai. Menutup modal yang sudah basi (pending berubah) dan membuka modal keputusan baru.
export function syncDecision(state) {
  const pend = state.over ? null : state.pending, mine = pend && pend.p === H.me;
  const m = H.modal;
  if (m && m.kind === 'decision' && m.key !== pendKey(pend)) closeModal(undefined);
  if (m && m.kind === 'target' && !myTurn()) closeModal(null);
  if (!mine || !DECISIONS.includes(pend.kind) || (H.modal && H.modal.key === pendKey(pend))) return;
  showDecision(state, pend);
}

async function showDecision(state, pend) {
  const me = state.players[H.me], key = pendKey(pend);
  let html, buttons;
  if (pend.kind === 'defend') {
    const atk = state.players[pend.attacker], J = JURUS[pend.card];
    const mine = [...new Set(me.cards.filter(c => JURUS[c]?.kind === 'defense'))];
    html = `<h3>⚠️ Kamu diserang!</h3><p>${esc(atk.name)} pakai <b>${J.icon} ${J.name}</b> ke kamu. Mau tangkis?</p>`;
    buttons = mine.map(c => ({ label: `${JURUS[c].icon} ${JURUS[c].name}<em>${JURUS[c].desc}</em>`, value: { card: c } }))
      .concat([{ label: 'Terima nasib', value: { card: null } }]);
  } else {
    const d = decisionInfo(state, pend, H.me);
    html = `<h3>${d.title}</h3><p>${d.body}</p><p class="saldo">${d.saldo}</p>`;
    buttons = [{ label: d.yes, value: { yes: true }, cls: 'yellow' }, { label: d.no, value: { yes: false } }];
  }
  H.onModal?.(pend.kind);
  if (H.auto) {
    const act = H.auto(pend);
    setTimeout(() => {
      if (H.modal?.key !== key) return;
      const pickV = act.type === 'DEFEND' ? buttons.find(b => b.value.card === act.card) : buttons.find(b => b.value.yes === act.yes);
      closeModal((pickV ?? buttons[buttons.length - 1]).value);
    }, 350);
  }
  const v = await modal('decision', html, buttons, { key, primary: 0, timer: true });
  if (v === undefined || v === null) return;                 // ditutup karena pending berubah
  if (H.state?.pending && pendKey(H.state.pending) !== key) return;
  if (pend.kind === 'defend') H.send({ type: 'DEFEND', p: H.me, card: v.card });
  else H.send({ type: 'DECIDE', p: H.me, yes: v.yes });
}
