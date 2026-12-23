// balance.js — semua angka keseimbangan. Disetel di Task 8; rule hanya membaca dari sini.
export const BAL = {
  startCoins: { sedikit: 20, sedang: 40, banyak: 70 },
  salary: 15,            // per fase pertama kali dimasuki (per generasi)
  ladderBonus: 5,        // naik tangga = rezeki: +5 koin tiap naik tangga
  cardPrice: 10,         // beli kartu di petak Jurus saat Rezeki menyala
  sogokBase: 10,         // sogok: dasar + sogokPerTile per petak yang dihindari
  sogokPerTile: 2,      // Task 8: 1 → 2 (sogok terlalu murah, ular jarang menggigit di preset Normal)
  pinjolDebt: 30,        // utang pinjol
  debtPay: 10,           // cicilan
  debtEvery: 3,          // tiap 3 giliran sendiri
  savingsMin: 30,       // Syarat Lengkap (Task 8: 100 → 50; rumah dihapus: 50 → 30)
  pension: 5,           // Dana Pensiun: tiap awal giliran sendiri selama bidak di fase terakhir (Pensiun)
  rejectBack: 10,       // ditolak pensiun karena tabungan saja: mundur sejauh ini (bukan balik ke fase Nikah)
  rejectWage: 10,       // ... sambil kerja serabutan: dapat koin ini
  shortfallTilesPer: 5,  // 5 koin kekurangan = mundur 1 petak
  shortfallMaxTiles: 10, // maks mundur
  inheritCoins: 0.5,
  score: { tile: 1, retire: 100, coin: 1, propValue: 1, req: 15 },
  catchupChance: 0.5,    // pemain paling belakang dan tangan kosong
};
