// balance.js — semua angka keseimbangan. Disetel di Task 8; rule hanya membaca dari sini.
export const BAL = {
  startCoins: { sedikit: 20, sedang: 40, banyak: 70 },
  salary: 15,            // per fase pertama kali dimasuki (per generasi)
  cardPrice: 10,         // beli kartu di petak Jurus saat Rezeki menyala
  sogokBase: 10,         // sogok: dasar + sogokPerTile per petak yang dihindari
  sogokPerTile: 2,      // Task 8: 1 → 2 (sogok terlalu murah, ular jarang menggigit di preset Normal)
  pinjolDebt: 30,        // utang pinjol
  debtPay: 10,           // cicilan
  debtEvery: 3,          // tiap 3 giliran sendiri
  housePrice: 60,       // Task 8: 80 → 60 (syarat Lengkap terlalu berat untuk 2 generasi)
  savingsMin: 50,       // Syarat Lengkap (Task 8: 100 → 50)
  shortfallTilesPer: 5,  // 5 koin kekurangan = mundur 1 petak
  shortfallMaxTiles: 10, // maks mundur
  inheritCoins: 0.5,
  score: { tile: 1, retire: 100, coin: 1, propValue: 1, req: 15 },
  catchupChance: 0.5,    // pemain paling belakang dan tangan kosong
};
