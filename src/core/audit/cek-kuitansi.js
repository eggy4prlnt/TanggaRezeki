// Cek Kuitansi (R49): 3–4 kuitansi, pilih total yang benar dari 4 pilihan.
import { rp } from './rng.js';

const ITEMS = ['Bakso', 'Parkir', 'Fotokopi', 'Bensin', 'Pulsa', 'Es teh', 'Nasi padang', 'Ojol', 'Laundry', 'Galon', 'Gorengan', 'Token listrik'];
const DELTAS = [1000, 2000, 3000, 5000, 10000];

export default {
  id: 'cek', name: 'Cek Kuitansi', icon: '🧾', memorizeMs: 0, botPct: 70, answer: 'pick',
  help: 'Jumlahkan semua kuitansi, lalu pilih totalnya.',
  gen(rnd) {
    const count = 3 + rnd(2);
    const names = rnd.shuffle([...ITEMS]).slice(0, count);
    const items = names.map(name => ({ name, amt: (2 + rnd(24)) * 1000 }));
    const total = items.reduce((a, x) => a + x.amt, 0);
    const opts = new Set([total]);
    while (opts.size < 4) {
      const d = rnd.pick(DELTAS) * (rnd(2) ? 1 : -1);
      if (total + d > 0) opts.add(total + d);
    }
    const options = rnd.shuffle([...opts]);
    return { q: { items, options, labels: options.map(rp) }, ans: options.indexOf(total) };
  },
};
