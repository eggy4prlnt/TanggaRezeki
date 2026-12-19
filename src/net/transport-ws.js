// transport-ws.js — sisi klien transport WebSocket ke server room (Ruling R42). Dipakai browser dan tes Node (WebSocket
// global). Conn = { send(msg), onMessage(cb), onClose(cb), close() } — sama dengan transport-memory; pesan JSON.

// Alamat WebSocket di origin yang sama (wss:// di balik reverse proxy HTTPS), relatif ke folder halaman supaya
// situs bisa dipasang di sub-path (mis. https://contoh.id/tanggarezeki/main.html → wss://contoh.id/tanggarezeki/ws).
export function wsUrl(loc = globalThis.location) {
  const u = new URL('ws', loc.href);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.search = ''; u.hash = '';
  return u.href;
}

// Buka koneksi; resolve saat terbuka, reject bila gagal / lewat timeoutMs.
export function wsConnect(url = wsUrl(), { timeoutMs = 8000, WS = globalThis.WebSocket } = {}) {
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WS(url); } catch (e) { reject(e); return; }
    let open = false, closed = false, msgCb = null;
    const inbox = [], closeCbs = [];
    const t = setTimeout(() => { if (!open) { try { ws.close(); } catch {} reject(new Error('timeout')); } }, timeoutMs);
    const fireClose = () => {
      if (closed) return;
      closed = true;
      for (const cb of closeCbs) cb();
    };
    const conn = {
      send(msg) {
        if (closed || ws.readyState !== 1) return;
        try { ws.send(JSON.stringify(msg)); } catch {}
      },
      onMessage(cb) {
        msgCb = cb;
        while (inbox.length && !closed) cb(inbox.shift());
      },
      onClose(cb) { closeCbs.push(cb); },
      close() {
        try { ws.close(); } catch {}
        fireClose();
      },
      get open() { return !closed; },
    };
    ws.onopen = () => { open = true; clearTimeout(t); resolve(conn); };
    ws.onmessage = e => {
      let m;
      try { m = JSON.parse(typeof e.data === 'string' ? e.data : String(e.data)); } catch { return; }
      if (msgCb) msgCb(m); else inbox.push(m);
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      clearTimeout(t);
      if (!open) { reject(new Error('closed')); return; }
      fireClose();
    };
  });
}
