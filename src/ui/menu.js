// menu.js — menu utama: nama (disimpan lokal), avatar + warna, Buat Room, Gabung Room (kode, password bila diminta),
// Main Lawan Bot (jumlah bot + mode), Panduan, Pengaturan. Membuka `?room=KODE` langsung mengisi form gabung.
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
  kilat: 'Papan 100, tanpa koin, giliran 15 detik. Cepat.',
  normal: 'Papan 150, koin Rezeki, syarat pensiun: nikah.',
  seumur: 'Papan 200, properti, KPR, syarat lengkap, 2 generasi.',
};

let H = {};
let bots = 3, preset = 'normal';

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
  if (roomCode) $('#inCode').value = roomCode;
  $('#inCode').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  $('#btnCreate').onclick = () => { error(''); H.onCreate?.(profile()); };
  $('#joinForm').onsubmit = e => {
    e.preventDefault();
    const code = cleanCode($('#inCode').value);
    if (!code) { error('Kode room harus 6 huruf/angka, contoh: ABC234.'); $('#inCode').focus(); return; }
    error('');
    H.onJoin?.(profile(), code, $('#inPass').value);
  };
  $('#btnBotMode').onclick = () => view('bot');
  $('#btnBotBack').onclick = () => view('main');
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

export function view(which) {
  $('#menuMain').classList.toggle('hidden', which !== 'main');
  $('#menuBot').classList.toggle('hidden', which !== 'bot');
}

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

export function show(msg = '') {
  $('#menu').classList.remove('hidden');
  view('main');
  error(msg);
}
export function hide() { $('#menu').classList.add('hidden'); }
export const setCode = code => { $('#inCode').value = code ?? ''; };
