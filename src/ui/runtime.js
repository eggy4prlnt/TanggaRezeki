// runtime.js — perlengkapan sesi untuk browser: jam (Date.now/setTimeout), storage (localStorage, JSON) dan
// rand(n) dari crypto.getRandomValues (rejection sampling, tanpa bias modulo). HostSession/ClientSession menerima
// ketiganya lewat konstruktor; tes Node memakai versi palsu (tests/net-helpers.mjs).

export const clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: id => clearTimeout(id),
};

// rand(n) → bilangan bulat 0..n-1 yang seragam. `fill(u32arr)` bisa disuntikkan (tes); bawaan crypto.getRandomValues.
export function makeCryptoRand(fill = a => globalThis.crypto.getRandomValues(a)) {
  const buf = new Uint32Array(1);
  return function rand(n) {
    n = Math.floor(n);
    if (!(n >= 1) || n > 2 ** 32) throw new RangeError(`rand(n): n tidak sah (${n})`);
    if (n === 1) return 0;
    // Tolak nilai di ekor atas supaya tiap sisa modulo sama peluangnya.
    const limit = 2 ** 32 - (2 ** 32 % n);
    for (;;) {
      fill(buf);
      if (buf[0] < limit) return buf[0] % n;
    }
  };
}
export const rand = makeCryptoRand();

// Storage JSON di atas localStorage (atau objek mirip localStorage). `prefix` memisahkan beberapa tab uji di satu
// browser. Galat (kuota penuh, mode privat, JSON rusak) tidak pernah melempar: get → null.
export function makeStorage(ls = globalThis.localStorage, prefix = '') {
  return {
    get(k) {
      try { const v = ls.getItem(prefix + k); return v == null ? null : JSON.parse(v); } catch { return null; }
    },
    set(k, v) { try { ls.setItem(prefix + k, JSON.stringify(v)); } catch {} },
    remove(k) { try { ls.removeItem(prefix + k); } catch {} },
  };
}

// Storage di memori (mode lawan bot: token kursi room bot tidak disimpan ke localStorage).
export function memoryStorage() {
  const m = new Map();
  return {
    get: k => (m.has(k) ? structuredClone(m.get(k)) : null),
    set: (k, v) => { m.set(k, structuredClone(v)); },
    remove: k => { m.delete(k); },
  };
}
