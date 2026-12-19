// Ingat Stempel (R49b): 4 dokumen tampil 2 detik lalu ditutup; pilih dokumen yang tadi berstempel LUNAS.
const DOCS = ['Tagihan Listrik', 'Kuitansi Kos', 'Nota Bengkel', 'Tagihan Air', 'Faktur Toko', 'Bon Warung', 'Struk Pulsa', 'Surat Utang'];
const OTHER = ['BELUM', 'DITOLAK', 'TERTUNDA', 'BATAL'];
const COLORS = ['#ffd6d6', '#d6ecff', '#e3f7d6', '#fff0c2', '#eadcff', '#ffe2c6'];

export default {
  id: 'stempel', name: 'Ingat Stempel', icon: '🔖', memorizeMs: 2000, botPct: 75, answer: 'pick',
  help: 'Lihat stempelnya baik-baik! Setelah ditutup, pilih dokumen yang LUNAS.',
  gen(rnd) {
    const titles = rnd.shuffle([...DOCS]).slice(0, 4);
    const others = rnd.shuffle([...OTHER]);
    const colors = rnd.shuffle([...COLORS]);
    const ans = rnd(4);
    const docs = titles.map((title, i) => ({ title, color: colors[i], stamp: i === ans ? 'LUNAS' : others.pop() }));
    return { q: { docs }, ans };
  },
};
