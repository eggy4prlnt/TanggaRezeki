// client.js — ClientSession: sisi pemain (bukan host). Bergabung lewat `connect`, menyimpan token sesi,
// menerima LOBBY/STATE, dan menyambung ulang sendiri saat host putus atau refresh.
// Deterministik terhadap `clock` dan `storage` yang disuntikkan (tanpa Date.now atau timer sungguhan).
//
// Status:
//   'connecting'        — join() sedang mencoba tersambung (belum pernah WELCOME di sesi ini)
//   'connected'         — WELCOME diterima; pesan mengalir. Tetap 'connected' saat game selesai (state.over)
//                         supaya hasil akhir terlihat.
//   'host_reconnecting' — koneksi ke host putus/diam; coba lagi tiap 3 detik sampai 60 detik. Sejak 20 detik setelah
//                         pesan terakhir host, percobaan juga mencari host baru (hostGen+1, +2) — pindah host.
//   'host_migrating'    — kursi ini cadangan ke-r, sudah lewat lastMsgAt + 20 s + 10 s × r, tidak ada host terjangkau,
//                         DAN percobaan terbaru ke hostGen g gagal dengan 'peer-unavailable' (ID host lama memang
//                         tidak terdaftar lagi; galat jaringan/habis waktu tidak dihitung — bisa jadi kita yang
//                         terputus, sementara host masih hidup). R13: bila percobaan ke g hanya habis waktu/galat
//                         tetapi sinyal kita sendiri tersambung (`signalingOk()`), ambil alih pada
//                         lastMsgAt + 35 s + 10 s × r (host kehilangan jaringan, ID-nya masih terdaftar). Lalu sesi berhenti dan event 'become_host' {snapshot, hostGen, seat} meminta UI membuat host baru
//                         (lihat migration.js takeOver). Hanya terjadi bila ada pendengar 'become_host'.
//   'ended'             — REJECT, END, leave(), menyerah setelah batas waktu, atau host pergi setelah game selesai
//
// `connect({code, hostGen, onAnswer})` → Conn atau Promise<Conn> (Conn: send, onMessage, onClose, close — sama dengan
// transport-memory / transport-peer). Boleh melempar/menolak bila host tidak ada. Transport boleh memanggil
// `onAnswer()` saat server signaling menjawab bahwa ID tujuan ada (koneksi masih dibuka).
import { VERSION } from '../config.js';
import { MSG } from './protocol.js';
import { takeoverDelayMs, slowTakeoverDelayMs, nextHostGen } from './migration-timing.js';

export const CLIENT = {
  retryMs: 3000,        // jeda antar percobaan sambung ulang
  giveUpMs: 60000,      // tanpa pesan dari host selama ini (dihitung dari pesan terakhir, R10) → ended
  joinGiveUpMs: 30000,  // gabung pertama tanpa token tersimpan (kode salah?) → ended lebih cepat (R9)
  welcomeMs: 10000,     // setelah koneksi terbuka, tunggu WELCOME paling lama ini. Membuka koneksi sendiri
                        // dibatasi transport (PeerJS: coba langsung lalu relay), bukan oleh sesi.
  silenceMs: 10000,     // host mengirim PING tiap 2 detik; diam selama ini = putus
  checkMs: 2000,        // interval cek diam
  probeMs: 4000,        // masa pindah host: pencarian hostGen LEBIH TINGGI yang belum dijawab server signaling
                        // (`onAnswer` dari connect) dalam waktu ini dianggap gagal (bukan bukti). Server PeerJS kadang
                        // menjawab ID yang tidak ada dengan habis waktu 10 s, bukan peer-unavailable cepat. Sesudah
                        // dijawab, pembukaan koneksi (ICE, mungkin TURN relay) tidak dibatasi di sini.
};

export const clientKey = code => 'tr.client.v1.' + code;

const TIMERS = ['attemptTimer', 'retryTimer', 'deadlineTimer', 'watchTimer', 'migrateTimer', 'takeoverTimer', 'slowTimer',
  'probeTimer'];

export class ClientSession {
  // `signalingOk()` (opsional): true bila jaringan/sinyal kita sendiri hidup (PeerJS: peerSignalingOk). Tanpa ini,
  // jalur lambat R13 tidak pernah dipakai (aman: tidak mengambil alih bila tidak yakin jaringan sendiri hidup).
  constructor({ connect, storage, clock, signalingOk = () => false }) {
    Object.assign(this, { connect, storage, clock, signalingOk });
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
    this.migrating = false;   // sudah lewat 20 detik tanpa host: cari juga hostGen lebih tinggi
    for (const k of TIMERS) this[k] = null;
  }

  get status() { return this._status; }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // Gabung ke room. Token tersimpan untuk kode ini (bila ada) dikirim supaya kembali ke kursi lama.
  // `token`/`seat`/`hostGen`/`windowMs` (opsional) menimpa simpanan — dipakai host lama yang kembali sebagai pemain.
  join({ code, name, avatar, color, password, token, seat, hostGen, windowMs }) {
    this._stop();
    this.code = String(code ?? '').trim().toUpperCase();
    this.profile = { name, avatar, color, password };
    const saved = this.storage.get(clientKey(this.code));
    this.token = token ?? saved?.token ?? null;
    this.seat = seat ?? saved?.seat ?? null;
    this.hostGen = hostGen ?? saved?.hostGen ?? 0;
    this.lastSeq = -1;
    this.state = null;
    this.lobby = null;
    this.succession = [];
    this.backup = null;
    this.over = false;
    this.everConnected = false;
    this.lastMsgAt = this.clock.now();
    this.migrating = false;
    this._setStatus('connecting');
    this._recover(windowMs ?? (this.token ? CLIENT.giveUpMs : CLIENT.joinGiveUpMs));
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

  // hostGen yang dituju percobaan berikutnya (yang pertama dari _targetGens).
  _targetGen() { return this._targetGens()[0]; }

  // Urutan hostGen yang dicoba dalam satu putaran (gagal → langsung yang berikutnya; semua gagal → tunggu retryMs).
  // - Masa pindah host (lewat 20 detik): host baru lebih dulu (g+1, g+2), lalu host lama g yang mungkin kembali,
  //   lalu g+1 sekali lagi: host baru yang terdaftar selama menunggu g (bisa ±10 s) langsung ditemukan, dan
  //   'peer-unavailable'-nya menjadi bukti segar (sesudah g gagal) bahwa jaringan kita sendiri hidup (R13).
  // - Gabung dengan token (refresh/kembali): g dulu, lalu g+1, g+2 — mungkin game sudah pindah selama pergi.
  // - Selain itu (gabung baru, 20 detik pertama putus): hanya g.
  _targetGens() {
    const g = this.hostGen;
    if (this.migrating) return [g + 1, g + 2, g, g + 1];
    if (this.token && this._status === 'connecting') return [g, g + 1, g + 2];
    return [g];
  }

  // Mulai mencoba tersambung: sekarang, lalu tiap retryMs setelah percobaan gagal, sampai `windowMs` habis.
  _recover(windowMs) {
    this.recovering = true;
    this._clear('deadlineTimer');
    this.deadlineTimer = this.clock.setTimeout(() => { this.deadlineTimer = null; this._giveUp(); }, windowMs);
    this._attempt();
  }

  _attempt(gens = this._targetGens(), k = 0) {
    this.retryTimer = null;
    if (!this.recovering) return;
    // Awal putaran: bukti R13 hanya berlaku untuk putaran yang sedang/terakhir selesai (bukti lama dibuang).
    if (k === 0) {
      this.hostSilent = false;
      this.proofBefore = false;  // g+1/g+2 peer-unavailable di putaran ini SEBELUM percobaan g dimulai
      this.proofAfter = false;   // ... dan SESUDAH percobaan g gagal
      this.roundSilent = false;  // percobaan g di putaran ini gagal bukan karena peer-unavailable
      this.gStarted = false;
    }
    if (gens[k] === this.hostGen) this.gStarted = true;
    const id = ++this.attemptNo;
    const fail = err => {
      if (id !== this.attemptNo || !this.recovering) return;
      const gen = gens[k], unavailable = err?.type === 'peer-unavailable';
      // g+1/g+2 menjawab 'peer-unavailable' = perjalanan pulang-pergi ke server signaling yang segar. Bukti dihitung
      // hanya bila mengapit percobaan g: satu sebelum g dimulai dan satu sesudah g gagal — jaringan kita hidup
      // sepanjang percobaan g, jadi kegagalan g bukan karena kita.
      if (gen > this.hostGen && unavailable) {
        if (!this.gStarted) this.proofBefore = true;
        else if (this.roundSilent) this.proofAfter = true;
      }
      if (gen === this.hostGen) {
        // Bukti host lama hilang (jalur cepat): 'peer-unavailable' untuk hostGen saat ini. Gagal lain menghapusnya.
        this.hostGone = unavailable;
        if (!unavailable) this.roundSilent = true; // habis waktu/galat: host mungkin hidup tapi tak terjangkau
        if (this.hostGone && this.takeoverDue && this._takeOver()) return;
      }
      if (k + 1 >= gens.length) {
        // Putaran selesai. R13: host 'diam' hanya bila DI PUTARAN INI g gagal (bukan peer-unavailable) dan bukti
        // jaringan kita hidup ada sebelum dan sesudah percobaan g itu.
        this.hostSilent = this.proofBefore && this.roundSilent && this.proofAfter;
        if (this.slowDue && this._slowTakeOver()) return;
      }
      this.attemptNo++;
      this._clear('attemptTimer');
      this._clear('probeTimer');
      this._dropPending();
      if (k + 1 < gens.length) return this._attempt(gens, k + 1);
      this.retryTimer = this.clock.setTimeout(() => this._attempt(), CLIENT.retryMs);
      this._emit('retrying', { gens });
    };
    this.attemptFail = fail;
    // Connect berupa Promise dibatasi waktunya oleh transport sendiri; batas total tetap deadlineTimer.
    // Masa pindah host, hostGen lebih tinggi: hanya TAHAP PENCARIAN (sampai server signaling menjawab bahwa ID itu
    // ada — `onAnswer` dari transport — atau koneksi terbuka/gagal) yang dibatasi CLIENT.probeMs. Setelah dijawab,
    // pembukaan koneksi (ICE, mungkin langsung lalu TURN relay) memakai batas waktu transport sendiri.
    const capped = this.migrating && gens[k] > this.hostGen;
    let answered = false;
    const args = { code: this.code, hostGen: gens[k] };
    if (capped) args.onAnswer = () => {
      answered = true;
      if (id === this.attemptNo) this._clear('probeTimer');
    };
    let r;
    try { r = this.connect(args); } catch (e) { return fail(e); }
    if (r && typeof r.then === 'function') {
      if (capped && !answered) {
        this._clear('probeTimer');
        this.probeTimer = this.clock.setTimeout(() => {
          this.probeTimer = null;
          // Pencarian tak terjawab = gagal (bukan bukti). Koneksi yang telat terbuka ditutup _opened.
          fail(Object.assign(new Error('probe timeout'), { type: 'probe_timeout' }));
        }, CLIENT.probeMs);
      }
      r.then(conn => this._opened(id, conn), fail);
    } else this._opened(id, r);
  }

  _opened(id, conn) {
    if (id !== this.attemptNo || !this.recovering) { conn?.close?.(); return; }
    this._clear('probeTimer');
    if (!conn) return this.attemptFail();
    this.pending = conn;
    this.attemptTimer = this.clock.setTimeout(() => { this.attemptTimer = null; this.attemptFail(); }, CLIENT.welcomeMs);
    conn.onMessage(m => this._onMessage(conn, m));
    conn.onClose(() => this._onConnClose(conn));
    const hello = { type: MSG.HELLO, version: VERSION, name: this.profile.name, avatar: this.profile.avatar,
      hostGen: this.hostGen };
    if (this.profile.color) hello.color = this.profile.color;
    if (this.token) hello.token = this.token;
    if (this.profile.password) hello.password = this.profile.password;
    conn.send(hello);
  }

  _connected(conn) {
    this.recovering = false;
    this.migrating = false;
    this.attemptNo++;
    for (const k of ['attemptTimer', 'retryTimer', 'deadlineTimer', 'migrateTimer', 'takeoverTimer', 'slowTimer']) this._clear(k);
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
    // Timer pindah host dipasang dulu: hasil percobaan pertama (mis. peer-unavailable) sudah dihitung sebagai bukti.
    this._armMigration();
    // R10: batas 60 detik dihitung dari pesan terakhir host, bukan dari saat putus terdeteksi.
    this._recover(Math.max(0, this.lastMsgAt + CLIENT.giveUpMs - this.clock.now()));
  }

  // Pindah host (spec §6.6), dihitung dari pesan terakhir host (seperti R10):
  // - lastMsgAt + 20 s: semua klien mulai mencari hostGen lebih tinggi;
  // - cadangan ke-r (urutan succession dari STATE terakhir) mengambil alih pada lastMsgAt + takeoverDelayMs(r)
  //   bila belum ada host (hostGen ini atau lebih tinggi) yang terjangkau DAN percobaan terbaru ke hostGen ini gagal
  //   dengan 'peer-unavailable'. Bila bukti itu belum ada saat waktunya tiba, pengambilalihan menunggu (takeoverDue)
  //   sampai percobaan ke hostGen ini memberi 'peer-unavailable', atau sampai batas 60 detik.
  _armMigration() {
    this.migrating = false;
    this.hostGone = false;
    this.takeoverDue = false;
    this.hostSilent = false;
    this.slowDue = false;
    for (const k of ['migrateTimer', 'takeoverTimer', 'slowTimer']) this._clear(k);
    const at = ms => Math.max(0, this.lastMsgAt + ms - this.clock.now());
    this.migrateTimer = this.clock.setTimeout(() => { this.migrateTimer = null; if (this.recovering) this.migrating = true; },
      at(takeoverDelayMs(0)));
    const rank = this.succession.indexOf(this.seat);
    if (rank < 0 || !this.backup) return;
    this.takeoverTimer = this.clock.setTimeout(() => {
      this.takeoverTimer = null;
      this.takeoverDue = true;
      if (this.hostGone) this._takeOver();
    }, at(takeoverDelayMs(rank)));
    this.slowTimer = this.clock.setTimeout(() => {
      this.slowTimer = null;
      this.slowDue = true;
      this._slowTakeOver();
    }, at(slowTakeoverDelayMs(rank)));
  }

  // R13: di putaran percobaan terakhir yang selesai, hostGen ini gagal karena habis waktu/galat (bukan
  // peer-unavailable) DAN g+1/g+2 menjawab peer-unavailable sebelum dan sesudahnya (jaringan kita hidup sepanjang), dan signalingOk()
  // (syarat tambahan, tidak cukup sendirian) → host kemungkinan kehilangan jaringan; ambil alih. Bila timer jatuh di
  // tengah putaran atau buktinya belum ada → tunggu; dicek lagi di akhir tiap putaran, sampai batas 60 detik.
  _slowTakeOver() {
    if (!this.hostSilent || !this.signalingOk()) return false;
    return this._takeOver();
  }

  // true bila benar-benar mengambil alih (sesi berhenti); false → tetap mencoba tersambung.
  _takeOver() {
    const snap = this.backup;
    if (!this.recovering || !snap?.state || snap.state.over || this.over || this.state?.over) return false;
    if (!this.listeners.become_host?.length) return false; // UI ini tidak bisa menjadi host: tetap menunggu
    this.takeoverDue = false;
    this.slowDue = false;
    const hostGen = nextHostGen(Math.max(this.hostGen, snap.hostGen ?? 0));
    this._stop();
    this._setStatus('host_migrating');
    this._emit('become_host', { snapshot: snap, hostGen, seat: this.seat });
    return true;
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
    this.migrating = false;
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
    // WELCOME dari host dengan hostGen lebih rendah dari yang sudah diketahui = host basi: jangan dipakai.
    if (m.type === MSG.WELCOME && typeof m.hostGen === 'number' && m.hostGen < this.hostGen) {
      if (conn === this.pending) this.attemptFail();
      return;
    }
    this.lastMsgAt = this.clock.now();
    switch (m.type) {
      case MSG.WELCOME:
        if (m.hostGen > this.hostGen) this._newGen(m.hostGen); // host baru: BACKUP/succession lama tidak berlaku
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
        if (this.over) {
          // "Main Lagi": host membuka lobby yang sama lagi setelah game selesai. Kursi ini tetap duduk; token
          // disimpan lagi supaya refresh di lobby/game berikutnya kembali ke kursinya.
          this.over = false;
          this.state = null;
          this.backup = null;      // BACKUP game lama tidak boleh dipakai pindah host dari lobby
          this.succession = [];
          this._save();
        }
        this.lobby = m;
        this._emit('lobby', m);
        return;
      case MSG.STATE:
        return this._onState(m);
      case MSG.BACKUP:
        this.backup = m.snapshot;
        return;
      case MSG.MOVED:
        // Host ini mundur karena game sudah pindah ke hostGen lebih tinggi; BACKUP-nya tidak berlaku lagi.
        if (typeof m.hostGen === 'number' && m.hostGen > this.hostGen) { this._newGen(m.hostGen); this._save(); }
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
      // Simpanan token dihapus (game ini tidak bisa dimasuki lagi), token di memori tetap untuk "Main Lagi".
      this.over = true;
      if (this.code) this.storage.remove(clientKey(this.code));
      this._emit('end', { reason: 'over', result: m.state.result });
    }
  }

  // Pindah ke hostGen yang lebih tinggi: seq mulai ulang, BACKUP dan succession dari host lama tidak berlaku.
  _newGen(g) {
    this.hostGen = g;
    this.lastSeq = -1;
    this.backup = null;
    this.succession = [];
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
