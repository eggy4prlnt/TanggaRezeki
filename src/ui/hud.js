// hud.js — HUD layar permainan: daftar pemain, tangan kartu, timer giliran, tombol LEMPAR DADU, modal keputusan,
// dan layar akhir minimal (#end, diperluas Task 13). Semua isi dibaca dari state tersaring sesi; aksi dikirim lewat
// `send(action)` yang disuntikkan app. Kartu lawan tidak pernah ditampilkan (state hanya memuat jumlahnya).
import { JURUS } from '../core/cards.js';
import { validTargets } from '../core/rules/jurus.js';
import { awards } from '../core/score.js';
import { esc, meTag, fmtClock, playerInfo, decisionInfo, viewForTargets } from './describe.js';
import * as SFX from './sfx.js';
import * as PREFS from './prefs.js';
import * as B from './board3d.js';

const $ = s => document.querySelector(s);
const DECISIONS = ['defend', 'buy_card', 'buy_prop', 'buy_house', 'sogok'];

const H = {
  state: null, me: null, online: null, send: () => {}, deadline: null, timerOwner: null,
  modal: null,          // { kind: 'decision'|'target'|'info', key, resolve }
  onModal: null,        // pengait uji: dipanggil (kind) tiap modal keputusan tampil
  auto: null,           // mode otomatis: (pending) → action untuk diklik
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
      ? `<span class="coin" title="Koin">💰${info.coins}</span>${info.debt != null ? `<span class="debt" title="Utang pinjol">🧾${info.debt}</span>` : ''}` : '';
    const reqs = info.reqs.map(r => `<span class="req${r.ok ? ' ok' : ''}" title="${r.label}${r.ok ? ' ✓' : ' (belum)'}">${r.icon}</span>`).join('');
    d.innerHTML = `<div class="av">${esc(p.avatar)}</div>
      <div class="nm"><span class="nmt">${esc(p.name)}${i === mySeat && meTag(p.name) ? ' <em>(kamu)</em>' : ''}</span>
        <span class="ph">${info.gen ? `<b class="gen">${info.gen}</b> ` : ''}${esc(info.phase)}${flags ? ' ' + flags : ''}</span>
        ${money || reqs ? `<span class="eco">${money}${reqs ? `<span class="reqs">${reqs}</span>` : ''}</span>` : ''}</div>
      <span class="cards" title="Kartu Jurus"><i></i>${info.cards}</span><span class="pos" title="Petak">${p.pos}</span>`;
    frag.appendChild(d);
  });
  pl.replaceChildren(frag);
  const cur = state.players[turnP];
  if (cur && !state.over) {
    $('#turnName').textContent = turnP === mySeat ? 'Giliranmu!' : `Giliran ${cur.name}`;
    $('#turnPill').style.background = cur.color;
    $('#turnPill').style.color = textOn(cur.color);
  }
  state.players.forEach((p, i) => B.showLabel(i, PREFS.cfg.names && (i === turnP || !p.bot)));
  renderHand();
}

// Warna teks yang terbaca di atas warna pemain (kuning/hijau muda → tinta gelap).
function textOn(hex) {
  const n = parseInt(String(hex).slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 165 ? '#1d2340' : '#fff';
}

function myTurn() {
  const s = H.state;
  return !!s && !s.over && s.pending?.kind === 'turn' && s.pending.p === H.me;
}

function renderHand() {
  const s = H.state, me = s?.players[H.me], h = $('#hand');
  const cards = Array.isArray(me?.cards) ? me.cards : [];
  const canPlay = myTurn() && !s.pending.cardUsed && !H.modal && !H.auto;
  h.replaceChildren(...cards.map(c => {
    const J = JURUS[c], b = document.createElement('button');
    b.className = 'card stick' + (J.kind !== 'defense' ? ' usable' : '');
    b.innerHTML = `<div class="h" style="background:${J.color}">JURUS · ${J.tag}</div><div class="art" style="background:${J.bg}">${J.icon}</div>
      <div class="tt">${J.name}</div><div class="ds">${J.desc}</div>`;
    b.setAttribute('aria-label', `Kartu ${J.name}: ${J.desc}`);
    b.disabled = J.kind === 'defense' ? !!H.modal : !canPlay;
    b.onclick = () => onCard(c);
    return b;
  }));
  const rollOn = myTurn() && !H.modal && !H.auto;
  $('#btnRoll').disabled = !rollOn;
  $('#handHint').textContent = rollOn
    ? (s.pending.cardUsed ? 'Jurus sudah dipakai giliran ini. Lempar dadu!'
      : cards.some(c => JURUS[c].kind !== 'defense') ? 'Klik kartu Jurus untuk ngerjain lawan, atau langsung lempar dadu.' : '')
    : '';
}

export function onRoll() {
  if (!myTurn() || H.modal) return;
  H.send({ type: 'ROLL', p: H.me });
  $('#btnRoll').disabled = true;
  $('#handHint').textContent = '';
}

async function onCard(card) {
  const J = JURUS[card], s = H.state;
  if (J.kind === 'defense') {
    await modal('info', `<h3>${J.icon} ${J.name}</h3><p>Kartu tangkisan dipakai saat kamu diserang: nanti muncul pilihan untuk menangkis.</p>`,
      [{ label: 'OKE', value: null }], { esc: null });
    return;
  }
  if (!myTurn() || s.pending.cardUsed) return;
  const ts = validTargets(viewForTargets(s), H.me, card);
  let target = null;
  if (J.kind === 'self') {
    if (!ts.length) {
      await modal('info', `<h3>${J.icon} ${J.name}</h3><p>Lemparanmu berikutnya memang sudah jalan mundur.</p>`, [{ label: 'OKE', value: null }], { esc: null });
      return;
    }
    target = await modal('target', `<h3>${J.icon} ${J.name}</h3><p>${J.desc} Berguna untuk kabur dari ular di depan, atau mundur ke kaki tangga di belakang.</p>`,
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
    target = await modal('target', `<h3>${J.icon} ${J.name}</h3><p>${J.desc} Pilih korbannya:</p>`,
      opts.concat([{ label: 'Batal', value: null }]), { esc: null });
  }
  if (target == null || !myTurn() || H.state.pending.cardUsed) return;
  H.send({ type: 'PLAY_CARD', p: H.me, card, target });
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

// ---------- layar akhir minimal (#end; Task 13 memperluas) ----------

export function showEnd(state, me, { onLeave } = {}) {
  let el = $('#end');
  if (!el) { el = document.createElement('section'); el.id = 'end'; el.className = 'screen'; document.body.appendChild(el); }
  const r = state.result ?? { ranking: [], reason: 'finish' };
  const win = state.players[r.winner ?? r.ranking[0]?.p];
  const aw = awards(state);
  const min = Math.floor((state.elapsedMs || 0) / 60000);
  el.innerHTML = `<div class="menu-card stick end-card" role="dialog" aria-labelledby="endTitle">
    <h2 id="endTitle">🏆 ${win ? esc(win.name) : '—'} ${r.reason === 'time' ? 'memimpin saat waktu habis!' : 'menang!'}</h2>
    <p class="tag">${r.reason === 'time' ? 'Batas waktu habis.' : 'Pensiun dengan tenang.'} Durasi ${min} menit · ${state.round} ronde.</p>
    <ol class="rank">${r.ranking.map(({ p, total }, k) => {
      const q = state.players[p];
      return `<li class="${p === me ? 'me' : ''}"><b>${k + 1}.</b> <span class="sw" style="background:${q.color}"></span>${esc(q.name)}${p === me ? meTag(q.name) : ''}
        <em>petak ${q.pos}${state.settings.generations > 1 ? ` · G${q.gen}` : ''} · ${total} poin</em></li>`;
    }).join('')}</ol>
    ${aw.length ? `<div class="awards">${aw.map(a => `<div class="award"><b>${esc(a.title)}</b><span>${esc(state.players[a.p].name)} · ${esc(a.why)}</span></div>`).join('')}</div>` : ''}
    <button type="button" class="stick big yellow" id="btnAgain">🔁 MAIN LAGI</button>
  </div>`;
  el.classList.remove('hidden');
  const btn = el.querySelector('#btnAgain');
  btn.onclick = () => onLeave?.();
  btn.focus();
  return el;
}
