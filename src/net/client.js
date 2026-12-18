// client.js — ClientSession: sisi pemain (bukan host). Bergabung lewat `connect`, menyimpan token sesi,
// menerima LOBBY/STATE, dan menyambung ulang sendiri saat host putus atau refresh.
// Deterministik terhadap `clock` dan `storage` yang disuntikkan (tanpa Date.now atau timer sungguhan).
//
// Status:
//   'connecting'        — join() sedang mencoba tersambung (belum pernah WELCOME di sesi ini)
//   'connected'         — WELCOME diterima; pesan mengalir. Tetap 'connected' saat game selesai (state.over)
//                         supaya hasil akhir terlihat.
//   'host_reconnecting' — koneksi ke host putus/diam; coba lagi tiap 3 detik sampai 60 detik
//   'ended'             — REJECT, END, leave(), menyerah setelah batas waktu, atau host pergi setelah game selesai
//
// `connect({code, hostGen})` → Conn atau Promise<Conn> (Conn: send, onMessage, onClose, close — sama dengan
// transport-memory / transport-peer). Boleh melempar/menolak bila host tidak ada.
import { VERSION } from '../config.js';
import { MSG } from './protocol.js';

export const CLIENT = {
  retryMs: 3000,        // jeda antar percobaan sambung ulang
  giveUpMs: 60000,      // tanpa pesan dari host selama ini (dihitung dari pesan terakhir, R10) → ended
  joinGiveUpMs: 30000,  // gabung pertama tanpa token tersimpan (kode salah?) → ended lebih cepat (R9)
  welcomeMs: 10000,     // setelah koneksi terbuka, tunggu WELCOME paling lama ini. Membuka koneksi sendiri
                        // dibatasi transport (PeerJS: coba langsung lalu relay), bukan oleh sesi.
  silenceMs: 10000,     // host mengirim PING tiap 2 detik; diam selama ini = putus
  checkMs: 2000,        // interval cek diam
};

export const clientKey = code => 'tr.client.v1.' + code;

export class ClientSession {
  constructor({ connect, storage, clock }) {
    Object.assign(this, { connect, storage, clock });
    this.listeners = {};
    this._status = null;
    this.code = null;
    this.seat = null;
    this.token = null;
    this.hostGen = 0;
    this.lastSeq = -1;
    this.state = null;        // state tersaring terakhir (dari STATE)
    this.lobby = null;        // LOBBY terakhir
    this.succession = [];     // kursi cadangan host (dari STATE; dipakai Task 10b)
    this.backup = null;       // BACKUP terakhir (hanya bila kursi ini cadangan)
    this.over = false;
    this.conn = null;         // koneksi aktif (setelah WELCOME)
    this.pending = null;      // koneksi percobaan (menunggu WELCOME)
    this.attemptNo = 0;       // naik tiap percobaan/penghentian; callback percobaan lama diabaikan
    this.recovering = false;
    this.everConnected = false;
    for (const k of ['attemptTimer', 'retryTimer', 'deadlineTimer', 'watchTimer']) this[k] = null;
  }

  get status() { return this._status; }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // Gabung ke room. Token tersimpan untuk kode ini (bila ada) dikirim supaya kembali ke kursi lama.
  join({ code, name, avatar, password }) {
    this._stop();
    this.code = String(code ?? '').trim().toUpperCase();
    this.profile = { name, avatar, password };
    const saved = this.storage.get(clientKey(this.code));
    this.token = saved?.token ?? null;
    this.seat = saved?.seat ?? null;
    this.hostGen = saved?.hostGen ?? 0;
    this.lastSeq = -1;
    this.state = null;
    this.lobby = null;
    this.succession = [];
    this.backup = null;
    this.over = false;
    this.everConnected = false;
    this.lastMsgAt = this.clock.now();
    this._setStatus('connecting');
    this._recover(this.token ? CLIENT.giveUpMs : CLIENT.joinGiveUpMs);
  }

  intent(action) { return this._send({ type: MSG.INTENT, action }); }
  chat(text) { return this._send({ type: MSG.CHAT, text }); }
  react(emoji) { return this._send({ type: MSG.REACT, emoji }); }
  ready(ready) { return this._send({ type: MSG.READY, ready: !!ready }); }

  // Keluar dari room (tab ditutup / kembali ke menu). Token tetap disimpan untuk kembali nanti.
  leave() {
    this._stop();
    this._setStatus('ended');
  }

  // Lupakan token room ini (misalnya pemain memilih "keluar permanen").
  forget() {
    if (this.code) this.storage.remove(clientKey(this.code));
    this.token = null;
  }

  // ---------- Internal: penyambungan ----------

  // hostGen yang dituju percobaan berikutnya. Task 10b menimpa ini untuk pindah host.
  _targetGen() { return this.hostGen; }

  // Mulai mencoba tersambung: sekarang, lalu tiap retryMs setelah percobaan gagal, sampai `windowMs` habis.
  _recover(windowMs) {
    this.recovering = true;
    this._clear('deadlineTimer');
    this.deadlineTimer = this.clock.setTimeout(() => { this.deadlineTimer = null; this._giveUp(); }, windowMs);
    this._attempt();
  }

  _attempt() {
    this.retryTimer = null;
    if (!this.recovering) return;
    const id = ++this.attemptNo;
    const fail = () => {
      if (id !== this.attemptNo || !this.recovering) return;
      this.attemptNo++;
      this._clear('attemptTimer');
      this._dropPending();
      this.retryTimer = this.clock.setTimeout(() => this._attempt(), CLIENT.retryMs);
    };
    this.attemptFail = fail;
    // Connect berupa Promise dibatasi waktunya oleh transport sendiri; batas total tetap deadlineTimer.
    let r;
    try { r = this.connect({ code: this.code, hostGen: this._targetGen() }); } catch { return fail(); }
    if (r && typeof r.then === 'function') r.then(conn => this._opened(id, conn), fail);
    else this._opened(id, r);
  }

  _opened(id, conn) {
    if (id !== this.attemptNo || !this.recovering) { conn?.close?.(); return; }
    if (!conn) return this.attemptFail();
    this.pending = conn;
    this.attemptTimer = this.clock.setTimeout(() => { this.attemptTimer = null; this.attemptFail(); }, CLIENT.welcomeMs);
    conn.onMessage(m => this._onMessage(conn, m));
    conn.onClose(() => this._onConnClose(conn));
    const hello = { type: MSG.HELLO, version: VERSION, name: this.profile.name, avatar: this.profile.avatar };
    if (this.token) hello.token = this.token;
    if (this.profile.password) hello.password = this.profile.password;
    conn.send(hello);
  }

  _connected(conn) {
    this.recovering = false;
    this.attemptNo++;
    for (const k of ['attemptTimer', 'retryTimer', 'deadlineTimer']) this._clear(k);
    this.pending = null;
    this.conn = conn;
    this.everConnected = true;
    this._watch();
    this._setStatus('connected');
  }

  _onConnClose(conn) {
    if (conn === this.pending) { this.pending = null; this.attemptFail(); return; }
    if (conn !== this.conn) return;
    this.conn = null;
    this._lost();
  }

  // Koneksi aktif hilang (ditutup atau host diam).
  _lost() {
    this._clear('watchTimer');
    if (this.over) { this._stop(); this._setStatus('ended'); return; } // host tidak memulihkan game yang selesai
    this._setStatus('host_reconnecting');
    // R10: batas 60 detik dihitung dari pesan terakhir host, bukan dari saat putus terdeteksi.
    this._recover(Math.max(0, this.lastMsgAt + CLIENT.giveUpMs - this.clock.now()));
  }

  _giveUp() {
    this._stop();
    this._setStatus('ended');
    this._emit('end', { reason: this.everConnected ? 'host_hilang' : 'tidak_terhubung' });
  }

  // Cek diam: host mengirim PING tiap 2 detik; tanpa pesan apa pun selama silenceMs → anggap putus.
  _watch() {
    this.lastMsgAt = this.clock.now();
    const tick = () => {
      this.watchTimer = null;
      if (!this.conn) return;
      if (this.clock.now() - this.lastMsgAt >= CLIENT.silenceMs) {
        const c = this.conn;
        this.conn = null;
        c.close();
        this._lost();
        return;
      }
      this.watchTimer = this.clock.setTimeout(tick, CLIENT.checkMs);
    };
    this._clear('watchTimer');
    this.watchTimer = this.clock.setTimeout(tick, CLIENT.checkMs);
  }

  // Hentikan semua percobaan/timer dan tutup koneksi tanpa memicu penyambungan ulang.
  _stop() {
    this.recovering = false;
    this.attemptNo++;
    for (const k of ['attemptTimer', 'retryTimer', 'deadlineTimer', 'watchTimer']) this._clear(k);
    this._dropPending();
    const c = this.conn;
    this.conn = null;
    c?.close();
  }

  _dropPending() {
    const p = this.pending;
    this.pending = null;
    p?.close();
  }

  // ---------- Internal: pesan ----------

  _onMessage(conn, m) {
    if ((conn !== this.pending && conn !== this.conn) || !m || typeof m !== 'object') return;
    this.lastMsgAt = this.clock.now();
    switch (m.type) {
      case MSG.WELCOME:
        this.seat = m.seat;
        this.token = m.token;
        this._save();
        if (conn === this.pending) this._connected(conn);
        return;
      case MSG.REJECT:
        this.forget();
        this._stop();
        this._setStatus('ended');
        this._emit('reject', m);
        return;
      case MSG.END:
        this.forget();
        this._stop();
        this._setStatus('ended');
        this._emit('end', { reason: m.reason });
        return;
      case MSG.PING:
        conn.send({ type: MSG.PONG });
        return;
      case MSG.LOBBY:
        this.lobby = m;
        this._emit('lobby', m);
        return;
      case MSG.STATE:
        return this._onState(m);
      case MSG.BACKUP:
        this.backup = m.snapshot;
        return;
      case MSG.CHAT:
        this._emit('chat', m);
        return;
      case MSG.REACT:
        this._emit('react', m);
        return;
      default:
        return;
    }
  }

  // STATE dengan seq lama diabaikan (seq boleh melompat). hostGen lebih baru = host baru, seq mulai ulang.
  _onState(m) {
    const gen = m.hostGen ?? 0;
    if (gen < this.hostGen) return;
    if (gen === this.hostGen && m.seq <= this.lastSeq) return;
    if (gen > this.hostGen) { this.hostGen = gen; this._save(); }
    this.lastSeq = m.seq;
    this.state = m.state;
    this.succession = m.succession ?? [];
    this._emit('state', m);
    if (m.state?.over && !this.over) {
      // Game selesai: tidak ada END dari host; hasil tetap tampil (status tetap 'connected').
      this.over = true;
      this.forget();
      this._emit('end', { reason: 'over', result: m.state.result });
    }
  }

  _send(msg) {
    if (!this.conn || this._status !== 'connected') return false;
    this.conn.send(msg);
    return true;
  }

  _save() {
    if (!this.token || !this.code || this.over) return;
    this.storage.set(clientKey(this.code), { token: this.token, seat: this.seat, hostGen: this.hostGen,
      name: this.profile?.name, avatar: this.profile?.avatar });
  }

  _setStatus(s) {
    if (s === this._status) return;
    this._status = s;
    this._emit('status', s);
  }

  _clear(k) {
    if (this[k] != null) this.clock.clearTimeout(this[k]);
    this[k] = null;
  }

  _emit(event, data) {
    for (const cb of this.listeners[event] ?? []) cb(data);
  }
}
