// roulette.js — meja rolet Amerika untuk petak Kasino (Ruling R48). Data murni + fungsi murni; engine yang memutar.
// Angka 0..36 dan 00 (disimpan sebagai 37). Taruhan = kunci string dari daftar BETS (semua taruhan sah di meja standar):
//   n:17            satu angka (straight)            35:1
//   sp:17-20        dua angka bersebelahan (split)   17:1   (termasuk 0-00, 0-1, 0-2, 00-2, 00-3)
//   st:16-17-18     satu baris 3 angka (street)      11:1   (termasuk 0-1-2 dan 2-3-00)
//   c:17-18-20-21   empat angka (corner)              8:1
//   f:0-1-2-3-37    five-line 0-00-1-2-3              6:1
//   sx:1-…-6        dua baris (six-line)              5:1
//   dz:1..3 lusin, col:1..3 kolom                     2:1
//   low (1–18), high (19–36), red, black, even, odd   1:1   (0 dan 00 kalah untuk semua taruhan luar)
// Bayaran = bersih (taruhan kembali bila menang): menang → +min(stake × pay, WIN_CAP), kalah → −stake.
// Ruling R52: untung bersih per putaran paling banyak WIN_CAP (200) koin.

export const DOUBLE_ZERO = 37;
export const POCKETS = 38;
export const STAKES = [25, 50, 100];        // pilihan taruhan; minimal 25 untuk boleh main
export const MIN_STAKE = STAKES[0];
export const WIN_CAP = 200;                // Ruling R52: untung bersih maksimal per putaran
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

// Urutan kantong di roda Amerika (searah jarum jam), dipakai animasi roda.
export const WHEEL = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6,
  21, 33, 16, 4, 23, 35, 14, 2];

export const numLabel = n => (n === DOUBLE_ZERO ? '00' : String(n));
export const colorOf = n => (n === 0 || n === DOUBLE_ZERO ? 'green' : RED.has(n) ? 'red' : 'black');

// 12 jenis taruhan meja standar.
export const BET_TYPES = {
  n:    { no: 1,  name: 'Satu angka',  pay: 35 },
  sp:   { no: 2,  name: 'Split (2 angka)', pay: 17 },
  st:   { no: 3,  name: 'Street (3 angka)', pay: 11 },
  c:    { no: 4,  name: 'Corner (4 angka)', pay: 8 },
  f:    { no: 5,  name: 'Five-line 0-00-1-2-3', pay: 6 },
  sx:   { no: 6,  name: 'Six-line (6 angka)', pay: 5 },
  dz:   { no: 7,  name: 'Lusin', pay: 2 },
  col:  { no: 8,  name: 'Kolom', pay: 2 },
  low:  { no: 9,  name: '1–18', pay: 1 },
  high: { no: 10, name: '19–36', pay: 1 },
  clr:  { no: 11, name: 'Merah / Hitam', pay: 1 },
  par:  { no: 12, name: 'Genap / Ganjil', pay: 1 },
};

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const key = (t, nums) => `${t}:${[...nums].sort((x, y) => x - y).join('-')}`;

function buildBets() {
  const out = new Map();
  const add = (k, t, nums, label) => out.set(k, { key: k, t, nums: [...nums].sort((x, y) => x - y), pay: BET_TYPES[t].pay, label });
  const lab = nums => nums.map(numLabel).join('-');
  for (let n = 0; n <= 37; n++) add(`n:${n}`, 'n', [n], numLabel(n));
  const splits = [[0, 37], [0, 1], [0, 2], [37, 2], [37, 3]];
  for (let n = 1; n <= 36; n++) {
    if (n % 3 !== 0) splits.push([n, n + 1]);   // kiri-kanan dalam satu baris
    if (n <= 33) splits.push([n, n + 3]);       // atas-bawah
  }
  for (const s of splits) add(key('sp', s), 'sp', s, lab([...s].sort((x, y) => x - y)));
  for (let r = 0; r < 12; r++) { const s = range(3 * r + 1, 3 * r + 3); add(key('st', s), 'st', s, lab(s)); }
  add(key('st', [0, 1, 2]), 'st', [0, 1, 2], '0-1-2');
  add(key('st', [2, 3, 37]), 'st', [2, 3, 37], '00-2-3');
  for (let n = 1; n <= 32; n++) if (n % 3 !== 0) { const s = [n, n + 1, n + 3, n + 4]; add(key('c', s), 'c', s, lab(s)); }
  add(key('f', [0, 1, 2, 3, 37]), 'f', [0, 1, 2, 3, 37], '0-00-1-2-3');
  for (let r = 0; r < 11; r++) { const s = range(3 * r + 1, 3 * r + 6); add(key('sx', s), 'sx', s, `${s[0]}–${s[5]}`); }
  for (let d = 1; d <= 3; d++) add(`dz:${d}`, 'dz', range(12 * d - 11, 12 * d), `Lusin ${d} (${12 * d - 11}–${12 * d})`);
  for (let c = 1; c <= 3; c++) add(`col:${c}`, 'col', range(1, 36).filter(n => (n - c) % 3 === 0), `Kolom ${c}`);
  add('low', 'low', range(1, 18), '1–18');
  add('high', 'high', range(19, 36), '19–36');
  add('red', 'clr', range(1, 36).filter(n => RED.has(n)), 'Merah');
  add('black', 'clr', range(1, 36).filter(n => !RED.has(n)), 'Hitam');
  add('even', 'par', range(1, 36).filter(n => n % 2 === 0), 'Genap');
  add('odd', 'par', range(1, 36).filter(n => n % 2 === 1), 'Ganjil');
  return out;
}

export const BETS = buildBets();
export const isBet = k => typeof k === 'string' && BETS.has(k);
export const betOf = k => BETS.get(k) ?? null;

// Pilihan taruhan yang terjangkau (Ruling R48: hanya yang bisa dibayar; minimal 25 untuk boleh main).
export const affordableStakes = coins => STAKES.filter(s => coins >= s);

// Hasil satu taruhan untuk angka `n`: { win, net, capped } (net bersih: menang +min(stake×pay, WIN_CAP), kalah −stake;
// capped = batas R52 terpakai).
export function settle(betKey, stake, n) {
  const b = BETS.get(betKey);
  if (!b) throw new Error(`Taruhan tidak dikenal: ${betKey}`);
  const win = b.nums.includes(n);
  if (!win) return { win, net: -stake, capped: false };
  const full = stake * b.pay;
  return { win, net: Math.min(full, WIN_CAP), capped: full > WIN_CAP };
}

// Untung bersih bila taruhan `betKey` sebesar `stake` menang (sudah dibatasi R52).
export const winNet = (betKey, stake) => Math.min(stake * (BETS.get(betKey)?.pay ?? 0), WIN_CAP);

// Kalimat taruhan untuk tampilan: "Merah", "Satu angka 17", "Split 17-20", ...
export function betText(k) {
  const b = BETS.get(k);
  if (!b) return '?';
  if (b.t === 'n') return `Angka ${b.label}`;
  if (['dz', 'col', 'low', 'high', 'clr', 'par'].includes(b.t)) return b.label;
  return `${BET_TYPES[b.t].name.replace(/ \(.*\)/, '')} ${b.label}`;
}
