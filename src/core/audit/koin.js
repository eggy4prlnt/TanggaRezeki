// Hitung Koin (R49b): tumpukan koin tampil 2 detik; pilih jumlahnya dari 4 pilihan.
export const BOX = { w: 280, h: 150, r: 17 };

export default {
  id: 'koin', name: 'Hitung Koin', icon: '🪙', memorizeMs: 2000, botPct: 72, answer: 'pick',
  help: 'Hitung koinnya cepat! Setelah ditutup, pilih jumlahnya.',
  gen(rnd) {
    const n = 6 + rnd(9);
    // petak 7×4 dengan geser acak kecil: koin tidak saling menutupi, tetap terlihat berserakan
    const cells = rnd.shuffle(Array.from({ length: 28 }, (_, i) => i)).slice(0, n);
    const cw = BOX.w / 7, ch = BOX.h / 4;
    const coins = cells.map(c => ({
      x: Math.round((c % 7 + 0.5) * cw + (rnd(9) - 4)),
      y: Math.round((Math.floor(c / 7) + 0.5) * ch + (rnd(7) - 3)),
      t: rnd(3),                       // variasi gambar (500 / 1000 / 100)
    }));
    const opts = new Set([n]);
    while (opts.size < 4) { const d = 1 + rnd(3); const v = n + (rnd(2) ? d : -d); if (v > 0) opts.add(v); }
    const options = rnd.shuffle([...opts]);
    return { q: { coins, options }, ans: options.indexOf(n) };
  },
};
