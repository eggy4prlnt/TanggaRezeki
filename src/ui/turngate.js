// turngate.js — kapan tombol LEMPAR DADU dan kartu Jurus boleh aktif (murni, tanpa DOM; diuji di Node).
// Aturan: hanya saat (1) tidak ada batch event yang masih diputar/menunggu, (2) state otoritatif terakhir (bukan state
// tampilan di tengah animasi) memang giliran 'turn' milik saya, dan (3) saya belum mengirim aksi untuk state itu.
// Klik nyasar saat animasi sendiri tidak bisa lagi menjadi lemparan giliran berikutnya (final review #4).
export const ACT_RETRY_MS = 5000;   // aksi terkirim tapi tidak ada STATE baru (paket hilang): boleh coba lagi

export class TurnGate {
  constructor(now = () => Date.now()) { this.now = now; this.reset(); }
  reset(view = null, seq = null) {
    this.view = view; this.seq = seq; this.pending = 0; this.actedSeq = undefined; this.actedAt = 0;
  }
  // Satu batch STATE masuk antrean pemutar.
  batchStart() { this.pending++; }
  // Batch selesai diputar: simpan state otoritatifnya.
  batchDone(view, seq) {
    this.pending = Math.max(0, this.pending - 1);
    this.view = view; this.seq = seq;
  }
  get idle() { return this.pending === 0; }
  // Saya mengirim ROLL/PLAY_CARD untuk state otoritatif sekarang.
  acted() { this.actedSeq = this.seq; this.actedAt = this.now(); }
  // Pending 'turn' milik `me` yang boleh ditindak sekarang, atau null.
  turn(me) {
    const s = this.view, pend = s?.pending;
    if (!this.idle || !s || s.over || pend?.kind !== 'turn' || pend.p !== me) return null;
    if (this.actedSeq === this.seq && this.now() - this.actedAt < ACT_RETRY_MS) return null;
    return pend;
  }
  canAct(me) { return !!this.turn(me); }
}
