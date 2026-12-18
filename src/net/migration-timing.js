// migration-timing.js — angka dan fungsi murni pindah host (modul daun, tanpa impor) supaya client.js dan
// migration.js tidak saling mengimpor.
export const MIGRATION = {
  takeoverMs: 20000,     // cadangan pertama mengambil alih setelah host diam selama ini
  stepMs: 10000,         // tiap cadangan berikutnya menunggu tambahan ini
  probeMs: 8000,         // host lama yang kembali: paling lama selama ini mencoba hostGen+1 sebelum memakai ID lamanya
  probeWindowMs: 45000,  // ... dan tetap mencari host lebih tinggi di belakang sampai savedAt + ini
  announceMs: 5000,      // koneksi pengumuman host baru ke ID host lama ditutup setelah ini
};

export const takeoverDelayMs = rank => MIGRATION.takeoverMs + MIGRATION.stepMs * rank;
export const nextHostGen = g => g + 1;
