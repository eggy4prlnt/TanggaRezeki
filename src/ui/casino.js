// casino.js — meja rolet petak Kasino (Ruling R48), dibagikan langsung ke semua pemain dan penonton.
// - Pending 'casino' milik saya: pilih jumlah (25/50/100, hanya yang terjangkau), ketuk taruhan di meja, PUTAR / Nggak main.
//   Pilihan yang sedang disusun dikirim lewat sesi.live → pemain lain melihat chip-nya bergerak (LIVE dari server).
// - Pending 'casino' orang lain: meja yang sama, hanya lihat; boleh ditutup (✕) untuk ronde ini.
// - Event 'roulette' (dari server, sama untuk semua): roda berputar ke angka hasil, lalu banner hasil. Penjudi menutup
//   hasilnya dengan OKE → ACK (Ruling R46, app.maybeAck); yang lain tertutup sendiri beberapa detik kemudian.
// Meja digambar SVG gaya stiker (felt hijau, garis tinta, font Nunito). ≤ 600 px: meja tegak (3 kolom × 12 baris) dengan
// panel di sampingnya; lebih lebar: meja mendatar seperti meja kasino sungguhan. Tidak ada aturan di sini: taruhan sah,
// bayaran, dan warna dibaca dari core/roulette.js.
import { BETS, BET_TYPES, WHEEL, DOUBLE_ZERO, numLabel, colorOf, betText, settle, WIN_CAP } from '../core/roulette.js';
import { esc } from './describe.js';
import * as SFX from './sfx.js';

const $ = s => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const FELT = '#1f8a4c', FELT2 = '#187340', INK = '#1d2340', RED = '#FF4B59', GOLD = '#F6B51E';
const COLOR = { red: RED, black: INK, green: '#24B988' };

const S = {
  root: null, mode: null,       // mode: 'bet' (pending casino) | 'spin' (animasi/hasil)
  key: null, closedKey: null,   // pending yang sedang ditampilkan / yang ditutup penonton
  seat: null, mine: false, stake: null, bet: null, stakes: [],
  vertical: false, rot: 0, deadline: null, timer: null,
  resultOpen: false, closers: [], ctx: null,
  hooks: { send: () => {}, live: () => {}, auto: null },
};

export function configure(h) { Object.assign(S.hooks, h); }
export const onClose = fn => { S.closers.push(fn); };
// Hasil putaran saya masih terbuka (menunggu OKE): app menunda ACK sampai ditutup.
export const resultOpenForMe = () => S.resultOpen && S.mine;
export const isOpen = () => !!S.root && !S.root.classList.contains('hidden');

// ---------- tata letak meja ----------
// Koordinat logis: a = sepanjang meja (baris angka 0..11; 0/00 di a ∈ [-1,0]; kolom 2to1 di a ∈ [12,13]),
// b = melintang (kolom angka 0..2; lusin di b ∈ [-1,0]; taruhan luar di b ∈ [-2,-1]).
const U = 48;
function P(a, b) {
  return S.vertical ? [(b + 2) * U, (a + 1) * U] : [(a + 1) * U, (3 - b) * U];
}
function R(a0, a1, b0, b1) {
  const [x0, y0] = P(a0, b0), [x1, y1] = P(a1, b1);
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
}
const W = () => (S.vertical ? 5 * U : 14 * U), H = () => (S.vertical ? 14 * U : 5 * U);
const numAt = n => (n === 0 ? [-0.5, 0.75] : n === DOUBLE_ZERO ? [-0.5, 2.25] : [Math.floor((n - 1) / 3) + 0.5, ((n - 1) % 3) + 0.5]);

// Titik ketuk tiap taruhan (koordinat logis) + jari-jari.
function hotspots() {
  const out = [];
  const add = (key, a, b, r = 0.22) => BETS.has(key) && out.push({ key, a, b, r });
  for (let n = 0; n <= 37; n++) { const [a, b] = numAt(n); add(`n:${n}`, a, b, n === 0 || n === DOUBLE_ZERO ? 0.6 : 0.36); }
  for (let r = 0; r < 12; r++) for (let c = 0; c < 3; c++) {
    const n = 3 * r + c + 1;
    if (c < 2) add(`sp:${n}-${n + 1}`, r + 0.5, c + 1);
    if (r < 11) add(`sp:${n}-${n + 3}`, r + 1, c + 0.5);
    if (r < 11 && c < 2) add(`c:${n}-${n + 1}-${n + 3}-${n + 4}`, r + 1, c + 1, 0.2);
  }
  for (let r = 0; r < 12; r++) add(`st:${3 * r + 1}-${3 * r + 2}-${3 * r + 3}`, r + 0.5, 0, 0.2);
  for (let r = 0; r < 11; r++) add(`sx:${[1, 2, 3, 4, 5, 6].map(k => 3 * r + k).join('-')}`, r + 1, 0, 0.18);
  add('sp:0-37', -0.5, 1.5, 0.22);
  add('f:0-1-2-3-37', 0, 0, 0.18);
  add('sp:0-1', 0, 0.5, 0.16); add('st:0-1-2', 0, 1, 0.15); add('sp:0-2', 0, 1.33, 0.14);
  add('sp:2-37', 0, 1.67, 0.14); add('st:2-3-37', 0, 2, 0.15); add('sp:3-37', 0, 2.5, 0.16);
  return out;
}

// Kotak luar (lusin, kolom, 1–18 dst.): [key, a0, a1, b0, b1, label, warna?]
function outsideBoxes() {
  const out = [];
  for (let d = 1; d <= 3; d++) out.push([`dz:${d}`, (d - 1) * 4, d * 4, -1, 0, `${12 * d - 11}–${12 * d}`]);
  for (let c = 1; c <= 3; c++) out.push([`col:${c}`, 12, 13, c - 1, c, '2:1']);
  const six = [['low', '1–18'], ['even', 'GENAP'], ['red', '◆'], ['black', '◆'], ['odd', 'GANJIL'], ['high', '19–36']];
  six.forEach(([k, l], i) => out.push([k, i * 2, i * 2 + 2, -2, -1, l, k === 'red' ? RED : k === 'black' ? INK : null]));
  return out;
}

const el = (tag, attrs = {}, text) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};

function tableSvg() {
  const svg = el('svg', { viewBox: `-6 -6 ${W() + 12} ${H() + 12}`, class: 'rtable', role: 'img',
    'aria-label': 'Meja rolet: angka 0, 00, 1 sampai 36, lusin, kolom, dan taruhan luar' });
  const g = el('g');
  svg.append(el('rect', { x: -4, y: -4, width: W() + 8, height: H() + 8, rx: 18, fill: FELT2, stroke: INK, 'stroke-width': 4 }), g);
  const cell = (r, fill, cls = '') => g.appendChild(el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill, stroke: '#e9f7ee',
    'stroke-width': 2, class: cls }));
  const label = (r, text, o = {}) => {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rot = o.rotate && S.vertical && r.h > r.w;
    g.appendChild(el('text', { x: cx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'rt-t ' + (o.cls ?? ''),
      transform: rot ? `rotate(-90 ${cx} ${cy})` : '' }, text));
  };
  // 0 dan 00
  for (const [n, b0, b1] of [[0, 0, 1.5], [DOUBLE_ZERO, 1.5, 3]]) {
    const r = R(-1, 0, b0, b1);
    cell(r, FELT, 'rt-num');
    g.appendChild(el('circle', { cx: r.x + r.w / 2, cy: r.y + r.h / 2, r: U * 0.36, fill: COLOR.green, stroke: INK, 'stroke-width': 3 }));
    label(r, numLabel(n), { cls: 'num' });
  }
  for (let n = 1; n <= 36; n++) {
    const a = Math.floor((n - 1) / 3), b = (n - 1) % 3, r = R(a, a + 1, b, b + 1);
    cell(r, FELT, 'rt-num');
    g.appendChild(el('circle', { cx: r.x + r.w / 2, cy: r.y + r.h / 2, r: U * 0.34, fill: COLOR[colorOf(n)], stroke: INK, 'stroke-width': 3 }));
    label(r, String(n), { cls: 'num' });
  }
  for (const [k, a0, a1, b0, b1, text, diamond] of outsideBoxes()) {
    const r = R(a0, a1, b0, b1);
    cell(r, FELT, 'rt-out');
    if (diamond) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, s = U * 0.36;
      g.appendChild(el('path', { d: `M${cx} ${cy - s}L${cx + s} ${cy}L${cx} ${cy + s}L${cx - s} ${cy}Z`, fill: diamond, stroke: '#fff', 'stroke-width': 3 }));
    } else label(r, text, { rotate: true, cls: k.startsWith('col') ? 'small' : '' });
  }
  // sorotan angka yang ditutup taruhan terpilih
  svg.appendChild(el('g', { class: 'rt-hl' }));
  // titik ketuk (taruhan dalam) dan kotak ketuk (taruhan luar)
  const hits = el('g', { class: 'rt-hits' });
  for (const [k, a0, a1, b0, b1] of outsideBoxes()) {
    const r = R(a0, a1, b0, b1);
    hits.appendChild(el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'transparent', 'data-bet': k }));
  }
  for (const h of hotspots()) {
    const [x, y] = P(h.a, h.b);
    hits.appendChild(el('circle', { cx: x, cy: y, r: h.r * U, fill: 'transparent', 'data-bet': h.key, class: h.key.startsWith('n:') ? 'hn' : 'hl' }));
  }
  svg.append(hits, el('g', { class: 'rt-chip' }));
  return svg;
}

// Posisi chip untuk taruhan (koordinat layar SVG).
function chipXY(key) {
  const box = outsideBoxes().find(o => o[0] === key);
  if (box) { const r = R(box[1], box[2], box[3], box[4]); return [r.x + r.w / 2, r.y + r.h / 2]; }
  const h = hotspots().find(x => x.key === key);
  return h ? P(h.a, h.b) : null;
}

function drawSelection() {
  const svg = S.root?.querySelector('.rtable');
  if (!svg) return;
  const hl = svg.querySelector('.rt-hl'), chip = svg.querySelector('.rt-chip');
  hl.replaceChildren(); chip.replaceChildren();
  if (!S.bet) return;
  for (const n of BETS.get(S.bet)?.nums ?? []) {
    const [a, b] = numAt(n), [x, y] = P(a, b);
    hl.appendChild(el('circle', { cx: x, cy: y, r: U * 0.44, fill: 'none', stroke: GOLD, 'stroke-width': 5 }));
  }
  const xy = chipXY(S.bet);
  if (!xy) return;
  chip.appendChild(el('circle', { cx: xy[0], cy: xy[1] + 3, r: 17, fill: INK }));
  chip.appendChild(el('circle', { cx: xy[0], cy: xy[1], r: 17, fill: GOLD, stroke: INK, 'stroke-width': 3, 'stroke-dasharray': '5 3' }));
  chip.appendChild(el('text', { x: xy[0], y: xy[1], 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'rt-t chipt' }, String(S.stake ?? '')));
}

// ---------- roda ----------

// Hasil di tengah roda (tidak ikut berputar) + kotak angka yang ditunjuk penunjuk disorot.
function hubSvg(n, cname) {
  const step = 360 / WHEEL.length, rad = d => ((d - 90) * Math.PI) / 180;
  const p = (r, d) => `${(r * Math.cos(rad(d))).toFixed(2)} ${(r * Math.sin(rad(d))).toFixed(2)}`;
  const a0 = -step / 2, a1 = step / 2;
  const g = el('g', { class: 'rw-hub' });
  g.append(
    el('path', { d: `M${p(56, a0)}L${p(102, a0)}A102 102 0 0 1 ${p(102, a1)}L${p(56, a1)}A56 56 0 0 0 ${p(56, a0)}Z`,
      fill: 'none', stroke: GOLD, 'stroke-width': 5, class: 'rw-pocket' }),
    el('circle', { r: 50, fill: COLOR[colorOf(n)], stroke: INK, 'stroke-width': 5 }),
    el('text', { x: 0, y: -6, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'rw-hn' }, numLabel(n)),
    el('text', { x: 0, y: 26, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'rw-hc' }, cname));
  return g;
}

function wheelSvg() {
  const svg = el('svg', { viewBox: '-110 -110 220 220', class: 'rwheel', 'aria-hidden': 'true' });
  const rot = el('g', { class: 'rw-rot' });
  const step = 360 / WHEEL.length;
  WHEEL.forEach((n, i) => {
    const a0 = (i - 0.5) * step, a1 = (i + 0.5) * step, rad = d => ((d - 90) * Math.PI) / 180;
    const p = (r, d) => `${(r * Math.cos(rad(d))).toFixed(2)} ${(r * Math.sin(rad(d))).toFixed(2)}`;
    rot.appendChild(el('path', { d: `M${p(58, a0)}L${p(100, a0)}A100 100 0 0 1 ${p(100, a1)}L${p(58, a1)}A58 58 0 0 0 ${p(58, a0)}Z`,
      fill: COLOR[colorOf(n)], stroke: '#fff', 'stroke-width': 1.2 }));
    const t = el('text', { x: 0, y: -85, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'rw-n',
      transform: `rotate(${i * step})` }, numLabel(n));
    rot.appendChild(t);
  });
  rot.appendChild(el('circle', { r: 58, fill: FELT, stroke: INK, 'stroke-width': 4 }));
  rot.appendChild(el('circle', { r: 22, fill: GOLD, stroke: INK, 'stroke-width': 4 }));
  for (let k = 0; k < 4; k++) rot.appendChild(el('rect', { x: -4, y: -54, width: 8, height: 32, rx: 4, fill: GOLD, stroke: INK, 'stroke-width': 3, transform: `rotate(${k * 90})` }));
  svg.append(el('circle', { r: 104, fill: '#8a5a2b', stroke: INK, 'stroke-width': 5 }), rot);
  // penunjuk + bola di atas
  svg.append(el('path', { d: 'M-11 -112L11 -112L0 -92Z', fill: GOLD, stroke: INK, 'stroke-width': 3 }),
    el('circle', { class: 'rw-ball', cx: 0, cy: -76, r: 7, fill: '#fff', stroke: INK, 'stroke-width': 2.5 }));
  return svg;
}

// ---------- dialog ----------

function ensureRoot() {
  if (S.root) return S.root;
  const r = document.createElement('div');
  r.id = 'casino'; r.className = 'hidden';
  r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'false'); r.setAttribute('aria-labelledby', 'csTitle');
  document.body.appendChild(r);
  S.root = r;
  r.addEventListener('click', e => {
    const hit = e.target.closest?.('[data-bet]');
    if (hit && S.mode === 'bet' && S.mine) return choose(hit.dataset.bet);
    const st = e.target.closest?.('[data-stake]');
    if (st && !st.disabled && S.mode === 'bet' && S.mine) { S.stake = +st.dataset.stake; sendLive(); render(); }
  });
  r.addEventListener('pointerover', e => {
    const hit = e.target.closest?.('[data-bet]');
    if (!hit || S.mode !== 'bet' || !S.mine) return;
    const rd = r.querySelector('.cs-read');
    if (rd && !S.bet) rd.innerHTML = readout(hit.dataset.bet, true);
  });
  addEventListener('resize', () => {
    if (!isOpen()) return;
    const v = matchMedia('(max-width: 600px)').matches;
    if (v !== S.vertical) { S.vertical = v; render(true); }
  });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !isOpen()) return;
    if (S.resultOpen && S.mine) { e.preventDefault(); finishResult(); }
    else if (!S.mine) { e.preventDefault(); closeView(); }
  });
  return r;
}

function choose(key) {
  if (!BETS.has(key)) return;
  S.bet = key;
  if (S.stake == null) S.stake = S.stakes[0];
  SFX.play('pop');
  sendLive();
  render();
}
function sendLive() { S.hooks.live({ stake: S.stake, bet: S.bet }); }

function readout(key, hover = false) {
  const b = key && BETS.get(key);
  if (!b) return `<span class="cs-hint">Ketuk angka, garis, atau kotak di meja untuk pasang taruhan. Untung maks +${WIN_CAP} per putaran.</span>`;
  const t = BET_TYPES[b.t];
  // Ruling R52: untung bersih per putaran maks WIN_CAP; tampilkan untung kalau menang dengan taruhan terpilih.
  const stake = S.stake ?? S.stakes?.[0] ?? 25, full = stake * t.pay;
  const gain = full > WIN_CAP ? `<b class="cs-cap">menang +${WIN_CAP} (maks)</b>` : `menang +${full}`;
  return `<b>${hover ? '👆 ' : '🎯 '}${esc(betText(key))}</b><span>${esc(t.name)} · bayar ${t.pay}:1 · ${gain}${full > WIN_CAP ? '' : ` · maks +${WIN_CAP}`}</span>`;
}

const who = () => (S.mine ? 'Kamu' : S.ctx?.players?.[S.seat]?.name ?? '?');

function render(rebuild = false) {
  const r = ensureRoot();
  const v = matchMedia('(max-width: 600px)').matches;
  if (v !== S.vertical) { S.vertical = v; rebuild = true; }
  if (rebuild || !r.firstChild) {
    r.innerHTML = `<div class="cs-box stick">
      <div class="cs-head"><h3 id="csTitle">🎰 KASINO</h3><span class="cs-who"></span><span class="cs-time" aria-live="off"></span>
        <button type="button" class="stick sm cs-x" aria-label="Tutup meja">✕</button></div>
      <div class="cs-body"><div class="cs-table"></div><div class="cs-side">
        <div class="cs-wheel"></div><div class="cs-res" aria-live="polite"></div>
        <div class="cs-stakes" role="group" aria-label="Jumlah taruhan"></div>
        <div class="cs-read"></div><div class="cs-btns"></div></div></div></div>`;
    r.querySelector('.cs-table').appendChild(tableSvg());
    r.querySelector('.cs-wheel').appendChild(wheelSvg());
    const rot = r.querySelector('.rw-rot');
    rot.style.transform = `rotate(${S.rot}deg)`;
    r.querySelector('.cs-x').onclick = () => closeView();
  }
  r.classList.toggle('mine', S.mine);
  r.classList.toggle('vert', S.vertical);
  const st = S.ctx?.players?.[S.seat];
  r.querySelector('.cs-who').innerHTML = st ? `<span class="sw" style="background:${esc(st.color)}"></span>${esc(who())}${S.mine ? '' : ' berjudi'}${!S.mine ? ' · 👀' : ''}` : '';
  r.querySelector('.cs-x').hidden = S.mine;
  const stakesEl = r.querySelector('.cs-stakes'), btns = r.querySelector('.cs-btns');
  if (S.mode === 'bet' && S.mine) {
    stakesEl.innerHTML = [25, 50, 100].map(v => `<button type="button" class="stick coinbtn${S.stake === v ? ' on' : ''}" data-stake="${v}"
      ${S.stakes.includes(v) ? '' : 'disabled title="Koin tidak cukup"'} aria-pressed="${S.stake === v}">🪙 ${v}</button>`).join('');
    btns.innerHTML = `<button type="button" class="stick big yellow" id="csSpin" ${S.bet ? '' : 'disabled'}>🎡 PUTAR</button>
      <button type="button" class="stick" id="csSkip">Nggak main</button>`;
    btns.querySelector('#csSpin').onclick = () => {
      if (!S.bet || S.mode !== 'bet') return;
      S.mode = 'wait';
      S.hooks.send({ type: 'BET', stake: S.stake, bet: S.bet });
      render();
    };
    btns.querySelector('#csSkip').onclick = () => { S.mode = 'wait'; S.hooks.send({ type: 'DECIDE', yes: false }); closeView(true); };
  } else if (S.mode === 'bet' || S.mode === 'wait') {
    stakesEl.innerHTML = S.stake ? `<span class="cs-stake-ro">🪙 ${S.stake} koin</span>` : '';
    btns.innerHTML = S.mine ? '<span class="cs-hint">Memutar…</span>' : `<span class="cs-hint">${esc(who())} lagi pasang taruhan…</span>`;
  } else {
    stakesEl.innerHTML = S.stake ? `<span class="cs-stake-ro">🪙 ${S.stake} koin</span>` : '';
    btns.innerHTML = '';
  }
  r.querySelector('.cs-read').innerHTML = readout(S.bet);
  drawSelection();
  r.classList.remove('hidden');
  tick();
}

function tick() {
  const t = S.root?.querySelector('.cs-time');
  if (!t) return;
  if (!S.deadline || S.mode !== 'bet') { t.textContent = ''; return; }
  t.textContent = `⏳ ${Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000))}s`;
}

function closeView(silent = false) {
  if (!S.root) return;
  if (S.key && !S.mine && S.mode === 'bet') S.closedKey = S.key;
  S.root.classList.add('hidden');
  clearInterval(S.timer); S.timer = null;
  if (S.resultOpen) finishResult();
  if (!silent) SFX.play('pop');
}

function finishResult() {
  if (!S.resultOpen) return;
  S.resultOpen = false;
  S.root?.classList.add('hidden');
  for (const fn of S.closers) { try { fn(); } catch (e) { console.warn('[kasino]', e); } }
}

const pkey = p => (p?.kind === 'casino' ? `${p.p}:${p.round}:${p.stakes.join(',')}` : null);   // R50: sekali per giliran

// Dipanggil app tiap batch selesai (state otoritatif). Pending 'casino' → buka meja; pending lain → tutup (kecuali hasil
// putaran yang masih ditampilkan).
export function sync(view, me, { timerMs } = {}) {
  S.ctx = view;
  const pend = view && !view.over ? view.pending : null;
  const key = pkey(pend);
  if (!key) {
    const waitingOk = pend?.kind === 'ack' && pend.p === S.seat;
    if (S.mode === 'bet' || S.mode === 'wait' || (S.mode === 'spin' && !S.mine && !waitingOk)) {
      S.mode = null; if (!S.resultOpen) S.root?.classList.add('hidden');
    }
    S.key = null;
    return;
  }
  if (key === S.key && S.mode) { if (timerMs) S.deadline = Date.now() + timerMs; tick(); return; }
  S.key = key; S.seat = pend.p; S.mine = pend.p === me && me != null;
  S.mode = 'bet'; S.stakes = pend.stakes; S.bet = null; S.stake = S.mine ? pend.stakes[0] : null;
  S.deadline = timerMs ? Date.now() + timerMs : null;
  S.resultOpen = false;
  clearInterval(S.timer); S.timer = setInterval(tick, 250);
  if (!S.mine && S.closedKey === key) return;
  render(true);
  if (S.mine) SFX.play('card');
  if (S.mine && S.hooks.auto) setTimeout(() => { if (S.key === key && S.mode === 'bet') { S.mode = 'wait'; S.hooks.send(S.hooks.auto()); closeView(true); } }, 400);
}

// LIVE dari server: taruhan yang sedang disusun pemain lain.
export function onLive(m) {
  if (m.kind !== 'casino' || m.seat !== S.seat || S.mine || S.mode !== 'bet') return;
  S.stake = m.stake ?? S.stake; S.bet = m.bet ?? null;
  if (isOpen()) { render(); }
}

// Event 'roulette' (dari antrean animasi player.js): roda berputar ke ev.n, banner hasil. Resolves saat roda berhenti
// (+ sedikit waktu baca); hasil milik saya tetap terbuka sampai OKE.
export async function spin(ev, D, me, factor = 1, instant = false) {
  S.ctx = D;
  const mine = ev.p === me && me != null;
  const closed = !mine && S.closedKey === S.key && S.key != null;
  S.seat = ev.p; S.mine = mine; S.mode = 'spin'; S.bet = ev.bet; S.stake = ev.stake;
  clearInterval(S.timer); S.timer = null;
  if (instant || closed || document.hidden) return;
  render(!S.root?.firstChild);
  const r = S.root, rot = r.querySelector('.rw-rot'), ball = r.querySelector('.rw-ball');
  // Roda besar selama putaran + hasil (meja disembunyikan) supaya angka & warna tempat bola jatuh terbaca.
  r.querySelector('.cs-box').classList.add('bigw');
  r.querySelector('.rw-hub')?.remove();
  r.querySelector('.cs-res').innerHTML = '<b class="cs-spinning">Roda berputar…</b>';
  const idx = WHEEL.indexOf(ev.n), step = 360 / WHEEL.length;
  const base = Math.ceil(S.rot / 360) * 360;
  S.rot = base + 360 * 5 - idx * step;
  const dur = Math.max(1200, 4200 * factor);
  rot.style.transition = `transform ${dur}ms cubic-bezier(.12,.62,.12,1)`;
  rot.style.transform = `rotate(${S.rot}deg)`;
  ball.classList.add('spin');
  SFX.play('dice');
  const ticker = setInterval(() => SFX.play('tick'), 180);
  await new Promise(res => setTimeout(res, dur));
  clearInterval(ticker);
  ball.classList.remove('spin');
  const c = colorOf(ev.n), cname = { red: 'MERAH', black: 'HITAM', green: 'HIJAU' }[c];
  r.querySelector('.rwheel')?.appendChild(hubSvg(ev.n, cname));
  const { win } = settle(ev.bet, ev.stake, ev.n);
  r.querySelector('.cs-res').innerHTML = `<div class="cs-num ${c}">${numLabel(ev.n)}</div>
    <div class="cs-out ${win ? 'win' : 'lose'}"><b>${numLabel(ev.n)} ${cname}!</b>
    <span>${esc(who())} ${win ? `menang <b>+${ev.net}${ev.capped ? ' (maks)' : ''}</b> koin 🎉` : `kalah <b>${ev.stake}</b> koin 😭`}</span></div>`;
  const n = r.querySelector('.rt-hl');
  if (n) { const [a, b] = numAt(ev.n), [x, y] = P(a, b); n.appendChild(el('circle', { cx: x, cy: y, r: U * 0.48, fill: 'none', stroke: '#fff', 'stroke-width': 6, class: 'rt-win' })); }
  SFX.play(win ? 'win' : 'bad');
  if (mine) {
    S.resultOpen = true;
    r.querySelector('.cs-btns').innerHTML = '<button type="button" class="stick big yellow" id="csOk">OKE</button>';
    const ok = r.querySelector('#csOk');
    ok.onclick = () => finishResult();
    ok.focus({ preventScroll: true });
    if (S.hooks.auto) setTimeout(finishResult, 400);
  } else {
    r.querySelector('.cs-btns').innerHTML = '';
    // Penonton/pemain lain: hasil tetap terlihat selama giliran menunggu OKE penjudi (pending 'ack' miliknya); sync()
    // menutupnya begitu giliran pindah. ✕ menutup lebih cepat.
  }
  await new Promise(res => setTimeout(res, Math.max(500, 900 * factor)));
}

// Keluar dari layar permainan.
export function reset() {
  S.mode = null; S.key = null; S.closedKey = null; S.resultOpen = false;
  clearInterval(S.timer); S.timer = null;
  S.root?.classList.add('hidden');
}
