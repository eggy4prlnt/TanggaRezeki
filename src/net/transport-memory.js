// transport-memory.js — transport dalam memori untuk tes (dan uji lokal tanpa jaringan).
// Pesan dikirim sinkron sebagai salinan (structuredClone), sama seperti melewati kabel.
// Transport = { onConnection(cb) }; Conn = { send(msg), onMessage(cb), onClose(cb), close() }.

function makeEnd() {
  return { inbox: [], msgCb: null, closeCbs: [], peer: null };
}

function wrap(me, shared) {
  return {
    send(msg) {
      if (shared.closed || shared.blackhole) return;
      const other = me.peer, copy = structuredClone(msg);
      if (other.msgCb) other.msgCb(copy); else other.inbox.push(copy);
    },
    onMessage(cb) {
      me.msgCb = cb;
      while (me.inbox.length && !shared.closed) cb(me.inbox.shift());
    },
    onClose(cb) { me.closeCbs.push(cb); },
    close() {
      if (shared.closed) return;
      shared.closed = true;
      shared.onClosed();
      for (const end of [me, me.peer]) for (const cb of end.closeCbs) cb();
    },
    get open() { return !shared.closed; },
  };
}

const DEFAULT_ID = Symbol('default');

// Satu "server signaling" memori dengan banyak ID peer (seperti PeerJS: satu ID = satu host, mis. satu per hostGen).
// - `hostTransport` + `connect()` tanpa ID: ID bawaan; `onConnection` pendaftar terakhir yang menang (host yang
//   dipulihkan memakai transport yang sama — perilaku Task 9/10).
// - `listen(id)` → { id, onConnection(cb), onClosing(cb), destroy() }; ID yang masih dipakai → Error 'unavailable-id'.
//   `destroy()` = tab ditutup: panggil onClosing (seperti pagehide), lepas ID, lalu putus koneksinya.
// - `connect(id)` → Conn sisi klien; ID tanpa pendengar → Error 'peer-unavailable'.
// - `dropAll()` memutus semua koneksi (host crash). `ids()` = ID yang sedang didengarkan.
// - `setReachable(id, false)`: pemilik ID kehilangan jaringan tapi ID-nya tetap terdaftar (server PeerJS belum tahu):
//   koneksi lama diam (pesan hilang tanpa close), koneksi baru gagal dengan type 'timeout'. `true` = bisa dihubungi
//   lagi (koneksi lama tetap mati, seperti ICE yang sudah gagal).
export function createMemoryNet() {
  const listeners = new Map();   // id → { cb, live: Set<shared> }
  const live = new Set();
  const hostTransport = {
    onConnection(cb) {
      const L = listeners.get(DEFAULT_ID);
      if (L) L.cb = cb; else listeners.set(DEFAULT_ID, { cb, live: new Set() });
    },
  };

  function listen(id) {
    if (listeners.has(id)) throw Object.assign(new Error(`unavailable-id: ${id}`), { type: 'unavailable-id' });
    const L = { cb: null, live: new Set(), closing: [] };
    listeners.set(id, L);
    return {
      id,
      onConnection(cb) { L.cb = cb; },
      onClosing(cb) { L.closing.push(cb); },
      destroy() {
        if (listeners.get(id) !== L) return;
        for (const cb of L.closing) cb();
        listeners.delete(id);
        for (const s of [...L.live]) s.conn.close();
      },
    };
  }

  function connect(id = DEFAULT_ID) {
    const L = listeners.get(id);
    if (L?.unreachable) throw Object.assign(new Error(`timeout: ${String(id)}`), { type: 'timeout' });
    if (!L?.cb) {
      if (id === DEFAULT_ID) throw new Error('Tidak ada host yang mendengarkan');
      throw Object.assign(new Error(`peer-unavailable: ${String(id)}`), { type: 'peer-unavailable' });
    }
    const a = makeEnd(), b = makeEnd();
    a.peer = b; b.peer = a;
    const shared = { closed: false, onClosed: () => { live.delete(shared); L.live.delete(shared); } };
    const clientConn = wrap(a, shared), hostConn = wrap(b, shared);
    shared.conn = clientConn;
    live.add(shared);
    L.live.add(shared);
    L.cb(hostConn);
    return clientConn;
  }

  function dropAll() { for (const s of [...live]) s.conn.close(); }
  function setReachable(id, ok) {
    const L = listeners.get(id);
    if (!L) return;
    L.unreachable = !ok;
    if (!ok) for (const s of L.live) s.blackhole = true;
  }
  const ids = () => [...listeners.keys()].filter(k => k !== DEFAULT_ID);
  return { hostTransport, listen, connect, dropAll, ids, setReachable };
}
