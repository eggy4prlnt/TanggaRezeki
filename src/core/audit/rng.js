// audit/rng.js — PRNG kecil ber-seed (mulberry32) untuk generator minigame Audit: soal yang sama untuk seed yang sama.
// rnd(n) → bilangan bulat 0..n-1 (sama bentuknya dengan rand engine).
export function seeded(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rnd = n => Math.floor(next() * n);
  rnd.pick = arr => arr[rnd(arr.length)];
  rnd.shuffle = arr => {
    for (let i = arr.length - 1; i > 0; i--) { const j = rnd(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  };
  return rnd;
}

// 12500 → "Rp12.500"
export const rp = n => 'Rp' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
