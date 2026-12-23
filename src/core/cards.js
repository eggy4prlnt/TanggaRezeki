// cards.js — kartu Jurus, kartu Nasib, dan tumpukan menurut intensitas.
export const JURUS = {
  SANTET:  { kind: 'attack',  name: 'Santet',        icon: '🪆', color: '#9658F7', bg: '#efe6ff', tag: 'SERANG', desc: 'Lawan mundur 6 petak.' },
  TILANG:  { kind: 'attack',  name: 'Tilang',        icon: '🚓', color: '#2563EB', bg: '#e3edff', tag: 'SERANG', desc: 'Lawan kehilangan 1 giliran.' },
  TUKAR:   { kind: 'attack',  name: 'Tukar Nasib',   icon: '🔄', color: '#EE6A14', bg: '#ffeede', tag: 'USIL',   desc: 'Tukar posisi dengan lawan.' },
  BEGAL:   { kind: 'attack',  name: 'Begal',         icon: '🏍️', color: '#5B5F73', bg: '#eceef4', tag: 'USIL',   desc: 'Rampas 1 kartu acak lawan.' },
  PINJOL:  { kind: 'attack',  name: 'Sebar Pinjol',  icon: '📱', color: '#FF4B59', bg: '#ffe5e8', tag: 'JEBAKAN',desc: 'Pasang jebakan di depan lawan. Yang kena mundur 10.' },
  ORDAL:   { kind: 'defense', name: 'Orang Dalam',   icon: '🤝', color: '#24B988', bg: '#ddf7ea', tag: 'TANGKIS',desc: 'Batalkan serangan ke kamu.' },
  SALAH:   { kind: 'attack',  name: 'Salah Jalan',   icon: '🗺️', color: '#B5179E', bg: '#fbe3f4', tag: 'USIL',   desc: 'Lemparan dadu lawan berikutnya jalan mundur.' },
  PUTAR:   { kind: 'self',    name: 'Putar Balik',   icon: '↩️', color: '#5E7A1E', bg: '#eef3d6', tag: 'SIASAT', desc: 'Lemparan dadumu berikutnya otomatis ambil arah paling untung: maju, atau mundur kalau itu menghindari ular / naik tangga. Menangkal Salah Jalan.' },
  DADU:    { kind: 'self',    name: 'Dadu Pilihan',  icon: '🎲', color: '#C2410C', bg: '#ffedd5', tag: 'SIASAT', desc: 'Pilih dadumu berikutnya: genap (2/4/6) atau ganjil (1/3/5).' },
  AUDIT:   { kind: 'attack',  name: 'Audit',         icon: '🧾', color: '#0F766E', bg: '#d8f3ef', tag: 'USIL',   desc: 'Lawan main minigame 8 detik. Gagal = mundur 5 petak.' },
  RUQYAH:  { kind: 'defense', name: 'Ruqyah',        icon: '📿', color: '#14B8C4', bg: '#dcf6f8', tag: 'PANTUL', desc: 'Pantulkan serangan ke pengirimnya.' },
};

// Komposisi tumpukan per intensitas: kartu → jumlah.
const COMPOSITION = {
  santai: { SANTET: 2, TILANG: 1, TUKAR: 1, BEGAL: 1, AUDIT: 1, PINJOL: 1, ORDAL: 4, RUQYAH: 2, SALAH: 1, PUTAR: 2, DADU: 2 },
  normal: { SANTET: 3, TILANG: 2, TUKAR: 1, BEGAL: 2, AUDIT: 2, PINJOL: 2, ORDAL: 3, RUQYAH: 1, SALAH: 2, PUTAR: 2, DADU: 2 },
  brutal: { SANTET: 4, TILANG: 3, TUKAR: 2, BEGAL: 3, AUDIT: 3, PINJOL: 3, ORDAL: 2, RUQYAH: 1, SALAH: 3, PUTAR: 2, DADU: 1 },
};
// audit: mundur bila gagal minigame Audit (Ruling R49).
const EFFECTS = { santai: { santet: 4, pinjol: 6, audit: 3 }, normal: { santet: 6, pinjol: 10, audit: 5 }, brutal: { santet: 8, pinjol: 12, audit: 8 } };

export function buildDeck(intensity = 'normal') {
  const comp = COMPOSITION[intensity] || COMPOSITION.normal;
  return Object.entries(comp).flatMap(([k, n]) => Array(n).fill(k));
}
export function effectValues(intensity = 'normal') { return { ...(EFFECTS[intensity] || EFFECTS.normal) }; }

// Teks kartu dengan angka efek sesuai intensitas room (JURUS[k].desc = teks untuk intensitas Normal).
const DESC_FX = {
  SANTET: fx => `Lawan mundur ${fx.santet} petak.`,
  PINJOL: fx => `Pasang jebakan di depan lawan. Yang kena mundur ${fx.pinjol}.`,
  AUDIT: fx => `Lawan main minigame 8 detik. Gagal = mundur ${fx.audit} petak.`,
};
export function cardDesc(key, intensity = 'normal') {
  return DESC_FX[key] ? DESC_FX[key](effectValues(intensity)) : JURUS[key]?.desc ?? '';
}

// Kartu Nasib: lempar dadu, hasil menurut rentang. fx: { move, card, skip, coins }. `icon` = gambar kartu besar (R44).
// `coins` hanya dipakai saat Rezeki menyala; saat mati, diabaikan.
export const NASIB = [
  { icon: '💒', title: 'Kondangan', text: 'Diundang nikahan teman SD.', rows: [
    [1, 2, 'Salah gedung, malu banget.', { move: -3 }],
    [3, 4, 'Makan prasmanan sampai kenyang.', {}],
    [5, 6, 'Dapet doorprize kulkas!', { move: 4 }] ] },
  { icon: '🏍️', title: 'Mudik Lebaran', text: 'Pulang kampung naik motor.', rows: [
    [1, 3, 'Macet total di jalur Pantura.', { move: -2 }],
    [4, 6, 'Lancar jaya, THR aman.', { move: 3 }] ] },
  { icon: '📢', title: 'Ikut Demo', text: 'Diajak teman turun ke jalan.', rows: [
    [1, 2, 'Kena gas air mata.', { skip: 1 }],
    [3, 4, 'Dapet nasi bungkus.', { card: 1 }],
    [5, 6, 'Masuk TV, jadi terkenal.', { move: 3 }] ] },
  { icon: '📱', title: 'Grup WA Keluarga', text: 'Om share berita heboh.', rows: [
    [1, 3, 'Ikut nyebar hoax, kena tegur.', { move: -2 }],
    [4, 6, 'Kamu yang klarifikasi. Keren!', { card: 1 }] ] },
  { icon: '✉️', title: 'Serangan Fajar', text: 'Ada amplop di bawah pintu.', rows: [
    [1, 6, 'Lumayan buat modal.', { card: 1 }] ] },
  { icon: '👀', title: 'Dijulidin Tetangga', text: '"Kok belum nikah? Kok belum punya anak?"', rows: [
    [1, 4, 'Kepikiran terus.', { move: -2 }],
    [5, 6, 'Bodo amat, gas terus!', { move: 2 }] ] },
  { icon: '🏃', title: 'Lomba 17 Agustus', text: 'Ikut balap karung RT.', rows: [
    [1, 2, 'Jatuh duluan.', { move: -1 }],
    [3, 5, 'Juara 2, dapet buku tulis.', { move: 1 }],
    [6, 6, 'Juara 1! Hadiah kipas angin.', { move: 5 }] ] },
  { icon: '💼', title: 'Ditawari MLM', text: '"Mau jadi bos di usia muda?"', rows: [
    [1, 3, 'Ikut, malah rugi.', { move: -3 }],
    [4, 6, 'Tolak dengan sopan.', { card: 1 }] ] },

  { icon: '🪙', title: 'Arisan Dadakan', text: 'Bu RT mengumumkan arisan malam ini.', rows: [
    [1, 2, 'Kocokan lewat, kamu cuma kebagian gorengan.', {}],
    [3, 4, 'Dapat giliran narik, lumayan buat tambah modal.', { coins: 15 }],
    [5, 6, 'Dapat giliran, plus hadiah panci dari Bu RT.', { coins: 20, card: 1 }] ] },
  { icon: '💰', title: 'Bonus Akhir Tahun', text: 'Amplop cokelat ada di meja kerja.', rows: [
    [1, 2, 'Isinya cuma kalender dan sebungkus kerupuk.', {}],
    [3, 5, 'Lumayan, cukup buat bayar cicilan satu bulan.', { coins: 12 }],
    [6, 6, 'Bonus dobel. Bos lagi senang.', { coins: 30, move: 2 }] ] },
  // --- Kartu fase (Ruling R37): hanya diundi oleh pemain yang sedang berada di fase itu (papan tanpa fase itu tidak
  // pernah memakainya). Sengaja di ujung daftar supaya indeks kartu umum tidak bergeser. ---
  { phase: 'remaja', icon: '🌙', title: 'Remaja: Galau Tengah Malam', text: 'Status WA berubah jadi lirik lagu sedih.', rows: [
    [1, 3, 'Ditanyain satu RT, malunya sampai pagi.', { move: -2 }],
    [4, 5, 'Ada yang nge-DM, ternyata mau pinjam charger.', {}],
    [6, 6, 'Kamu viral jadi meme, malah dapet endorse receh.', { coins: 8 }] ] },
  { phase: 'remaja', icon: '🌃', title: 'Remaja: Nongkrong Lupa Waktu', text: 'Pulang lewat jam malam, bapak sudah di teras.', rows: [
    [1, 2, 'Dikunciin dari luar. Tidur di pos ronda.', { skip: 1 }],
    [3, 4, 'Cuma dibilangin panjang lebar.', { move: -1 }],
    [5, 6, 'Bawa martabak, bapak luluh.', { card: 1 }] ] },
  { phase: 'merantau', icon: '🏚️', title: 'Merantau: Kos Murah', text: 'Kosan dekat kantor, katanya "strategis".', rows: [
    [1, 2, 'Strategis buat banjir. Kasur ngambang.', { move: -3, coins: -6 }],
    [3, 4, 'Tetangga kos baik, sering bagi mi instan.', {}],
    [5, 6, 'Ibu kos ngasih diskon, katanya kamu mirip anaknya.', { coins: 10 }] ] },
  { phase: 'merantau', icon: '🍛', title: 'Merantau: Rindu Kampung', text: 'Cium bau sambal terasi dari warung sebelah.', rows: [
    [1, 3, 'Nangis sambil makan mi. Pulang kantor telat.', { skip: 1 }],
    [4, 6, 'Mamak kirim paket rendang. Semangat lagi!', { move: 3, coins: 5 }] ] },
  { phase: 'merantau', icon: '🛵', title: 'Merantau: Ojol Dadakan', text: 'Motor mogok, aplikasi ojol malah error.', rows: [
    [1, 2, 'Jalan kaki 5 km sambil bawa map.', { move: -2 }],
    [3, 5, 'Dapat tumpangan bapak-bapak baik hati.', { move: 1 }],
    [6, 6, 'Ternyata driver-nya teman SMP. Gratis plus es teh.', { move: 3, coins: 4 }] ] },
  { phase: 'usaha', icon: '🍜', title: 'Punya Usaha: Warung Viral', text: 'Dagangan dibahas selebgram lokal.', rows: [
    [1, 2, 'Antrean mengular, stok habis jam sepuluh. Pelanggan marah.', { move: -2 }],
    [3, 4, 'Ramai lumayan, untung tipis tapi aman.', { coins: 10 }],
    [5, 6, 'Pesanan sampai kewalahan. Untung gede!', { move: 3, coins: 25 }] ] },
  { phase: 'usaha', icon: '👨‍🍳', title: 'Punya Usaha: Karyawan Resign', text: 'Satu-satunya yang bisa masak pamit pulang kampung.', rows: [
    [1, 3, 'Kamu masak sendiri. Pelanggan kapok.', { move: -3, coins: -10 }],
    [4, 6, 'Ketemu pengganti yang jauh lebih jago.', { card: 1 }] ] },
  { phase: 'usaha', icon: '📑', title: 'Punya Usaha: Pajak Datang', text: 'Petugas datang membawa map biru tebal.', rows: [
    [1, 3, 'Ternyata banyak yang belum dilaporkan. Bayar denda.', { coins: -20 }],
    [4, 6, 'Semua beres, malah dikasih penyuluhan gratis.', {}] ] },
  { phase: 'cucu', icon: '👶', title: 'Punya Cucu: Jadi Babysitter', text: 'Anak titip cucu seharian, katanya "sebentar".', rows: [
    [1, 2, 'Cucu mewarnai tembok. Kamu ikut mewarnai juga.', { skip: 1 }],
    [3, 4, 'Main petak umpet, kamu kalah terus.', { move: -1 }],
    [5, 6, 'Dikasih uang jajan balik oleh cucu. Katanya sisa.', { coins: 6 }] ] },
  { phase: 'cucu', icon: '📖', title: 'Punya Cucu: Cerita Zaman Dulu', text: 'Cucu minta didongengkan sebelum tidur.', rows: [
    [1, 3, 'Kamu yang ketiduran duluan.', { move: -1 }],
    [4, 6, 'Cucu terpukau, ceritamu dibagikan ke kelas.', { move: 2, card: 1 }] ] },
];

// Rezeki mati: kartu yang semua hasilnya hanya koin (atau kosong) tidak berefek, jadi tidak ikut diundi.
export const NASIB_NO_REZEKI = NASIB.filter(c => c.rows.some(([, , , fx]) => fx.move || fx.card || fx.skip));
