// transport-memory.js — transport dalam memori untuk tes (dan uji lokal tanpa jaringan).
// Pesan dikirim sinkron sebagai salinan (structuredClone), sama seperti melewati kabel.
// Transport = { onConnection(cb) }; Conn = { send(msg), onMessage(cb), onClose(cb), close() }.

function makeEnd() {
  return { inbox: [], msgCb: null, closeCbs: [], peer: null };
}

function wrap(me, shared) {
  return {
    send(msg) {
      if (shared.closed) return;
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

// `hostTransport.onConnection(cb)`: pendaftar terakhir yang menerima koneksi baru (host yang dipulihkan
// memakai transport yang sama). `connect()` → Conn sisi klien. `dropAll()` memutus semua koneksi (host crash).
export function createMemoryNet() {
  let onConn = null;
  const live = new Set();
  const hostTransport = { onConnection(cb) { onConn = cb; } };
  function connect() {
    if (!onConn) throw new Error('Tidak ada host yang mendengarkan');
    const a = makeEnd(), b = makeEnd();
    a.peer = b; b.peer = a;
    const shared = { closed: false, onClosed: () => live.delete(shared) };
    const clientConn = wrap(a, shared), hostConn = wrap(b, shared);
    shared.conn = clientConn;
    live.add(shared);
    onConn(hostConn);
    return clientConn;
  }
  function dropAll() { for (const s of [...live]) s.conn.close(); }
  return { hostTransport, connect, dropAll };
}
