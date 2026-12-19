// Urutkan Nominal (R49b): ketuk 4 nominal dari yang terkecil ke terbesar. Jawaban = urutan indeks.
import { rp } from './rng.js';

const DIFFS = [-1500, -1000, -500, 0, 500, 1000, 1500, 9000, -9000, 50, 450];

export default {
  id: 'urut', name: 'Urutkan Nominal', icon: '🔢', memorizeMs: 0, botPct: 80, answer: 'order',
  help: 'Ketuk nominalnya dari yang paling kecil ke paling besar.',
  gen(rnd) {
    const base = (11 + rnd(80)) * 1000;
    const vals = new Set();
    while (vals.size < 4) { const v = base + rnd.pick(DIFFS); if (v > 0) vals.add(v); }
    const amounts = rnd.shuffle([...vals]);
    const ans = amounts.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    return { q: { amounts, labels: amounts.map(rp) }, ans };
  },
};
