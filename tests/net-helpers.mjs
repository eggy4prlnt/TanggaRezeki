// net-helpers.mjs — jam palsu dan storage memori untuk tes jaringan (host/klien).

// Jam palsu: setTimeout masuk antrean; advance(ms) menjalankan yang jatuh tempo berurutan (termasuk yang baru dijadwalkan).
export function fakeClock(start = 1_000_000) {
  let t = start, nextId = 0;
  const q = new Map();
  return {
    now: () => t,
    setTimeout(fn, ms) { const id = ++nextId; q.set(id, { at: t + Math.max(0, ms || 0), fn, id }); return id; },
    clearTimeout(id) { q.delete(id); },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        let next = null;
        for (const e of q.values()) if (e.at <= end && (!next || e.at < next.at || (e.at === next.at && e.id < next.id))) next = e;
        if (!next) break;
        q.delete(next.id);
        t = next.at;
        next.fn();
      }
      t = end;
    },
  };
}

export function memStorage() {
  const m = new Map();
  return {
    get: k => (m.has(k) ? structuredClone(m.get(k)) : null),
    set: (k, v) => { m.set(k, structuredClone(v)); },
    remove: k => { m.delete(k); },
  };
}
