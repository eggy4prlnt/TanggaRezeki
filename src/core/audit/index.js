// audit/index.js — daftar minigame kartu Audit (Ruling R49/R49b). Tiap minigame satu modul (generator soal di sini,
// tampilan di src/ui/audit/<id>.js). Menambah minigame = satu modul baru + satu baris di GAMES + satu renderer.
// Modul: { id, name, icon, help, memorizeMs, botPct, answer: 'pick' | 'order', gen(rnd) → { q, ans } }.
//   q   = soal (publik: dikirim ke semua klien), ans = jawaban benar (rahasia sampai hasilnya keluar; viewFor menyaringnya).
//   pick: ans = indeks pilihan; order: ans = urutan indeks (semua indeks, sekali masing-masing).
// Semua generator deterministik terhadap seed dan menghasilkan tepat satu jawaban benar (tests/audit.test.mjs).
import { seeded } from './rng.js';
import cek from './cek-kuitansi.js';
import palsu from './kuitansi-palsu.js';
import urut from './urutkan.js';
import stempel from './stempel.js';
import koin from './koin.js';
import ttd from './tanda-tangan.js';

export const GAMES = [cek, palsu, urut, stempel, koin, ttd];
export const gameById = id => GAMES.find(g => g.id === id) ?? null;

// Waktu: 8 detik menjawab (+ waktu hafalan untuk yang ditampilkan lalu ditutup). Server memberi kelonggaran graceMs
// untuk jeda jaringan; batas sebenarnya dijaga timer server (host.js).
export const AUDIT_TIME = { answerMs: 8000, graceMs: 1500 };
export const auditMs = id => (gameById(id)?.memorizeMs ?? 0) + AUDIT_TIME.answerMs;

// Minigame acak, tidak sama dengan yang terakhir dimainkan di room ini (`last`).
export function pickGame(rand, last = null) {
  const pool = GAMES.filter(g => g.id !== last);
  return pool[rand(pool.length)].id;
}

export function makeAudit(id, seed) {
  const g = gameById(id);
  if (!g) throw new Error(`Minigame tidak dikenal: ${id}`);
  return g.gen(seeded(seed));
}

// Jumlah pilihan di soal (untuk validasi bentuk jawaban).
function choices(id, q) {
  if (id === 'palsu') return q.receipts.length;
  if (id === 'stempel') return q.docs.length;
  if (id === 'urut') return q.amounts.length;
  return q.options.length;
}

// Jawaban berbentuk sah untuk soal ini? pick: bilangan bulat 0..n-1; order: permutasi 0..n-1.
export function validAnswer(id, q, given) {
  const g = gameById(id), n = choices(id, q);
  if (g.answer === 'order') {
    return Array.isArray(given) && given.length === n && given.every(x => Number.isInteger(x) && x >= 0 && x < n)
      && new Set(given).size === n;
  }
  return Number.isInteger(given) && given >= 0 && given < n;
}

export const isCorrect = (ans, given) => JSON.stringify(ans) === JSON.stringify(given);

// Jawaban bot: benar dengan peluang botPct, selain itu jawaban salah yang sah. `rand` = rand engine.
export function botAnswer(id, q, ans, rand) {
  const g = gameById(id);
  if (rand(100) < g.botPct) return ans;
  if (g.answer === 'order') {
    const wrong = [...ans];
    const i = rand(wrong.length - 1);
    [wrong[i], wrong[i + 1]] = [wrong[i + 1], wrong[i]];
    return wrong;
  }
  const n = choices(id, q), k = rand(n - 1);
  return k >= ans ? k + 1 : k;
}
