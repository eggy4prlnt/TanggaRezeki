// glossary.js — keterangan petak saat disorot (tileTip) + panel "Panduan Simbol" (DOM).
// Isinya dibangun oleh guide.js (murni, diuji) dari papan aktif + pengaturan room yang sedang dimainkan.
import { getBoard } from '../core/boards.js';
import { guideTabs, tileTip as buildTip, esc } from './guide.js';
import { BUILDINGS } from './decor.js';

let B = getBoard(100);
let room = null;                       // pengaturan room aktif (null = panduan umum dari menu)
let showProps = undefined, showKpr = undefined, showKasino = undefined;
// papan aktif + mekanik yang menyala. opts: { settings, props, kpr } (props/kpr sama seperti board3d.buildBoard)
export function setBoard(board, opts = {}){
  B = board; showProps = opts.props; showKpr = opts.kpr; showKasino = opts.kasino;
  if ('settings' in opts) room = opts.settings ?? null;
}
// ganti pengaturan room tanpa mengganti papan (null = keluar dari room)
export function setRoom(settings){ room = settings ?? null; if (!room) { showProps = undefined; showKpr = undefined; showKasino = undefined; } }
const buildingName = ph => (BUILDINGS[ph.building] || { name: ph.building }).name;

// isi tooltip untuk satu petak. state (opsional) dipakai untuk jebakan, pemilik properti, rumah & bidak di petak itu
export function tileTip(n, state){
  return buildTip(B, n, { settings: state?.settings ?? room, state, props: showProps, kpr: showKpr, kasino: showKasino });
}

// ── panel Panduan Simbol ──
const root = document.createElement('div');
root.id = 'guide'; root.className = 'hidden';
document.body.appendChild(root);

function rowHtml(r){
  const style = r.sw ? `class="sw" style="background:${r.sw}"` : r.card ? `style="background:${r.card.bg}"` : '';
  const tag = r.card ? ` <em style="background:${r.card.color}">${esc(r.card.tag)}</em>` : '';
  const rolls = r.rolls ? '<br>' + r.rolls.map(([k, t]) => `<span class="g-roll">${k}</span> ${esc(t)}`).join('<br>') : '';
  return `<div class="g-row"><i ${style}>${r.icon}</i><div><b>${esc(r.title)}${tag}</b><small>${esc(r.desc)}${rolls}</small></div></div>`;
}
let current = 'petak';
function render(key){
  const tabs = guideTabs(B, room, { buildingName });
  const tab = tabs.find(t => t.key === key) || tabs[0];
  current = tab.key;
  const body = tab.sections.map(s => (s.title ? `<h3>${esc(s.title)}</h3>` : '') + (s.note ? `<p class="g-note">${esc(s.note)}</p>` : '') +
    s.rows.map(rowHtml).join('')).join('');
  const sub = room ? 'Sesuai room yang sedang dimainkan.' : 'Panduan umum. Di dalam room, isinya mengikuti pengaturan room.';
  root.innerHTML = `<div class="sbox gbox stick" role="dialog" aria-modal="true" aria-label="Panduan Simbol">
    <div class="shead"><h2>📖 Panduan Simbol</h2><button class="stick sm" id="gClose" aria-label="Tutup">✕</button></div>
    <p class="g-note">${sub}</p>
    <div class="seg gtabs" role="tablist">${tabs.map(t => `<button role="tab" aria-selected="${t.key === tab.key}" class="${t.key === tab.key ? 'on' : ''}" data-t="${t.key}">${t.label}</button>`).join('')}</div>
    <div class="gbody">${body}</div>
    <p class="g-note">Tips: arahkan mouse ke petak, ular, tangga, atau bangunan di papan untuk melihat keterangannya.</p>
  </div>`;
  root.querySelector('#gClose').onclick = close;
  root.querySelectorAll('.gtabs button').forEach(b => b.onclick = () => render(b.dataset.t));
}
export function open(tab = 'petak'){ render(tab); root.classList.remove('hidden'); }
export function close(){ root.classList.add('hidden'); }
export const currentTab = () => current;
root.addEventListener('click', e => { if (e.target === root) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !root.classList.contains('hidden')) close(); });
