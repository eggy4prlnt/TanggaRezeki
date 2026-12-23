// host.js — HostSession: menjalankan inti game sebagai host otoritatif di atas transport apa pun.
// Online (Ruling R42): satu HostSession per room di server Node (server/), di belakang transport WebSocket.
// Mode lawan bot: HostSession di browser di atas transport memori. Host TIDAK punya pemain lokal: semua pemain manusia
// adalah klien. Kursi "pemilik" (hostSeat, ditampilkan sebagai 👑 Host) adalah klien biasa yang boleh mengubah
// pengaturan, menambah/menghapus bot, mengeluarkan pemain, memulai game dan "Main Lagi" (pesan OWNER).
// Pemilik keluar / putus lebih dari ownerGraceMs → kepemilikan pindah ke manusia tersambung berikutnya (urut gabung).
//
// Deterministik terhadap `clock` dan `rand` yang disuntikkan: tidak ada timer sungguhan, Date.now, atau Math.random.
//
// Ringkasan alur:
// - Lobby: HELLO → WELCOME/REJECT, LOBBY dikirim tiap ada perubahan.
// - Game: tiap aksi sah → apply → _commit: event 'save' (snapshot untuk disimpan server), STATE tersaring per kursi,
//   lalu timer untuk pending berikutnya (bot/autopilot setelah botDelayMs; manusia: turnSec, tangkis 8 detik).
//   Timer baru mulai berjalan setelah semua klien yang mengirim SEEN selesai menganimasikan STATE terakhir
//   (paling lama ackCapMs). Tanpa manusia tersambung sama sekali, game berhenti (tidak ada timer) sampai ada yang kembali.
// - Timer habis → idleTurns+1 (2 berturut-turut → autopilot); pending 'turn': dadu dilempar tanpa kartu (sisa giliran
//   dimainkan bot; autopilot boleh pakai kartu), keputusan lain diberi TIMEOUT.
// - PING tiap 2 detik; koneksi yang diam 20 detik diputus.
// Simpanan (snapshot) hanya memuat sidik SHA-256 token sesi dan password room, tidak pernah nilai mentahnya (R22/R36).
import { VERSION } from '../config.js';
import { MSG, REJECT, PLAYER_ACTIONS, OWNER_OPS, newRoomCode, newToken } from './protocol.js';
import { createGame } from '../core/state.js';
import { apply, RuleError } from '../core/engine.js';
import { chooseAction } from '../core/bot.js';
import { normalize, PRESETS } from '../core/settings.js';
import { viewFor, eventsFor } from '../core/view.js';
import { sha256hex } from './sha256.js';
import { AUDIT_TIME, auditMs } from '../core/audit/index.js';
import { isBet } from '../core/roulette.js';

export const HOST = {
  pingMs: 2000,         // interval PING
  dropMs: 20000,        // diam selama ini → dianggap putus
  defendMs: 8000,       // dialog tangkis
  botDelayMs: 900,      // jeda bot/autopilot supaya UI sempat menganimasikan
  botRevealMs: 2500,    // Ruling R46: jeda setelah bot memainkan Jurus / mengambil Nasib (pemain lain sempat membaca)
  afkTurns: 2,          // giliran diam berturut-turut sebelum autopilot
  ackCapMs: 10000,      // paling lama menunggu SEEN (animasi klien) sebelum timer berikutnya mulai (minimal;
                        // batch panjang dapat batas lebih lama, lihat animCapMs — Ruling R43)
  ackCapMaxMs: 30000,
  ownerGraceMs: 30000,  // pemilik putus selama ini → kepemilikan pindah
  maxSpectators: 20,    // Ruling R47: penonton tersambung paling banyak sekian per room
  keepSpectators: 50,   // catatan penonton (termasuk yang putus, untuk kembali lewat token) paling banyak sekian
  casinoMinMs: 20000,   // Ruling R48: waktu memilih taruhan Kasino paling sedikit sekian (waktu giliran 10/15 dtk terlalu singkat)
  auditBotMinMs: 2000,  // Ruling R49: bot menjawab Audit setelah 2–5 detik (+ waktu hafalan)
  auditBotMaxMs: 5000,
};

export const COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe'];
const cleanName = n => String(n ?? '').trim().slice(0, 16);
const hashPass = p => (p ? sha256hex('tr-room-pass:' + p) : null);
const isSeatNo = (v, n) => Number.isInteger(v) && v >= 0 && v < n;

export class HostSession {
  // `snapshot` (opsional): objek dari snapshot() untuk melanjutkan room (server restart).
  // botRevealMs bawaan: 2,5 detik; bila botDelayMs disetel lebih cepat dari bawaan (uji otomatis), ikut secepat itu.
  constructor({ transport, clock, rand, code, botDelayMs = HOST.botDelayMs, ackCapMs = HOST.ackCapMs,
    botRevealMs = botDelayMs < HOST.botDelayMs ? botDelayMs : HOST.botRevealMs, snapshot = null }) {
    Object.assign(this, { transport, clock, rand, botDelayMs, ackCapMs, botRevealMs });
    this.capMs = ackCapMs;
    this.lastHumanAt = clock.now();  // pesan terakhir dari klien manusia mana pun (server: kedaluwarsa room)
    this.listeners = {};
    this.conns = new Set();       // { conn, seat: seatObj|null, lastSeen, dead, acks, ackSeq }
    this.timer = null;            // timer pending (bot atau batas waktu manusia)
    this.limitTimer = null;       // batas waktu room
    this.pingTimer = null;
    this.ackTimer = null;         // batas tunggu SEEN
    this.seenWait = null;         // start() yang menunggu SEEN
    this.commitNo = 0;            // naik tiap _commit; timer/commit lama yang basi diabaikan
    this.autoTurn = null;         // kursi yang sisa gilirannya dimainkan bot karena timer habis
    // Batas waktu manusia (final review #5): hanya dipasang ulang saat giliran / keputusan berganti (tKey), bukan
    // tiap commit (sambung ulang, putus, kick, aksi nyasar). tDeadline = waktu jam saat timer habis (null = belum mulai).
    this.tKey = null; this.tDeadline = null; this.turnNo = 0;
    this.paused = false;
    this.finished = false;
    this.disposed = false;

    // Ruling R47: penonton (gabung saat game sudah mulai). Tidak punya kursi, tidak pernah ditunggu (SEEN/ACK), tidak
    // dihitung sebagai pemain. { id, name, avatar, token, tokenHash, conn, lastSeen }
    this.spectators = [];
    this.specCounter = 0;
    if (snapshot) this._load(snapshot);
    else {
      this.code = code ?? newRoomCode(rand);
      this.seq = 0;
      this.joinCounter = 0;
      ({ settings: this.settings, notes: this.notes } = normalize(PRESETS.normal));
      this.passHash = null;
      this.seats = [];
      this.hostSeat = -1;          // belum ada pemilik: manusia pertama yang masuk menjadi pemilik
      this._state = null;
      this.createdAt = clock.now();
    }

    transport.onConnection(conn => this._onConnection(conn));
    this._schedulePing();
    if (this._state && !this._state.over) {
      // Dilanjutkan: pending diterbitkan ulang dengan timer penuh saat pemain kembali (tanpa manusia = berhenti).
      this.runMark = clock.now();
      this.finished = false;
      this._armLimit();
      this._arm(this._plan());
    } else if (this._state?.over) this.finished = true;
  }

  get state() { return this._state; }
  get started() { return !!this._state; }
  get lobby() { return this._lobbyMsg(); }
  get hasPassword() { return !!this.passHash; }
  // Jumlah koneksi manusia yang sedang duduk (server: room tanpa siapa pun boleh kedaluwarsa).
  get humansOnline() { return this.seats.filter(s => !s.bot && s.conn).length; }
  get spectatorsOnline() { return this.spectators.filter(v => v.conn).length; }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // ---------- Pemilik room (lewat OWNER dari klien pemilik, atau langsung: mode bot / tes) ----------

  // `s.password` (opsional): '' = hapus password; string lain = password baru (disimpan sebagai sidik).
  // Field tanpa `password` tidak mengubah password.
  setSettings(s) {
    this._lobbyOnly();
    const patch = {};
    for (const k of Object.keys(this.settings)) if (s && k in s && k !== 'password') patch[k] = s[k];
    if (s && typeof s.password === 'string') this.passHash = hashPass(s.password.trim().slice(0, 20));
    const { settings, notes } = normalize({ ...this.settings, ...patch, password: '' });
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

  // Lobby: kosongkan kursi (bot atau manusia; manusia diberi END lalu diputus). Kursi pemilik tidak bisa dihapus.
  removeSeat(i) {
    this._lobbyOnly();
    if (!this.seats[i] || i === this.hostSeat) return;
    this._expel(this.seats[i], 'dikeluarkan');
    this._splice(i);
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
    this._state = createGame({ ...this.settings, password: '', seats: seats.length }, seats, this.rand);
    this.finished = false;
    this.runMark = this.clock.now();
    this._armLimit();
    this._commit([]);
  }

  // "Main Lagi" (Task 13): setelah game selesai, kembali ke lobby room yang sama (kode dan pengaturan sama).
  // Kursi manusia yang sudah pergi (tanpa koneksi), keluar atau dikeluarkan dihapus; yang lain tetap duduk dan menekan
  // Siap lagi. LOBBY (dan WELCOME, karena nomor kursi bisa bergeser) dikirim ke semua klien yang masih tersambung.
  backToLobby() {
    if (this.disposed || !this._state?.over) return false;
    this._state = null;
    this.finished = false;
    this.autoTurn = null;
    this.commitNo++;
    for (const k of ['timer', 'limitTimer', 'ackTimer']) this._clear(k);
    this.seenWait = null;
    const owner = this.seats[this.hostSeat];
    const keep = this.seats.filter(s => s.bot || (s.conn && !s.kicked && !s.left));
    for (const s of this.seats) if (!keep.includes(s)) this._expel(s, 'dikeluarkan');
    this.seats = keep;
    // Ruling R47: penonton yang masih tersambung jadi pemain biasa bila ada kursi kosong (urut datang), sisanya tetap
    // menonton. Token tetap sama, jadi refresh tetap kembali ke tempatnya.
    for (const v of [...this.spectators]) {
      if (!v.conn) { this.spectators.splice(this.spectators.indexOf(v), 1); continue; }
      if (this.seats.length >= this.settings.seats) continue;
      let name = v.name, n = 2;
      while (this._nameTaken(name)) name = `${v.name.slice(0, 13)} ${n++}`;
      const seat = this._newSeat({ name, avatar: v.avatar });
      Object.assign(seat, { token: v.token, tokenHash: v.tokenHash, conn: v.conn });
      v.conn.seat = seat; v.conn.spec = null;
      this.seats.push(seat);
      this.spectators.splice(this.spectators.indexOf(v), 1);
    }
    this.hostSeat = this.seats.indexOf(owner);
    if (this.hostSeat < 0) this._passOwner(false);
    for (const s of this.seats) { s.ready = s.bot || this.seats.indexOf(s) === this.hostSeat; s.away = false; }
    if (this.settings.seats < this.seats.length) this.settings.seats = this.seats.length;
    for (const s of this.seats) this._welcome(s);
    for (const v of this.spectators) this._welcomeSpec(v);
    this._lobbyChanged();
    return true;
  }

  // Tutup room untuk semua: END ke klien, event 'closed' (server menghapus room dan simpanannya).
  close(reason = 'room_ditutup') {
    if (this.disposed) return;
    for (const c of [...this.conns]) { c.dead = true; c.conn.send({ type: MSG.END, reason }); c.conn.close(); }
    this.dispose();
    this._emit('closed', { reason });
  }

  // Hentikan semua timer dan abaikan pesan berikutnya (server dimatikan). Simpanan dibiarkan untuk dilanjutkan.
  dispose() {
    this.disposed = true;
    for (const k of ['timer', 'limitTimer', 'pingTimer', 'ackTimer']) this._clear(k);
    this.seenWait = null;
  }

  // Objek simpanan (server: SQLite). Hanya sidik token dan password, tidak pernah nilai mentahnya (R22/R36).
  snapshot() {
    this._syncElapsed();
    return {
      v: 2, version: VERSION, code: this.code, savedAt: this.clock.now(), createdAt: this.createdAt,
      lastHumanAt: this.lastHumanAt,
      hostSeat: this.hostSeat, seq: this.seq, joinCounter: this.joinCounter,
      settings: { ...structuredClone(this.settings), password: '' }, passHash: this.passHash, notes: [...this.notes],
      state: this._state ? structuredClone(this._state) : null,
      seats: this.seats.map(s => ({ id: s.id, name: s.name, avatar: s.avatar, color: s.color, bot: s.bot,
        joinOrder: s.joinOrder, ready: s.ready, kicked: s.kicked, left: s.left, tokenHash: s.tokenHash })),
      specCounter: this.specCounter,
      spectators: this.spectators.map(v => ({ id: v.id, name: v.name, avatar: v.avatar, tokenHash: v.tokenHash })),
    };
  }

  // ---------- Internal: kursi dan koneksi ----------

  _load(snap) {
    const now = this.clock.now();
    Object.assign(this, { code: snap.code, hostSeat: snap.hostSeat ?? -1, seq: snap.seq ?? 0,
      joinCounter: snap.joinCounter ?? snap.seats.length, settings: { ...snap.settings, password: '' },
      passHash: snap.passHash ?? null, notes: snap.notes ?? [], createdAt: snap.createdAt ?? now });
    this.lastHumanAt = snap.lastHumanAt ?? now;
    this._state = snap.state;
    this.seats = snap.seats.map(s => ({ ...s, kicked: !!s.kicked, left: !!s.left, token: null,
      tokenHash: s.tokenHash ?? null, conn: null, lastSeen: now, away: !s.bot }));
    this.specCounter = snap.specCounter ?? 0;
    this.spectators = (snap.spectators ?? []).map(v => ({ ...v, token: null, conn: null, lastSeen: now }));
  }

  // `color` (opsional): warna pilihan pemain; dipakai bila termasuk COLORS dan belum dipakai kursi lain.
  _newSeat({ name, avatar, color, bot = false }) {
    const used = new Set(this.seats.map(s => s.color));
    const order = this.joinCounter++;
    const token = bot ? null : newToken(this.rand);
    return {
      id: 's' + order, name, avatar: String(avatar ?? (bot ? '🤖' : '🙂')).slice(0, 8),
      color: COLORS.includes(color) && !used.has(color) ? color
        : COLORS.find(c => !used.has(c)) ?? COLORS[order % COLORS.length],
      bot, joinOrder: order, ready: bot, kicked: false, left: false,
      token, tokenHash: token ? sha256hex(token) : null, conn: null, lastSeen: this.clock.now(), away: false,
    };
  }

  _nameTaken(name) {
    const n = name.toLowerCase();
    return this.seats.some(s => s.name.toLowerCase() === n);
  }

  _lobbyOnly() { if (this._state) throw new Error('Game sudah mulai'); }

  // Hapus kursi i (lobby) dan umumkan ulang nomor kursi yang bergeser.
  _splice(i) {
    this.seats.splice(i, 1);
    if (this.hostSeat > i) this.hostSeat--;
    else if (this.hostSeat === i) this.hostSeat = -1;
    for (let j = i; j < this.seats.length; j++) this._welcome(this.seats[j]);
  }

  _onConnection(conn) {
    if (this.disposed) { conn.close(); return; }
    const c = { conn, seat: null, spec: null, lastSeen: this.clock.now(), dead: false, acks: false, ackSeq: -1 };
    this.conns.add(c);
    conn.onMessage(m => this._onMessage(c, m));
    conn.onClose(() => this._onClose(c));
  }

  _onMessage(c, m) {
    if (this.disposed || c.dead || !m || typeof m !== 'object') return;
    c.lastSeen = this.clock.now();
    if (c.spec) return this._specMessage(c, m);
    if (!c.seat) { if (m.type === MSG.HELLO) this._hello(c, m); return; }
    const i = this.seats.indexOf(c.seat);
    if (i < 0 || c.seat.conn !== c) return;
    c.seat.lastSeen = c.lastSeen;
    if (m.type !== MSG.PONG && m.type !== MSG.SEEN) this.lastHumanAt = c.lastSeen;
    switch (m.type) {
      case MSG.INTENT: return this._intent(i, m.action);
      case MSG.CHAT: return this._chat(i, m.text);
      case MSG.REACT: return this._react(i, m.emoji);
      case MSG.READY:
        if (!this._state) { c.seat.ready = !!m.ready || i === this.hostSeat; this._lobbyChanged(); }
        return;
      case MSG.SEEN:
        if (Number.isInteger(m.seq)) { c.acks = true; c.ackSeq = Math.max(c.ackSeq, m.seq); this._checkSeen(); }
        return;
      case MSG.OWNER: return this._owner(c, i, m);
      case MSG.LEAVE: return this._leave(i);
      case MSG.LIVE: return this._live(i, m);
      default: return; // PONG dan pesan tak dikenal: cukup memperbarui lastSeen
    }
  }

  // Perintah pemilik room. Galat aturan (mis. "Minimal 2 pemain") dikirim balik sebagai NOTICE.
  _owner(c, i, m) {
    if (i !== this.hostSeat || !OWNER_OPS.includes(m.op)) return;
    try {
      switch (m.op) {
        case 'settings':
          if (m.patch && typeof m.patch === 'object' && !Array.isArray(m.patch)) this.setSettings(m.patch);
          return;
        case 'add_bot': this.addBot(); return;
        case 'remove': if (isSeatNo(m.seat, this.seats.length)) this.removeSeat(m.seat); return;
        case 'kick': if (isSeatNo(m.seat, this.seats.length)) this.kick(m.seat); return;
        case 'start': this.start(); return;
        case 'again': this.backToLobby(); return;
        default: return;
      }
    } catch (e) {
      c.conn.send({ type: MSG.NOTICE, text: String(e?.message ?? e).slice(0, 120) });
    }
  }

  _hello(c, m) {
    const reject = reason => { c.dead = true; c.conn.send({ type: MSG.REJECT, reason }); c.conn.close(); };
    if (m.version !== VERSION) return reject(REJECT.VERSION);
    if (typeof m.token === 'string' && m.token && m.token.length <= 64) {
      const h = sha256hex(m.token);
      const seat = this.seats.find(s => !s.bot && s.tokenHash && s.tokenHash === h);
      if (seat) { seat.token = m.token; seat.left = false; return this._attach(c, seat); }
      const spec = this.spectators.find(v => v.tokenHash === h);
      if (spec) { spec.token = m.token; return this._attachSpec(c, spec); }
    }
    if (this.passHash && hashPass(typeof m.password === 'string' ? m.password.trim().slice(0, 20) : '') !== this.passHash) {
      return reject(REJECT.BAD_PASSWORD);
    }
    // Ruling R47: game sudah mulai (atau selesai, sebelum Main Lagi) → masuk sebagai penonton.
    if (this._state) {
      if (this.spectatorsOnline >= HOST.maxSpectators) return reject(REJECT.FULL);
      const token = newToken(this.rand);
      const spec = { id: 'v' + this.specCounter++, name: cleanName(m.name) || 'Penonton',
        avatar: String(m.avatar ?? '🙂').slice(0, 8), token, tokenHash: sha256hex(token), conn: null, lastSeen: this.clock.now() };
      this.spectators.push(spec);
      this._pruneSpectators();
      return this._attachSpec(c, spec);
    }
    if (this.seats.length >= this.settings.seats) return reject(REJECT.FULL);
    const name = cleanName(m.name) || `Pemain ${this.seats.length + 1}`;
    if (this._nameTaken(name)) return reject(REJECT.NAME_TAKEN);
    const seat = this._newSeat({ name, avatar: m.avatar, color: m.color });
    this.seats.push(seat);
    if (!this.seats[this.hostSeat] || this.seats[this.hostSeat].bot) {
      this.hostSeat = this.seats.length - 1;
      seat.ready = true;
    }
    this._attach(c, seat);
  }

  // Pasang koneksi ke kursi (baru atau kembali lewat token). Kembali = autopilot dan idleTurns dihapus.
  _attach(c, seat) {
    if (seat.conn && seat.conn !== c) { const old = seat.conn; old.dead = true; old.conn.close(); }
    seat.conn = c;
    seat.lastSeen = this.clock.now();
    seat.away = false;
    c.seat = seat;
    this.lastHumanAt = seat.lastSeen;
    // Room tanpa pemilik yang tersambung (mis. setelah server restart, pemilik belum kembali): tetap milik pemilik
    // lama sampai ownerGraceMs; bila belum ada pemilik sama sekali, yang masuk ini pemiliknya.
    const owner = this.seats[this.hostSeat];
    if (!owner || owner.left || owner.kicked) this.hostSeat = this.seats.indexOf(seat);
    this._welcome(seat);
    if (!this._state) return this._lobbyChanged();
    const i = this.seats.indexOf(seat), pl = this._state.players[i];
    if (!this._state.over) { pl.autopilot = false; pl.idleTurns = 0; }
    if (this.autoTurn === i) this.autoTurn = null;
    this._commit([]);
  }

  // ---------- Internal: penonton (Ruling R47) ----------

  _attachSpec(c, spec) {
    if (spec.conn && spec.conn !== c) { const old = spec.conn; old.dead = true; old.conn.close(); }
    spec.conn = c;
    spec.lastSeen = this.clock.now();
    c.spec = spec;
    this._welcomeSpec(spec);
    if (!this._state) return this._lobbyChanged();
    const s = this._state, now = this.clock.now();
    c.conn.send({ type: MSG.STATE, seq: this.seq, hostSeat: this.hostSeat,
      timerMs: this.tDeadline != null && !s.over ? Math.max(0, this.tDeadline - now) : null, online: this._online(),
      spectators: this.spectatorsOnline, state: viewFor(s, null), events: [] });
    this._save();
  }

  _welcomeSpec(spec) {
    spec.conn?.conn.send({ type: MSG.WELCOME, seat: null, spectator: true, token: spec.token, code: this.code });
  }

  // Penonton hanya boleh mengobrol, bereaksi, dan keluar. INTENT/READY/OWNER/SEEN diabaikan (tidak pernah ditunggu).
  _specMessage(c, m) {
    const v = c.spec;
    if (v.conn !== c) return;
    v.lastSeen = c.lastSeen;
    switch (m.type) {
      case MSG.CHAT: {
        const text = String(m.text ?? '').trim().slice(0, 200);
        if (text) this._relay({ type: MSG.CHAT, seat: null, name: `👀 ${v.name}`, text }, 'chat');
        return;
      }
      case MSG.REACT: {
        const emoji = String(m.emoji ?? '').slice(0, 16);
        if (emoji) this._relay({ type: MSG.REACT, seat: null, name: `👀 ${v.name}`, emoji }, 'react');
        return;
      }
      case MSG.LEAVE:
        this.spectators.splice(this.spectators.indexOf(v), 1);
        v.conn = null; c.dead = true; c.conn.close();
        if (!this._state) this._lobbyChanged(); else this._save();
        return;
      default: return;
    }
  }

  // Catatan penonton yang putus dibuang paling lama dulu bila lewat batas.
  _pruneSpectators() {
    while (this.spectators.length > HOST.keepSpectators) {
      const i = this.spectators.findIndex(v => !v.conn);
      if (i < 0) break;
      this.spectators.splice(i, 1);
    }
  }

  _welcome(seat) {
    if (seat.conn) seat.conn.conn.send({ type: MSG.WELCOME, seat: this.seats.indexOf(seat), token: seat.token, code: this.code });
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
    if (c.spec) {
      const v = c.spec;
      if (this.disposed || c.dead || v.conn !== c) return;
      v.conn = null; v.lastSeen = this.clock.now();
      if (!this._state) this._lobbyChanged();
      return;
    }
    const seat = c.seat;
    if (this.disposed || c.dead || !seat || seat.conn !== c) return;
    seat.conn = null;
    seat.away = true;
    seat.lastSeen = this.clock.now();
    if (this._state) this._commit([]); // online berubah; autopilot bila sedang gilirannya
    else this._lobbyChanged();
  }

  // Pemain menekan Keluar. Lobby: kursinya dihapus. Game: kursi dimainkan autopilot (token tetap, bisa kembali lewat
  // link). Pemilik yang keluar langsung menyerahkan kepemilikan. Tidak ada manusia tersisa → room ditutup.
  _leave(i) {
    const seat = this.seats[i];
    const c = seat.conn;
    seat.conn = null;
    if (c) { c.dead = true; c.conn.close(); }
    const wasOwner = i === this.hostSeat;
    if (!this._state) {
      this._splice(i);
      if (wasOwner) this._passOwner(false);
      if (!this.seats.some(s => !s.bot)) return this.close('kosong');
      return this._lobbyChanged();
    }
    seat.left = true;
    seat.away = true;
    if (wasOwner) this._passOwner(false);
    if (!this.seats.some(s => !s.bot && !s.left && !s.kicked)) return this.close('kosong');
    if (!this._state.over) this._state.players[i].autopilot = true;
    this._commit([]);
  }

  // Pindahkan kepemilikan ke manusia tersambung berikutnya (urut gabung). Tidak ada → tetap (atau -1 bila kursinya
  // sudah tidak ada). `announce`: kirim LOBBY/STATE baru.
  _passOwner(announce = true) {
    const cand = this.seats.map((s, i) => ({ s, i }))
      .filter(({ s, i }) => !s.bot && s.conn && !s.kicked && !s.left && i !== this.hostSeat)
      .sort((a, b) => a.s.joinOrder - b.s.joinOrder)[0];
    if (!cand) { if (!this.seats[this.hostSeat]) this.hostSeat = -1; return false; }
    this.hostSeat = cand.i;
    if (!this._state) cand.s.ready = true;
    if (announce) { if (this._state) this._commit([]); else this._lobbyChanged(); }
    return true;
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

  // Setelah state berubah: autopilot kursi yang putus, simpan, kirim STATE, pasang timer.
  _commit(events) {
    const no = ++this.commitNo, s = this._state;
    if (events.some(e => e.type === 'turn')) this.autoTurn = null; // giliran baru: pemiliknya dapat timer penuh lagi
    if (!s.over) {
      const pend = s.pending, seat = this.seats[pend.p], pl = s.players[pend.p];
      if (pend.kind === 'turn' && seat.away && !pl.bot) pl.autopilot = true;
    }
    const plan = s.over ? null : this._plan(events);
    this.capMs = this.ackCapMs < HOST.ackCapMs ? this.ackCapMs : animCapMs(events, this.ackCapMs);   // tes: batas tetap
    this._keepDeadline(plan, events);
    this.seq++;
    this._save();
    this._broadcastState(events, plan, no);
    // Penerima/listener bisa memicu commit lain secara sinkron; commit yang lebih baru itu sudah mengirim
    // STATE terbaru dan memasang timernya sendiri — yang ini berhenti supaya tidak mengirim data basi.
    if (no !== this.commitNo) return;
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

  // Ruling R46: pending 'ack' milik kursi manusia yang putus tidak ditunggu (dijalankan seperti bot). Bot (dan autopilot)
  // menunggu botRevealMs setelah memainkan Jurus atau sebelum menutup Nasib-nya, supaya pemain lain sempat membaca.
  _plan(events = []) {
    const s = this._state, pend = s.pending, pl = s.players[pend.p];
    // Ruling R49: Audit. Bot menjawab setelah 2–5 detik; manusia (juga autopilot / putus) punya batas waktu minigame +
    // kelonggaran jaringan. Tidak menjawab = gagal (TIMEOUT).
    if (pend.kind === 'audit') {
      if (pl.bot) {
        const fast = this.botDelayMs < HOST.botDelayMs;   // uji otomatis: secepat botDelayMs
        const think = fast ? this.botDelayMs : HOST.auditBotMinMs + this.rand(HOST.auditBotMaxMs - HOST.auditBotMinMs + 1);
        return { bot: true, ms: (fast ? 0 : auditMs(pend.game) - AUDIT_TIME.answerMs) + think };
      }
      return { bot: false, ms: auditMs(pend.game) + AUDIT_TIME.graceMs };
    }
    const awayAck = pend.kind === 'ack' && !pl.bot && !this.seats[pend.p]?.conn;
    if (pl.bot || pl.autopilot || this.autoTurn === pend.p || awayAck) {
      const reveal = (pend.kind === 'ack' && (pend.nasib || pend.casino))
        || (pend.kind === 'turn' && events.some(e => e.type === 'card_play' && e.p === pend.p));
      return { bot: true, ms: reveal ? Math.max(this.botDelayMs, this.botRevealMs) : this.botDelayMs };
    }
    if (pend.kind === 'casino') return { bot: false, ms: Math.max(HOST.casinoMinMs, s.settings.turnSec * 1000) };
    return { bot: false, ms: pend.kind === 'defend' ? HOST.defendMs : s.settings.turnSec * 1000 };
  }

  // Pasang timer pending. Tanpa manusia tersambung: berhenti (tanpa timer); batas waktu manusia mulai penuh lagi saat
  // ada yang kembali. Timer baru mulai setelah klien selesai menganimasikan STATE terakhir (SEEN, paling lama
  // ackCapMs). Commit yang lebih baru membatalkan start yang masih menunggu.
  _arm(plan) {
    this._clear('timer');
    this._clear('ackTimer');
    this.seenWait = null;
    if (!this.humansOnline) { this.paused = true; this.tDeadline = null; return; }
    this.paused = false;
    const no = this.commitNo;
    const start = () => {
      if (this.disposed || no !== this.commitNo) return;
      this._clear('timer');
      this._clear('ackTimer');
      this.seenWait = null;
      let ms = plan.ms;
      if (!plan.bot) {
        const now = this.clock.now();
        if (this.tDeadline == null) this.tDeadline = now + plan.ms;   // waktu mulai dihitung setelah animasi klien
        ms = Math.max(0, this.tDeadline - now);
      }
      this.timer = this.clock.setTimeout(() => {
        this.timer = null;
        if (this.disposed || no !== this.commitNo || !this._state || this._state.over) return;
        if (plan.bot) this._botAct(); else this._expire();
      }, ms);
    };
    if (this._allSeen()) return start();
    this.seenWait = start;
    this.ackTimer = this.clock.setTimeout(() => { this.ackTimer = null; this.seenWait?.(); }, this.capMs);
  }

  _allSeen() {
    return this.seats.every(s => !s.conn || !s.conn.acks || s.conn.ackSeq >= this.seq);
  }

  _checkSeen() { if (this.seenWait && this._allSeen()) this.seenWait(); }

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
    if (pend.kind === 'audit') return this._tryApply({ type: 'TIMEOUT', p });   // bukan gilirannya: tidak dihitung AFK
    // Ruling R50: meja Kasino dibuka sendiri lewat JUDI (pemainnya baru saja hadir) → tidak main, tidak dihitung AFK;
    // giliran kembali ke pending 'turn' dengan waktu penuh.
    if (pend.kind === 'casino') return this._tryApply({ type: 'TIMEOUT', p });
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
      if (this.disposed || this._state?.over) return;
      if (!this._state) return;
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
    this._clear('ackTimer');
    this.seenWait = null;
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
    // Pemilik putus terlalu lama → kepemilikan pindah ke manusia tersambung berikutnya.
    const owner = this.seats[this.hostSeat];
    if (owner && !owner.conn && now - owner.lastSeen >= HOST.ownerGraceMs) this._passOwner(true);
    if (!this.disposed) this._schedulePing();
  }

  _clear(k) {
    if (this[k] != null) this.clock.clearTimeout(this[k]);
    this[k] = null;
  }

  // ---------- Internal: kirim ----------

  _save() { this._emit('save', null); }

  _online() { return this.seats.map(s => s.bot || !!s.conn); }

  _broadcastState(events, plan, no) {
    const s = this._state, base = { type: MSG.STATE, seq: this.seq, hostSeat: this.hostSeat,
      timerMs: plan && !plan.bot ? plan.ms : null, online: this._online(), spectators: this.spectatorsOnline };
    for (let i = 0; i < this.seats.length; i++) {
      if (no !== this.commitNo) return;
      const seat = this.seats[i];
      if (seat.conn) seat.conn.conn.send({ ...base, state: viewFor(s, i), events: eventsFor(events, i) });
    }
    if (this.spectators.some(v => v.conn)) {
      const msg = { ...base, state: viewFor(s, null), events: eventsFor(events, null) };
      for (const v of this.spectators) if (no === this.commitNo) v.conn?.conn.send(msg);
    }
    if (no !== this.commitNo) return;
    this._emit('state', { ...base, events });
  }

  _lobbyMsg() {
    return {
      type: MSG.LOBBY,
      seats: this.seats.map((s, i) => ({ id: s.id, name: s.name, avatar: s.avatar, color: s.color, bot: s.bot,
        host: i === this.hostSeat, ready: s.ready, online: s.bot || !!s.conn })),
      settings: { ...this.settings, password: '' }, hasPassword: !!this.passHash, notes: [...this.notes],
      spectators: this.spectatorsOnline,
    };
  }

  _lobbyChanged() {
    const msg = this._lobbyMsg();
    for (const seat of this.seats) seat.conn?.conn.send(msg);
    for (const v of this.spectators) v.conn?.conn.send(msg);
    this._emit('lobby', msg);
    this._save();
  }

  _chat(i, text) {
    text = String(text ?? '').trim().slice(0, 200);
    if (text) this._relay({ type: MSG.CHAT, seat: i, text }, 'chat');
  }

  _react(i, emoji) {
    emoji = String(emoji ?? '').slice(0, 16);
    if (emoji) this._relay({ type: MSG.REACT, seat: i, emoji }, 'react');
  }

  // Ruling R48/R49: pilihan yang sedang disusun pemain yang ditunggu (taruhan Kasino / ketukan Audit) diteruskan ke
  // semua (termasuk penonton) supaya bisa ditonton langsung. Tidak mengubah state; hanya dari pemilik pending.
  _live(i, m) {
    const s = this._state, pend = s?.pending;
    if (!s || s.over || !pend || pend.p !== i || (pend.kind !== 'casino' && pend.kind !== 'audit')) return;
    const msg = { type: MSG.LIVE, seat: i, kind: pend.kind };
    if (pend.kind === 'casino') {
      msg.stake = pend.stakes.includes(m.stake) ? m.stake : null;
      msg.bet = isBet(m.bet) ? m.bet : null;
    } else {
      msg.picks = Array.isArray(m.picks) ? m.picks.filter(x => Number.isInteger(x) && x >= 0 && x < 16).slice(0, 8) : [];
    }
    this._relay(msg, 'live');
  }

  _relay(msg, event) {
    for (const seat of this.seats) seat.conn?.conn.send(msg);
    for (const v of this.spectators) v.conn?.conn.send(msg);
    this._emit(event, msg);
  }

  _emit(event, data) {
    for (const cb of this.listeners[event] ?? []) cb(data);
  }
}

// Batas tunggu SEEN untuk satu batch event (Ruling R43: langkah bidak lebih lambat). Perkiraan kasar lama animasi di
// kecepatan normal + kelonggaran; paling sedikit `minMs`, paling lama HOST.ackCapMaxMs.
const ANIM_MS = { dice: 2200, ladder: 4000, snake: 4500, trap: 2000, senggol: 1200, card_gain: 1300, card_play: 1800,
  nasib: 4000, effect: 2000, defend: 1500, retire: 2500, newgen: 1500, over: 2500, buy: 1000, rent: 1000, married: 1100,
  retire_reject: 1200, skip: 1500, sogok: 1100, coins: 500, bounce: 400, roulette: 8000, audit: 1500, audit_result: 3500 };
export function animCapMs(events, minMs = HOST.ackCapMs) {
  let ms = 4000;
  for (const e of events ?? []) ms += e.type === 'move' ? 450 * (e.path?.length ?? 1) + 300 : ANIM_MS[e.type] ?? 300;
  return Math.min(HOST.ackCapMaxMs, Math.max(minMs, ms));
}

// Salin hanya field aksi yang dikenal; `p` selalu kursi pengirim.
function sanitize(a, p) {
  const out = { type: a.type, p };
  if ('card' in a) out.card = typeof a.card === 'string' ? a.card.slice(0, 40) : null;
  if ('target' in a) out.target = Number.isInteger(a.target) ? a.target : null;
  if ('choice' in a) out.choice = a.choice === 'genap' || a.choice === 'ganjil' ? a.choice : null;
  if ('yes' in a) out.yes = a.yes === true;
  if ('stake' in a) out.stake = Number.isInteger(a.stake) ? a.stake : null;
  if ('bet' in a) out.bet = typeof a.bet === 'string' ? a.bet.slice(0, 24) : null;
  if ('answer' in a) out.answer = Number.isInteger(a.answer) ? a.answer
    : Array.isArray(a.answer) && a.answer.length <= 8 && a.answer.every(Number.isInteger) ? [...a.answer] : null;
  return out;
}
