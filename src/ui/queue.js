// queue.js — antrean batch pemutar events (tanpa DOM, diuji di Node).
// - push(run) menjalankan run() berurutan; galat di run tidak pernah menghentikan antrean (batch berikutnya tetap jalan).
// - whenIdle(fn) memanggil fn saat antrean kosong; langsung bila tab tersembunyi (isHidden) atau sudah kosong;
//   pengaman `capMs` (bawaan 20 detik). Timer pengaman dibersihkan dan waiter dilepas begitu dipanggil.
// - hidden() dipanggil saat tab menjadi tersembunyi: semua waiter dilepas sekarang.
export class BatchQueue {
  constructor({ isHidden = () => false, setTimeout: st = (f, ms) => setTimeout(f, ms), clearTimeout: ct = id => clearTimeout(id),
    warn = (...a) => console.warn(...a), capMs = 20000 } = {}) {
    Object.assign(this, { isHidden, st, ct, warn, capMs });
    this.tail = Promise.resolve();
    this.backlog = 0;
    this.busy = false;
    this.waiters = [];   // { fn, timer }
  }

  get idle() { return !this.busy && this.backlog === 0; }

  push(run) {
    this.backlog++;
    const p = this.tail.then(async () => {
      this.busy = true;
      try { await run(); } catch (e) { this.warn('[player] batch gagal', e); }
    });
    this.tail = p.catch(e => this.warn('[player] antrean', e)).then(() => {
      this.backlog--;
      this.busy = false;
      this.flush();
    });
    return p.catch(() => {});
  }

  whenIdle(fn) {
    if (this.idle || this.isHidden()) return fn();
    const w = { fn, timer: null };
    w.timer = this.st(() => this._call(w), this.capMs);
    this.waiters.push(w);
  }

  _call(w) {
    const i = this.waiters.indexOf(w);
    if (i < 0) return;
    this.waiters.splice(i, 1);
    this.ct(w.timer);
    try { w.fn(); } catch (e) { this.warn('[player] waiter', e); }
  }

  flush(force = false) {
    if (!force && !this.idle) return;
    for (const w of [...this.waiters]) this._call(w);
  }

  // Tab tersembunyi: animasi tidak jalan (rAF berhenti) — jangan biarkan host menunggu.
  hidden() { this.flush(true); }
}
