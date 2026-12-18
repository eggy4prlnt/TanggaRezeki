// glossary.js — keterangan petak saat disorot (tileTip) + panel "Panduan Simbol".
// Nama petak, ular, tangga, dan bangunan dibaca dari data papan aktif (setBoard), bukan dari data preview.
import { getBoard, phaseOf } from '../core/boards.js';
import { JURUS, NASIB } from '../core/cards.js';
import { BUILDINGS } from './decor.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// nama petak awal fase (petak berikon), menurut id fase
const PHASE_START = { bayi: 'Lahir — titik mulai', sekolah: 'Mulai sekolah', remaja: 'Masa remaja', kuliah: 'Mulai kuliah',
  merantau: 'Mulai merantau', kerja: 'Mulai kerja', usaha: 'Buka usaha sendiri', nikah: 'Menikah', cucu: 'Punya cucu', pensiun: 'Mulai pensiun' };

let B = getBoard(100);
let showProps = true, showKpr = true;
// papan aktif + mekanik yang menyala (opts.props / opts.kpr, sama seperti board3d.buildBoard)
export function setBoard(board, opts = {}){ B = board; showProps = opts.props ?? true; showKpr = opts.kpr ?? true; }
const buildingName = ph => (BUILDINGS[ph.building] || { name: ph.building }).name;

// isi tooltip untuk satu petak. state (opsional) dipakai untuk jebakan, pemilik properti & bidak di petak itu
export function tileTip(n, state){
  const ph = phaseOf(B, n), lines = [];
  const lad = B.ladders.find(l => l.from === n), ladTop = B.ladders.find(l => l.to === n);
  const sn = B.snakes.find(s => s.from === n), snTail = B.snakes.find(s => s.to === n);
  const prop = showProps && B.properties.find(p => p.tile === n);
  if (n === B.size) lines.push(['🏖️', 'Pensiun', 'Tujuan akhir. Harus pas, kelebihan langkah memantul mundur.']);
  else if (B.icons[n]) lines.push([B.icons[n], PHASE_START[ph.id] || ph.name, 'Awal fase ' + ph.name + '.']);
  if (lad) lines.push(['🪜', 'Tangga: ' + lad.title, `${lad.text} Naik ke petak ${lad.to}.`]);
  if (ladTop) lines.push(['⬆️', 'Ujung tangga', `Tujuan tangga "${ladTop.title}" dari petak ${ladTop.from}.`]);
  if (sn) lines.push(['🐍', 'Ular: ' + sn.title, `${sn.text} Turun ke petak ${sn.to}.`]);
  if (snTail) lines.push(['⬇️', 'Ekor ular', `Ujung ular "${snTail.title}" dari petak ${snTail.from}.`]);
  if (B.jurus.includes(n)) lines.push(['🃏', 'Petak Jurus', 'Dapat 1 kartu Jurus (maks. 3 di tangan).']);
  if (B.nasib.includes(n)) lines.push(['❓', 'Petak Nasib', 'Ambil kartu Nasib, lalu lempar dadu untuk hasilnya.']);
  if (prop){
    const owner = state && state.owners && state.owners[n] != null ? state.players[state.owners[n]] : null;
    lines.push(['🏪', 'Properti: ' + prop.name, owner
      ? `Milik <span style="color:${owner.color}">●</span> ${esc(owner.name)}. Pemain lain yang mendarat bayar sewa ${prop.rent} koin.`
      : `Belum ada pemilik. Harga ${prop.price} koin, sewa ${prop.rent} koin.`]);
  }
  if (showKpr && B.kpr.includes(n)) lines.push(['🏠', 'Petak KPR', 'Kesempatan beli rumah (syarat pensiun).']);
  if (state){
    const trap = state.traps[n];
    if (trap != null) lines.push(['📱', 'Jebakan Pinjol', `Dipasang ${esc(state.players[trap].name)}. Yang mendarat mundur (kecuali pemasangnya).`]);
    const here = state.players.filter(p => p.pos === n);
    if (here.length) lines.push(['👥', 'Di sini', here.map(p => `<span style="color:${p.color}">●</span> ${esc(p.name)}`).join(', ')]);
  }
  if (!lines.length) lines.push(['▫️', 'Petak biasa', 'Tidak ada kejadian khusus. Kalau ada bidak lain di sini, mereka terdorong mundur 2 (senggolan).']);
  return `<div class="tt-head"><b>Petak ${n}</b><span style="background:${ph.color}">${ph.name}</span></div>` +
    lines.map(([i, t, d]) => `<div class="tt-row"><i>${i}</i><div><b>${esc(t)}</b><small>${d}</small></div></div>`).join('');
}

// ── panel Panduan Simbol ──
const root = document.createElement('div');
root.id = 'guide'; root.className = 'hidden';
document.body.appendChild(root);

const row = (icon, title, desc, extra = '') => `<div class="g-row"><i ${extra}>${icon}</i><div><b>${title}</b><small>${desc}</small></div></div>`;
function render(tab){
  const tabs = [['petak', 'Petak'], ['ular', 'Ular & Tangga'], ['jurus', 'Kartu Jurus'], ['nasib', 'Kartu Nasib'], ['aturan', 'Aturan']];
  let body = '';
  if (tab === 'petak'){
    body = `<h3>Simbol di papan</h3>
      ${row('🍼', 'Lahir (petak 1)', 'Semua pemain mulai dari sini.')}
      ${row('🏖️', `Pensiun (petak ${B.size})`, 'Tujuan akhir, ditandai gapura PENSIUN. Harus pas.')}
      ${row('🃏', 'Petak Jurus', 'Tumpukan kartu hijau-ungu. Dapat 1 kartu Jurus. Petak: ' + B.jurus.join(', ') + '.')}
      ${row('❓', 'Petak Nasib', 'Tanda tanya kuning melayang. Kartu kejadian + lempar dadu. Petak: ' + B.nasib.join(', ') + '.')}
      ${showProps ? row('🏪', 'Petak Properti', 'Bertulisan PROPERTI. Bisa dibeli; rumah kecil berwarna pemilik muncul di sudut petak. Petak: ' + B.properties.map(p => p.tile).join(', ') + '.') : ''}
      ${showKpr ? row('🏠', 'Petak KPR', 'Bertulisan KPR. Kesempatan beli rumah. Petak: ' + B.kpr.join(', ') + '.') : ''}
      ${row('👑', 'Tanda generasi', 'Mahkota kecil "G2"/"G3" di atas bidak generasi berikutnya.')}
      ${row('📱', 'Jebakan Pinjol', 'HP merah melayang, dipasang lewat kartu Sebar Pinjol. Yang mendarat terpental mundur.')}
      ${row('🎲', 'Dadu', 'Satu dadu (1–6) dilempar di dekat bidak yang jalan.')}
      <h3>Fase hidup (warna petak)</h3>
      ${B.phases.map(p => row(B.icons[p.from] || '•', `${p.name} (${p.from}–${p.to})`,
        `${buildingName(p)} di pinggir papan.`, `class="sw" style="background:${p.color}"`)).join('')}`;
  }
  if (tab === 'ular'){
    body = `<h3>🪜 Tangga (naik)</h3>${B.ladders.map(l => row('🪜', `${l.title} · ${l.from} → ${l.to}`, l.text)).join('')}
      <h3>🐍 Ular (turun)</h3>${B.snakes.map(s => row('🐍', `${s.title} · ${s.from} → ${s.to}`, s.text + ' Kena ular = dapat 1 kartu Jurus hiburan.')).join('')}`;
  }
  if (tab === 'jurus'){
    const kinds = { attack: 'Dipakai di giliranmu ke 1 lawan, sebelum lempar dadu.', self: 'Dipakai di giliranmu untuk dirimu sendiri.', defense: 'Dipakai saat kamu diserang.' };
    body = `<p class="g-note">Maks. 3 kartu di tangan, 1 kartu per giliran. Kartu lawan rahasia.</p>` +
      Object.entries(JURUS).map(([k, j]) => row(j.icon, `${j.name} <em style="background:${j.color}">${j.tag}</em>`, `${j.desc} ${kinds[j.kind]}`, `style="background:${j.bg}"`)).join('');
  }
  if (tab === 'nasib'){
    body = `<p class="g-note">Mendarat di petak ❓ → ambil 1 kartu acak, lalu lempar dadu.</p>` +
      NASIB.map(c => row('❓', c.title, c.text + '<br>' + c.rows.map(r => `<span class="g-roll">${r[0] === r[1] ? r[0] : r[0] + '–' + r[1]}</span> ${r[2]}`).join('<br>'))).join('');
  }
  if (tab === 'aturan'){
    body = `${row('🎯', 'Menang', `Pemain pertama yang mendarat pas di petak ${B.size}.`)}
      ${row('↩️', 'Mantul', `Kalau angka dadu melebihi ${B.size}, sisa langkah berjalan mundur.`)}
      ${row('💥', 'Senggolan', 'Mendarat di petak yang sudah ada bidaknya: bidak lama terdorong mundur 2.')}
      ${row('🚓', 'Ditilang', 'Kehilangan 1 giliran. Tanda "ditilang" muncul di daftar pemain.')}
      ${row('↩️', 'Jalan mundur', 'Dari kartu Putar Balik / Salah Jalan. Tanda "mundur" muncul di daftar pemain.')}
      ${row('🤝', 'Tangkis', 'Orang Dalam membatalkan serangan, Ruqyah memantulkannya ke pengirim.')}
      ${row('⏱️', 'Waktu giliran', 'Sesuai pengaturan room. Kalau habis, dadu dilempar otomatis.')}`;
  }
  root.innerHTML = `<div class="sbox gbox stick">
    <div class="shead"><h2>📖 Panduan Simbol</h2><button class="stick sm" id="gClose" aria-label="Tutup">✕</button></div>
    <div class="seg gtabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <div class="gbody">${body}</div>
    <p class="g-note">Tips: arahkan mouse ke petak, ular, tangga, atau bangunan di papan untuk melihat keterangannya.</p>
  </div>`;
  root.querySelector('#gClose').onclick = close;
  root.querySelectorAll('.gtabs button').forEach(b => b.onclick = () => render(b.dataset.t));
}
export function open(tab = 'petak'){ render(tab); root.classList.remove('hidden'); }
export function close(){ root.classList.add('hidden'); }
root.addEventListener('click', e => { if (e.target === root) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !root.classList.contains('hidden')) close(); });
