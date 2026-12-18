// transport-peer.js — transport WebRTC lewat PeerJS (khusus browser; jangan di-import dari tes Node).
// PeerJS 1.5.x dimuat dari CDN sebagai global `window.Peer` (skrip <script src=".../peerjs.min.js">).
//
// Bentuknya sama dengan transport-memory:
//   Transport = { onConnection(cb) } (+ id, destroy())
//   Conn      = { send(msg), onMessage(cb), onClose(cb), close(), open }
//
// - Host: ID peer = hostPeerId(code, hostGen). Setelah host refresh, server PeerJS butuh waktu melepas ID lama
//   ('unavailable-id'): coba lagi tiap 2 detik sampai 60 detik.
// - Klien: satu Peer acak dipakai ulang antar percobaan; koneksi `reliable: true`. Bila gagal (bukan karena host
//   tidak ada) dan ICE_SERVERS memuat TURN, coba sekali lagi dengan `iceTransportPolicy: 'relay'`.
import { ICE_SERVERS } from '../config.js';
import { hostPeerId } from './protocol.js';

export const PEER = {
  idRetryMs: 2000,     // jeda coba ulang 'unavailable-id'
  idGiveUpMs: 60000,   // batas coba ulang ID host
  openMs: 15000,       // batas menunggu Peer tersambung ke server signaling
  connectMs: 10000,    // batas menunggu DataConnection terbuka
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

function PeerCtor() {
  const P = globalThis.Peer;
  if (typeof P !== 'function') throw new Error('PeerJS belum dimuat (window.Peer tidak ada)');
  return P;
}

export const hasTurn = () => ICE_SERVERS.some(s => [].concat(s.urls).some(u => /^turns?:/i.test(u)));

function peerOptions(relay) {
  const config = { iceServers: ICE_SERVERS };
  if (relay) config.iceTransportPolicy = 'relay';
  return { config, debug: 1 };
}

// Buat Peer dan tunggu 'open'. Error sebelum open → reject (peer dihancurkan). `id` null = ID acak.
function openPeer(id, relay = false) {
  const P = PeerCtor();
  return new Promise((resolve, reject) => {
    const peer = id ? new P(id, peerOptions(relay)) : new P(peerOptions(relay));
    const timer = setTimeout(() => fail(Object.assign(new Error('Server PeerJS tidak menjawab'), { type: 'timeout' })), PEER.openMs);
    function fail(err) { clearTimeout(timer); peer.off('open', ok); peer.destroy(); reject(err); }
    function ok() { clearTimeout(timer); peer.off('error', fail); resolve(peer); }
    peer.once('open', ok);
    peer.once('error', fail);
  });
}

// Jaga sambungan ke server signaling (bukan koneksi data): bila terputus, sambung lagi supaya peer baru tetap bisa
// menemukan kita. Koneksi data yang sudah ada tidak terpengaruh.
// `beforeDestroy` (opsional) dipanggil di pagehide sebelum Peer dihancurkan.
function keepSignaling(peer, beforeDestroy) {
  peer.on('disconnected', () => {
    setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1000);
  });
  peer.on('error', err => console.warn('[peer]', err.type, err.message));
  const bye = () => { beforeDestroy?.(); peer.destroy(); }; // lepas ID secepatnya saat tab ditutup/refresh
  globalThis.addEventListener?.('pagehide', bye);
  return () => globalThis.removeEventListener?.('pagehide', bye);
}

// Bungkus DataConnection PeerJS jadi Conn. Pesan disangga sampai onMessage dipasang; send sebelum 'open' diantre.
function wrapConn(dc) {
  let msgCb = null, closed = false;
  const inbox = [], outbox = [], closeCbs = [];
  dc.on('data', d => { if (closed) return; if (msgCb) msgCb(d); else inbox.push(d); });
  dc.on('open', () => { while (outbox.length && !closed) dc.send(outbox.shift()); });
  const fireClose = () => {
    if (closed) return;
    closed = true;
    for (const cb of closeCbs) cb();
  };
  dc.on('close', fireClose);
  dc.on('error', err => { console.warn('[peer conn]', err?.type, err?.message); fireClose(); try { dc.close(); } catch {} });
  // ICE 'failed'/'closed' kadang tidak memicu 'close' di DataConnection: pantau langsung.
  const pc = dc.peerConnection;
  pc?.addEventListener?.('iceconnectionstatechange', () => {
    if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') fireClose();
  });
  return {
    send(msg) {
      if (closed) return;
      if (dc.open) dc.send(msg); else outbox.push(msg);
    },
    onMessage(cb) {
      msgCb = cb;
      while (inbox.length && !closed) cb(inbox.shift());
    },
    onClose(cb) { closeCbs.push(cb); },
    close() {
      if (closed) return;
      fireClose();
      try { dc.close(); } catch {}
    },
    get open() { return !closed; },
  };
}

// Host: daftarkan ID peer host lalu terima koneksi klien (diteruskan setelah DataConnection terbuka).
// `onRetry(elapsedMs)` (opsional) dipanggil tiap kali ID masih dipakai dan akan dicoba lagi.
// `retryUnavailable: false` → 'unavailable-id' langsung gagal (pindah host: ID hostGen baru yang sudah dipakai berarti
// cadangan lain sudah menjadi host; lebih baik bergabung ke sana).
// Transport.onClosing(cb): dipanggil saat tab ditutup (pagehide) SEBELUM koneksi diputus, supaya host berhenti dulu
// dan tidak mengirim STATE/BACKUP yang menganggap kliennya satu per satu putus.
export async function peerHostTransport(code, hostGen = 0, { onRetry, retryUnavailable = true } = {}) {
  const id = hostPeerId(code, hostGen), start = Date.now();
  let peer;
  for (;;) {
    try { peer = await openPeer(id); break; } catch (err) {
      if (err?.type !== 'unavailable-id' || !retryUnavailable || Date.now() - start + PEER.idRetryMs > PEER.idGiveUpMs) throw err;
      onRetry?.(Date.now() - start);
      await sleep(PEER.idRetryMs);
    }
  }
  const closing = [];
  const unhook = keepSignaling(peer, () => { for (const cb of closing) cb(); });
  let onConn = null;
  const waiting = [];
  peer.on('connection', dc => {
    const conn = wrapConn(dc);
    const hand = () => (onConn ? onConn(conn) : waiting.push(conn));
    if (dc.open) hand(); else dc.once('open', hand);
  });
  return {
    id,
    onConnection(cb) {
      onConn = cb;
      while (waiting.length) cb(waiting.shift());
    },
    onClosing(cb) { closing.push(cb); },
    destroy() { unhook(); peer.destroy(); },
  };
}

// Peer klien dipakai ulang antar percobaan (satu untuk jalur biasa, satu untuk relay).
// Isi: Promise<{ peer, unhook }> (unhook melepas pendengar pagehide dari keepSignaling).
const clientPeers = { direct: null, relay: null };
let liveDirect = null; // Peer klien terakhir yang terbuka (sinkron, untuk peerSignalingOk)

// R13: apakah jaringan kita sendiri hidup — browser online dan Peer klien tersambung ke server signaling.
// ClientSession memakainya (signalingOk) untuk membedakan "host kehilangan jaringan" dari "kita yang terputus".
export function peerSignalingOk() {
  if (globalThis.navigator?.onLine === false) return false;
  return !!liveDirect && !liveDirect.destroyed && !liveDirect.disconnected;
}

function dropPeer(entry) {
  if (!entry) return;
  entry.unhook();
  if (!entry.peer.destroyed) entry.peer.destroy();
}

async function clientPeer(relay) {
  const k = relay ? 'relay' : 'direct';
  const cur = await clientPeers[k]?.catch(() => null);
  if (cur && !cur.peer.destroyed && !cur.peer.disconnected) return cur.peer;
  dropPeer(cur); // hancur atau terputus dari signaling: buat baru saja, lebih cepat daripada menunggu reconnect
  const next = openPeer(null, relay).then(peer => {
    if (!relay) liveDirect = peer;
    return { peer, unhook: keepSignaling(peer) };
  });
  clientPeers[k] = next;
  return (await next).peer;
}

// Klien selesai (ended/leave): hancurkan Peer klien dan lepas pendengarnya. Percobaan berikutnya membuat yang baru.
export async function peerDisconnect() {
  for (const k of Object.keys(clientPeers)) {
    const p = clientPeers[k];
    clientPeers[k] = null;
    dropPeer(await p?.catch(() => null));
  }
}

// `onAnswer()` (opsional): dipanggil sekali saat host menjawab lewat server signaling (deskripsi SDP jarak jauh
// terpasang) — ID tujuan ada; tinggal ICE/DataConnection yang dibuka.
function connectOnce(code, hostGen, relay, onAnswer) {
  return clientPeer(relay).then(peer => new Promise((resolve, reject) => {
    const target = hostPeerId(code, hostGen);
    const dc = peer.connect(target, { reliable: true, serialization: 'json' });
    const conn = wrapConn(dc);
    let settled = false;
    const pc = dc.peerConnection;
    const answered = () => {
      if (settled || !pc?.remoteDescription) return;
      pc.removeEventListener?.('signalingstatechange', answered);
      try { onAnswer?.(); } catch {}
    };
    if (onAnswer) pc?.addEventListener?.('signalingstatechange', answered);
    const done = () => { settled = true; clearTimeout(timer); peer.off('error', onPeerErr); };
    // Sekali selesai (terbuka atau gagal), pendengar di bawah tidak berbuat apa-apa lagi.
    const fail = err => { if (settled) return; done(); conn.close(); reject(err); };
    // 'peer-unavailable' datang lewat Peer, bukan DataConnection: cocokkan dengan ID tujuan.
    const onPeerErr = err => {
      if (err?.type === 'peer-unavailable' && String(err.message).includes(target)) fail(err);
    };
    const timer = setTimeout(() => fail(Object.assign(new Error('Koneksi ke host habis waktu'), { type: 'timeout' })), PEER.connectMs);
    peer.on('error', onPeerErr);
    conn.onClose(() => fail(Object.assign(new Error('Koneksi ditutup sebelum terbuka'), { type: 'closed' })));
    dc.once('open', () => { if (settled) return; done(); resolve(conn); });
  }));
}

// Klien: sambung ke host `code`/`hostGen`. Gagal bukan karena host tidak ada + ada TURN → sekali lagi lewat relay.
// `onAnswer` (opsional): lihat connectOnce — ClientSession memakainya supaya hanya tahap pencarian yang dibatasi.
export async function peerConnect(code, hostGen = 0, { onAnswer } = {}) {
  try {
    return await connectOnce(code, hostGen, false, onAnswer);
  } catch (err) {
    if (err?.type === 'peer-unavailable' || !hasTurn()) throw err;
    return connectOnce(code, hostGen, true, onAnswer);
  }
}
