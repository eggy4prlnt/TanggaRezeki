// endscreen.js — layar akhir: peringkat dengan rincian skor (scoreOf.parts), penghargaan, 📸 Simpan Gambar,
// 📤 Bagikan (gambar papan peringkat dari sharecard.js), 🔁 Main Lagi, 🚪 Keluar. Skor dan penghargaan dibaca dari
// fungsi inti (core/score.js); tidak ada aturan di sini.
import { scoreOf, awards as awardsOf, standings } from '../core/score.js';
import { esc, meTag } from './describe.js';
import { renderShareCard, shareImage, downloadBlob, shareFileName, presetLabel } from './sharecard.js';

const $ = s => document.querySelector(s);
const PARTS = [['tiles', '📍 Petak'], ['retire', '🏁 Pensiun'], ['coins', '💰 Koin'], ['props', '🏪 Properti'], ['reqs', '💍 Syarat'],
  ['past', '👪 Generasi lalu']];

// Data untuk gambar: urutan peringkat dari standings() inti — sama persis dengan layar akhir.
export function shareData(state, date = new Date()) {
  const { ranking } = standings(state);
  return {
    ranking, awards: awardsOf(state), date, settings: state.settings,
    players: state.players.map(p => ({ name: p.name, avatar: p.avatar, color: p.color })),
    link: new URL('./', location.href).href,   // halaman depan (landing), bukan main.html
  };
}

// Judul dan kalimat layar akhir, dari standings() inti (Ruling R45: yang finis menurut urutan finis, sisanya skor).
export function endHeadline(state) {
  const r = standings(state), name = p => state.players[p]?.name ?? '—';
  const win = r.winner != null ? name(r.winner) : '—';
  const rest = r.finishers.slice(1).map((p, k) => `juara ${k + 2} ${name(p)}`).join(', ');
  const others = rest ? ` ${rest[0].toUpperCase()}${rest.slice(1)}.` : '';
  if (r.reason === 'time') {
    if (!r.finishers.length) return { title: `🏆 ${win} memimpin saat waktu habis!`, tag: 'Batas waktu habis, pemenang dari skor.' };
    return { title: `🏆 ${win} menang!`, tag: `Waktu habis. ${win} pensiun duluan.${others} Sisanya diurutkan dari skor.` };
  }
  const title = `🏆 ${win} menang!`;
  if (r.retiredFirst) return { title, tag: others ? `Pensiun duluan.${others}` : 'Pensiun duluan dengan tenang.' };
  if (r.finisher != null) return { title, tag: `${name(r.finisher)} pensiun duluan, tapi total skor ${win} paling tinggi.` };
  return { title, tag: 'Menang dari total skor.' };
}

// o: { onAgain, onLeave, toast(title,msg,kind), againLabel, note }
export function showEndScreen(state, me, o = {}) {
  let el = $('#end');
  if (!el) { el = document.createElement('section'); el.id = 'end'; el.className = 'screen'; document.body.appendChild(el); }
  const r = standings(state);
  const head = endHeadline(state);
  const aw = awardsOf(state);
  const min = Math.floor((state.elapsedMs || 0) / 60000);
  const rows = r.ranking.map(({ p, total }, k) => {
    const q = state.players[p], sc = scoreOf(state, p);
    const parts = { ...sc.parts, past: sc.total - Object.values(sc.parts).reduce((a, b) => a + b, 0) };
    const place = r.finishers.indexOf(p);
    const chips = (place >= 0 ? `<span class="fin">🏖️ Pensiun ke-${place + 1}</span>` : '')
      + PARTS.filter(([key]) => parts[key]).map(([key, label]) => `<span>${label} <b>${parts[key]}</b></span>`).join('');
    return `<li class="${p === me ? 'me' : ''}${k < 3 ? ' podium' : ''}">
      <span class="rk">${['🥇', '🥈', '🥉'][k] ?? k + 1}</span>
      <span class="av" style="--c:${esc(q.color)}">${esc(q.avatar)}</span>
      <span class="who"><b>${esc(q.name)}${p === me ? esc(meTag(q.name)) : ''}${state.settings.generations > 1 ? ` <i class="gen">G${q.gen}</i>` : ''}</b>
        <span class="parts">${chips}</span></span>
      <span class="tot">${total}<small>poin</small></span></li>`;
  }).join('');
  el.innerHTML = `<div class="menu-card stick end-card" role="dialog" aria-labelledby="endTitle">
    <h2 id="endTitle">${esc(head.title)}</h2>
    <p class="tag">${esc(head.tag)}
      ${esc(presetLabel(state.settings))} · papan ${state.size} · ${min} menit · ${state.round} ronde.</p>
    <ol class="rank">${rows}</ol>
    ${aw.length ? `<h3 class="lb-h">Penghargaan</h3><div class="awards">${aw.map(a => `<div class="award" style="--c:${esc(state.players[a.p].color)}"><b>${esc(a.title)}</b><span>${esc(state.players[a.p].name)} · ${esc(a.why)}</span></div>`).join('')}</div>` : ''}
    <p class="end-note${o.note ? '' : ' hidden'}" id="endNote">${esc(o.note ?? '')}</p>
    <div class="end-row">
      <button type="button" class="stick big" id="btnSaveImg">📸 SIMPAN GAMBAR</button>
      <button type="button" class="stick big" id="btnShareImg">📤 BAGIKAN</button>
    </div>
    <div class="end-row">
      <button type="button" class="stick big" id="btnEndLeave">🚪 KELUAR</button>
      <button type="button" class="stick big yellow" id="btnAgain">${esc(o.againLabel ?? '🔁 MAIN LAGI')}</button>
    </div>
  </div>`;
  el.classList.remove('hidden');
  const data = () => shareData(state);
  let busy = false;
  const withImage = async fn => {
    if (busy) return;
    busy = true;
    try {
      const d = data();
      const blob = await renderShareCard(d);
      await fn(blob, shareFileName(d.date), d.link);
    } catch (e) {
      console.warn('[share]', e);
      o.toast?.('Gagal membuat gambar', 'Coba lagi sebentar lagi.', 'bad');
    } finally { busy = false; }
  };
  el.querySelector('#btnSaveImg').onclick = () => withImage((blob, name) => {
    downloadBlob(blob, name);
    o.toast?.('📸 Gambar tersimpan', name, 'good');
  });
  el.querySelector('#btnShareImg').onclick = () => withImage(async (blob, name, link) => {
    const res = await shareImage({ blob, name, link });
    if (res === 'downloaded') o.toast?.('Gambar tersimpan, link disalin', 'Tempel link-nya di grup biar teman ikut main.', 'good');
  });
  el.querySelector('#btnAgain').onclick = () => o.onAgain?.();
  el.querySelector('#btnEndLeave').onclick = () => o.onLeave?.();
  el.querySelector('#btnAgain').focus({ preventScroll: true });
  el.querySelector('.end-card').scrollTop = 0;   // pemenang tetap terlihat walau daftar panjang
  return el;
}

// Perbarui catatan / tombol Main Lagi (mis. host sudah membuka lobby, atau host keluar).
export function updateEnd({ note, againLabel, againDisabled } = {}) {
  const n = $('#endNote'), b = $('#btnAgain');
  if (n && note !== undefined) { n.textContent = note; n.classList.toggle('hidden', !note); }
  if (b && againLabel) b.textContent = againLabel;
  if (b && againDisabled !== undefined) b.disabled = againDisabled;
}

export function hideEnd() { $('#end')?.remove(); }
