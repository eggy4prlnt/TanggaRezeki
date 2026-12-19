// guide.js — isi Panduan Simbol dan keterangan sorot petak (murni, tanpa DOM; diuji node --test).
// Isi mengikuti room yang sedang dimainkan: papan aktif + pengaturan room. Semua angka dibaca dari inti
// (settings, BAL, cards, boards, move, host) — tidak ada angka aturan yang ditulis ulang di sini.
// settings === null → panduan umum (dari menu): semua tab mekanik tampil, nilai kartu untuk ketiga intensitas.
import { phaseOf } from '../core/boards.js';
import { JURUS, NASIB, NASIB_NO_REZEKI, cardDesc, effectValues } from '../core/cards.js';
import { BAL } from '../core/balance.js';
import { MAX_HAND } from '../core/state.js';
import { SENGGOL_BACK } from '../core/rules/move.js';
import { PINJOL_TITLE, sogokCost } from '../core/rules/rezeki.js';
import { NIKAH_PHASE } from '../core/rules/property.js';
import { HOST } from '../net/host.js';
import { BET_TYPES, STAKES } from '../core/roulette.js';
import { GAMES, AUDIT_TIME } from '../core/audit/index.js';

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const LEVELS = ['santai', 'normal', 'brutal'];
const LEVEL_NAME = { santai: 'Santai', normal: 'Normal', brutal: 'Brutal' };
const REZEKI_NAME = { sedikit: 'Sedikit', sedang: 'Sedang', banyak: 'Banyak' };
const pct = x => Math.round(x * 100) + '%';

// Mekanik yang menyala di room ini (settings null = semua, untuk panduan umum).
export function activeMechanics(settings) {
  if (!settings) return { all: true, rezeki: true, property: true, retire: true, score: true, kpr: true, kasino: true };
  const rezeki = !!settings.rezeki, gens = settings.generations > 1;
  return {
    all: false, rezeki, kpr: rezeki, kasino: rezeki && settings.kasino !== false,
    property: !!settings.property && rezeki,
    retire: settings.retire !== 'mati' || gens,
    score: gens || settings.timeLimitMin > 0,
  };
}

// nama petak awal fase (petak berikon), menurut id fase
const PHASE_START = { bayi: 'Lahir — titik mulai', sekolah: 'Mulai sekolah', remaja: 'Masa remaja', kuliah: 'Mulai kuliah',
  merantau: 'Mulai merantau', kerja: 'Mulai kerja', usaha: 'Buka usaha sendiri', nikah: 'Menikah', cucu: 'Punya cucu', pensiun: 'Mulai pensiun' };

// Tab Panduan: [{ key, label, sections: [{ title?, note?, rows: [{ icon, title, desc, sw?, card? }] }] }]
export function guideTabs(board, settings = null, { buildingName = ph => ph.building } = {}) {
  const on = activeMechanics(settings), B = board, size = B.size;
  const row = (icon, title, desc, extra = {}) => ({ icon, title, desc, ...extra });
  const tabs = [];

  // ── Petak ──
  tabs.push({ key: 'petak', label: 'Petak', sections: [
    { title: `Simbol di papan (${size} petak)`, rows: [
      row('🍼', 'Lahir (petak 1)', 'Semua pemain mulai dari sini.'),
      row('🏖️', `Pensiun (petak ${size})`, 'Tujuan akhir, ditandai gapura PENSIUN. Harus pas.'),
      row('🃏', 'Petak Jurus', (on.rezeki && !on.all
        ? `Tumpukan kartu hijau-ungu. Boleh beli 1 kartu Jurus seharga ${BAL.cardPrice} koin.`
        : 'Tumpukan kartu hijau-ungu. Dapat 1 kartu Jurus.') + ' Petak: ' + B.jurus.join(', ') + '.'),
      row('❓', 'Petak Nasib', 'Tanda tanya kuning melayang. Kartu kejadian + lempar dadu. Petak: ' + B.nasib.join(', ') + '.'),
      ...(on.property ? [row('🏪', 'Petak Properti', 'Bertulisan PROPERTI. Bisa dibeli; rumah kecil berwarna pemilik muncul di sudut petak. Petak: ' + B.properties.map(p => p.tile).join(', ') + '.')] : []),
      ...(on.kasino ? [row('🎰', 'Petak Kasino', `Bertulisan KASINO${on.all ? ' (hanya kalau Rezeki dan Kasino nyala)' : ''}. Mendarat dengan koin minimal ${STAKES[0]} → boleh main rolet sekali. Petak: ` + (B.kasino ?? []).join(', ') + '.')] : []),
      ...(on.kpr ? [row('🏠', 'Petak KPR', `Bertulisan KPR. Kesempatan beli rumah seharga ${BAL.housePrice} koin. Petak: ` + B.kpr.join(', ') + '.')] : []),
      ...(on.all || settings.generations > 1 ? [row('👑', 'Tanda generasi', 'Mahkota kecil "G2"/"G3" di atas bidak generasi berikutnya.')] : []),
      row('📱', 'Jebakan Pinjol', 'HP merah melayang, dipasang lewat kartu Sebar Pinjol. Yang mendarat terpental mundur.'),
      row('🎲', 'Dadu', 'Satu dadu (1–6) dilempar di dekat bidak yang jalan.'),
    ] },
    { title: 'Fase hidup (warna petak)', rows: B.phases.map(p => row(B.icons[p.from] || '•', `${p.name} (${p.from}–${p.to})`,
      `${buildingName(p)} di pinggir papan.`, { sw: p.color })) },
  ] });

  // ── Ular & Tangga ──
  const debtNote = sn => (on.rezeki && sn.title === PINJOL_TITLE ? ` Rezeki nyala: tambah utang ${BAL.pinjolDebt} koin.` : '');
  tabs.push({ key: 'ular', label: 'Ular & Tangga', sections: [
    { title: `🪜 Tangga (naik) · ${B.ladders.length}`, rows: B.ladders.map(l => row('🪜', `${l.title} · ${l.from} → ${l.to}`, l.text)) },
    { title: `🐍 Ular (turun) · ${B.snakes.length}`, rows: B.snakes.map(s => row('🐍', `${s.title} · ${s.from} → ${s.to}`,
      s.text + ' Kena ular = dapat 1 kartu Jurus hiburan.' + debtNote(s))) },
  ] });

  // ── Kartu Jurus ──
  const kinds = { attack: 'Dipakai di giliranmu ke 1 lawan, sebelum lempar dadu.', self: 'Dipakai di giliranmu untuk dirimu sendiri.', defense: 'Dipakai saat kamu diserang.' };
  const lvl = settings?.intensity;
  const fxAll = key => {
    if (lvl) return cardDesc(key, lvl);
    if (key === 'SANTET') return 'Lawan mundur ' + LEVELS.map(l => `${effectValues(l).santet} (${LEVEL_NAME[l]})`).join(' / ') + ' petak.';
    if (key === 'PINJOL') return 'Pasang jebakan di depan lawan. Yang kena mundur ' + LEVELS.map(l => `${effectValues(l).pinjol} (${LEVEL_NAME[l]})`).join(' / ') + '.';
    return cardDesc(key);
  };
  tabs.push({ key: 'jurus', label: 'Kartu Jurus', sections: [{
    note: `Intensitas: ${lvl ? LEVEL_NAME[lvl] : 'tergantung room'}. Maks. ${MAX_HAND} kartu di tangan, 1 kartu per giliran. Kartu lawan rahasia.`,
    rows: Object.entries(JURUS).map(([k, j]) => row(j.icon, j.name, `${fxAll(k)} ${kinds[j.kind]}`, { card: { tag: j.tag, color: j.color, bg: j.bg } })),
  }, {
    title: '🧾 Minigame Audit',
    note: `Kartu Audit memilih satu minigame acak (tidak sama dengan sebelumnya). Waktu menjawab ${AUDIT_TIME.answerMs / 1000} detik; salah atau waktu habis = mundur ${lvl ? effectValues(lvl).audit : LEVELS.map(l => `${effectValues(l).audit} (${LEVEL_NAME[l]})`).join(' / ')} petak. Semua pemain dan penonton ikut menonton. Orang Dalam membatalkan, Ruqyah memantulkan.`,
    rows: GAMES.map(g => row(g.icon, g.name, g.help + (g.memorizeMs ? ` (dilihat ${g.memorizeMs / 1000} detik dulu, lalu ditutup)` : ''))),
  }] });

  // ── Kartu Nasib ──
  const pool = on.rezeki ? NASIB : NASIB_NO_REZEKI;
  tabs.push({ key: 'nasib', label: 'Kartu Nasib', sections: [{
    note: 'Mendarat di petak ❓ → ambil 1 kartu acak, lalu lempar dadu.' + (on.rezeki ? '' : ' (Rezeki mati: kartu yang hasilnya cuma koin tidak ikut.)'),
    rows: pool.map(c => row('❓', c.title, c.text, { rolls: c.rows.map(r => [r[0] === r[1] ? String(r[0]) : `${r[0]}–${r[1]}`, r[2]]) })),
  }] });

  // ── Rezeki ──
  if (on.rezeki) {
    const start = settings ? `${BAL.startCoins[settings.rezeki]} koin (${REZEKI_NAME[settings.rezeki]})`
      : Object.entries(BAL.startCoins).map(([k, v]) => `${v} (${REZEKI_NAME[k]})`).join(' / ') + ' koin';
    tabs.push({ key: 'rezeki', label: 'Rezeki', sections: [{ note: 'Rezeki = koin 💰. Koin tidak pernah minus; tidak ada yang tersingkir.', rows: [
      row('💰', 'Modal awal', `Tiap pemain mulai dengan ${start}.`),
      row('💼', 'Gajian', `+${BAL.salary} koin tiap pertama kali masuk fase baru (sekali per fase per generasi).`),
      row('🃏', 'Beli kartu Jurus', `Di petak Jurus kartu tidak gratis: ${BAL.cardPrice} koin (kalau tangan belum penuh).`),
      row('🤫', 'Sogok ular', `Mendarat di kepala ular dan koin cukup: bayar ${BAL.sogokBase} + ${BAL.sogokPerTile} × panjang ular, lalu tidak turun.`),
      row('📱', 'Utang Pinjol', `Kena jebakan Pinjol atau ular "${PINJOL_TITLE}": utang +${BAL.pinjolDebt} koin. Ditagih ${BAL.debtPay} koin tiap ${BAL.debtEvery} giliranmu sampai lunas. Ikon 🧾 di daftar pemain.`),
      row('❓', 'Kartu Nasib', 'Beberapa hasil kartu Nasib menambah atau mengurangi koin.'),
      row('😵', 'Kurang bayar', `Koin tidak cukup: tiap ${BAL.shortfallTilesPer} koin kekurangan = mundur 1 petak (maks. ${BAL.shortfallMaxTiles} petak).`),
    ] }] });
  }

  // ── Kasino (Ruling R48) ──
  if (on.kasino) {
    const ex = t => `${BET_TYPES[t].pay}:1`;
    tabs.push({ key: 'kasino', label: 'Kasino', sections: [
      { note: `Rolet Amerika (0, 00, 1–36). Mendarat di petak 🎰 dengan koin ≥ ${STAKES[0]}: boleh pasang satu taruhan ${STAKES.join(' / ')} koin (hanya yang terjangkau), atau tidak main. Semua pemain dan penonton melihat meja, taruhannya, dan roda yang sama. Menang = taruhan kembali + bayaran; kalah = taruhan hilang. 0 dan 00 kalah untuk semua taruhan luar.`, rows: [
        row('1️⃣', 'Satu angka', `Satu kotak angka (termasuk 0 / 00). Bayar ${ex('n')}.`),
        row('2️⃣', 'Split', `Garis di antara 2 angka bersebelahan. Bayar ${ex('sp')}.`),
        row('3️⃣', 'Street', `Tepi luar satu baris 3 angka (juga 0-1-2, 00-2-3). Bayar ${ex('st')}.`),
        row('4️⃣', 'Corner', `Titik pertemuan 4 angka. Bayar ${ex('c')}.`),
        row('5️⃣', 'Five-line', `0-00-1-2-3, di sudut 0 dan 1. Bayar ${ex('f')}.`),
        row('6️⃣', 'Six-line', `Tepi luar di antara 2 baris (6 angka). Bayar ${ex('sx')}.`),
        row('🔟', 'Lusin', `1–12, 13–24, 25–36. Bayar ${ex('dz')}.`),
        row('🏛️', 'Kolom', `Kotak 2:1 di ujung kolom (12 angka). Bayar ${ex('col')}.`),
        row('⬇️', '1–18 / 19–36', `Bayar ${ex('low')}.`),
        row('🟥', 'Merah / Hitam', `Bayar ${ex('clr')}.`),
        row('⚖️', 'Genap / Ganjil', `Bayar ${ex('par')}.`),
        row('🏆', 'Penghargaan', 'Untung judi terbesar = Raja Judi, rugi terbesar = Bandar Ketawa (layar akhir).'),
      ] },
    ] });
  }

  // ── Properti ──
  if (on.property) {
    tabs.push({ key: 'properti', label: 'Properti', sections: [
      { note: 'Usaha sampingan: tidak ada set warna, lelang, atau gadai.', rows: [
        row('🏪', 'Beli', 'Mendarat di properti kosong dan koin cukup → boleh beli. Rumah kecil berwarna pemilik muncul di petaknya.'),
        row('💸', 'Sewa', 'Pemain lain yang mendarat di properti milikmu bayar sewa ke kamu. Kurang koin = mundur.'),
        row('🏆', 'Nilai', 'Harga properti yang kamu punya ikut dihitung di skor dan turun ke generasi berikutnya.'),
      ] },
      { title: `Properti di papan ini · ${B.properties.length}`, rows: B.properties.map(x =>
        row('🏠', `${x.name} (petak ${x.tile})`, `${phaseOf(B, x.tile).name} · harga ${x.price}, sewa ${x.rent} koin.`)) },
    ] });
  }

  // ── Pensiun & Generasi ──
  if (on.retire) {
    const mode = settings?.retire, gens = settings?.generations;
    const rows = [];
    if (on.all || mode === 'mati') rows.push(row('🏖️', 'Syarat Mati', 'Siapa pun yang mendarat pas di petak akhir langsung pensiun (finis).'));
    if (on.all || mode === 'ringan') rows.push(row('💍', 'Syarat Ringan', `Harus sudah Nikah sebelum pensiun.`));
    if (on.all || mode === 'lengkap') rows.push(row('🏠', 'Syarat Lengkap', `Harus Nikah + Punya rumah + Tabungan minimal ${BAL.savingsMin} koin saat sampai petak akhir.`));
    if (on.all || mode !== 'mati') {
      rows.push(row('💍', 'Nikah', `Otomatis saat pertama kali masuk fase "${NIKAH_PHASE}".`));
      if (on.all || mode === 'lengkap') rows.push(row('🏠', 'Punya rumah', `Beli rumah di petak KPR seharga ${BAL.housePrice} koin.`));
      rows.push(row('🙅', 'Ditolak pensiun', `Syarat belum lengkap → "Belum boleh pensiun, kerja lagi!": balik ke awal fase "${NIKAH_PHASE}", gajian fase itu dan sesudahnya cair lagi.`));
      rows.push(row('✅', 'Ikon syarat', 'Ikon 💍 🏠 💰 di daftar pemain menyala kalau syaratnya sudah terpenuhi.'));
    }
    if (on.all || gens > 1) {
      rows.push(row('👑', on.all ? 'Generasi (1–3)' : `${gens} generasi`, 'Pensiun sebelum generasi terakhir = belum menang: skor generasi dicatat, lalu mulai lagi dari petak 1 sebagai anakmu.'));
      rows.push(row('🎁', 'Warisan', `Anak mewarisi ${pct(BAL.inheritCoins)} koin; rumah, properti, kartu, dan utang ikut turun. Nikah dan gajian diulang.`));
    }
    rows.push(row('🏁', 'Akhir game', 'Pensiun di generasi terakhir = finis: juara 1, 2, 3 menurut urutan finis. Yang sudah finis menonton (tidak dapat giliran lagi). Game selesai saat 3 pemain finis (2 pemain: 1; 3 pemain: 2), sisanya diurutkan dari skor.'));
    tabs.push({ key: 'pensiun', label: 'Pensiun & Generasi', sections: [{
      note: settings ? `Room ini: syarat ${mode === 'mati' ? 'Mati' : mode === 'ringan' ? 'Ringan' : 'Lengkap'}, ${gens} generasi.` : '', rows }] });
  }

  // ── Skor ──
  if (on.score) {
    const w = BAL.score, when = [];
    if (on.all || settings.generations > 1) when.push('ada generasi');
    if (on.all || settings.timeLimitMin > 0) when.push(`batas waktu${settings?.timeLimitMin ? ` ${settings.timeLimitMin} menit` : ''} habis`);
    tabs.push({ key: 'skor', label: 'Skor', sections: [{ note: `Skor mengurutkan pemain yang belum finis saat ${when.join(' atau ')}. Ditampilkan di layar akhir.`, rows: [
      row('📍', 'Posisi', `+${w.tile} per petak yang sudah dicapai.`),
      row('🏖️', 'Pensiun', `+${w.retire} tiap generasi yang pensiun.`),
      row('💰', 'Koin', `+${w.coin} per koin.`),
      row('🏪', 'Properti', `+${w.propValue} × harga properti yang kamu punya.`),
      row('✅', 'Syarat pensiun', `+${w.req} per syarat yang sudah terpenuhi (nikah, rumah, tabungan).`),
      row('➕', 'Total', 'Skor generasi lama + generasi sekarang. Seri → yang posisinya lebih jauh.'),
    ] }] });
  }

  // ── Aturan ──
  const turn = settings ? `${settings.turnSec} detik` : 'sesuai pengaturan room';
  tabs.push({ key: 'aturan', label: 'Aturan', sections: [{ rows: [
    row('🎯', 'Menang', on.retire && !on.all ? 'Lihat tab Pensiun & Generasi.'
      : `Mendarat pas di petak ${size} = finis. Game jalan terus sampai 3 pemain finis: juara 1, 2, 3 menurut urutan finis.`),
    row('👀', 'Sudah finis', 'Bidakmu tetap di petak akhir dan kamu menonton sampai game selesai.'),
    row('🃏', 'Kartu besar', 'Kartu Jurus yang dimainkan dan kartu Nasib tampil besar sampai ditutup (OKE). Giliran baru pindah setelah pemainnya menekan OKE atau waktunya habis.'),
    row('↩️', 'Mantul', `Kalau angka dadu melebihi ${size}, sisa langkah berjalan mundur.`),
    row('💥', 'Senggolan', `Mendarat di petak yang sudah ada bidaknya: bidak lama terdorong mundur ${SENGGOL_BACK} (kecuali di petak 1).`),
    row('🚓', 'Ditilang', 'Kehilangan 1 giliran. Tanda "ditilang" muncul di daftar pemain.'),
    row('↩️', 'Jalan mundur', 'Dari kartu Putar Balik / Salah Jalan. Tanda "mundur" muncul di daftar pemain.'),
    row('🤝', 'Tangkis', `Orang Dalam membatalkan serangan, Ruqyah memantulkannya ke pengirim. Waktu memilih ${HOST.defendMs / 1000} detik.`),
    row('🆘', 'Kejar-kejaran', `Paling belakang dan tangan kosong: ${pct(BAL.catchupChance)} peluang dapat 1 kartu di awal giliran.`),
    row('⏱️', 'Waktu giliran', `${turn}. Kalau habis, dadu dilempar otomatis; ${HOST.afkTurns} giliran diam berturut-turut → autopilot.`),
    ...(settings?.timeLimitMin ? [row('⌛', 'Batas waktu', `${settings.timeLimitMin} menit. Habis → yang sudah finis di depan, sisanya dari skor.`)] : []),
  ] }] });

  return tabs;
}

// Isi tooltip satu petak. opts: { settings, state, props, kpr } — props/kpr bawaan mengikuti settings.
// state (opsional) dipakai untuk jebakan, pemilik properti, rumah pemain & bidak di petak itu.
export function tileTip(board, n, opts = {}) {
  const B = board, st = opts.state, settings = opts.settings ?? st?.settings ?? null;
  const on = activeMechanics(settings);
  const showProps = opts.props ?? on.property, showKpr = opts.kpr ?? on.kpr;
  const ph = phaseOf(B, n), lines = [];
  const lad = B.ladders.find(l => l.from === n), ladTop = B.ladders.find(l => l.to === n);
  const sn = B.snakes.find(s => s.from === n), snTail = B.snakes.find(s => s.to === n);
  const prop = showProps && B.properties.find(p => p.tile === n);
  if (n === B.size) lines.push(['🏖️', 'Pensiun', 'Tujuan akhir. Harus pas, kelebihan langkah memantul mundur.']);
  else if (B.icons[n]) lines.push([B.icons[n], PHASE_START[ph.id] || ph.name, 'Awal fase ' + ph.name + '.']);
  if (lad) lines.push(['🪜', 'Tangga: ' + lad.title, `${lad.text} Naik ke petak ${lad.to}.`]);
  if (ladTop) lines.push(['⬆️', 'Ujung tangga', `Tujuan tangga "${ladTop.title}" dari petak ${ladTop.from}.`]);
  if (sn) lines.push(['🐍', 'Ular: ' + sn.title, `${sn.text} Turun ke petak ${sn.to}.` +
    (on.rezeki && !on.all ? ` Bisa disogok ${sogokCost(sn.from, sn.to)} koin.` : '')]);
  if (snTail) lines.push(['⬇️', 'Ekor ular', `Ujung ular "${snTail.title}" dari petak ${snTail.from}.`]);
  if (B.jurus.includes(n)) lines.push(['🃏', 'Petak Jurus', on.rezeki && !on.all
    ? `Boleh beli 1 kartu Jurus seharga ${BAL.cardPrice} koin (maks. ${MAX_HAND} di tangan).`
    : `Dapat 1 kartu Jurus (maks. ${MAX_HAND} di tangan).`]);
  if (B.nasib.includes(n)) lines.push(['❓', 'Petak Nasib', 'Ambil kartu Nasib, lalu lempar dadu untuk hasilnya.']);
  if (prop) {
    const oi = st?.owners?.[n], owner = oi != null ? st.players[oi] : null;
    lines.push(['🏪', 'Properti: ' + prop.name, owner
      ? `Milik <span style="color:${owner.color}">●</span> ${esc(owner.name)} (harga ${prop.price} koin). Pemain lain yang mendarat bayar sewa ${prop.rent} koin.`
      : `Belum ada pemilik. Harga ${prop.price} koin, sewa ${prop.rent} koin.`]);
  }
  if ((opts.kasino ?? on.kasino) && (B.kasino ?? []).includes(n)) {
    lines.push(['🎰', 'Petak Kasino', `Koin minimal ${STAKES[0]}: boleh main rolet sekali (taruhan ${STAKES.join(' / ')}). Bisa juga lewat.`]);
  }
  if (showKpr && B.kpr.includes(n)) {
    const owners = st ? st.players.filter(p => p.house) : [];
    lines.push(['🏠', 'Petak KPR', `Kesempatan beli rumah seharga ${BAL.housePrice} koin${on.all || settings?.retire === 'lengkap' ? ' (syarat pensiun Lengkap)' : ''}.` +
      (owners.length ? ' Sudah punya rumah: ' + owners.map(p => `<span style="color:${p.color}">●</span> ${esc(p.name)}`).join(', ') + '.' : '')]);
  }
  if (st) {
    const trap = st.traps?.[n];
    if (trap != null) lines.push(['📱', 'Jebakan Pinjol', `Dipasang ${esc(st.players[trap].name)}. Yang mendarat mundur ${effectValues(st.settings?.intensity).pinjol} (kecuali pemasangnya).`]);
    const here = st.players.filter(p => p.pos === n);
    if (here.length) lines.push(['👥', 'Di sini', here.map(p => `<span style="color:${p.color}">●</span> ${esc(p.name)}`).join(', ')]);
  }
  if (!lines.length) lines.push(['▫️', 'Petak biasa', `Tidak ada kejadian khusus. Kalau ada bidak lain di sini, mereka terdorong mundur ${SENGGOL_BACK} (senggolan).`]);
  return `<div class="tt-head"><b>Petak ${n}</b><span style="background:${ph.color}">${ph.name}</span></div>` +
    lines.map(([i, t, d]) => `<div class="tt-row"><i>${i}</i><div><b>${esc(t)}</b><small>${d}</small></div></div>`).join('');
}
