// session.js — satu antarmuka sesi untuk layar permainan, online (server) maupun mode lawan bot. Tanpa DOM, supaya bisa
// diuji di Node lewat transport memori. Pemain selalu ClientSession; host otoritatif ada di server (online, Ruling R42)
// atau di halaman ini di atas transport memori (mode lawan bot, startBotGame).
//
// Event (on): 'state' {state, events, timerMs, online, seq, hostSeat} — state sudah tersaring untuk kursi saya;
//             'lobby', 'chat' {seat,text}, 'react' {seat,emoji}, 'live' {seat,kind,stake?,bet?,picks?} (R48/R49), 'end' {reason, result?}, 'status' (status klien),
//             'reject', 'notice' {text}.
// `whenIdle(fn)` (opsional, dari UI): fn dipanggil saat animasi selesai → SEEN{seq} ke host, supaya jeda bot dan
// batas waktu giliran mulai dihitung setelah pemain melihat keadaan terbaru.
import { HostSession } from '../net/host.js';
import { ClientSession } from '../net/client.js';
import { createMemoryNet } from '../net/transport-memory.js';
import { PRESETS } from '../core/settings.js';
import { memoryStorage } from './runtime.js';

export class GameSession {
  // net: { clock, storage, connect, whenIdle? }
  constructor(net) {
    this.net = net;
    this.listeners = {};
    this.client = null;
    this.localHost = null;    // mode bot: host di halaman ini
    this.ended = false;
    this.left = false;
    this.unsub = [];
  }

  get mySeat() { return this.client?.seat ?? null; }
  get spectator() { return !!this.client?.spectator; }
  get code() { return this.client?.code ?? null; }
  get isOwner() { return !!this.client?.isOwner; }
  get status() { return this.client?.status ?? null; }

  on(event, cb) {
    (this.listeners[event] ||= []).push(cb);
    return () => { this.listeners[event] = this.listeners[event].filter(f => f !== cb); };
  }

  // Gabung ke room `code` (tombol Gabung / link undangan / refresh dengan token tersimpan).
  join({ code, name, avatar, color, password }) {
    this._newClient().join({ code, name, avatar, color, password });
    return this.client;
  }

  // Buat room baru di server; kursi ini pemiliknya.
  create({ name, avatar, color }) {
    this._newClient().create({ name, avatar, color });
    return this.client;
  }

  // ---------- aksi pemain ----------

  ready(v) { return this.client ? this.client.ready(v) : false; }
  intent(action) { return this.client ? this.client.intent(action) : false; }
  chat(text) { this.client?.chat(text); }
  react(emoji) { this.client?.react(emoji); }
  live(data) { this.client?.live(data); }
  // Perintah pemilik room: settings{patch}, add_bot, remove{seat}, kick{seat}, start, again.
  owner(op, data) { return this.client ? this.client.owner(op, data) : false; }
  // "Main Lagi" oleh pemilik: kembali ke lobby room yang sama.
  backToLobby() { return this.isOwner && this.owner('again'); }

  // Keluar dari layar permainan / hasil akhir.
  leave() {
    if (this.left) return;
    this.left = true;
    const c = this.client;
    this._detach();
    c?.leave();
    this.localHost?.dispose();
  }

  // ---------- internal ----------

  _newClient() {
    this._detach();
    const c = new ClientSession({ connect: this.net.connect, storage: this.net.storage, clock: this.net.clock });
    this.client = c;
    this.unsub = [
      c.on('state', m => {
        this._emit('state', m);
        if (this.net.whenIdle && this.client === c) this.net.whenIdle(() => c.seen(m.seq));
      }),
      c.on('chat', m => this._emit('chat', m)),
      c.on('react', m => this._emit('react', m)),
      c.on('live', m => this._emit('live', m)),
      c.on('lobby', m => this._emit('lobby', m)),
      c.on('reject', m => this._emit('reject', m)),
      c.on('notice', m => this._emit('notice', m)),
      c.on('end', m => { this.ended = true; this._emit('end', m); }),
      c.on('status', s => this._emit('status', s)),
    ];
    return c;
  }

  _detach() {
    for (const f of this.unsub) f();
    this.unsub = [];
  }

  _emit(event, data) {
    for (const cb of [...(this.listeners[event] ?? [])]) cb(data);
  }
}

// Mode lawan bot: HostSession di atas transport memori di halaman ini, pemain lokal = klien pertama (kursi 0, pemilik).
// Mengembalikan GameSession yang sudah berjalan; pasang pendengar lewat `onReady(session)` (dipanggil sebelum start,
// supaya STATE pertama tidak terlewat).
export function startBotGame({ name = 'Kamu', avatar = '🙂', color, bots = 3, preset = 'normal', settings = {}, clock, rand,
  botDelayMs, whenIdle, onReady }) {
  const net = createMemoryNet();
  const transport = net.listen('bot');
  const host = new HostSession({ transport, clock, rand, botDelayMs, code: 'BOT' });
  const sess = new GameSession({ clock, storage: memoryStorage(), connect: () => net.connect('bot'), whenIdle });
  sess.localHost = host;
  sess.join({ code: host.code, name, avatar, color });
  const n = Math.max(1, Math.min(9, bots | 0));
  host.setSettings({ ...(PRESETS[preset] ?? {}), ...settings, seats: n + 1 });
  for (let i = 0; i < n; i++) host.addBot();
  onReady?.(sess);
  host.start();
  return sess;
}
