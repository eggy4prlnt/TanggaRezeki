// protocol.js — nama pesan jaringan dan kode room. Semua pesan berupa objek JSON { type, ...data }.
//
// Klien → server/host: CREATE{version,name,avatar,color?} (hanya ke server: buat room baru lalu duduk sebagai pemilik),
//               HELLO{version,code,name,avatar,color?,token?,password?}, INTENT{action}, READY{ready}, CHAT{text},
//               REACT{emoji}, SEEN{seq} (animasi STATE seq selesai), OWNER{op,...} (pemilik room saja), LEAVE, PONG,
//               LIVE{stake?,bet?,picks?} (pilihan yang sedang disusun pemain yang ditunggu: taruhan Kasino R48 /
//               ketukan minigame Audit R49; diteruskan ke semua sebagai LIVE{seat,kind,...}, tidak mengubah state).
// Host → klien: WELCOME{seat,token,code,spectator?} (dikirim ulang bila nomor kursi bergeser di lobby; penonton:
//               seat null + spectator true, Ruling R47), REJECT{reason},
//               LOBBY{seats,settings,hasPassword,notes,spectators}, STATE{seq,state,events,hostSeat,timerMs,online,spectators},
//               CHAT{seat,text} / {seat:null,name,text} (penonton), REACT{seat,emoji} / {seat:null,name,emoji},
//               NOTICE{text} (perintah pemilik gagal), PING, END{reason}.
// hostSeat / seats[i].host = kursi pemilik room (ditampilkan "👑 Host").
export const MSG = Object.freeze({
  CREATE: 'CREATE', HELLO: 'HELLO', INTENT: 'INTENT', READY: 'READY', CHAT: 'CHAT', REACT: 'REACT', PONG: 'PONG',
  SEEN: 'SEEN', OWNER: 'OWNER', LEAVE: 'LEAVE', LIVE: 'LIVE',
  WELCOME: 'WELCOME', REJECT: 'REJECT', LOBBY: 'LOBBY', STATE: 'STATE', NOTICE: 'NOTICE', PING: 'PING', END: 'END',
});

export const REJECT = Object.freeze({
  FULL: 'penuh', NAME_TAKEN: 'nama_dipakai', BAD_PASSWORD: 'password_salah', VERSION: 'versi_beda', STARTED: 'sudah_mulai',
  NOT_FOUND: 'room_tidak_ada', BUSY: 'server_penuh', BAD: 'pesan_salah',
});

// Aksi yang boleh dikirim pemain lewat INTENT (TIMEOUT dan TIME_UP hanya dibuat host).
// ACK = pemain menutup kartu Jurus/Nasib dari gilirannya sendiri (Ruling R46).
// GAMBLE = tombol JUDI sebelum melempar dadu (R50), BET = taruhan Kasino (R48), ANSWER = jawaban minigame Audit (R49).
export const PLAYER_ACTIONS = Object.freeze(['ROLL', 'PLAY_CARD', 'DEFEND', 'DECIDE', 'ACK', 'GAMBLE', 'BET', 'ANSWER']);

// Perintah OWNER: settings{patch}, add_bot, remove{seat}, kick{seat}, start, again (Main Lagi).
export const OWNER_OPS = Object.freeze(['settings', 'add_bot', 'remove', 'kick', 'start', 'again']);

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // tanpa I, O, 0, 1

// Simpanan token kursi per room di browser ini (spec §6.6).
export const clientKey = code => 'tr.client.v1.' + code;

// 6 karakter dari 32 huruf = 2^30 kemungkinan; server juga membatasi laju pesan, jadi menebak kode tidak praktis.
export function newRoomCode(rand) {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}

// Token sesi pemain (disimpan klien untuk kembali ke kursinya). 24 karakter = 120 bit.
export function newToken(rand) {
  let s = '';
  for (let i = 0; i < 24; i++) s += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return s;
}
