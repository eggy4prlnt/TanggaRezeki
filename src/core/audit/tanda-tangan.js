// Tanda Tangan Asli (R49b): contoh tanda tangan + 4 pilihan; hanya satu yang persis sama (garis SVG dari titik).
export const SIG = { w: 240, h: 90 };

const same = (a, b) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

export default {
  id: 'ttd', name: 'Tanda Tangan Asli', icon: '✍️', memorizeMs: 0, botPct: 78, answer: 'pick',
  help: 'Pilih tanda tangan yang persis sama dengan contoh.',
  gen(rnd) {
    const n = 7 + rnd(3), pts = [];
    for (let i = 0; i < n; i++) {
      const x = Math.round(18 + (i * (SIG.w - 36)) / (n - 1) + (rnd(17) - 8));
      const y = Math.round(18 + rnd(SIG.h - 36));
      pts.push([x, y]);
    }
    // variasi palsu: 1–2 titik digeser jelas (≥ 20 px naik/turun, tetap di dalam kotak)
    const fake = () => {
      const v = pts.map(p => [...p]);
      const k = 1 + rnd(2), idx = rnd.shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, k);
      for (const i of idx) {
        const d = 20 + rnd(14), y = v[i][1];
        v[i][1] = y + d <= SIG.h - 8 ? (y - d >= 8 && rnd(2) ? y - d : y + d) : y - d;
      }
      return v;
    };
    const options = [pts.map(p => [...p])];
    while (options.length < 4) {
      const f = fake();
      if (!options.some(o => same(o, f))) options.push(f);
    }
    const order = rnd.shuffle([0, 1, 2, 3]);
    return { q: { sample: pts, options: order.map(i => options[i]) }, ans: order.indexOf(0) };
  },
};
