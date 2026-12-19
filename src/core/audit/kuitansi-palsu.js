// Kuitansi Palsu (R49b): 6 kuitansi, satu palsu (angka tidak cocok dengan terbilang, atau stempel salah eja). Pilih yang palsu.
const ITEMS = ['Sewa kos', 'Servis motor', 'Uang sekolah', 'Arisan', 'Katering', 'Cicilan HP', 'Iuran RT', 'Tiket bus', 'Beli semen', 'Pijat refleksi'];
const FAKE_STAMPS = ['LUNAZ', 'LUANS', 'LUMAS', 'IUNAS', 'LUNA5'];
const SATUAN = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];

// 1..999 → kata ("dua puluh lima", "seratus dua belas")
export function words(n) {
  if (n < 12) return SATUAN[n];
  if (n < 20) return `${SATUAN[n - 10]} belas`;
  if (n < 100) return `${SATUAN[Math.floor(n / 10)]} puluh${n % 10 ? ' ' + SATUAN[n % 10] : ''}`;
  const h = Math.floor(n / 100), rest = n % 100;
  return `${h === 1 ? 'seratus' : SATUAN[h] + ' ratus'}${rest ? ' ' + words(rest) : ''}`;
}
// ribuan → "dua puluh lima ribu rupiah" (1 → "seribu rupiah")
export const terbilang = k => `${k === 1 ? 'seribu' : words(k) + ' ribu'} rupiah`;

export default {
  id: 'palsu', name: 'Kuitansi Palsu', icon: '🕵️', memorizeMs: 0, botPct: 65, answer: 'pick',
  help: 'Satu kuitansi palsu: angkanya beda dengan tulisannya, atau stempelnya salah. Temukan!',
  gen(rnd) {
    const names = rnd.shuffle([...ITEMS]).slice(0, 6);
    const ks = new Set();
    while (ks.size < 6) ks.add(5 + rnd(91));
    const receipts = [...ks].map((k, i) => ({ name: names[i], amt: k * 1000, words: terbilang(k), stamp: 'LUNAS' }));
    const ans = rnd(6), r = receipts[ans], k = r.amt / 1000;
    if (rnd(2)) {
      // terbilang untuk angka lain: digit ditukar (25 ↔ 52) atau selisih 10 / 1
      const alts = [Number(String(k).split('').reverse().join('')), k + 10, k - 10, k + 1, k - 1].filter(x => x !== k && x >= 1 && x <= 999);
      r.words = terbilang(rnd.pick(alts));
    } else r.stamp = rnd.pick(FAKE_STAMPS);
    return { q: { receipts }, ans };
  },
};
