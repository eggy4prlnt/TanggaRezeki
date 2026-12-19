// settings.js — pengaturan room: bawaan, preset, dan normalisasi.
export const DEFAULTS = { size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, intensity: 'normal', kasino: true, turnSec: 30, timeLimitMin: 0, seats: 10, password: '' };

export const PRESETS = {
  kilat:  { ...DEFAULTS, size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, turnSec: 15 },
  normal: { ...DEFAULTS, size: 150, rezeki: 'sedang', retire: 'ringan', generations: 1, property: false, turnSec: 30 },
  seumur: { ...DEFAULTS, size: 200, rezeki: 'sedang', retire: 'lengkap', generations: 2, property: true, turnSec: 30 },
};

const oneOf = (v, list, d) => (list.includes(v) ? v : d);

// Mengembalikan pengaturan yang sudah valid + catatan untuk ditampilkan ke pemain.
export function normalize(input = {}) {
  const s = { ...DEFAULTS, ...input };
  const notes = [];
  s.size = oneOf(s.size, [100, 150, 200], DEFAULTS.size);
  s.rezeki = oneOf(s.rezeki, [false, 'sedikit', 'sedang', 'banyak'], false);
  s.retire = oneOf(s.retire, ['mati', 'ringan', 'lengkap'], DEFAULTS.retire);
  s.generations = oneOf(s.generations, [1, 2, 3], 1);
  s.property = s.property === true;
  s.kasino = s.kasino !== false;   // Ruling R48: petak Kasino (hanya berlaku saat Rezeki menyala)
  s.intensity = oneOf(s.intensity, ['santai', 'normal', 'brutal'], DEFAULTS.intensity);
  s.turnSec = oneOf(s.turnSec, [10, 15, 30, 60], DEFAULTS.turnSec);
  s.timeLimitMin = oneOf(s.timeLimitMin, [0, 30, 60, 90], 0);
  const seats = Number.isFinite(Number(s.seats)) ? Math.round(Number(s.seats)) : DEFAULTS.seats;
  s.seats = Math.min(10, Math.max(2, seats));
  s.password = typeof s.password === 'string' ? s.password : '';
  if (!s.rezeki && (s.property || s.retire === 'lengkap')) {
    s.rezeki = 'sedang';
    notes.push('Rezeki ikut menyala otomatis karena Properti / Syarat pensiun Lengkap butuh koin.');
  }
  return { settings: s, notes };
}
