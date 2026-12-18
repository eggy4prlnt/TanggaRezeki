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

// Tata letak awal. Tiap entri [dari, ke, kunci teks]. Task 8 boleh menggeser.
const LAYOUT = {
  100: {
    cols: 10, rows: 10,
    phases: [['bayi', 1, 15], ['sekolah', 16, 30], ['kuliah', 31, 45], ['kerja', 46, 65], ['nikah', 66, 85], ['pensiun', 86, 100]],
    // Disetel Task 8 (preset Kilat): ular lebih pendek, tidak ada ular di petak 93–99, petak Jurus 6.
    ladders: [[4,25,'imunisasi'],[9,30,'bayiNgomong'],[21,44,'snbp'],[28,47,'lomba17'],[36,58,'ordal'],[50,72,'viral'],[62,83,'cpns'],[69,90,'arisan'],[79,95,'mertua']],
    snakes: [[26,12,'nyontek'],[33,20,'hujan'],[43,29,'skripsi'],[54,41,'phk'],[64,51,'bodong'],[74,61,'judol'],[81,68,'pinjol'],[87,76,'tilang'],[92,78,'asamUrat']],
    jurus: [7, 27, 48, 67, 85, 94],
    nasib: [11, 19, 31, 40, 52, 65, 80, 89],
    kpr: { kerja: 2, nikah: 1 },
    props: { kuliah: 2, kerja: 3, nikah: 2, pensiun: 1 },
  },
  150: {
    cols: 15, rows: 10,
    phases: [['bayi', 1, 15], ['sekolah', 16, 30], ['remaja', 31, 45], ['kuliah', 46, 62], ['merantau', 63, 78], ['kerja', 79, 102], ['nikah', 103, 125], ['pensiun', 126, 150]],
    ladders: [[5,24,'bayiNgomong'],[18,38,'cerdasCermat'],[22,41,'lomba17'],[34,55,'osis'],[49,70,'sidang'],[58,80,'magang'],[66,88,'kosMurah'],[72,93,'sedaerah'],[84,108,'naikJabatan'],[95,118,'bonus'],[106,128,'mertua'],[115,137,'rapor'],[130,145,'jht']],
    snakes: [[28,9,'lupaPR'],[40,20,'warnet'],[44,27,'gebetan'],[52,36,'dosenKiller'],[60,42,'laptop'],[69,50,'busTerakhir'],[77,57,'calo'],[91,68,'bosMarah'],[99,79,'lembur'],[110,90,'cicilan'],[120,100,'listrik'],[124,104,'obat'],[135,112,'telepon'],[141,123,'kolesterol'],[147,131,'kamarMandi']],
    kpr: { kerja: 2, nikah: 2 },
    props: { kuliah: 2, merantau: 2, kerja: 3, nikah: 3, pensiun: 2 },
  },
  200: {
    cols: 20, rows: 10,
    phases: [['bayi', 1, 14], ['sekolah', 15, 30], ['remaja', 31, 45], ['kuliah', 46, 60], ['merantau', 61, 76], ['kerja', 77, 100], ['usaha', 101, 122], ['nikah', 123, 146], ['cucu', 147, 170], ['pensiun', 171, 200]],
    // Disetel Task 8 (preset Seumur Hidup, 2 generasi): tangga panjang tiap ±8 petak, ular pendek (±11),
    // petak Jurus separuh, KPR banyak supaya syarat rumah bisa dikejar.
    ladders: [[3,24,'bayiNgomong'],[7,31,'imunisasi'],[12,40,'lomba17'],[18,44,'cerdasCermat'],[26,52,'snbp'],[34,60,'osis'],[39,66,'viral'],[47,75,'sidang'],[55,83,'magang'],[63,91,'kosMurah'],[71,99,'sedaerah'],[79,108,'naikJabatan'],[87,116,'ordal'],[95,124,'bonus'],[103,132,'warungMaps'],[111,140,'katering'],[119,148,'arisan'],[127,156,'mertua'],[135,164,'rapor'],[143,172,'cpns'],[151,180,'cucuLahir'],[159,187,'cucuMengaji'],[167,193,'umrah'],[175,197,'jht']],
    snakes: [[28,17,'lupaPR'],[37,27,'warnet'],[49,38,'dosenKiller'],[58,45,'laptop'],[68,57,'busTerakhir'],[78,65,'bosMarah'],[89,76,'lembur'],[98,86,'judol'],[106,96,'warungSepi'],[118,107,'pungli'],[129,117,'cicilan'],[137,126,'listrik'],[146,134,'mertuaNginap'],[154,142,'cucuMal'],[163,152,'jagaCucu'],[170,160,'obat'],[178,168,'telepon'],[185,174,'kolesterol']],
    jurusN: 10,
    kpr: { kerja: 3, usaha: 3, nikah: 4 },
    props: { kuliah: 2, merantau: 2, kerja: 3, usaha: 3, nikah: 2, cucu: 2, pensiun: 2 },
  },
};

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

  const icons = { [size]: '🏖️' };
  for (const ph of phases) icons[ph.from] = PH[ph.id].icon;

  return { size, cols: L.cols, rows: L.rows, phases, ladders, snakes, jurus, nasib, kpr, properties, icons };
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
