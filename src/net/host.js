// host.js — HostSession: menjalankan inti game sebagai host otoritatif di atas transport apa pun.
// Deterministik terhadap `clock`, `rand`, dan `storage` yang disuntikkan: tidak ada timer sungguhan,
// Date.now, atau Math.random di sini.
//
// Ringkasan alur:
// - Lobby: HELLO → WELCOME/REJECT, LOBBY dikirim tiap ada perubahan, simpanan diperbarui.
// - Game: tiap aksi sah → apply → _commit: simpan (tr.host.v1), STATE tersaring per kursi, BACKUP ke 2 cadangan,
//   lalu timer untuk pending berikutnya (bot/autopilot setelah botDelayMs; manusia: turnSec, tangkis 8 detik).
// - Timer habis → idleTurns+1 (2 berturut-turut → autopilot); pending 'turn': dadu dilempar tanpa kartu (sisa giliran
//   dimainkan bot; autopilot boleh pakai kartu), keputusan lain diberi TIMEOUT.
// - PING tiap 2 detik; kursi yang diam 20 detik dianggap putus (autopilot saat gilirannya).
import { VERSION } from '../config.js';
import { MSG, REJECT, PLAYER_ACTIONS, newRoomCode, newToken, clientKey } from './protocol.js';
import { createGame } from '../core/state.js';
import { apply, RuleError } from '../core/engine.js';
import { chooseAction } from '../core/bot.js';
import { normalize } from '../core/settings.js';
import { viewFor, eventsFor } from '../core/view.js';
import { MIGRATION } from './migration-timing.js';
import { sha256hex } from './sha256.js';

export const STORAGE_KEY = 'tr.host.v1';

export const HOST = {
  pingMs: 2000,       // interval PING
  dropMs: 20000,      // diam selama ini → dianggap putus
  defendMs: 8000,     // dialog tangkis
  staleMs: 120000,    // simpanan lebih tua dari ini tidak dipulihkan
  botDelayMs: 900,    // jeda bot/autopilot supaya UI sempat menganimasikan
  afkTurns: 2,        // giliran diam berturut-turut sebelum autopilot
  backups: 2,         // jumlah host cadangan
  probeWaitMs: 10000, // R13: tunggu WELCOME dari hostGen lebih tinggi paling lama ini
  probeCapMs: 30000,  // R13: probe yang connect-nya tak kunjung selesai dianggap selesai setelah ini
};

export const COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe'];
const cleanName = n => String(n ?? '').trim().slice(0, 16);

export class HostSession {
  // `snapshot` (internal): objek simpanan tr.host.v1 untuk restore dan fromBackup.
  // `connect` (opsional, sama dengan ClientSession): dipakai untuk mencari hostGen lebih tinggi saat tidak ada lalu
  // lintas dari klien manusia selama 20 detik (R13: host ini mungkin sempat kehilangan jaringan dan sudah digantikan).
  constructor({ transport, storage, clock, rand, hostPlayer, code, botDelayMs = HOST.botDelayMs, snapshot = null,
    connect = null, gate = null }) {
    Object.assign(this, { transport, storage, clock, rand, botDelayMs, connect, gate });
    this.lastHumanAt = clock.now();  // pesan terakhir dari klien manusia mana pun
    this.nextProbeAt = 0;
    this.probesInFlight = 0;
    this.probeCapAt = 0;
    this.probeBatch = 0;          // token kumpulan probe terbaru (settle kumpulan lama diabaikan)
    this.listeners = {};
    this.conns = new Set();       // { conn, seat: seatObj|null, lastSeen, dead }
    this.timer = null;            // timer pending (bot atau batas waktu manusia)
    this.limitTimer = null;       // batas waktu room
    this.pingTimer = null;
    this.commitNo = 0;            // naik tiap _commit; timer/commit lama yang basi diabaikan
    this.autoTurn = null;         // kursi yang sisa gilirannya dimainkan bot karena timer habis
    // Batas waktu manusia (final review #5): hanya dipasang ulang saat giliran / keputusan berganti (tKey), bukan
    // tiap commit (sambung ulang, putus, kick, aksi nyasar). tDeadline = waktu jam saat timer habis (null = belum mulai).
    this.tKey = null; this.tDeadline = null; this.turnNo = 0;
    this.finished = false;
    this.disposed = false;

    if (snapshot) this._load(snapshot);
    else {
      this.code = code ?? newRoomCode(rand);
      this.hostGen = 0;
      this.seq = 0;
      this.joinCounter = 0;
      ({ settings: this.settings, notes: this.notes } = normalize({}));
      this.seats = [];
      this.hostSeat = 0;
      this._state = null;
      this.seats.push(this._newSeat({ name: cleanName(hostPlayer?.name) || 'Host', avatar: hostPlayer?.avatar,
        color: hostPlayer?.color, host: true }));
    }

    transport.onConnection(conn => this._onConnection(conn));
    transport.onClosing?.(() => this.dispose()); // tab ditutup: berhenti sebelum koneksi diputus satu per satu
    this._schedulePing();
    if (this._state && !this._state.over) {
      // Dipulihkan: pending diterbitkan ulang dengan timer penuh; klien menerima STATE saat tersambung ulang.
      this.runMark = clock.now();
      this._armLimit();
      this._persist();
      const plan = this._plan();
      this._keepDeadline(plan, []);
      this._arm(plan);
    } else this._persist();
  }

  // Memulihkan host dari simpanan lokal. Null bila tidak ada, rusak, versi beda, atau lebih tua dari 120 detik
  // (simpanan yang ditolak dihapus).
  static restore({ transport, storage, clock, rand, botDelayMs, connect }) {
    const snap = HostSession.savedSnapshot({ storage, clock });
    return snap && new HostSession({ transport, storage, clock, rand, botDelayMs, connect, snapshot: snap });
  }

  // Simpanan tr.host.v1 yang masih bisa dipulihkan, atau null (simpanan yang tidak layak dihapus).
  static savedSnapshot({ storage, clock }) {
    const snap = storage.get(STORAGE_KEY);
    if (!snap) return null;
    const ok = snap.v === 1 && snap.version === VERSION && typeof snap.savedAt === 'number'
      && clock.now() - snap.savedAt <= HOST.staleMs && Array.isArray(snap.seats) && !snap.state?.over;
    if (!ok) { storage.remove(STORAGE_KEY); return null; }
    return snap;
  }

  // Pindah host (Task 10b): cadangan di kursi `mySeat` menjadi host `hostGen` dari BACKUP terakhirnya.
  // Kursi host lama: putus + autopilot (tokennya tetap, supaya bisa kembali sebagai pemain). Kursi sendiri menjadi
  // pemain lokal (status AFK-nya dibawa apa adanya; aksi lokal pertama menghapusnya). Pending diterbitkan ulang
  // dengan timer penuh; klien lain punya 20 detik untuk menyambung sebelum ditandai putus. Cadangan baru dipilih
  // saat klien tersambung (BACKUP ikut tiap commit).
  static fromBackup({ snapshot, transport, storage, clock, rand, mySeat, hostGen, botDelayMs, connect, myToken = null }) {
    const snap = structuredClone(snapshot);
    if (!snap?.state || snap.state.over) throw new Error('Snapshot tidak bisa dilanjutkan');
    const seat = snap.seats[mySeat];
    if (!seat || seat.bot || !(hostGen > (snap.hostGen ?? 0))) throw new Error('Kursi atau hostGen tidak sah');
    const old = snap.hostSeat ?? 0;
    snap.hostGen = hostGen;
    snap.hostSeat = mySeat;
    snap.seats.forEach((s, i) => { s.host = i === mySeat; });
    if (old !== mySeat) snap.state.players[old].autopilot = true;
    const h = new HostSession({ transport, storage, clock, rand, botDelayMs, connect, snapshot: snap });
    if (old !== mySeat) h.seats[old].away = true;
    // BACKUP hanya membawa sidik token (R22): token kursi sendiri diambil dari sesi klien bila cocok.
    const own = h.seats[mySeat];
    if (myToken && !own.token && own.tokenHash === sha256hex(myToken)) own.token = myToken;
    return h;
  }

  get state() { return this._state; }
  get started() { return !!this._state; }
  get lobby() { return this._lobbyMsg(); }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // ---------- Lobby (pemanggil: UI host) ----------

  setSettings(s) {
    this._lobbyOnly();
    const { settings, notes } = normalize({ ...this.settings, ...s });
    if (settings.seats < this.seats.length) {
      settings.seats = this.seats.length;
      notes.push('Jumlah kursi tidak bisa kurang dari pemain yang sudah masuk.');
    }
    this.settings = settings;
    this.notes = notes;
    this._lobbyChanged();
  }

  addBot() {
    this._lobbyOnly();
    if (this.seats.length >= this.settings.seats) return null;
    let n = 1;
    while (this._nameTaken(`Bot ${n}`)) n++;
    this.seats.push(this._newSeat({ name: `Bot ${n}`, avatar: '🤖', bot: true }));
    this._lobbyChanged();
    return this.seats.length - 1;
  }

  // Lobby: kosongkan kursi (bot atau manusia; manusia diberi END lalu diputus). Kursi host tidak bisa dihapus.
  removeSeat(i) {
    this._lobbyOnly();
    const seat = this.seats[i];
    if (!seat || i === this.hostSeat) return;
    this._expel(seat, 'dikeluarkan');
    this.seats.splice(i, 1);
    if (this.hostSeat > i) this.hostSeat--;
    // Nomor kursi bergeser → umumkan ulang ke yang terdampak.
    for (let j = i; j < this.seats.length; j++) this._welcome(this.seats[j]);
    this._lobbyChanged();
  }

  // Lobby: sama dengan removeSeat. Di tengah game: token dicabut, koneksi diputus, kursi dimainkan autopilot.
  kick(i) {
    if (!this._state) return this.removeSeat(i);
    const seat = this.seats[i];
    if (!seat || i === this.hostSeat || seat.bot) return;
    seat.kicked = true;
    seat.token = null;
    seat.tokenHash = null;
    this._expel(seat, 'dikeluarkan');
    if (!this._state.over) this._state.players[i].autopilot = true;
    this._commit([]);
  }

  start() {
    this._lobbyOnly();
    if (this.seats.length < 2) throw new Error('Minimal 2 pemain untuk mulai');
    const seats = this.seats.map(s => ({ id: s.id, name: s.name, bot: s.bot, color: s.color, avatar: s.avatar }));
    this._state = createGame({ ...this.settings, seats: seats.length }, seats, this.rand);
    this.runMark = this.clock.now();
    this._armLimit();
    this._commit([]);
  }

  // "Main Lagi" (Task 13): setelah game selesai, kembali ke lobby room yang sama (kode, hostGen, pengaturan sama).
  // Kursi manusia yang sudah pergi (tanpa koneksi) atau dikeluarkan dihapus; yang lain tetap duduk dan menekan Siap
  // lagi. LOBBY (dan WELCOME, karena nomor kursi bisa bergeser) dikirim ke semua klien yang masih tersambung.
  backToLobby() {
    if (this.disposed || !this._state?.over) return false;
    this._state = null;
    this.finished = false;
    this.autoTurn = null;
    this.commitNo++;
    for (const k of ['timer', 'limitTimer']) this._clear(k);
    const host = this.seats[this.hostSeat];
    const keep = this.seats.filter(s => s === host || s.bot || (s.conn && !s.kicked));
    for (const s of this.seats) if (!keep.includes(s)) this._expel(s, 'dikeluarkan');
    this.seats = keep;
    this.hostSeat = this.seats.indexOf(host);
    for (const s of this.seats) { s.ready = s.bot || s === host; s.away = false; }
    if (this.settings.seats < this.seats.length) this.settings.seats = this.seats.length;
    for (const s of this.seats) this._welcome(s);
    this._lobbyChanged();
    return true;
  }

  // Aksi pemain host sendiri (kursi host dipaksa).
  localIntent(action) { this._intent(this.hostSeat, action); }
  chat(text) { this._chat(this.hostSeat, text); }
  react(emoji) { this._react(this.hostSeat, emoji); }

  // Tutup room untuk semua: END ke klien, simpanan dihapus.
  close(reason = 'host_pergi') {
    if (this.disposed) return;
    for (const c of [...this.conns]) { c.dead = true; c.conn.send({ type: MSG.END, reason }); c.conn.close(); }
    this.storage.remove(STORAGE_KEY);
    this.storage.remove(clientKey(this.code));
    this._emit('end', { reason });
    this.dispose();
  }

  // Ada host dengan hostGen lebih tinggi: mundur supaya tidak ada dua host. Klien diberi MOVED (tanpa END) lalu
  // diputus sehingga menyambung ke host baru; simpanan dihapus. Event 'superseded' membawa kursi dan token host ini
  // supaya UI bisa bergabung ke host baru sebagai pemain biasa. ID peer (transport) ikut dilepas.
  stepDown(hostGen) {
    if (this.disposed || !(hostGen > this.hostGen)) return;
    for (const c of [...this.conns]) {
      c.dead = true;
      if (c.seat) c.conn.send({ type: MSG.MOVED, hostGen });
      c.conn.close();
    }
    this.storage.remove(STORAGE_KEY);
    this.dispose();
    this.transport.destroy?.(); // lepas ID peer lama
    const seat = this.seats[this.hostSeat];
    this._emit('superseded', { hostGen, code: this.code, seat: this.hostSeat, token: seat.token, name: seat.name,
      avatar: seat.avatar });
  }

  // Hentikan semua timer dan abaikan pesan berikutnya (tab ditutup). Simpanan dibiarkan untuk restore.
  dispose() {
    this.disposed = true;
    for (const k of ['timer', 'limitTimer', 'pingTimer']) this._clear(k);
  }

  // Objek simpanan lokal (state utuh, token, kata sandi) — hanya untuk storage browser host sendiri.
  // Cadangan menerima backupSnapshot(): tanpa token mentah dan tanpa kata sandi (Ruling R22).
  snapshot() {
    this._syncElapsed();
    return {
      v: 1, version: VERSION, code: this.code, savedAt: this.clock.now(),
      hostGen: this.hostGen, hostSeat: this.hostSeat, seq: this.seq, joinCounter: this.joinCounter,
      settings: structuredClone(this.settings), notes: [...this.notes],
      state: this._state ? structuredClone(this._state) : null,
      elapsedMs: this._state?.elapsedMs ?? 0,
      seats: this.seats.map(s => ({ id: s.id, name: s.name, avatar: s.avatar, color: s.color, bot: s.bot,
        host: s.host, joinOrder: s.joinOrder, ready: s.ready, kicked: s.kicked })),
      tokens: this.seats.map(s => s.token),
      tokenHashes: this.seats.map(s => s.tokenHash ?? (s.token ? sha256hex(s.token) : null)),
      succession: this._succession(),
    };
  }

  // Isi BACKUP (Ruling R22): sidik SHA-256 token sesi (host cadangan memverifikasi dengan meng-hash token yang
  // ditunjukkan pemain), tanpa token mentah dan tanpa kata sandi room. Cadangan tetap melihat kartu (spec §6.6).
  backupSnapshot(snap = this.snapshot()) {
    const { tokens, ...rest } = snap;
    void tokens;
    const state = rest.state ? { ...rest.state, settings: { ...rest.state.settings, password: '' } } : rest.state;
    return { ...rest, settings: { ...rest.settings, password: '' }, state };
  }

  // ---------- Internal: kursi dan koneksi ----------

  _load(snap) {
    const now = this.clock.now();
    Object.assign(this, { code: snap.code, hostGen: snap.hostGen ?? 0, hostSeat: snap.hostSeat ?? 0, seq: snap.seq ?? 0,
      joinCounter: snap.joinCounter ?? snap.seats.length, settings: snap.settings, notes: snap.notes ?? [] });
    this._state = snap.state;
    this.seats = snap.seats.map((s, i) => {
      const token = snap.tokens?.[i] ?? null;
      return { ...s, kicked: !!s.kicked, token, tokenHash: token ? sha256hex(token) : snap.tokenHashes?.[i] ?? null,
        conn: null, lastSeen: now, away: false };
    });
  }

  // `color` (opsional): warna pilihan pemain; dipakai bila termasuk COLORS dan belum dipakai kursi lain.
  _newSeat({ name, avatar, color, bot = false, host = false }) {
    const used = new Set(this.seats.map(s => s.color));
    const order = this.joinCounter++;
    return {
      id: 's' + order, name, avatar: String(avatar ?? (bot ? '🤖' : '🙂')).slice(0, 8),
      color: COLORS.includes(color) && !used.has(color) ? color
        : COLORS.find(c => !used.has(c)) ?? COLORS[order % COLORS.length],
      bot, host, joinOrder: order, ready: bot || host, kicked: false,
      token: null, tokenHash: null, conn: null, lastSeen: this.clock.now(), away: false,
      ...(bot ? {} : this._tokenPair()),
    };
  }

  _tokenPair() {
    const token = newToken(this.rand);
    return { token, tokenHash: sha256hex(token) };
  }

  _nameTaken(name) {
    const n = name.toLowerCase();
    return this.seats.some(s => s.name.toLowerCase() === n);
  }

  _lobbyOnly() { if (this._state) throw new Error('Game sudah mulai'); }

  _onConnection(conn) {
    if (this.disposed) return;
    const c = { conn, seat: null, lastSeen: this.clock.now(), dead: false };
    this.conns.add(c);
    conn.onMessage(m => this._onMessage(c, m));
    conn.onClose(() => this._onClose(c));
  }

  _onMessage(c, m) {
    if (this.disposed || c.dead || !m || typeof m !== 'object') return;
    c.lastSeen = this.clock.now();
    if (!c.seat) { if (m.type === MSG.HELLO) this._hello(c, m); return; }
    const i = this.seats.indexOf(c.seat);
    if (i < 0 || c.seat.conn !== c) return;
    c.seat.lastSeen = c.lastSeen;
    if (!c.seat.bot) this.lastHumanAt = c.lastSeen;
    switch (m.type) {
      case MSG.INTENT: return this._intent(i, m.action);
      case MSG.CHAT: return this._chat(i, m.text);
      case MSG.REACT: return this._react(i, m.emoji);
      case MSG.READY:
        if (!this._state) { c.seat.ready = !!m.ready; this._lobbyChanged(); }
        return;
      default: return; // PONG dan pesan tak dikenal: cukup memperbarui lastSeen
    }
  }

  _hello(c, m) {
    const reject = reason => { c.dead = true; c.conn.send({ type: MSG.REJECT, reason }); c.conn.close(); };
    if (m.version !== VERSION) return reject(REJECT.VERSION);
    // Game sudah pindah ke host lain (hanya di tengah game; lobby tidak pernah pindah host).
    if (this._state && typeof m.hostGen === 'number' && m.hostGen > this.hostGen) {
      c.dead = true;
      c.conn.close();
      return this.stepDown(m.hostGen);
    }
    if (typeof m.token === 'string' && m.token) {
      let seat = this.seats.find((s, i) => s.token === m.token && i !== this.hostSeat);
      if (!seat) {
        // Host cadangan: hanya tahu sidik token dari BACKUP (R22). Cocok → token mentah dipelajari dari pemainnya.
        const h = sha256hex(m.token);
        seat = this.seats.find((s, i) => !s.token && s.tokenHash && s.tokenHash === h && i !== this.hostSeat);
        if (seat) seat.token = m.token;
      }
      if (seat) return this._attach(c, seat);
    }
    if (this._state) return reject(REJECT.STARTED);
    if (this.settings.password && m.password !== this.settings.password) return reject(REJECT.BAD_PASSWORD);
    if (this.seats.length >= this.settings.seats) return reject(REJECT.FULL);
    const name = cleanName(m.name) || `Pemain ${this.seats.length + 1}`;
    if (this._nameTaken(name)) return reject(REJECT.NAME_TAKEN);
    const seat = this._newSeat({ name, avatar: m.avatar, color: m.color });
    this.seats.push(seat);
    this._attach(c, seat);
  }

  // Pasang koneksi ke kursi (baru atau kembali lewat token). Kembali = autopilot dan idleTurns dihapus.
  _attach(c, seat) {
    if (seat.conn && seat.conn !== c) { const old = seat.conn; old.dead = true; old.conn.close(); }
    seat.conn = c;
    seat.lastSeen = this.clock.now();
    seat.away = false;
    c.seat = seat;
    this._welcome(seat);
    if (!this._state) return this._lobbyChanged();
    const i = this.seats.indexOf(seat), pl = this._state.players[i];
    if (!this._state.over) { pl.autopilot = false; pl.idleTurns = 0; }
    if (this.autoTurn === i) this.autoTurn = null;
    this._commit([]);
  }

  _welcome(seat) {
    if (seat.conn) seat.conn.conn.send({ type: MSG.WELCOME, seat: this.seats.indexOf(seat), token: seat.token, code: this.code,
      hostGen: this.hostGen });
  }

  _expel(seat, reason) {
    const c = seat.conn;
    if (!c) return;
    seat.conn = null;
    c.dead = true;
    c.conn.send({ type: MSG.END, reason });
    c.conn.close();
  }

  _onClose(c) {
    this.conns.delete(c);
    const seat = c.seat;
    if (this.disposed || c.dead || !seat || seat.conn !== c) return;
    seat.conn = null;
    seat.away = true;
    if (this._state) this._commit([]); // succession/online berubah; autopilot bila sedang gilirannya
    else this._lobbyChanged();
  }

  // ---------- Internal: aksi dan timer ----------

  _intent(i, action) {
    const s = this._state;
    if (!s || s.over || this.disposed) return;
    // Aksi apa pun dari kursi ini = pemainnya hadir: autopilot dan hitungan AFK dihapus.
    const pl = s.players[i], flagged = pl.autopilot || pl.idleTurns > 0 || this.autoTurn === i;
    pl.autopilot = false;
    pl.idleTurns = 0;
    if (this.autoTurn === i) this.autoTurn = null;
    const applied = action && typeof action === 'object' && PLAYER_ACTIONS.includes(action.type)
      && this._tryApply(sanitize(action, i));
    if (!applied && flagged) this._commit([]);
  }

  _tryApply(action) {
    this._syncElapsed();
    let r;
    try { r = apply(this._state, action, this.rand); } catch (e) {
      if (e instanceof RuleError) return false;
      throw e;
    }
    this._state = r.state;
    this._commit(r.events);
    return true;
  }

  // Setelah state berubah: autopilot kursi yang putus, simpan, kirim STATE + BACKUP, pasang timer.
  _commit(events) {
    const no = ++this.commitNo, s = this._state;
    if (events.some(e => e.type === 'turn')) this.autoTurn = null; // giliran baru: pemiliknya dapat timer penuh lagi
    if (!s.over) {
      const pend = s.pending, seat = this.seats[pend.p], pl = s.players[pend.p];
      if (pend.kind === 'turn' && seat.away && !pl.bot) pl.autopilot = true;
    }
    const plan = s.over ? null : this._plan();
    this._keepDeadline(plan, events);
    this.seq++;
    const snap = s.over ? null : this._persist();
    this._broadcastState(events, plan, no);
    // Penerima/listener bisa memicu commit lain secara sinkron; commit yang lebih baru itu sudah mengirim
    // STATE/BACKUP terbaru dan memasang timernya sendiri — yang ini berhenti supaya tidak mengirim data basi.
    if (no !== this.commitNo) return;
    if (snap && snap.succession.length) {
      const backup = this.backupSnapshot(snap);
      for (const i of snap.succession) this.seats[i].conn?.conn.send({ type: MSG.BACKUP, snapshot: backup });
    }
    if (s.over) return this._finish();
    this._arm(plan);
  }

  // Giliran/keputusan sama seperti commit sebelumnya → pakai sisa waktu, bukan waktu penuh.
  _keepDeadline(plan, events) {
    if (events.some(e => e.type === 'turn')) this.turnNo++;
    if (!plan || plan.bot) { this.tKey = null; this.tDeadline = null; return; }
    const pend = this._state.pending;
    const key = `${this.turnNo}|${pend.kind}:${pend.p}:${pend.tile ?? ''}:${pend.attacker ?? ''}:${pend.card ?? ''}`;
    if (key !== this.tKey) { this.tKey = key; this.tDeadline = null; return; }
    if (this.tDeadline != null) plan.ms = Math.max(0, this.tDeadline - this.clock.now());
  }

  _plan() {
    const s = this._state, pend = s.pending, pl = s.players[pend.p];
    if (pl.bot || pl.autopilot || this.autoTurn === pend.p) return { bot: true, ms: this.botDelayMs };
    return { bot: false, ms: pend.kind === 'defend' ? HOST.defendMs : s.settings.turnSec * 1000 };
  }

  // `gate` (opsional, dipasang UI): gate(start) memanggil start setelah animasi lokal selesai, jadi jeda bot dan
  // batas waktu manusia baru mulai dihitung saat pemain host melihat keadaan terbaru. Commit yang lebih baru
  // membatalkan start yang masih menunggu.
  _arm(plan) {
    this._clear('timer');
    const no = this.commitNo;
    const start = () => {
      if (this.disposed || no !== this.commitNo) return;
      this._clear('timer');
      let ms = plan.ms;
      if (!plan.bot) {
        const now = this.clock.now();
        if (this.tDeadline == null) this.tDeadline = now + plan.ms;   // waktu mulai dihitung setelah animasi host
        ms = Math.max(0, this.tDeadline - now);
      }
      this.timer = this.clock.setTimeout(() => {
        this.timer = null;
        if (this.disposed || no !== this.commitNo || !this._state || this._state.over) return;
        if (plan.bot) this._botAct(); else this._expire();
      }, ms);
    };
    if (this.gate) this.gate(start); else start();
  }

  _botAct() {
    const pend = this._state.pending, p = pend.p, pl = this._state.players[p];
    // Timer manusia habis (belum AFK): dadu dilempar, kartu tidak dipakai (spec §5).
    const rollOnly = pend.kind === 'turn' && this.autoTurn === p && !pl.bot && !pl.autopilot;
    if (rollOnly && this._tryApply({ type: 'ROLL', p })) return;
    if (!rollOnly && this._tryApply(chooseAction(this._state, p, this.rand))) return;
    // Pengaman bila bot memilih aksi tidak sah: jangan sampai game macet.
    this._tryApply(pend.kind === 'turn' ? { type: 'ROLL', p } : { type: 'TIMEOUT', p });
  }

  // Timer manusia habis. Pending 'turn' → dadu dilempar (tanpa kartu), sisa giliran oleh bot; keputusan lain → TIMEOUT.
  _expire() {
    const pend = this._state.pending, p = pend.p, pl = this._state.players[p];
    pl.idleTurns++;
    if (pl.idleTurns >= HOST.afkTurns) pl.autopilot = true;
    if (pend.kind === 'turn') { this.autoTurn = p; this._botAct(); } else this._tryApply({ type: 'TIMEOUT', p });
  }

  _armLimit() {
    this._clear('limitTimer');
    const s = this._state, limit = s.settings.timeLimitMin * 60000;
    if (!limit || s.timeUp || s.over) return;
    this._syncElapsed();
    this.limitTimer = this.clock.setTimeout(() => {
      this.limitTimer = null;
      if (this.disposed || this._state.over) return;
      this._tryApply({ type: 'TIME_UP' });
    }, Math.max(0, limit - s.elapsedMs));
  }

  _syncElapsed() {
    const s = this._state;
    if (!s || s.over) return;
    const now = this.clock.now();
    s.elapsedMs += now - this.runMark;
    this.runMark = now;
  }

  _finish() {
    if (this.finished) return;
    this.finished = true;
    this._clear('timer');
    this._clear('limitTimer');
    this.storage.remove(STORAGE_KEY);
    this.storage.remove(clientKey(this.code));
    this._emit('end', { reason: 'over', result: this._state.result });
  }

  _schedulePing() {
    this.pingTimer = this.clock.setTimeout(() => this._pingTick(), HOST.pingMs);
  }

  _pingTick() {
    this.pingTimer = null;
    if (this.disposed) return;
    const now = this.clock.now();
    for (const c of [...this.conns]) {
      if (now - c.lastSeen >= HOST.dropMs) c.conn.close(); // _onClose menandai kursinya putus
      else c.conn.send({ type: MSG.PING });
    }
    // Kursi yang belum kembali sejak host dipulihkan juga dianggap putus setelah 20 detik.
    let changed = false;
    this.seats.forEach((seat, i) => {
      if (!seat.bot && i !== this.hostSeat && !seat.conn && !seat.away && now - seat.lastSeen >= HOST.dropMs) {
        seat.away = true;
        changed = true;
      }
    });
    if (changed && this._state && !this._state.over) this._commit([]);
    else if (!this._state?.over) this._persist(); // savedAt tetap segar untuk restore
    this._maybeProbe(now);
    if (!this.disposed) this._schedulePing();
  }

  // R13: di tengah game, ada kursi manusia lain, tapi tidak ada pesan dari klien manusia selama 20 detik → mungkin
  // host ini yang kehilangan jaringan dan cadangan sudah mengambil alih. Coba bergabung ke hostGen+1/+2 dengan token
  // kursi sendiri (tiap 5 detik); WELCOME dari sana = ada host lebih tinggi → stepDown (UI: 'superseded' → pemain).
  _maybeProbe(now) {
    const s = this._state;
    if (!this.connect || !s || s.over || now < this.nextProbeAt || now - this.lastHumanAt < HOST.dropMs) return;
    if (this.probesInFlight > 0 && now < this.probeCapAt) return; // probe sebelumnya belum selesai: jangan menumpuk
    if (!this.seats.some((seat, i) => !seat.bot && !seat.kicked && i !== this.hostSeat)) return;
    this.nextProbeAt = now + MIGRATION.hostProbeMs;
    this.probesInFlight = 0;
    this.probeCapAt = now + HOST.probeCapMs; // pengaman bila connect transport tidak pernah selesai
    // Token per kumpulan probe: kumpulan lama yang ditinggalkan (lewat probeCapMs) lalu baru selesai tidak boleh
    // mengurangi hitungan kumpulan yang sedang berjalan.
    const batch = ++this.probeBatch;
    const me = this.seats[this.hostSeat];
    for (const g of [this.hostGen + 1, this.hostGen + 2]) {
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        if (batch === this.probeBatch) this.probesInFlight--;
      };
      const onConn = conn => {
        if (!conn) return settle();
        if (this.disposed) { settle(); return conn.close(); }
        let done = false;
        const t = this.clock.setTimeout(() => { done = true; conn.close(); settle(); }, HOST.probeWaitMs);
        conn.onClose(() => { done = true; this.clock.clearTimeout(t); settle(); });
        conn.onMessage(m => {
          if (done || m?.type !== MSG.WELCOME) return;
          const gen = typeof m.hostGen === 'number' ? m.hostGen : g;
          done = true;
          this.clock.clearTimeout(t);
          conn.close();
          this.stepDown(gen);
        });
        conn.send({ type: MSG.HELLO, version: VERSION, name: me.name, avatar: me.avatar, token: me.token, hostGen: g });
      };
      this.probesInFlight++;
      let r;
      try { r = this.connect({ code: this.code, hostGen: g }); } catch { settle(); continue; }
      if (r && typeof r.then === 'function') r.then(onConn, settle); else onConn(r);
    }
  }

  _clear(k) {
    if (this[k] != null) this.clock.clearTimeout(this[k]);
    this[k] = null;
  }

  // ---------- Internal: kirim ----------

  _persist() {
    const snap = this.snapshot();
    this.storage.set(STORAGE_KEY, snap);
    this._saveSeatToken();
    return snap;
  }

  // Final review #3 / spec §6.6: token kursi host disimpan seperti token klien, jadi host lama yang kembali kapan
  // pun (juga setelah simpanan host basi > 120 detik dibuang) bisa masuk lagi ke kursinya lewat kode/link.
  _saveSeatToken() {
    const seat = this.seats[this.hostSeat];
    if (!this._state || this._state.over || !seat?.token) { this.storage.remove(clientKey(this.code)); return; }
    this.storage.set(clientKey(this.code), { token: seat.token, seat: this.hostSeat, hostGen: this.hostGen,
      name: seat.name, avatar: seat.avatar });
  }

  // Cadangan: manusia tersambung (bukan host), urut waktu gabung, paling banyak 2.
  _succession() {
    return this.seats.map((s, i) => ({ s, i }))
      .filter(({ s, i }) => !s.bot && i !== this.hostSeat && s.conn && !s.kicked)
      .sort((a, b) => a.s.joinOrder - b.s.joinOrder)
      .slice(0, HOST.backups).map(x => x.i);
  }

  _online() { return this.seats.map((s, i) => s.bot || i === this.hostSeat || !!s.conn); }

  _broadcastState(events, plan, no) {
    const s = this._state, base = { type: MSG.STATE, seq: this.seq, hostGen: this.hostGen, hostSeat: this.hostSeat,
      succession: this._succession(),
      timerMs: plan && !plan.bot ? plan.ms : null, online: this._online() };
    for (let i = 0; i < this.seats.length; i++) {
      if (no !== this.commitNo) return;
      const seat = this.seats[i];
      if (seat.conn) seat.conn.conn.send({ ...base, state: viewFor(s, i), events: eventsFor(events, i) });
    }
    if (no !== this.commitNo) return;
    this._emit('state', { ...base, state: viewFor(s, this.hostSeat), events: eventsFor(events, this.hostSeat) });
  }

  _lobbyMsg() {
    return {
      type: MSG.LOBBY,
      seats: this.seats.map((s, i) => ({ id: s.id, name: s.name, avatar: s.avatar, color: s.color, bot: s.bot,
        host: i === this.hostSeat, ready: s.ready, online: s.bot || i === this.hostSeat || !!s.conn })),
      settings: { ...this.settings, password: '' }, hasPassword: !!this.settings.password, notes: [...this.notes],
    };
  }

  _lobbyChanged() {
    const msg = this._lobbyMsg();
    for (const seat of this.seats) seat.conn?.conn.send(msg);
    this._emit('lobby', msg);
    this._persist();
  }

  _chat(i, text) {
    text = String(text ?? '').trim().slice(0, 200);
    if (text) this._relay({ type: MSG.CHAT, seat: i, text }, 'chat');
  }

  _react(i, emoji) {
    emoji = String(emoji ?? '').slice(0, 16);
    if (emoji) this._relay({ type: MSG.REACT, seat: i, emoji }, 'react');
  }

  _relay(msg, event) {
    for (const seat of this.seats) seat.conn?.conn.send(msg);
    this._emit(event, msg);
  }

  _emit(event, data) {
    for (const cb of this.listeners[event] ?? []) cb(data);
  }
}

// Salin hanya field aksi yang dikenal; `p` selalu kursi pengirim.
function sanitize(a, p) {
  const out = { type: a.type, p };
  if ('card' in a) out.card = typeof a.card === 'string' ? a.card : null;
  if ('target' in a) out.target = a.target;
  if ('yes' in a) out.yes = a.yes === true;
  return out;
}
