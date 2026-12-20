// menu.js — menu utama dua langkah (R26). Langkah 1: pilih 🏠 Buat Room / 🚪 Gabung Room (+ lawan bot, Panduan,
// Pengaturan). Langkah 2: profil (nama disimpan lokal, avatar + warna) lalu konfirmasi; Gabung juga meminta kode room
// (dan password bila diminta host). Membuka `?room=KODE` langsung ke langkah Gabung dengan kode terisi.
// Tidak ada logika aturan/jaringan di sini: tombol memanggil handler dari app.js.
import { COLORS } from '../net/host.js';
import { CODE_ALPHABET } from '../net/protocol.js';

const $ = s => document.querySelector(s);
const KEY = 'tr.profile.v1';
export const AVATARS = ['🙂', '😎', '🤠', '🥳', '😺', '🐶', '🐸', '🐼', '🦊', '🐵'];

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const prof = { name: 'Kamu', avatar: AVATARS[0], color: COLORS[0], ...load() };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prof)); } catch {} };

export const PRESET_NOTE = {
  // Durasi: simulasi semua-bot 4–10 pemain, 8 detik per giliran (README → Keseimbangan).
  normal: 'Papan 150, koin Rezeki, Kasino, syarat pensiun: nikah. ±35–75 menit.',
  seumur: 'Papan 200, properti, KPR, syarat lengkap, 2 generasi. ±1–2 jam.',
};

let H = {};
let bots = 3, preset = 'normal';
let step = 'main';        // 'main' | 'create' | 'join' | 'bot'
let lastForm = null;      // langkah form terakhir yang dikirim: pesan galat (mis. ditolak host) kembali ke sana

// Profil pemain saat ini (nama dibersihkan, dipotong 14 huruf).
export function profile() {
  prof.name = ($('#inName').value || '').trim().slice(0, 14) || 'Kamu';
  save();
  return { name: prof.name, avatar: prof.avatar, color: prof.color };
}

// Kode room dari teks bebas (huruf besar, hanya alfabet kode). Null bila bukan 6 karakter sah.
export function cleanCode(t) {
  const c = String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 6 && [...c].every(ch => CODE_ALPHABET.includes(ch)) ? c : null;
}

// handlers: { onCreate(profile), onJoin(profile, code, password), onBot(profile, {bots, preset}), onGuide, onSettings }
export function initMenu(handlers, { roomCode } = {}) {
  H = handlers;
  $('#inName').value = prof.name;
  $('#inName').onchange = () => profile();
  renderPickers();
  $('#inCode').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  $('#btnChooseCreate').onclick = () => { error(''); view('create'); };
  $('#btnChooseJoin').onclick = () => { error(''); view('join'); };
  $('#btnFormBack').onclick = () => { error(''); lastForm = null; view('main'); };
  $('#menuForm').onsubmit = e => {
    e.preventDefault();
    if (step === 'create') { error(''); lastForm = 'create'; H.onCreate?.(profile()); return; }
    const code = cleanCode($('#inCode').value);
    if (!code) { error('Kode room harus 6 huruf/angka, contoh: ABC234.'); $('#inCode').focus(); return; }
    error('');
    lastForm = 'join';
    H.onJoin?.(profile(), code, $('#inPass').value);
  };
  // Mode lawan bot dihapus dari menu (permintaan owner); tombolnya hanya muncul untuk alat uji (?dev=1).
  $('#btnBotMode').hidden = new URLSearchParams(location.search).get('dev') !== '1';
  $('#btnBotMode').onclick = () => { error(''); view('bot'); };
  $('#btnBotBack').onclick = () => { error(''); view('main'); };
  $('#btnMenuGuide').onclick = () => H.onGuide?.();
  $('#btnMenuSettings').onclick = () => H.onSettings?.();
  // sub-menu lawan bot
  $('#botCount').textContent = bots;
  $('#botMinus').onclick = () => { bots = Math.max(1, bots - 1); $('#botCount').textContent = bots; };
  $('#botPlus').onclick = () => { bots = Math.min(9, bots + 1); $('#botCount').textContent = bots; };
  document.querySelectorAll('#presetSeg button').forEach(b => {
    b.onclick = () => {
      preset = b.dataset.v;
      document.querySelectorAll('#presetSeg button').forEach(x => x.classList.toggle('on', x === b));
      $('#presetNote').textContent = PRESET_NOTE[preset];
    };
  });
  $('#presetNote').textContent = PRESET_NOTE[preset];
  $('#btnStart').onclick = () => H.onBot?.(profile(), { bots, preset });
  if (roomCode) { $('#inCode').value = roomCode; lastForm = 'join'; view('join'); } else view('main');
}

function renderPickers() {
  const av = $('#avatarRow'), col = $('#colorRow');
  av.replaceChildren(...AVATARS.map(a => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'av' + (a === prof.avatar ? ' on' : ''); b.textContent = a;
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', a === prof.avatar); b.setAttribute('aria-label', `Avatar ${a}`);
    b.onclick = () => { prof.avatar = a; save(); renderPickers(); };
    return b;
  }));
  col.replaceChildren(...COLORS.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'col' + (c === prof.color ? ' on' : ''); b.style.background = c;
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', c === prof.color); b.setAttribute('aria-label', `Warna ${i + 1}`);
    b.onclick = () => { prof.color = c; save(); renderPickers(); };
    return b;
  }));
  av.style.setProperty('--c', prof.color);
}

const CARD = { main: '#menuMain', create: '#menuForm', join: '#menuForm', bot: '#menuBot' };
const focusFirst = el => { try { el?.focus({ preventScroll: true }); } catch {} };

// Tampilkan satu langkah menu. Kotak profil dan pesan galat ikut pindah ke kartu yang tampil.
export function view(which) {
  if (!CARD[which]) which = 'main';
  const prev = step;
  step = which;
  for (const sel of new Set(Object.values(CARD))) $(sel).classList.toggle('hidden', sel !== CARD[which]);
  const card = $(CARD[which]);
  const pslot = card.querySelector('.profile-slot');
  $('#profileBox').classList.toggle('hidden', !pslot);
  if (pslot) pslot.appendChild($('#profileBox'));
  (card.querySelector('.msg-slot') ?? card).appendChild($('#menuMsg'));
  if (which === 'create' || which === 'join') {
    const join = which === 'join';
    $('#formTitle').textContent = join ? '🚪 Gabung Room' : '🏠 Buat Room';
    $('#codeFld').classList.toggle('hidden', !join);
    $('#btnJoin').classList.toggle('hidden', !join);
    $('#btnCreate').classList.toggle('hidden', join);
  }
  if (prev === which) return;
  if (which === 'join') focusFirst(cleanCode($('#inCode').value) ? $('#inName') : $('#inCode'));
  else if (which === 'create') focusFirst($('#inName'));
  else if (which === 'main' && prev !== 'main') focusFirst(prev === 'join' ? $('#btnChooseJoin') : prev === 'bot' ? $('#btnBotMode') : $('#btnChooseCreate'));
}
export const currentStep = () => step;

// Pesan galat/penolakan di bawah form gabung ('' = sembunyikan).
export function error(text) {
  const el = $('#menuMsg');
  el.textContent = text || '';
  el.classList.toggle('hidden', !text);
}

// Room ini berpassword: tampilkan kolom password.
export function askPassword() {
  $('#inPass').classList.remove('hidden');
  $('#inPass').value = '';
  $('#inPass').focus();
}

// Kembali ke menu. Belum sempat masuk room (gagal/batal buat atau gabung, ditolak host): ke langkah form terakhir
// supaya bisa langsung coba lagi. Setelah sempat masuk room (hide() dipanggil): ke langkah 1.
export function show(msg = '') {
  $('#menu').classList.remove('hidden');
  view(lastForm ?? 'main');
  error(msg);
}
export function hide() { $('#menu').classList.add('hidden'); lastForm = null; }
export const setCode = code => { $('#inCode').value = code ?? ''; };
