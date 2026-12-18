// data.js — isi permainan Tangga Rezeki (preview)

export const COLORS = ['#FF4B59','#2563EB','#24B988','#F6B51E','#9658F7','#EE6A14','#14B8C4','#FF6CB8','#7C8B2E','#5B5F73'];
export const AVATARS = ['🧑','👩','🧔','👧','👨','👩‍🦱','👴','🧑‍🦲','👵','🧕'];
export const BOT_NAMES = ['Ucup','Mimin','Bang Jago','Teh Euis','Mas Bro','Cak Dul','Bu RT','Kang Ojol','Om Telolet','Neng Geulis'];

export const PHASES = [
  { from: 1,  to: 15,  name: 'Bayi & Balita',    color: '#ffc9d6' },
  { from: 16, to: 30,  name: 'Sekolah',          color: '#ffe08a' },
  { from: 31, to: 45,  name: 'Kuliah',           color: '#a8ebc4' },
  { from: 46, to: 65,  name: 'Kerja',            color: '#a9d4ff' },
  { from: 66, to: 85,  name: 'Nikah & Keluarga', color: '#d9c4ff' },
  { from: 86, to: 100, name: 'Pensiun',          color: '#ffc79e' },
];
export const phaseOf = n => PHASES.find(p => n >= p.from && n <= p.to) || PHASES[0];

// Tangga: dari → ke
export const LADDERS = [
  { from: 4,  to: 25, title: 'Imunisasi Lengkap',   text: 'Badan sehat, tumbuh pesat!' },
  { from: 13, to: 32, title: 'Juara Lomba 17-an',   text: 'Menang panjat pinang, dapet sepeda!' },
  { from: 21, to: 42, title: 'Lolos SNBP',          text: 'Masuk kampus negeri tanpa tes!' },
  { from: 36, to: 57, title: 'Dapet Orang Dalam',   text: 'Om kamu kenal HRD-nya.' },
  { from: 50, to: 71, title: 'Konten Viral',        text: 'FYP semalaman, endorse berdatangan!' },
  { from: 63, to: 82, title: 'Lulus CPNS',          text: 'Aman sampai pensiun, katanya.' },
  { from: 69, to: 91, title: 'Menang Arisan',       text: 'Narik duluan, langsung DP rumah!' },
];

// Ular: kepala → ekor
export const SNAKES = [
  { from: 26, to: 6,  title: 'Ketahuan Nyontek',     text: 'Dipanggil ke ruang BK. Orang tua ikut dipanggil.' },
  { from: 30, to: 10, title: 'Main Hujan-hujanan',   text: 'Masuk angin, dikerokin seminggu.' },
  { from: 43, to: 23, title: 'Skripsi Ditolak',      text: 'Dosen pembimbing ghosting tiga bulan.' },
  { from: 54, to: 33, title: 'Kena PHK',             text: '"Efisiensi," kata HRD.' },
  { from: 64, to: 46, title: 'Investasi Bodong',     text: 'Katanya profit 30% per minggu…' },
  { from: 74, to: 55, title: 'Main Judol',           text: 'Katanya gacor, ternyata rungkad.' },
  { from: 88, to: 68, title: 'Kena Pinjol',          text: 'Bunganya beranak pinak.' },
  { from: 95, to: 75, title: 'Ditilang',             text: 'Uang damai habis, mundur deh.' },
  { from: 97, to: 77, title: 'Asam Urat Kambuh',     text: 'Kebanyakan jeroan pas Lebaran.' },
];

export const JURUS_TILES = [7, 15, 27, 34, 48, 59, 67, 76, 85, 94];
export const NASIB_TILES = [11, 19, 31, 40, 52, 65, 80, 89];
export const TILE_ICONS = { 1: '🍼', 16: '🎒', 31: '🎓', 46: '💼', 66: '💍', 86: '👴', 100: '🏖️' };

// Kartu Jurus. kind: 'attack' (dipakai di giliran sendiri ke 1 lawan) | 'defense' (dipakai saat diserang)
export const JURUS = {
  SANTET:  { kind: 'attack',  name: 'Santet',        icon: '🪆', color: '#9658F7', bg: '#efe6ff', tag: 'SERANG', desc: 'Lawan mundur 6 petak.' },
  TILANG:  { kind: 'attack',  name: 'Tilang',        icon: '🚓', color: '#2563EB', bg: '#e3edff', tag: 'SERANG', desc: 'Lawan kehilangan 1 giliran.' },
  TUKAR:   { kind: 'attack',  name: 'Tukar Nasib',   icon: '🔄', color: '#EE6A14', bg: '#ffeede', tag: 'USIL',   desc: 'Tukar posisi dengan lawan.' },
  BEGAL:   { kind: 'attack',  name: 'Begal',         icon: '🏍️', color: '#5B5F73', bg: '#eceef4', tag: 'USIL',   desc: 'Rampas 1 kartu acak lawan.' },
  PINJOL:  { kind: 'attack',  name: 'Sebar Pinjol',  icon: '📱', color: '#FF4B59', bg: '#ffe5e8', tag: 'JEBAKAN',desc: 'Pasang jebakan di depan lawan. Yang kena mundur 10.' },
  ORDAL:   { kind: 'defense', name: 'Orang Dalam',   icon: '🤝', color: '#24B988', bg: '#ddf7ea', tag: 'TANGKIS',desc: 'Batalkan serangan ke kamu.' },
  SALAH:   { kind: 'attack',  name: 'Salah Jalan',   icon: '🗺️', color: '#B5179E', bg: '#fbe3f4', tag: 'USIL',   desc: 'Lemparan dadu lawan berikutnya jalan mundur.' },
  PUTAR:   { kind: 'self',    name: 'Putar Balik',   icon: '↩️', color: '#5E7A1E', bg: '#eef3d6', tag: 'SIASAT', desc: 'Lemparan dadumu berikutnya jalan mundur.' },
  RUQYAH:  { kind: 'defense', name: 'Ruqyah',        icon: '📿', color: '#14B8C4', bg: '#dcf6f8', tag: 'PANTUL', desc: 'Pantulkan serangan ke pengirimnya.' },
};
export const DECK = ['SANTET','SANTET','SANTET','TILANG','TILANG','TUKAR','BEGAL','BEGAL','PINJOL','PINJOL','ORDAL','ORDAL','ORDAL','RUQYAH','SALAH','SALAH','PUTAR','PUTAR'];
export const MAX_HAND = 3;

// Kartu Nasib: lempar dadu lagi, hasil menurut rentang angka.
// fx: { move:n } maju/mundur, { card:1 } dapat kartu Jurus, { skip:1 } lewati giliran
export const NASIB = [
  { title: 'Kondangan', text: 'Diundang nikahan teman SD.', rows: [
    [1, 2, 'Salah gedung, malu banget.', { move: -3 }],
    [3, 4, 'Makan prasmanan sampai kenyang.', {}],
    [5, 6, 'Dapet doorprize kulkas!', { move: 4 }] ] },
  { title: 'Mudik Lebaran', text: 'Pulang kampung naik motor.', rows: [
    [1, 3, 'Macet total di jalur Pantura.', { move: -2 }],
    [4, 6, 'Lancar jaya, THR aman.', { move: 3 }] ] },
  { title: 'Ikut Demo', text: 'Diajak teman turun ke jalan.', rows: [
    [1, 2, 'Kena gas air mata.', { skip: 1 }],
    [3, 4, 'Dapet nasi bungkus.', { card: 1 }],
    [5, 6, 'Masuk TV, jadi terkenal.', { move: 3 }] ] },
  { title: 'Grup WA Keluarga', text: 'Om share berita heboh.', rows: [
    [1, 3, 'Ikut nyebar hoax, kena tegur.', { move: -2 }],
    [4, 6, 'Kamu yang klarifikasi. Keren!', { card: 1 }] ] },
  { title: 'Serangan Fajar', text: 'Ada amplop di bawah pintu.', rows: [
    [1, 6, 'Lumayan buat modal.', { card: 1 }] ] },
  { title: 'Dijulidin Tetangga', text: '"Kok belum nikah? Kok belum punya anak?"', rows: [
    [1, 4, 'Kepikiran terus.', { move: -2 }],
    [5, 6, 'Bodo amat, gas terus!', { move: 2 }] ] },
  { title: 'Lomba 17 Agustus', text: 'Ikut balap karung RT.', rows: [
    [1, 2, 'Jatuh duluan.', { move: -1 }],
    [3, 5, 'Juara 2, dapet buku tulis.', { move: 1 }],
    [6, 6, 'Juara 1! Hadiah kipas angin.', { move: 5 }] ] },
  { title: 'Ditawari MLM', text: '"Mau jadi bos di usia muda?"', rows: [
    [1, 3, 'Ikut, malah rugi.', { move: -3 }],
    [4, 6, 'Tolak dengan sopan.', { card: 1 }] ] },
];
