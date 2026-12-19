// session.js — satu antarmuka sesi untuk layar permainan, apa pun perannya (host lokal, host online, klien).
// Tanpa DOM, supaya bisa diuji di Node lewat transport memori. Task 13 (menu/lobby online) memakai GameSession
// untuk host/klien PeerJS; Task 12 memakai startBotGame (mode lawan bot).
//
// Event (on): 'state' {state, events, timerMs, online, seq} — state sudah tersaring untuk kursi saya;
//             'chat' {seat,text}, 'react' {seat,emoji}, 'end' {reason, result?}, 'status' (status klien),
//             'role' ('host'|'client') saat peran berganti (pindah host).
//
// Ruling R12: klien 'become_host' → takeOver({..., client}) lalu sesi memakai host baru; host 'superseded' →
// bergabung ke host baru sebagai klien; klien berakhir / leave() → disconnect() (PeerJS: peerDisconnect);
// leave() di host → close() (END ke klien, simpanan dihapus) + transport dilepas.
import { HostSession } from '../net/host.js';
import { ClientSession } from '../net/client.js';
import { takeOver } from '../net/migration.js';
import { createMemoryNet } from '../net/transport-memory.js';
import { PRESETS } from '../core/settings.js';
import { viewFor } from '../core/view.js';
import { memoryStorage } from './runtime.js';

export class GameSession {
  // net: { clock, rand, storage, connect?, listen?(hostGen) → transport|Promise, signalingOk?, disconnect?, botDelayMs?, gate? }
  constructor(net) {
    this.net = { disconnect: () => {}, signalingOk: () => false, ...net };
    this.listeners = {};
    this.host = null;
    this.client = null;
    this.ended = false;
    this.left = false;
    this.unsub = [];
  }

  get role() { return this.host ? 'host' : this.client ? 'client' : null; }
  get mySeat() { return this.host ? this.host.hostSeat : this.client?.seat ?? null; }
  get code() { return this.host?.code ?? this.client?.code ?? null; }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // ---------- peran ----------

  attachHost(host) {
    this._detach();
    this.host = host;
    this.client = null;
    if (this.net.gate) host.gate = this.net.gate;
    this.unsub = [
      host.on('state', m => this._emit('state', m)),
      host.on('chat', m => this._emit('chat', m)),
      host.on('react', m => this._emit('react', m)),
      host.on('lobby', m => this._emit('lobby', m)),
      host.on('end', m => { if (m.reason === 'over') this.ended = true; this._emit('end', m); }),
      // Hanya bila host ini masih yang terpasang (resumeHost bisa lebih dulu memindahkan sesi ke kliennya sendiri).
      host.on('superseded', e => { if (this.host === host) this._superseded(e); }),
    ];
    this._emit('role', 'host');
    return host;
  }

  attachClient(client) {
    this._detach();
    this.client = client;
    this.host = null;
    this.unsub = [
      client.on('state', m => this._emit('state', m)),
      client.on('chat', m => this._emit('chat', m)),
      client.on('react', m => this._emit('react', m)),
      client.on('lobby', m => this._emit('lobby', m)),
      client.on('reject', m => this._emit('reject', m)),
      client.on('end', m => { this.ended = true; this._emit('end', m); }),
      client.on('status', s => {
        if (s === 'ended') this.net.disconnect();
        this._emit('status', s);
      }),
      client.on('become_host', e => this._becomeHost(client, e)),
    ];
    this._emit('role', 'client');
    return client;
  }

  // Klien baru yang bergabung ke room `code` (Task 13: tombol Gabung).
  join({ code, name, avatar, color, password }) {
    const c = new ClientSession({ connect: this.net.connect, storage: this.net.storage, clock: this.net.clock,
      signalingOk: this.net.signalingOk });
    this.attachClient(c);
    c.join({ code, name, avatar, color, password });
    return c;
  }

  // Lobby: tombol Siap (klien). Host selalu siap.
  ready(v) { return this.client ? this.client.ready(v) : false; }

  // "Main Lagi" di host: kembali ke lobby room yang sama (LOBBY ke semua klien).
  backToLobby() { return this.host ? this.host.backToLobby() : false; }

  // Host: kirim ulang keadaan saat ini (tersaring untuk kursi host) tanpa event — dipakai setelah host dipulihkan
  // (refresh) atau menjadi host lewat pindah host, supaya layar langsung menampilkan game.
  emitCurrent() {
    const host = this.host;
    if (!host?.state) return false;
    this._emit('state', { state: viewFor(host.state, host.hostSeat), events: [], seq: host.seq, hostGen: host.hostGen,
      hostSeat: host.hostSeat, timerMs: null, online: host.seats.map((s, i) => s.bot || i === host.hostSeat || !!s.conn) });
    return true;
  }

  // ---------- aksi pemain ----------

  intent(action) {
    if (this.host) { this.host.localIntent(action); return true; }
    return this.client ? this.client.intent(action) : false;
  }
  chat(text) { if (this.host) this.host.chat(text); else this.client?.chat(text); }
  react(emoji) { if (this.host) this.host.react(emoji); else this.client?.react(emoji); }

  // Keluar dari layar permainan / hasil akhir.
  leave() {
    if (this.left) return;
    this.left = true;
    const h = this.host, c = this.client;
    this._detach();
    if (h) { h.close(this.ended ? 'selesai' : 'host_pergi'); h.transport?.destroy?.(); }
    if (c) c.leave();
    this.net.disconnect();
  }

  // ---------- internal ----------

  _becomeHost(client, { snapshot, hostGen, seat }) {
    const { listen, storage, clock, rand, connect, botDelayMs } = this.net;
    if (!listen) return;
    Promise.resolve(takeOver({ snapshot, hostGen, mySeat: seat, listen, storage, clock, rand, botDelayMs, connect, client }))
      .then(host => {
        if (!host || this.left) { if (host && this.left) host.close(); return; } // null: klien bergabung lagi sebagai pemain
        this.attachHost(host);
        // Tampilkan keadaan terakhir segera (tersaring untuk kursi saya), tanpa event.
        this.emitCurrent();
      }, err => this._emit('error', err));
  }

  _superseded(e) {
    if (this.left) return;
    const c = new ClientSession({ connect: this.net.connect, storage: this.net.storage, clock: this.net.clock,
      signalingOk: this.net.signalingOk });
    this.attachClient(c);
    if (!this.net.connect) return;
    c.join({ code: e.code, name: e.name, avatar: e.avatar, token: e.token, hostGen: e.hostGen });
  }

  _detach() {
    for (const f of this.unsub) f();
    this.unsub = [];
  }

  _emit(event, data) {
    for (const cb of [...(this.listeners[event] ?? [])]) cb(data);
  }
}

// Mode lawan bot: HostSession di atas transport memori tanpa klien jarak jauh; kursi 0 = pemain lokal.
// Storage memori (bawaan) supaya simpanan host online (tr.host.v1) tidak tersentuh. Mengembalikan GameSession
// yang sudah berjalan; pasang pendengar lewat `onReady(session)` (dipanggil sebelum start, supaya STATE pertama
// tidak terlewat).
export function startBotGame({ name = 'Kamu', avatar = '🙂', bots = 3, preset = 'normal', settings = {}, clock, rand,
  storage = memoryStorage(), botDelayMs, gate, onReady }) {
  const sess = new GameSession({ clock, rand, storage, botDelayMs, gate });
  const transport = createMemoryNet().listen('bot');
  const host = new HostSession({ transport, storage, clock, rand, botDelayMs, gate, hostPlayer: { name, avatar } });
  const n = Math.max(1, Math.min(9, bots | 0));
  host.setSettings({ ...(PRESETS[preset] ?? {}), ...settings, seats: n + 1 });
  for (let i = 0; i < n; i++) host.addBot();
  sess.attachHost(host);
  onReady?.(sess);
  host.start();
  return sess;
}
