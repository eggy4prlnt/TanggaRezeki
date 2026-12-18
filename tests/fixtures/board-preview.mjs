// board-preview.mjs — snapshot beku papan 100 (tata letak preview) untuk tes aturan inti (Ruling R2).
// Jangan diubah saat papan asli disetel ulang (Task 8); tes aturan bergantung pada angka-angka ini.
const deepFreeze = o => { Object.values(o).forEach(v => v && typeof v === 'object' && deepFreeze(v)); return Object.freeze(o); };

export const BOARD_PREVIEW = deepFreeze({
 "size": 100,
 "cols": 10,
 "rows": 10,
 "phases": [
  {
   "id": "bayi",
   "name": "Bayi & Balita",
   "color": "#ffc9d6",
   "from": 1,
   "to": 15,
   "building": "POSYANDU"
  },
  {
   "id": "sekolah",
   "name": "Sekolah",
   "color": "#ffe08a",
   "from": 16,
   "to": 30,
   "building": "SD NEGERI"
  },
  {
   "id": "kuliah",
   "name": "Kuliah",
   "color": "#a8ebc4",
   "from": 31,
   "to": 45,
   "building": "KAMPUS"
  },
  {
   "id": "kerja",
   "name": "Kerja",
   "color": "#a9d4ff",
   "from": 46,
   "to": 65,
   "building": "KANTOR"
  },
  {
   "id": "nikah",
   "name": "Nikah & Keluarga",
   "color": "#d9c4ff",
   "from": 66,
   "to": 85,
   "building": "KONDANGAN"
  },
  {
   "id": "pensiun",
   "name": "Pensiun",
   "color": "#ffc79e",
   "from": 86,
   "to": 100,
   "building": "POS RONDA"
  }
 ],
 "ladders": [
  {
   "from": 4,
   "to": 25,
   "title": "Imunisasi Lengkap",
   "text": "Badan sehat, tumbuh pesat!"
  },
  {
   "from": 13,
   "to": 32,
   "title": "Juara Lomba 17-an",
   "text": "Menang panjat pinang, dapet sepeda!"
  },
  {
   "from": 21,
   "to": 42,
   "title": "Lolos SNBP",
   "text": "Masuk kampus negeri tanpa tes!"
  },
  {
   "from": 36,
   "to": 57,
   "title": "Dapet Orang Dalam",
   "text": "Om kamu kenal HRD-nya."
  },
  {
   "from": 50,
   "to": 71,
   "title": "Konten Viral",
   "text": "FYP semalaman, endorse berdatangan!"
  },
  {
   "from": 63,
   "to": 82,
   "title": "Lulus CPNS",
   "text": "Aman sampai pensiun, katanya."
  },
  {
   "from": 69,
   "to": 91,
   "title": "Menang Arisan",
   "text": "Narik duluan, langsung DP rumah!"
  }
 ],
 "snakes": [
  {
   "from": 26,
   "to": 6,
   "title": "Ketahuan Nyontek",
   "text": "Dipanggil ke ruang BK. Orang tua ikut dipanggil."
  },
  {
   "from": 30,
   "to": 10,
   "title": "Main Hujan-hujanan",
   "text": "Masuk angin, dikerokin seminggu."
  },
  {
   "from": 43,
   "to": 23,
   "title": "Skripsi Ditolak",
   "text": "Dosen pembimbing ghosting tiga bulan."
  },
  {
   "from": 54,
   "to": 33,
   "title": "Kena PHK",
   "text": "\"Efisiensi,\" kata HRD."
  },
  {
   "from": 64,
   "to": 46,
   "title": "Investasi Bodong",
   "text": "Katanya profit 30% per minggu…"
  },
  {
   "from": 74,
   "to": 55,
   "title": "Main Judol",
   "text": "Katanya gacor, ternyata rungkad."
  },
  {
   "from": 88,
   "to": 68,
   "title": "Kena Pinjol",
   "text": "Bunganya beranak pinak."
  },
  {
   "from": 95,
   "to": 75,
   "title": "Ditilang",
   "text": "Uang damai habis, mundur deh."
  },
  {
   "from": 97,
   "to": 77,
   "title": "Asam Urat Kambuh",
   "text": "Kebanyakan jeroan pas Lebaran."
  }
 ],
 "jurus": [
  7,
  15,
  27,
  34,
  48,
  59,
  67,
  76,
  85,
  94
 ],
 "nasib": [
  11,
  19,
  31,
  40,
  52,
  65,
  80,
  89
 ],
 "kpr": [
  51,
  61,
  78
 ],
 "properties": [
  {
   "tile": 35,
   "name": "Fotokopi",
   "price": 30,
   "rent": 8
  },
  {
   "tile": 41,
   "name": "Konter Pulsa",
   "price": 30,
   "rent": 8
  },
  {
   "tile": 49,
   "name": "Warung",
   "price": 60,
   "rent": 15
  },
  {
   "tile": 56,
   "name": "Bengkel",
   "price": 60,
   "rent": 15
  },
  {
   "tile": 62,
   "name": "Kontrakan",
   "price": 60,
   "rent": 15
  },
  {
   "tile": 72,
   "name": "Kontrakan",
   "price": 100,
   "rent": 25
  },
  {
   "tile": 81,
   "name": "Salon",
   "price": 100,
   "rent": 25
  },
  {
   "tile": 93,
   "name": "Kos-kosan",
   "price": 140,
   "rent": 35
  }
 ],
 "icons": {
  "1": "🍼",
  "16": "🎒",
  "31": "🎓",
  "46": "💼",
  "66": "💍",
  "86": "👴",
  "100": "🏖️"
 }
});
