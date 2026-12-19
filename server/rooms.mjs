// rooms.mjs — daftar room di server: satu HostSession per room, simpanan SQLite (ditunda sebentar setelah tiap
// perubahan), pemulihan saat server start, dan pembersihan room yang selesai/terbengkalai.
import { HostSession } from '../src/net/host.js';
import { newRoomCode } from '../src/net/protocol.js';
import { VERSION } from '../src/config.js';

export const ROOMS = {
  saveDelayMs: 500,              // simpan paling lambat segini setelah perubahan
  lobbyIdleMs: 2 * 3600_000,     // lobby tanpa pemain tersambung & tanpa aktivitas → dihapus
  gameIdleMs: 6 * 3600_000,      // game berjalan tanpa pemain tersambung & tanpa aktivitas → dihapus
  overIdleMs: 30 * 60_000,       // game selesai tanpa pemain tersambung → dihapus
  sweepMs: 60_000,               // interval pemeriksaan kedaluwarsa
};

export class RoomManager {
  // opts: { db, clock, rand, maxRooms, botDelayMs?, ackCapMs?, log? , limits? }
  constructor({ db, clock, rand, maxRooms = 500, botDelayMs, ackCapMs, log = () => {}, limits = {} }) {
    Object.assign(this, { db, clock, rand, maxRooms, botDelayMs, ackCapMs, log });
    this.limits = { ...ROOMS, ...limits };
    this.rooms = new Map();   // code → { host, onConn, saveTimer }
    this.sweepTimer = clock.setTimeout(() => this._sweepTick(), this.limits.sweepMs);
  }

  get size() { return this.rooms.size; }
  get(code) { return this.rooms.get(code)?.host ?? null; }

  // Pulihkan semua room dari SQLite (server start). Simpanan rusak, versi lain, atau kedaluwarsa dihapus.
  loadAll() {
    let n = 0;
    for (const { code, snap } of this.db.loadAll()) {
      const ok = snap && snap.v === 2 && snap.version === VERSION && snap.code === code && Array.isArray(snap.seats);
      if (!ok || this._expired(snap, 0)) { this.db.remove(code); continue; }
      try { this._add(snap.code, snap); n++; } catch (e) { this.log('room rusak', code, e?.message); this.db.remove(code); }
    }
    return n;
  }

  // Room baru dengan kode acak yang belum dipakai. null bila server penuh.
  create() {
    if (this.rooms.size >= this.maxRooms) return null;
    let code;
    do code = newRoomCode(this.rand); while (this.rooms.has(code) || this.db.has(code));
    return this._add(code, null);
  }

  // Serahkan koneksi baru ke room (transport.onConnection milik HostSession).
  connect(code, conn) {
    const r = this.rooms.get(code);
    if (!r?.onConn) return false;
    r.onConn(conn);
    return true;
  }

  // Simpan semua yang tertunda dan hentikan room (server dimatikan; room dilanjutkan saat start berikutnya).
  shutdown() {
    this.clock.clearTimeout(this.sweepTimer);
    for (const [code, r] of this.rooms) {
      if (r.saveTimer != null) { this.clock.clearTimeout(r.saveTimer); r.saveTimer = null; this._save(code); }
      r.host.dispose();
    }
    this.rooms.clear();
  }

  _add(code, snapshot) {
    const r = { host: null, onConn: null, saveTimer: null };
    const transport = { onConnection: cb => { r.onConn = cb; } };
    r.host = new HostSession({ transport, clock: this.clock, rand: this.rand, code, snapshot, botDelayMs: this.botDelayMs,
      ackCapMs: this.ackCapMs });
    this.rooms.set(code, r);
    r.host.on('save', () => {
      if (r.saveTimer != null) return;
      r.saveTimer = this.clock.setTimeout(() => { r.saveTimer = null; this._save(code); }, this.limits.saveDelayMs);
    });
    r.host.on('end', () => this._save(code));
    r.host.on('closed', ({ reason }) => {
      if (r.saveTimer != null) this.clock.clearTimeout(r.saveTimer);
      r.saveTimer = null;
      this.rooms.delete(code);
      this.db.remove(code);
      this.log('room ditutup', code, reason);
    });
    return r.host;
  }

  _save(code) {
    const r = this.rooms.get(code);
    if (!r || r.host.disposed) return;
    try { this.db.save(code, r.host.snapshot(), this.clock.now()); } catch (e) { this.log('gagal simpan', code, e?.message); }
  }

  // Kedaluwarsa: tidak ada pemain tersambung DAN tidak ada aktivitas manusia selama batas sesuai keadaan room.
  _expired(snap, online) {
    if (online > 0) return false;
    const idle = this.clock.now() - (snap.lastHumanAt ?? snap.savedAt ?? 0);
    const st = snap.state;
    const limit = !st ? this.limits.lobbyIdleMs : st.over ? this.limits.overIdleMs : this.limits.gameIdleMs;
    return idle > limit;
  }

  sweep() {
    for (const r of [...this.rooms.values()]) {
      const h = r.host;
      if (this._expired({ lastHumanAt: h.lastHumanAt, state: h.state }, h.humansOnline)) h.close('kedaluwarsa');
    }
  }

  _sweepTick() {
    this.sweep();
    this.sweepTimer = this.clock.setTimeout(() => this._sweepTick(), this.limits.sweepMs);
  }
}
