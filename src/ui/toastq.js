// toastq.js — aturan antrean banner (Ruling R27), murni tanpa DOM supaya bisa dites.
// Banner tampil satu per satu. Lama tampil mengikuti panjang teks, TIDAK ikut kecepatan animasi.
export const TOAST = { base: 2800, perChar: 35, min: 3000, max: 6000, queuedMin: 2200, cap: 4 };

// Lama tampil (ms). `queued`: masih ada banner lain menunggu → boleh lebih singkat, tapi minimal 2,2 detik.
export function toastMs(t, queued = false) {
  const len = [...String(t.title ?? '') + String(t.msg ?? '')].length;
  const ms = Math.min(TOAST.max, Math.max(TOAST.min, TOAST.base + TOAST.perChar * len));
  return queued ? Math.max(TOAST.queuedMin, Math.round(ms * 0.7)) : ms;
}

// Tambah ke antrean (dimutasi). Lewat batas: buang banner TERLAMA yang bukan tentang pemain lokal (`mine` false);
// bila semuanya milik pemain lokal, buang yang terlama. Semua tetap tercatat di Riwayat (bukan urusan antrean).
// `urgent`: balasan langsung atas klik pemain (mis. "Gambar tersimpan") → paling depan antrean, banner yang sedang
// tampil diakhiri lebih cepat oleh pemanggil.
export function pushToast(q, t) {
  if (t.urgent) q.unshift(t); else q.push(t);
  while (q.length > TOAST.cap) {
    const i = q.findIndex(x => !x.mine && !x.urgent);
    q.splice(i >= 0 ? i : 0, 1);
  }
  return q;
}
