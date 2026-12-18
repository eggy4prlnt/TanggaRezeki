// migration.js — pindah host otomatis (spec §6.6, Task 10b).
//
// Mesin keadaan (semua waktu dihitung dari pesan terakhir host yang diterima klien, `lastMsgAt`, seperti R10):
//   klien 'connected' ──host putus/diam──▶ 'host_reconnecting' (coba hostGen g tiap 3 s)
//     +20 s: semua klien juga mencari host baru (g+1, g+2, lalu g)
//     +20 s: cadangan pertama (succession[0]) belum menemukan host → 'host_migrating' + become_host → takeOver():
//            host baru hostGen g+1 dari BACKUP terakhirnya; klien lain menemukannya di percobaan berikutnya
//     +30 s: cadangan kedua, bila cadangan pertama juga tidak ada
//     +60 s: tidak ada host sama sekali → 'ended' (host_hilang)
//   Host lama yang dimuat ulang → resumeHost(): coba dulu bergabung sebagai pemain ke hostGen g+1 (token kursinya
//   sendiri); hanya bila gagal dalam waktu singkat ia memakai lagi ID hostGen g. Sesudahnya ia tetap mencari host
//   yang lebih tinggi di belakang; bila ketemu, ia mundur (stepDown) dan menjadi pemain — tidak pernah dua host.
//   Game yang sudah selesai (state.over) tidak pernah dipindahkan.
import { VERSION } from '../config.js';
import { MSG } from './protocol.js';
import { HostSession, STORAGE_KEY } from './host.js';
import { ClientSession } from './client.js';

export const MIGRATION = {
  takeoverMs: 20000,     // cadangan pertama mengambil alih setelah host diam selama ini
  stepMs: 10000,         // tiap cadangan berikutnya menunggu tambahan ini
  probeMs: 8000,         // host lama yang kembali: paling lama selama ini mencoba hostGen+1 sebelum memakai ID lamanya
  probeWindowMs: 45000,  // ... dan tetap mencari host lebih tinggi di belakang sampai savedAt + ini
  announceMs: 5000,      // koneksi pengumuman host baru ke ID host lama ditutup setelah ini
};

export const takeoverDelayMs = rank => MIGRATION.takeoverMs + MIGRATION.stepMs * rank;
export const nextHostGen = g => g + 1;

const isPromise = x => x && typeof x.then === 'function';
// Jalankan `ok` dengan nilai x (langsung bila sinkron, supaya tes transport memori tidak perlu await).
function when(fn, ok, bad) {
  let x;
  try { x = fn(); } catch (e) { return bad(e); }
  return isPromise(x) ? x.then(ok, bad) : ok(x);
}

// Cadangan menjadi host (dipanggil UI dari ClientSession 'become_host'). `listen(hostGen)` → transport host
// (atau Promise; PeerJS: peerHostTransport(code, hostGen)). Bila `connect` diberikan, host baru juga memberi tahu
// host lama (bila ternyata masih hidup, misalnya cadangan ini sempat terputus sendiri) supaya host lama mundur.
// Hasil: HostSession (atau Promise<HostSession>). Gagal (ID hostGen itu sudah dipakai = cadangan lain lebih dulu
// menjadi host, atau snapshot rusak): bila `client` (ClientSession yang memicu become_host) diberikan, ia bergabung
// lagi sebagai pemain mulai dari hostGen itu dan hasilnya null; tanpa `client` → melempar/menolak.
export function takeOver({ snapshot, hostGen, mySeat, listen, storage, clock, rand, botDelayMs, connect, client }) {
  const fallback = err => {
    if (!client) throw err;
    client.join({ code: snapshot.code, name: client.profile?.name, avatar: client.profile?.avatar, hostGen });
    return null;
  };
  const start = transport => {
    let host;
    try {
      host = HostSession.fromBackup({ snapshot, transport, storage, clock, rand, mySeat, hostGen, botDelayMs });
    } catch (e) { transport?.destroy?.(); return fallback(e); }
    if (connect) announce({ connect, clock, code: snapshot.code, oldGen: snapshot.hostGen ?? 0, hostGen });
    return host;
  };
  return when(() => listen(hostGen), start, fallback);
}

// HELLO dengan hostGen baru ke ID host lama; host lama yang masih hidup langsung stepDown. Gagal = diabaikan
// (biasanya memang tidak ada siapa-siapa di sana).
function announce({ connect, clock, code, oldGen, hostGen }) {
  for (let g = oldGen; g < hostGen; g++) {
    when(() => connect({ code, hostGen: g }), conn => {
      if (!conn) return;
      conn.send({ type: MSG.HELLO, version: VERSION, hostGen, name: '', announce: true });
      clock.setTimeout(() => conn.close(), MIGRATION.announceMs);
    }, () => {});
  }
}

// Host yang tab-nya dimuat ulang. Mengembalikan null bila tidak ada simpanan yang layak (game selesai, kedaluwarsa),
// atau pengendali { role: 'probing'|'host'|'client'|'none', host, client, stop() }.
// - onHost(host): host dipulihkan dengan ID lamanya (tidak ada host lebih tinggi).
// - onClient(client): game sudah pindah; client = ClientSession di kursi host lama (status 'connected', atau
//   sedang menyambung bila host ini baru saja mundur).
// - onNone(err?): tidak bisa menjadi host maupun pemain.
export function resumeHost({ storage, clock, rand, listen, connect, botDelayMs, createClient, onHost, onClient, onNone }) {
  const snap = HostSession.savedSnapshot({ storage, clock });
  if (!snap) return null;
  const g = snap.hostGen ?? 0, seatNo = snap.hostSeat ?? 0, me = snap.seats[seatNo];
  const client = createClient ? createClient() : new ClientSession({ connect, storage, clock });
  let timer = null;
  const ctl = { role: 'probing', host: null, client, stop };

  const clearTimer = () => { if (timer != null) clock.clearTimeout(timer); timer = null; };
  const probe = (hostGen, windowMs) => client.join({ code: snap.code, name: me.name, avatar: me.avatar,
    token: snap.tokens?.[seatNo] ?? null, seat: seatNo, hostGen, windowMs });

  function none(err) {
    ctl.role = 'none';
    clearTimer();
    client.leave();
    onNone?.(err);
  }

  function startHost() {
    if (ctl.role !== 'probing') return;
    ctl.role = 'host';
    clearTimer();
    when(() => listen(g), transport => {
      if (ctl.role !== 'host') { transport?.destroy?.(); return; } // probe berhasil selagi ID didaftarkan
      const host = HostSession.restore({ transport, storage, clock, rand, botDelayMs });
      if (!host) { transport?.destroy?.(); return none(); }
      ctl.host = host;
      host.on('superseded', e => {
        // Klien memberi tahu ada host lebih tinggi: ikut ke sana sebagai pemain.
        if (client.status !== 'connecting' && client.status !== 'connected') probe(e.hostGen, undefined);
        toClient();
      });
      onHost?.(host);
    }, err => { if (ctl.role === 'host') none(err); });
  }

  function toClient() {
    if (ctl.role === 'client') return;
    ctl.role = 'client';
    clearTimer();
    if (ctl.host && !ctl.host.disposed) ctl.host.stepDown(client.hostGen); // memicu 'superseded' → sudah 'client'
    storage.remove(STORAGE_KEY);
    onClient?.(client);
  }

  function stop() {
    clearTimer();
    if (ctl.role !== 'client') client.leave();
  }

  client.on('status', s => {
    if (s === 'connected') toClient();
    else if (s === 'ended' && ctl.role === 'probing') startHost();
  });
  client.on('retrying', () => { if (ctl.role === 'probing') startHost(); }); // satu putaran gagal: tidak ada host baru

  if (!snap.state) { startHost(); return ctl; } // lobby: tidak ada pindah host
  timer = clock.setTimeout(() => { timer = null; startHost(); }, MIGRATION.probeMs);
  probe(nextHostGen(g), Math.max(MIGRATION.probeMs, snap.savedAt + MIGRATION.probeWindowMs - clock.now()));
  return ctl;
}
