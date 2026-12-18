// rng.mjs — PRNG deterministik (mulberry32) untuk tes dan simulasi. Bukan untuk host (host memakai crypto).
export function makeRand(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return n => Math.floor(next() * n); // bilangan bulat 0..n-1
}
