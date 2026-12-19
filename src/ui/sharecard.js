// sharecard.js — gambar papan peringkat untuk dibagikan (layar akhir: 📸 Simpan Gambar / 📤 Bagikan).
// PNG 1080×1350 bergaya stiker game: latar biru langit, kartu krem bergaris navy, font Nunito. Isi: judul,
// preset/ukuran papan + tanggal, peringkat semua pemain (warna + avatar, nama, total skor, 🥇🥈🥉 untuk 3 teratas),
// maksimal 4 penghargaan, dan link game kecil di bawah.
//
// `shareLayout(data, measure)` murni (tanpa DOM) supaya bisa diuji di Node: menghitung semua teks dan posisi.
// `renderShareCard(data)` menggambarnya di kanvas (browser) dan mengembalikan Promise<Blob> PNG.
import { PRESETS } from '../core/settings.js';

export const CARD_W = 1080, CARD_H = 1350;
export const FONT = "Nunito, 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', system-ui, sans-serif";
const MEDALS = ['🥇', '🥈', '🥉'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const MAX_AWARDS = 4;

const PRESET_LABEL = { kilat: '🏃 Kilat', normal: '🎲 Normal', seumur: '🏠 Seumur Hidup' };
const PRESET_KEYS = ['size', 'rezeki', 'retire', 'generations', 'property', 'intensity', 'kasino', 'turnSec', 'timeLimitMin'];

// Nama preset bila pengaturan sama persis dengan salah satu preset (kursi dan password diabaikan), selain itu null.
export function presetOf(settings) {
  if (!settings) return null;
  for (const [k, p] of Object.entries(PRESETS)) if (PRESET_KEYS.every(f => p[f] === settings[f])) return k;
  return null;
}
export const presetLabel = settings => PRESET_LABEL[presetOf(settings)] ?? '⚙️ Pengaturan sendiri';

const pad = n => String(n).padStart(2, '0');
export const fmtDate = d => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
// tangga-rezeki-YYYYMMDD-HHmm.png (waktu lokal)
export const shareFileName = d =>
  `tangga-rezeki-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.png`;

// Perkiraan lebar teks untuk Node/tes (rata-rata ±0.56 em per karakter, emoji ±1.2 em).
export function approxMeasure(text, px) {
  let w = 0;
  for (const ch of String(text)) w += ch.codePointAt(0) > 0x2000 ? px * 1.2 : px * 0.56;
  return w;
}

// Potong teks dengan elipsis supaya muat di maxW. measure(text, px) → lebar.
export function fitText(text, maxW, px, measure = approxMeasure) {
  text = String(text);
  if (measure(text, px) <= maxW) return text;
  const chars = [...text];
  while (chars.length > 1 && measure(chars.join('').trimEnd() + '…', px) > maxW) chars.pop();
  return chars.join('').trimEnd() + '…';
}

// data: { ranking:[{p,total}], awards:[{p,title,why}], players:[{name,avatar,color}], settings, date: Date, link }
export function shareLayout({ ranking = [], awards = [], players = [], settings = null, date = new Date(), link = '' },
  measure = approxMeasure) {
  const M = 60, X0 = M, X1 = CARD_W - M;            // kartu krem
  const L = { W: CARD_W, H: CARD_H, card: { x: X0, y: M, w: X1 - X0, h: CARD_H - 2 * M - 12, r: 40 } };
  L.title = { text: 'Tangga Rezeki', y: 178, px: 88 };
  L.by = { text: 'by Yuyun', y: 228, px: 36 };
  const size = settings?.size ?? 100;
  L.subtitle = { text: `${presetLabel(settings)} · Papan ${size} · ${fmtDate(date)}`, y: 290, px: 30 };
  L.subtitle.text = fitText(L.subtitle.text, X1 - X0 - 80, 30, measure);

  const footerY = CARD_H - M - 50;
  L.footer = { text: fitText(link, X1 - X0 - 80, 26, measure), y: footerY, px: 26 };

  const aw = awards.slice(0, MAX_AWARDS);
  const AW_ROW = 104, AW_GAP = 16, AW_HEAD = 56;
  const awH = aw.length ? AW_HEAD + Math.ceil(aw.length / 2) * AW_ROW + (Math.ceil(aw.length / 2) - 1) * AW_GAP : 0;
  const awBottomTop = footerY - 48 - awH;   // penghargaan paling bawah (dipakai untuk menghitung tinggi baris)

  const rankHead = 352, top = rankHead + 26, bottom = (aw.length ? awBottomTop : footerY - 48) - 22;
  const n = Math.max(1, ranking.length);
  const rowH = Math.min(96, Math.floor((bottom - top) / n));
  const gap = Math.max(4, Math.round(rowH * 0.1));
  L.rankHeader = { text: 'PERINGKAT', y: rankHead, px: 26 };
  const px = Math.max(22, Math.min(40, Math.round(rowH * 0.46)));
  L.rows = ranking.map(({ p, total }, k) => {
    const pl = players[p] ?? {};
    const y = top + k * rowH, h = rowH - gap;
    const totalText = `${total} poin`;
    const avatarX = X0 + 40 + 76 + h * 0.5, avatarR = h * 0.42;
    const nameX = avatarX + avatarR + 18;                               // setelah nomor/medali dan lingkaran avatar
    const maxName = X1 - 40 - measure(totalText, px) - 28 - nameX;
    return {
      k, p, y, h, rank: k + 1, medal: k < 3 ? MEDALS[k] : null, highlight: k === 0,
      rankX: X0 + 40 + 40, avatarX, avatarR,
      nameX, totalX: X1 - 40, px,
      name: fitText(pl.name ?? `Kursi ${p + 1}`, maxName, px, measure),
      avatar: pl.avatar ?? '🙂', color: pl.color ?? '#999999', total, totalText,
    };
  });

  // Sedikit pemain: penghargaan naik tepat di bawah peringkat (sisa ruang jatuh di atas link).
  const awTop = Math.min(awBottomTop, top + n * rowH + 16);
  L.awardsHeader = aw.length ? { text: 'PENGHARGAAN', y: awTop + 30, px: 26 } : null;
  const colW = (X1 - X0 - 80 - AW_GAP) / 2;
  L.awards = aw.map((a, i) => {
    const col = aw.length === 1 ? 0 : i % 2, row = Math.floor(i / 2);
    const w = aw.length === 1 ? X1 - X0 - 80 : colW;
    const x = X0 + 40 + col * (colW + AW_GAP), y = awTop + AW_HEAD + row * (AW_ROW + AW_GAP);
    const who = players[a.p]?.name ?? '';
    return { x, y, w, h: AW_ROW, title: fitText(a.title, w - 32, 28, measure),
      line: fitText(`${who} · ${a.why}`, w - 32, 22, measure), color: players[a.p]?.color ?? '#999999' };
  });
  return L;
}

// ---------- browser ----------

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Kotak stiker: isi, garis navy, bayangan navy di bawah.
function sticker(ctx, x, y, w, h, r, fill, line = 4, drop = 6) {
  ctx.fillStyle = INK;
  rrect(ctx, x, y + drop, w, h, r); ctx.fill();
  ctx.fillStyle = fill;
  rrect(ctx, x, y, w, h, r); ctx.fill();
  ctx.lineWidth = line; ctx.strokeStyle = INK; ctx.stroke();
}

const INK = '#1d2340';

// Gambar kartu peringkat → Promise<Blob> (image/png). Menunggu font siap dulu.
export async function renderShareCard(data) {
  const doc = globalThis.document;
  try {
    await Promise.all([doc.fonts.load(`900 40px Nunito`), doc.fonts.load(`800 30px Nunito`)]);
    await doc.fonts.ready;
  } catch {}
  const cv = doc.createElement('canvas');
  cv.width = CARD_W; cv.height = CARD_H;
  const ctx = cv.getContext('2d');
  const font = (px, w = 900) => `${w} ${px}px ${FONT}`;
  const measure = (t, px) => { ctx.font = font(px); return ctx.measureText(t).width; };
  const L = shareLayout({ ...data, link: data.link ?? '' }, measure);

  // latar biru langit + titik-titik halus
  const g = ctx.createLinearGradient(0, 0, 0, CARD_H);
  g.addColorStop(0, '#cdeafd'); g.addColorStop(1, '#b3dcf8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  for (let y = 20; y < CARD_H; y += 44) for (let x = (y / 44) % 2 ? 20 : 42; x < CARD_W; x += 44) {
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  const c = L.card;
  sticker(ctx, c.x, c.y, c.w, c.h, c.r, '#fffaf0', 6, 12);

  // judul: "Tangga" navy + "Rezeki" hijau
  ctx.textBaseline = 'alphabetic';
  ctx.font = font(L.title.px);
  const t1 = 'Tangga ', t2 = 'Rezeki', w1 = ctx.measureText(t1).width, w2 = ctx.measureText(t2).width;
  let x = CARD_W / 2 - (w1 + w2) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK; ctx.fillText(t1, x, L.title.y);
  ctx.fillStyle = '#24B988'; ctx.fillText(t2, x + w1, L.title.y);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a6286'; ctx.font = font(L.by.px, 800); ctx.fillText(L.by.text, CARD_W / 2, L.by.y);
  // pita subjudul
  ctx.font = font(L.subtitle.px, 900);
  const sw = ctx.measureText(L.subtitle.text).width + 48;
  sticker(ctx, CARD_W / 2 - sw / 2, L.subtitle.y - 36, sw, 52, 26, '#F6B51E', 4, 5);
  ctx.fillStyle = INK; ctx.fillText(L.subtitle.text, CARD_W / 2, L.subtitle.y);

  const header = h => {
    ctx.textAlign = 'left'; ctx.fillStyle = '#5a6286'; ctx.font = font(h.px, 900);
    ctx.fillText(h.text, c.x + 44, h.y);
  };
  header(L.rankHeader);
  for (const r of L.rows) {
    sticker(ctx, c.x + 40, r.y, c.w - 80, r.h, Math.min(22, r.h / 2), r.highlight ? '#fff3c4' : '#ffffff', 3, 4);
    const cy = r.y + r.h / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (r.medal) { ctx.font = font(Math.round(r.px * 1.15)); ctx.fillText(r.medal, r.rankX, cy + 2); }
    else { ctx.fillStyle = INK; ctx.font = font(r.px); ctx.fillText(String(r.rank), r.rankX, cy + 2); }
    // lingkaran warna pemain + avatar
    ctx.beginPath(); ctx.arc(r.avatarX, cy, r.avatarR, 0, Math.PI * 2);
    ctx.fillStyle = r.color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ctx.font = font(Math.round(r.avatarR * 1.15)); ctx.fillText(r.avatar, r.avatarX, cy + 2);
    ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = font(r.px);
    ctx.fillText(r.name, r.nameX, cy + 2);
    ctx.textAlign = 'right'; ctx.fillText(r.totalText, r.totalX - 22, cy + 2);
  }
  ctx.textBaseline = 'alphabetic';
  if (L.awardsHeader) header(L.awardsHeader);
  for (const a of L.awards) {
    sticker(ctx, a.x, a.y, a.w, a.h, 18, '#ffffff', 3, 4);
    ctx.fillStyle = a.color; rrect(ctx, a.x + 2, a.y + 2, 12, a.h - 4, 8); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = font(28);
    ctx.fillText(a.title, a.x + 26, a.y + 44);
    ctx.fillStyle = '#5a6286'; ctx.font = font(22, 800);
    ctx.fillText(a.line, a.x + 26, a.y + 80);
  }
  ctx.textAlign = 'center'; ctx.fillStyle = '#5a6286'; ctx.font = font(L.footer.px, 800);
  ctx.fillText(L.footer.text, CARD_W / 2, L.footer.y);

  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('Gagal membuat gambar'))), 'image/png'));
}

// Unduh blob sebagai file.
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// 📤 Bagikan: Web Share dengan file bila didukung; selain itu unduh + salin link ke clipboard.
// Hasil: 'shared' | 'cancelled' | 'downloaded'.
export async function shareImage({ blob, name, link, title = 'Tangga Rezeki by Yuyun', nav = globalThis.navigator }) {
  const File_ = globalThis.File;
  const file = File_ ? new File_([blob], name, { type: 'image/png' }) : null;
  if (file && nav?.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text: `Main Tangga Rezeki bareng: ${link}` });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // galat lain: jatuh ke unduh
    }
  }
  downloadBlob(blob, name);
  try { await nav?.clipboard?.writeText(link); } catch {}
  return 'downloaded';
}
