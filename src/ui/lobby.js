// lobby.js — layar lobby: kode room + salin link, daftar kursi (host: tambah/hapus bot, keluarkan pemain), panel
// Pengaturan Room §7 dengan 3 preset, catatan dari normalize, obrolan, tombol Siap (pemain) / Mulai (host).
// Pemain non-host melihat pengaturan tanpa bisa mengubah. Password tidak pernah ditampilkan ke klien (hasPassword).
// Isi dibaca dari pesan LOBBY; perubahan dikirim lewat handler dari app.js (pemilik room: perintah OWNER ke server).
import { PRESETS } from '../core/settings.js';
import { presetOf } from './sharecard.js';
import { esc } from './describe.js';

const $ = s => document.querySelector(s);

// [kunci, label, pilihan [nilai, teks], keterangan]
const ROWS = [
  ['size', 'Ukuran papan', [[100, '100'], [150, '150'], [200, '200']], 'Jumlah petak. Makin besar, makin lama.'],
  ['rezeki', 'Rezeki (modal awal)', [[false, 'Mati'], ['sedikit', 'Sedikit'], ['sedang', 'Sedang'], ['banyak', 'Banyak']],
    'Koin untuk gaji, beli kartu, sogok ular, properti.'],
  ['retire', 'Syarat pensiun', [['mati', 'Mati'], ['ringan', 'Ringan'], ['lengkap', 'Lengkap']],
    'Ringan: harus nikah. Lengkap: nikah, rumah, tabungan.'],
  ['generations', 'Generasi', [[1, '1'], [2, '2'], [3, '3']], 'Setelah pensiun, anak melanjutkan dari petak 1.'],
  ['property', 'Properti', [[false, 'Mati'], [true, 'Nyala']], 'Beli petak usaha, tarik sewa dari lawan.'],
  ['kasino', 'Kasino 🎰', [[true, 'Nyala'], [false, 'Mati']], 'Tombol 🎰 JUDI di samping Lempar Dadu: rolet sekali per giliran, taruhan 25–100 koin. Hanya kalau Rezeki nyala.'],
  ['intensity', 'Intensitas Jurus', [['santai', 'Santai'], ['normal', 'Normal'], ['brutal', 'Brutal']], 'Seberapa sakit kartu serangan.'],
  ['turnSec', 'Waktu giliran', [[10, '10 dtk'], [15, '15 dtk'], [30, '30 dtk'], [60, '60 dtk']], ''],
  ['timeLimitMin', 'Batas waktu game', [[0, 'Bebas'], [30, '30 mnt'], [60, '60 mnt'], [90, '90 mnt']],
    'Waktu habis → yang sudah finis di depan, sisanya dari skor.'],
];

let H = {};
let cur = null;          // { lobby, isHost, mySeat, code, link, password, waiting }
let chatLines = [];

// handlers: { onSettings(patch), onAddBot(), onRemove(i, seat), onStart(), onReady(v), onLeave(), onChat(text), onCopy(link) }
export function initLobby(handlers) {
  H = handlers;
  $('#btnCopyLink').onclick = () => cur && H.onCopy?.(cur.link);
  $('#lbLink').onfocus = e => e.target.select();
  $('#btnLobbyLeave').onclick = () => H.onLeave?.();
  $('#btnLobbyGo').onclick = () => {
    if (!cur) return;
    if (cur.isHost) H.onStart?.();
    else H.onReady?.(!mySeatObj()?.ready);
  };
  $('#lbChatForm').onsubmit = e => {
    e.preventDefault();
    const t = $('#lbChatIn').value.trim();
    if (t) H.onChat?.(t);
    $('#lbChatIn').value = '';
  };
  document.querySelectorAll('#lbPresets button').forEach(b => {
    b.onclick = () => {
      if (!cur?.isHost) return;
      const s = cur.lobby.settings;
      H.onSettings?.({ ...PRESETS[b.dataset.p], seats: s.seats });   // password tidak ikut berubah
    };
  });
}

const mySeatObj = () => cur?.lobby?.seats?.[cur.mySeat];

// Tampilkan / perbarui lobby. o: { lobby (pesan LOBBY), isHost, mySeat, code, link, password (host saja), waiting }
export function showLobby(o) {
  const first = !cur || cur.code !== o.code;
  cur = o;
  if (first && o.resetChat !== false) { chatLines = []; renderChat(); }
  $('#lobby').classList.remove('hidden');
  render();
}
export function hideLobby() { $('#lobby').classList.add('hidden'); }
export const lobbyOpen = () => !$('#lobby').classList.contains('hidden');

export function addChat(name, color, text) {
  chatLines.push({ name, color, text });
  if (chatLines.length > 60) chatLines.shift();
  renderChat();
}

function renderChat() {
  const ol = $('#lbChat');
  ol.innerHTML = chatLines.length ? chatLines.map(l => `<li><b style="--c:${esc(l.color)}">${esc(l.name)}</b> ${esc(l.text)}</li>`).join('')
    : '<li class="empty">Belum ada obrolan. Sapa dulu teman-temanmu!</li>';
  ol.scrollTop = ol.scrollHeight;
}

function render() {
  const { lobby, isHost, mySeat, code, link, waiting } = cur;
  const s = lobby.settings, seats = lobby.seats;
  $('#lbCode').textContent = code;
  $('#lbLink').value = link;
  $('#lbWait').classList.toggle('hidden', !waiting);
  $('#lbRo').classList.toggle('hidden', isHost);
  $('#lbCount').textContent = `(${seats.length}/${s.seats})${lobby.spectators ? ` · 👀 ${lobby.spectators} penonton` : ''}`;

  // kursi
  const rows = seats.map((p, i) => {
    const badges = [p.host ? '<span class="bd host">👑 Host</span>' : '', p.bot ? '<span class="bd bot">🤖 Bot</span>' : '',
      !p.host && !p.bot ? (p.ready ? '<span class="bd ok">✅ Siap</span>' : '<span class="bd wait">⏳ Belum siap</span>') : '',
      !p.online ? '<span class="bd off">📴 Putus</span>' : ''].join('');
    const del = isHost && !p.host
      ? `<button type="button" class="x" data-rm="${i}" aria-label="${p.bot ? 'Hapus' : 'Keluarkan'} ${esc(p.name)}" title="${p.bot ? 'Hapus bot' : 'Keluarkan pemain'}">✕</button>` : '';
    return `<li class="seat${i === mySeat ? ' me' : ''}" style="--c:${esc(p.color)}"><span class="av">${esc(p.avatar)}</span>
      <span class="nm">${esc(p.name)}${i === mySeat ? ' <em>(kamu)</em>' : ''}</span>${badges}${del}</li>`;
  });
  for (let i = seats.length; i < s.seats; i++) {
    rows.push(`<li class="seat empty"><span class="av">·</span><span class="nm">Kursi kosong</span>${isHost
      ? `<button type="button" class="stick addbot" data-add="1">+ Bot</button>` : ''}</li>`);
  }
  const ol = $('#lbSeats');
  ol.innerHTML = rows.join('');
  ol.querySelectorAll('[data-rm]').forEach(b => { b.onclick = () => H.onRemove?.(+b.dataset.rm, seats[+b.dataset.rm]); });
  ol.querySelectorAll('[data-add]').forEach(b => { b.onclick = () => H.onAddBot?.(); });

  // preset aktif
  const pk = presetOf(s);
  document.querySelectorAll('#lbPresets button').forEach(b => {
    b.classList.toggle('on', b.dataset.p === pk);
    b.disabled = !isHost;
    b.setAttribute('aria-pressed', b.dataset.p === pk);
  });

  // pengaturan
  const set = $('#lbSet');
  const typing = document.activeElement?.id === 'lbPass' ? document.activeElement.value : null; // jangan hapus ketikan
  set.innerHTML = ROWS.map(([k, label, opts, tip]) => `<div class="row2"${tip ? ` title="${esc(tip)}"` : ''}><span>${label}</span>
      <div class="seg${isHost ? '' : ' ro'}" role="group" aria-label="${label}">${opts.map(([v, t]) =>
        `<button type="button" data-k="${k}" data-v="${esc(JSON.stringify(v))}" class="${v === s[k] ? 'on' : ''}" ${isHost ? '' : 'disabled'} aria-pressed="${v === s[k]}">${t}</button>`).join('')}</div></div>`).join('')
    + `<div class="row2"><span>Jumlah kursi</span><div class="stepper">${isHost
        ? `<button type="button" class="stick sm" id="lbSeatMinus" aria-label="Kurangi kursi" ${s.seats <= Math.max(2, seats.length) ? 'disabled' : ''}>−</button>` : ''}
        <b>${s.seats}</b>${isHost ? `<button type="button" class="stick sm" id="lbSeatPlus" aria-label="Tambah kursi" ${s.seats >= 10 ? 'disabled' : ''}>+</button>` : ''}</div></div>`
    + `<div class="row2"><span>Password</span>${isHost
        ? `<input id="lbPass" maxlength="20" placeholder="${lobby.hasPassword && !cur.password ? '🔒 Terpasang (isi untuk ganti)' : 'Kosong = tanpa password'}" value="${esc(cur.password ?? '')}" aria-label="Password room">`
        : `<b class="pw">${lobby.hasPassword ? '🔒 Pakai password' : '🔓 Tanpa password'}</b>`}</div>`;
  if (isHost) {
    set.querySelectorAll('.seg button').forEach(b => {
      b.onclick = () => H.onSettings?.({ [b.dataset.k]: JSON.parse(b.dataset.v) });
    });
    $('#lbSeatMinus').onclick = () => H.onSettings?.({ seats: s.seats - 1 });
    $('#lbSeatPlus').onclick = () => H.onSettings?.({ seats: s.seats + 1 });
    const pw = $('#lbPass');
    if (typing != null) { pw.value = typing; pw.focus(); }
    pw.onchange = () => H.onSettings?.({ password: pw.value });
  }
  $('#lbNotes').innerHTML = (lobby.notes ?? []).map(n => `<li>ℹ️ ${esc(n)}</li>`).join('');

  // tombol utama
  const go = $('#btnLobbyGo'), me = seats[mySeat];
  if (isHost) {
    go.textContent = '▶ MULAI';
    go.disabled = seats.length < 2;
    const notReady = seats.filter(p => !p.ready).length;
    $('#lbHint').textContent = seats.length < 2 ? 'Butuh minimal 2 peserta. Ajak teman lewat link, atau tambah bot.'
      : notReady ? `${notReady} pemain belum siap. Kamu tetap bisa mulai.` : 'Semua siap. Gas!';
  } else {
    go.textContent = me?.ready ? '✅ SIAP! (batal)' : !me && cur.spectator ? '👀 MENONTON' : '✋ SIAP';
    go.disabled = !!waiting || !me;
    $('#lbHint').textContent = waiting ? 'Host masih di layar hasil.'
      : !me && cur.spectator ? 'Kursi penuh, kamu menonton game berikutnya. Kamu dapat kursi di Main Lagi kalau ada yang kosong.'
      : 'Tunggu host menekan Mulai.';
  }
  go.classList.toggle('yellow', isHost || !me?.ready);
}
