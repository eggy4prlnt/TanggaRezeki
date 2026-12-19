// framegate.js — kapan papan 3D perlu dirender ulang. Grafis Tinggi/Sedang: tiap frame (seperti biasa).
// Grafis Rendah: render hanya kalau ada yang berubah (invalidate), paling cepat capFps, dan saat diam cukup satu
// frame tiap idleMs sebagai jaring pengaman. Murni (tanpa DOM/Three) supaya bisa diuji dengan node --test.
export function makeFrameGate(){
  let minMs = 0, idleMs = 0, dirty = true, holdUntil = -Infinity, last = -Infinity;
  return {
    // capFps 0 = tanpa batas; idleMs 0 = selalu render (mode biasa)
    config({ capFps = 0, idle = 0 } = {}){ minMs = capFps > 0 ? 1000 / capFps : 0; idleMs = idle; dirty = true; },
    // ada perubahan: render frame berikutnya; holdMs > 0 = terus render sampai now + holdMs
    invalidate(now = 0, holdMs = 0){ dirty = true; if (holdMs > 0) holdUntil = Math.max(holdUntil, now + holdMs); },
    get onDemand(){ return idleMs > 0; },
    // dipanggil tiap putaran rAF; true = render sekarang
    tick(now){
      if (minMs && now - last < minMs - 1) return false;          // -1 ms: toleransi jitter rAF
      if (idleMs && !dirty && now > holdUntil && now - last < idleMs) return false;
      dirty = false; last = now;
      return true;
    },
  };
}
