// client.js — ClientSession: sisi pemain. Bergabung lewat `connect`, menyimpan token sesi, menerima LOBBY/STATE, dan
// menyambung ulang sendiri saat koneksi ke server putus, server restart, atau halaman di-refresh.
// Deterministik terhadap `clock` dan `storage` yang disuntikkan (tanpa Date.now atau timer sungguhan).
//
// Status:
//   'connecting'   — join()/create() sedang mencoba tersambung (belum pernah WELCOME di sesi ini)
//   'connected'    — WELCOME diterima; pesan mengalir. Tetap 'connected' saat game selesai (state.over) supaya hasil
//                    akhir terlihat.
//   'reconnecting' — koneksi putus/diam; coba lagi dengan jeda yang makin panjang (1, 2, 4, 8, 8… detik) sampai
//                    giveUpMs sejak pesan terakhir, lalu kembali ke kursi yang sama lewat token.
//   'ended'        — REJECT, END, leave(), atau menyerah setelah batas waktu
//
// `connect({code})` → Conn atau Promise<Conn> (Conn: send, onMessage, onClose, close — transport-memory /
// transport-ws). Boleh melempar/menolak bila server tidak bisa dihubungi.
import { VERSION } from '../config.js';
import { MSG, clientKey } from './protocol.js';

export const CLIENT = {
  retryMinMs: 1000,      // jeda percobaan pertama setelah gagal; berlipat dua tiap gagal
  retryMaxMs: 8000,      // jeda paling lama
  giveUpMs: 300000,      // tanpa pesan dari server selama ini (dihitung dari pesan terakhir) → ended
  joinGiveUpMs: 20000,   // gabung/buat pertama tanpa token tersimpan → ended lebih cepat
  welcomeMs: 10000,      // setelah koneksi terbuka, tunggu WELCOME paling lama ini
  silenceMs: 10000,      // server mengirim PING tiap 2 detik; diam selama ini = putus
  checkMs: 2000,         // interval cek diam
};

export { clientKey } from './protocol.js';

const TIMERS = ['attemptTimer', 'retryTimer', 'deadlineTimer', 'watchTimer'];

export class ClientSession {
  constructor({ connect, storage, clock }) {
    Object.assign(this, { connect, storage, clock });
    this.listeners = {};
    this._status = null;
    this.code = null;
    this.seat = null;
    this.token = null;
    this.lastSeq = -1;
    this.state = null;        // state tersaring terakhir (dari STATE)
    this.lobby = null;        // LOBBY terakhir
    this.hostSeat = null;     // kursi pemilik room (dari LOBBY/STATE)
    this.over = false;
    this.conn = null;         // koneksi aktif (setelah WELCOME)
    this.pending = null;      // koneksi percobaan (menunggu WELCOME)
    this.attemptNo = 0;       // naik tiap percobaan/penghentian; callback percobaan lama diabaikan
    this.fails = 0;           // percobaan gagal berturut-turut (jeda berikutnya)
    this.recovering = false;
    this.everConnected = false;
    this.creating = false;    // percobaan berikutnya mengirim CREATE (belum punya room)
    for (const k of TIMERS) this[k] = null;
  }

  get status() { return this._status; }
  // Kursi ini pemilik room (boleh mengubah pengaturan, mulai, Main Lagi, dst.).
  get isOwner() { return this.seat != null && this.seat === this.hostSeat; }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // Gabung ke room. Token tersimpan untuk kode ini (bila ada) dikirim supaya kembali ke kursi lama.
  join({ code, name, avatar, color, password, token }) {
    this._begin(String(code ?? '').trim().toUpperCase(), { name, avatar, color, password });
    const saved = this.storage.get(clientKey(this.code));
    this.token = token ?? saved?.token ?? null;
    this.seat = saved?.seat ?? null;
    this._recover(this.token ? CLIENT.giveUpMs : CLIENT.joinGiveUpMs);
  }

  // Buat room baru di server dan duduk sebagai pemiliknya (kode diterima lewat WELCOME).
  create({ name, avatar, color }) {
    this._begin(null, { name, avatar, color });
    this.creating = true;
    this._recover(CLIENT.joinGiveUpMs);
  }

  intent(action) { return this._send({ type: MSG.INTENT, action }); }
  chat(text) { return this._send({ type: MSG.CHAT, text }); }
  react(emoji) { return this._send({ type: MSG.REACT, emoji }); }
  // Pilihan yang sedang disusun (taruhan Kasino / ketukan Audit) untuk ditonton pemain lain (R48/R49).
  live(data) { return this._send({ ...data, type: MSG.LIVE }); }
  ready(ready) { return this._send({ type: MSG.READY, ready: !!ready }); }
  seen(seq) { return this._send({ type: MSG.SEEN, seq }); }
  // Perintah pemilik room (diabaikan server bila kursi ini bukan pemilik).
  owner(op, data = {}) { return this._send({ ...data, type: MSG.OWNER, op }); }

  // Keluar dari room (tombol Keluar / Kembali ke menu): server diberi tahu (lobby: kursi dihapus; game: kursi dimainkan
  // autopilot). Token game yang sedang jalan tetap disimpan supaya bisa kembali lewat link; token lobby dilupakan.
  leave() {
    const inGame = this.state && !this.over;
    this._send({ type: MSG.LEAVE });
    if (!inGame) this.forget();
    this._stop();
    this._setStatus('ended');
  }

  // Lupakan token room ini.
  forget() {
    if (this.code) this.storage.remove(clientKey(this.code));
    this.token = null;
  }

  // ---------- Internal: penyambungan ----------

  _begin(code, profile) {
    this._stop();
    this.code = code;
    this.profile = profile;
    this.token = null;
    this.seat = null;
    this.spectator = false;
    this.lastSeq = -1;
    this.state = null;
    this.lobby = null;
    this.hostSeat = null;
    this.over = false;
    this.everConnected = false;
    this.creating = false;
    this.fails = 0;
    this.lastMsgAt = this.clock.now();
    this._setStatus('connecting');
  }

  // Mulai mencoba tersambung: sekarang, lalu dengan jeda berlipat setelah percobaan gagal, sampai `windowMs` habis.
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
      const ms = Math.min(CLIENT.retryMaxMs, CLIENT.retryMinMs * 2 ** this.fails);
      this.fails++;
      this.retryTimer = this.clock.setTimeout(() => this._attempt(), ms);
      this._emit('retrying', { ms });
    };
    this.attemptFail = fail;
    let r;
    try { r = this.connect({ code: this.code }); } catch (e) { return fail(e); }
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
    const p = this.profile;
    const hello = { type: this.creating ? MSG.CREATE : MSG.HELLO, version: VERSION, name: p.name, avatar: p.avatar };
    if (!this.creating) hello.code = this.code;
    if (p.color) hello.color = p.color;
    if (this.token) hello.token = this.token;
    if (p.password) hello.password = p.password;
    conn.send(hello);
  }

  _connected(conn) {
    this.recovering = false;
    this.creating = false;
    this.fails = 0;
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

  // Koneksi aktif hilang (ditutup atau server diam).
  _lost() {
    this._clear('watchTimer');
    if (this.over) { this._stop(); this._setStatus('ended'); return; } // hasil akhir tetap tampil; tidak ada yang dilanjutkan
    this._setStatus('reconnecting');
    this.fails = 0;
    // Batas waktu dihitung dari pesan terakhir server, bukan dari saat putus terdeteksi.
    this._recover(Math.max(0, this.lastMsgAt + CLIENT.giveUpMs - this.clock.now()));
  }

  _giveUp() {
    this._stop();
    this._setStatus('ended');
    this._emit('end', { reason: this.everConnected ? 'server_hilang' : 'tidak_terhubung' });
  }

  // Cek diam: server mengirim PING tiap 2 detik; tanpa pesan apa pun selama silenceMs → anggap putus.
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
    for (const k of TIMERS) this._clear(k);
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
        if (typeof m.code === 'string') this.code = m.code;
        this.seat = m.seat;
        this.spectator = !!m.spectator;   // Ruling R47: penonton (seat null)
        if (m.token) this.token = m.token;
        this._save();
        if (conn === this.pending) this._connected(conn);
        this._emit('welcome', m);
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
        if (this.over) {
          // "Main Lagi": pemilik membuka lobby yang sama lagi setelah game selesai. Kursi ini tetap duduk; token
          // disimpan lagi supaya refresh di lobby/game berikutnya kembali ke kursinya.
          this.over = false;
          this.state = null;
          this.lastSeq = -1;
          this._save();
        }
        this.lobby = m;
        this.hostSeat = Math.max(-1, m.seats?.findIndex(s => s.host) ?? -1);
        this._emit('lobby', m);
        return;
      case MSG.STATE:
        return this._onState(m);
      case MSG.CHAT:
        this._emit('chat', m);
        return;
      case MSG.REACT:
        this._emit('react', m);
        return;
      case MSG.LIVE:
        this._emit('live', m);
        return;
      case MSG.NOTICE:
        this._emit('notice', m);
        return;
      default:
        return;
    }
  }

  // STATE dengan seq lama diabaikan (seq boleh melompat).
  _onState(m) {
    if (m.seq <= this.lastSeq) return;
    this.lastSeq = m.seq;
    this.state = m.state;
    if (typeof m.hostSeat === 'number') this.hostSeat = m.hostSeat;
    this._emit('state', m);
    if (m.state?.over && !this.over) {
      // Game selesai: tidak ada END dari server; hasil tetap tampil (status tetap 'connected').
      // Simpanan token dihapus (game ini tidak bisa dimasuki lagi), token di memori tetap untuk "Main Lagi".
      this.over = true;
      if (this.code) this.storage.remove(clientKey(this.code));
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
    this.storage.set(clientKey(this.code), { token: this.token, seat: this.seat, name: this.profile?.name,
      avatar: this.profile?.avatar });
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
