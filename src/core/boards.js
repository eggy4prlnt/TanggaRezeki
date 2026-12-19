// boards.js — definisi papan 100/150/200 (data murni, tanpa efek samping)

const PH = {
  bayi:     { id: 'bayi',     name: 'Bayi & Balita',    color: '#ffc9d6', building: 'POSYANDU',  icon: '🍼' },
  sekolah:  { id: 'sekolah',  name: 'Sekolah',          color: '#ffe08a', building: 'SD NEGERI', icon: '🎒' },
  remaja:   { id: 'remaja',   name: 'Remaja',           color: '#b9ecf2', building: 'WARNET',    icon: '🎮' },
  kuliah:   { id: 'kuliah',   name: 'Kuliah',           color: '#a8ebc4', building: 'KAMPUS',    icon: '🎓' },
  merantau: { id: 'merantau', name: 'Merantau',         color: '#e1f0a3', building: 'TERMINAL',  icon: '🚌' },
  kerja:    { id: 'kerja',    name: 'Kerja',            color: '#a9d4ff', building: 'KANTOR',    icon: '💼' },
  usaha:    { id: 'usaha',    name: 'Punya Usaha',      color: '#f5b8e0', building: 'RUKO',      icon: '🏪' },
  nikah:    { id: 'nikah',    name: 'Nikah & Keluarga', color: '#d9c4ff', building: 'KONDANGAN', icon: '💍' },
  cucu:     { id: 'cucu',     name: 'Punya Cucu',       color: '#cfe0c3', building: 'TAMAN',     icon: '👶' },
  pensiun:  { id: 'pensiun',  name: 'Pensiun',          color: '#ffc79e', building: 'POS RONDA', icon: '👴' },
};

// Nama properti dan harga dasar per fase. Sewa = round(harga × 0.25).
const PROP = {
  kuliah:   { price: 30,  names: ['Fotokopi', 'Konter Pulsa'] },
  merantau: { price: 45,  names: ['Kos-kosan', 'Laundry'] },
  kerja:    { price: 60,  names: ['Warung', 'Bengkel', 'Kontrakan'] },
  usaha:    { price: 80,  names: ['Ruko', 'Toko Kelontong', 'Rumah Makan'] },
  nikah:    { price: 100, names: ['Kontrakan', 'Salon', 'Ruko'] },
  cucu:     { price: 120, names: ['Warung Kopi', 'Kebun'] },
  pensiun:  { price: 140, names: ['Kos-kosan', 'Kolam Pancing'] },
};

// Teks tangga dan ular. Satu entri dipakai ulang di papan lain bila fasenya sama.
const LAD = {
  imunisasi:  ['Imunisasi Lengkap', 'Badan sehat, tumbuh pesat!'],
  lomba17:    ['Juara Lomba 17-an', 'Menang panjat pinang, dapet sepeda!'],
  snbp:       ['Lolos SNBP', 'Masuk kampus negeri tanpa tes!'],
  ordal:      ['Dapet Orang Dalam', 'Om kamu kenal HRD-nya.'],
  viral:      ['Konten Viral', 'FYP semalaman, endorse berdatangan!'],
  cpns:       ['Lulus CPNS', 'Aman sampai pensiun, katanya.'],
  arisan:     ['Menang Arisan', 'Narik duluan, langsung DP rumah!'],
  bayiNgomong:['Kata Pertama: Mama', 'Seisi rumah menangis haru, videonya dikirim ke semua grup.'],
  cerdasCermat:['Juara Cerdas Cermat', 'Hafal semua ibu kota provinsi, dapat piala bergilir.'],
  osis:       ['Jadi Ketua OSIS', 'Tanda tangan di proposal, kantin pun segan.'],
  sidang:     ['Sidang Sekali Lolos', 'Penguji senyum, dosen pembimbing menangis haru.'],
  magang:     ['Magang Digaji', 'Ternyata bukan cuma disuruh fotokopi.'],
  kosMurah:   ['Kos Murah Dekat Kantor', 'Ibu kos baik, token listrik dibagi rata.'],
  sedaerah:   ['Ketemu Teman Sedaerah', 'Ada yang nraktir soto di tanah rantau.'],
  naikJabatan:['Naik Jabatan', 'Dari staf jadi supervisor, gaji naik dua koma lima persen.'],
  bonus:      ['Bonus Akhir Tahun', 'Amplopnya tebal, langsung dicicil semua.'],
  mertua:     ['Mertua Baik Hati', 'Tiap main dibekali rendang sekardus.'],
  rapor:      ['Anak Juara Kelas', 'Rapor dibagikan, dipamerkan ke seluruh grup RT.'],
  jht:        ['Dana Pensiun Cair', 'Jaminan hari tua akhirnya turun juga.'],
  warungMaps: ['Warung Viral di Maps', 'Ulasan bintang lima, antrean sampai trotoar.'],
  katering:   ['Orderan Katering Hajatan', 'Pak Lurah pesan nasi kotak seribu.'],
  cucuLahir:  ['Cucu Pertama Lahir', 'Kamu dipanggil Kakek atau Nenek, dunia indah.'],
  cucuMengaji:['Cucu Khatam Ngaji', 'Tetangga ikut bangga, nasi kuning dibagi-bagi.'],
  umrah:      ['Tabungan Umrah Cukup', 'Berangkat bareng rombongan pengajian, oleh-olehnya kurma sekoper.'],
};
const SNK = {
  nyontek:    ['Ketahuan Nyontek', 'Dipanggil ke ruang BK. Orang tua ikut dipanggil.'],
  hujan:      ['Main Hujan-hujanan', 'Masuk angin, dikerokin seminggu.'],
  skripsi:    ['Skripsi Ditolak', 'Dosen pembimbing ghosting tiga bulan.'],
  phk:        ['Kena PHK', '"Efisiensi," kata HRD.'],
  bodong:     ['Investasi Bodong', 'Katanya profit 30% per minggu…'],
  judol:      ['Main Judol', 'Katanya gacor, ternyata rungkad.'],
  pinjol:     ['Kena Pinjol', 'Bunganya beranak pinak.'],
  tilang:     ['Ditilang', 'Uang damai habis, mundur deh.'],
  asamUrat:   ['Asam Urat Kambuh', 'Kebanyakan jeroan pas Lebaran.'],
  lupaPR:     ['Lupa Kerjakan PR', 'Dijemur di tiang bendera sambil hormat.'],
  warnet:     ['Bolos ke Warnet', 'Masih pakai seragam, ketahuan guru BK.'],
  gebetan:    ['Gebetan Pilih Kakak Kelas', 'Move on-nya butuh tiga album sedih.'],
  dosenKiller:['Dosen Killer', 'Nilai E, ngulang tahun depan.'],
  laptop:     ['Laptop Mati Sebelum Save', 'Skripsi bab tiga lenyap tanpa jejak.'],
  busTerakhir:['Ketinggalan Bus Terakhir', 'Terminal sepi, dompet pun tipis.'],
  calo:       ['Kena Tipu Calo Kos', 'Uang muka melayang, kosnya ternyata fiktif.'],
  bosMarah:   ['Dimarahi Bos Pagi-pagi', 'Rapat dadakan jam tujuh, kopi belum jadi.'],
  lembur:     ['Lembur Tanpa Uang Lembur', 'Janjinya makan malam, dapatnya gorengan dingin.'],
  cicilan:    ['Cicilan Motor Nunggak', 'Penagih ketok pintu pas lagi hajatan.'],
  listrik:    ['Tagihan Listrik Meroket', 'Anak-anak dingin ber-AC, dompet kepanasan.'],
  mertuaNginap:['Mertua Menginap Sebulan', 'Katanya seminggu, kini ikut arisan RT.'],
  obat:       ['Lupa Minum Obat Tensi', 'Darah tinggi kumat, opname semalam.'],
  telepon:    ['Telepon "Mama Minta Pulsa"', 'Transfer dulu, nanti dijelaskan.'],
  kolesterol: ['Kolesterol Naik', 'Sate kambing semalam ternyata ada harganya.'],
  kamarMandi: ['Terpeleset di Kamar Mandi', 'Lantai licin, tulang pun protes.'],
  pinAtm:     ['Lupa PIN ATM', 'Tiga kali salah, kartu terblokir.'],
  warungSepi: ['Warung Sepi Pembeli', 'Dagangan basi, kucing yang kenyang.'],
  pungli:     ['Kena Pungli Preman Pasar', 'Uang keamanan naik tiap bulan.'],
  cucuMal:    ['Cucu Ngambek di Mal', 'Es krim jatuh, tangisan menggema, dompet menipis.'],
  jagaCucu:   ['Jaga Cucu Seharian', 'Tenaga habis, encok ikut menagih.'],
};

// Tata letak. Tiap entri [dari, ke, kunci teks]. Aturan (Ruling R15, dicek tests/board-layout.test.mjs):
// ular/tangga tidak bersilangan, ujungnya bergeser ≤ 3 kolom, jarak antarsegmen ≥ 0,8 petak (titik tengah petak).
const LAYOUT = {
  100: {
    cols: 10, rows: 10,
    phases: [['bayi', 1, 15], ['sekolah', 16, 30], ['kuliah', 31, 45], ['kerja', 46, 65], ['nikah', 66, 85], ['pensiun', 86, 100]],
    // Disetel Task 8 (preset Kilat): tidak ada ular di petak 93–99, petak Jurus 6. Tata letak ulang Task 11 (R15).
    ladders: [[2,25,'imunisasi'],[8,30,'bayiNgomong'],[21,44,'snbp'],[28,45,'lomba17'],[33,55,'ordal'],[41,60,'magang'],[50,72,'viral'],[61,84,'cpns'],[71,92,'arisan'],[81,99,'mertua']],
    snakes: [[26,15,'nyontek'],[36,23,'hujan'],[49,32,'skripsi'],[58,42,'phk'],[68,53,'bodong'],[74,57,'judol'],[77,64,'pinjol'],[87,76,'tilang'],[88,73,'asamUrat']],
    jurus: [7, 27, 48, 67, 85, 94],
    nasib: [11, 19, 31, 40, 52, 65, 80, 89],
    kpr: { kerja: 2, nikah: 1 },
    props: { kuliah: 2, kerja: 3, nikah: 2, pensiun: 1 },
  },
  150: {
    cols: 15, rows: 10,
    phases: [['bayi', 1, 15], ['sekolah', 16, 30], ['remaja', 31, 45], ['kuliah', 46, 62], ['merantau', 63, 78], ['kerja', 79, 102], ['nikah', 103, 125], ['pensiun', 126, 150]],
    ladders: [[7,24,'bayiNgomong'],[18,45,'cerdasCermat'],[20,43,'lomba17'],[34,57,'osis'],[48,73,'sidang'],[65,86,'magang'],[78,102,'naikJabatan'],[94,120,'bonus'],[106,134,'mertua'],[121,148,'rapor'],[131,140,'jht']],
    snakes: [[28,6,'lupaPR'],[39,22,'warnet'],[40,21,'gebetan'],[49,41,'dosenKiller'],[59,33,'laptop'],[68,53,'busTerakhir'],[72,52,'calo'],[87,61,'bosMarah'],[100,80,'lembur'],[114,99,'cicilan'],[117,97,'listrik'],[130,112,'obat'],[133,104,'telepon'],[142,127,'kolesterol'],[146,124,'kamarMandi']],
    kpr: { kerja: 2, nikah: 2 },
    props: { kuliah: 2, merantau: 2, kerja: 3, nikah: 3, pensiun: 2 },
  },
  200: {
    cols: 20, rows: 10,
    phases: [['bayi', 1, 14], ['sekolah', 15, 30], ['remaja', 31, 45], ['kuliah', 46, 60], ['merantau', 61, 76], ['kerja', 77, 100], ['usaha', 101, 122], ['nikah', 123, 146], ['cucu', 147, 170], ['pensiun', 171, 200]],
    // Disetel Task 8 (preset Seumur Hidup, 2 generasi): petak Jurus separuh, KPR banyak supaya syarat rumah bisa dikejar.
    // Task 11 (R15): 21 tangga panjang (naik ±19–41) dan 18 ular pendek, tanpa silang.
    ladders: [[5,33,'imunisasi'],[9,30,'lomba17'],[18,57,'cerdasCermat'],[20,59,'snbp'],[32,51,'osis'],[39,79,'viral'],[49,72,'sidang'],[63,100,'kosMurah'],[71,93,'sedaerah'],[80,120,'naikJabatan'],[86,113,'bonus'],[90,111,'warungMaps'],[107,135,'katering'],[109,132,'arisan'],[119,158,'mertua'],[121,159,'rapor'],[140,181,'cucuLahir'],[145,178,'cpns'],[149,172,'cucuMengaji'],[161,197,'umrah'],[167,196,'jht']],
    snakes: [[28,16,'lupaPR'],[43,37,'warnet'],[48,36,'dosenKiller'],[64,54,'laptop'],[68,52,'busTerakhir'],[82,76,'bosMarah'],[89,75,'lembur'],[102,96,'judol'],[105,94,'warungSepi'],[124,118,'pungli'],[128,116,'cicilan'],[142,136,'listrik'],[146,133,'mertuaNginap'],[151,131,'cucuMal'],[164,154,'jagaCucu'],[169,153,'obat'],[183,176,'telepon'],[185,173,'kolesterol']],
    jurusN: 10,
    kpr: { kerja: 3, usaha: 3, nikah: 4 },
    props: { kuliah: 2, merantau: 2, kerja: 3, usaha: 3, nikah: 2, cucu: 2, pensiun: 2 },
  },
};

const KASINO_N = { 100: 2, 150: 3, 200: 4 };

// Pilih `count` petak bebas, tersebar rata di [from, to]; `taken` ikut diperbarui.
function spread(taken, from, to, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const target = Math.round(from + ((i + 0.5) * (to - from + 1)) / count - 0.5);
    for (let d = 0; d <= to - from; d++) {
      const t = [target + d, target - d].find(x => x >= from && x <= to && !taken.has(x));
      if (t !== undefined) { taken.add(t); out.push(t); break; }
    }
  }
  return out.sort((a, b) => a - b);
}

function build(size) {
  const L = LAYOUT[size];
  const phases = L.phases.map(([id, from, to]) => {
    const { name, color, building } = PH[id];
    return { id, name, color, from, to, building };
  });
  const ladders = L.ladders.map(([from, to, k]) => ({ from, to, title: LAD[k][0], text: LAD[k][1] }));
  const snakes = L.snakes.map(([from, to, k]) => ({ from, to, title: SNK[k][0], text: SNK[k][1] }));

  const taken = new Set([1, size]);
  for (const x of [...ladders, ...snakes]) { taken.add(x.from); taken.add(x.to); }
  for (const ph of phases) taken.add(ph.from); // petak awal fase dipakai ikon

  const jurus = L.jurus ?? [];
  const nasib = L.nasib ?? [];
  jurus.forEach(t => taken.add(t)); nasib.forEach(t => taken.add(t));
  if (!L.jurus) { // bawaan ±1 Jurus per 10 petak, ±1 Nasib per 12 petak; jurusN/nasibN menimpa jumlahnya
    jurus.push(...spread(taken, 2, size - 1, L.jurusN ?? Math.floor(size / 10)));
    nasib.push(...spread(taken, 2, size - 1, L.nasibN ?? Math.floor(size / 12)));
    jurus.sort((a, b) => a - b); nasib.sort((a, b) => a - b);
  }

  const range = id => phases.find(p => p.id === id);
  const kpr = [], properties = [];
  for (const [id, n] of Object.entries(L.kpr)) kpr.push(...spread(taken, range(id).from, range(id).to, n));
  for (const [id, n] of Object.entries(L.props)) {
    const ph = range(id), spec = PROP[id];
    spread(taken, ph.from, ph.to, n).forEach((tile, i) => {
      properties.push({ tile, name: spec.names[i % spec.names.length], price: spec.price, rent: Math.round(spec.price * 0.25) });
    });
  }
  kpr.sort((a, b) => a - b); properties.sort((a, b) => a.tile - b.tile);
  // Kasino (Ruling R48): dipilih paling akhir di petak polos supaya petak lain tidak bergeser. Hanya aktif saat Rezeki
  // dan pengaturan Kasino menyala (rules/casino.js); petak properti ikut dihindari walau Properti mati.
  const kasino = spread(taken, Math.round(size * 0.15), size - 8, KASINO_N[size]);

  const icons = { [size]: '🏖️' };
  for (const ph of phases) icons[ph.from] = PH[ph.id].icon;

  return { size, cols: L.cols, rows: L.rows, phases, ladders, snakes, jurus, nasib, kpr, properties, kasino, icons };
}

const cache = new Map();
export function getBoard(size) {
  if (!LAYOUT[size]) throw new Error(`Ukuran papan tidak dikenal: ${size}`);
  if (!cache.has(size)) cache.set(size, build(size));
  return cache.get(size);
}

export function phaseOf(board, n) {
  return board.phases.find(p => n >= p.from && n <= p.to) ?? board.phases[0];
}

// Zig-zag dari kiri bawah: baris genap (0,2,..) ke kanan, baris ganjil ke kiri.
export function tileCoord(board, n) {
  const row = Math.floor((n - 1) / board.cols);
  const i = (n - 1) % board.cols;
  return { col: row % 2 === 0 ? i : board.cols - 1 - i, row };
}
