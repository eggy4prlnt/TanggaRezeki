// config.js — konstanta build: versi game (dicek saat bergabung), awalan ID peer, dan server ICE.
export const VERSION = '1.0.0';

// ID peer host = PEER_PREFIX + kode room + '-' + hostGen.
export const PEER_PREFIX = 'tangga-rezeki-v1-';

// Hanya STUN gratis. Untuk menambah TURN (dipakai sebagai cadangan bila koneksi langsung gagal), tambahkan
// entri seperti { urls: 'turn:turn.contoh.id:3478', username: '...', credential: '...' } — jangan pernah
// menaruh kredensial TURN statis di repo; isi dari server kredensial berumur pendek saat deploy.
export const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
