// protocol.js — nama pesan jaringan dan kode room. Semua pesan berupa objek JSON { type, ...data }.
//
// Klien → host: HELLO{version,name,avatar,color?,token?,password?,hostGen?}, INTENT{action}, READY{ready}, CHAT{text},
//               REACT{emoji}, PONG.
// Host → klien: WELCOME{seat,token,code,hostGen} (dikirim ulang bila nomor kursi bergeser di lobby),
//               REJECT{reason}, LOBBY{seats,settings,hasPassword,notes}, STATE{seq,state,events,hostGen,hostSeat,succession,timerMs,online},
//               BACKUP{snapshot} (hanya ke 2 cadangan), CHAT{seat,text}, REACT{seat,emoji}, PING, END{reason},
//               MOVED{hostGen} (host mundur karena ada host dengan hostGen lebih tinggi; klien pindah ke sana).
// HELLO.hostGen = hostGen tertinggi yang diketahui pengirim; host dengan hostGen lebih rendah langsung mundur (Task 10b).
import { PEER_PREFIX } from '../config.js';

export const MSG = Object.freeze({
  HELLO: 'HELLO', INTENT: 'INTENT', READY: 'READY', CHAT: 'CHAT', REACT: 'REACT', PONG: 'PONG',
  WELCOME: 'WELCOME', REJECT: 'REJECT', LOBBY: 'LOBBY', STATE: 'STATE', BACKUP: 'BACKUP', PING: 'PING', END: 'END',
  MOVED: 'MOVED',
});

export const REJECT = Object.freeze({
  FULL: 'penuh', NAME_TAKEN: 'nama_dipakai', BAD_PASSWORD: 'password_salah', VERSION: 'versi_beda', STARTED: 'sudah_mulai',
});

// Aksi yang boleh dikirim pemain lewat INTENT (TIMEOUT dan TIME_UP hanya dibuat host).
export const PLAYER_ACTIONS = Object.freeze(['ROLL', 'PLAY_CARD', 'DEFEND', 'DECIDE']);

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // tanpa I, O, 0, 1

// Simpanan token kursi per room di browser ini (klien biasa, dan host untuk kursinya sendiri — spec §6.6).
export const clientKey = code => 'tr.client.v1.' + code;

export function newRoomCode(rand) {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}

// Token sesi pemain (disimpan klien untuk kembali ke kursinya).
export function newToken(rand) {
  let s = '';
  for (let i = 0; i < 24; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}

// ID peer host di PeerJS: PEER_PREFIX + kode + '-' + hostGen (hostGen naik 1 tiap pindah host).
export function hostPeerId(code, hostGen = 0) {
  return PEER_PREFIX + code + '-' + hostGen;
}
