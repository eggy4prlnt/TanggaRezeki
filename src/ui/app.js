// app.js — boot halaman dan alur layar (spek §4): menu → lobby (online) → permainan → layar akhir, plus mode lawan bot.
// Alur data permainan: sesi (session.js) → 'state' {state, events} → player.playEvents (animasi berurutan) → HUD dari
// state tersaring → modal keputusan / tombol → intent kembali ke sesi. Tidak ada logika aturan di sini.
//
// Online (Ruling R42): server Node adalah host; browser selalu klien lewat WebSocket /ws di origin yang sama.
// Buat Room → CREATE (kursi ini pemilik room, "👑 Host"); Gabung → HELLO{code}. Overlay jaringan: "Menyambung ulang…"
// (status reconnecting; klien mencoba lagi sendiri dan kembali ke kursinya lewat token), "Server tidak bisa
// dihubungi" (ended). Saat halaman dimuat: ?room=KODE + token tersimpan → bergabung lagi otomatis.
//
// Dev: ?dev=1&auto=1&preset=normal|seumur → 9 bot, kursi sendiri autopilot (modal tetap tampil lalu diklik
// otomatis), animasi kecepatan maksimum. Mode otomatis menerapkan batch giliran pemain lain seketika (R16).
// &instant=0: semua dianimasikan; &instant=1: tanpa animasi. Opsional: &bots=3, &speed=, &delay=, &stat=1, &prop=1, &basic=1.
// window.__game memuat pengait uji (hanya ?dev=1).
import * as B from './board3d.js';
import * as PREFS from './prefs.js';
import * as GL from './glossary.js';
import * as SFX from './sfx.js';
import * as HUD from './hud.js';
import * as PLAYER from './player.js';
import * as MENU from './menu.js';
import * as LOBBY from './lobby.js';
import * as END from './endscreen.js';
import * as CASINO from './casino.js';
import * as AUDIT from './audit.js';
import { getBoard } from '../core/boards.js';
import { boardOf } from '../core/state.js';
import { chooseAction } from '../core/bot.js';
import { GameSession, startBotGame } from './session.js';
import { clientKey } from '../net/client.js';
import { REJECT } from '../net/protocol.js';
import { wsConnect } from '../net/transport-ws.js';
import { clock, rand, makeStorage } from './runtime.js';
import { fmtClock, viewForTargets, esc } from './describe.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const dev = params.get('dev') === '1';
const auto = dev && params.get('auto') === '1';
const num = (k, d) => (params.has(k) && Number.isFinite(+params.get(k)) ? +params.get(k) : d);
const storage = makeStorage();

export const REJECT_TEXT = {
  [REJECT.FULL]: 'Room sudah penuh',
  [REJECT.NAME_TAKEN]: 'Nama itu sudah dipakai di room ini',
  [REJECT.BAD_PASSWORD]: 'Password salah',
  [REJECT.VERSION]: 'Versi game kamu beda dengan server. Refresh halaman dulu',
  [REJECT.STARTED]: 'Game sudah mulai',
  [REJECT.NOT_FOUND]: 'Room tidak ditemukan. Cek lagi kodenya, atau room-nya sudah ditutup',
  [REJECT.BUSY]: 'Server lagi penuh. Coba lagi sebentar lagi',
};
const END_TEXT = {
  server_hilang: 'Server tidak bisa dihubungi. Game berakhir.',
  tidak_terhubung: 'Server tidak bisa dihubungi. Cek koneksi internet lalu coba lagi.',
  dikeluarkan: 'Kamu dikeluarkan dari room oleh host.',
  kedaluwarsa: 'Room sudah ditutup karena lama tidak dipakai.',
  kosong: 'Room sudah ditutup.',
  room_ditutup: 'Room sudah ditutup.',
  selesai: 'Koneksi ke room sudah putus.',
};

// ---------- keadaan halaman ----------
let sess = null;              // GameSession aktif
let mode = null;              // 'bot' | 'online'
let screen = 'menu';          // 'menu' | 'lobby' | 'game' | 'end'
let me = 0, board = null, view = null, stateAt = 0, boardKey = '';
let lastLobby = null;         // LOBBY terakhir
let lobbyAfterOver = false;   // host sudah membuka lobby lagi setelah game selesai (klien)
let waitLobby = false;        // klien menekan Main Lagi sebelum host membuka lobby
let hostSeatSeen = null;
let myPass = '';              // password yang diketik pemilik room di lobby (server hanya menyimpan sidiknya)
let botParams = null;         // untuk Main Lagi di mode bot
let autoTimer = null;
let overlayKind = null;
const G = { modals: [], started: 0, ended: 0, get session() { return sess; }, get state() { return view; }, get screen() { return screen; } };
if (dev) window.__game = G;

// ---------- boot ----------
B.init($('#scene'), { antialias: PREFS.cfg.quality !== 'low' });   // antialias hanya bisa diatur saat konteks dibuat
if (dev && params.has('fps')) B.setMaxFps(num('fps', 0));   // uji multi-browser: hemat CPU
board = getBoard(100);
B.buildBoard(board);
GL.setBoard(board);
PREFS.apply();
B.setTipProvider(info => (info.tile ? GL.tileTip(info.tile, PLAYER.displayState() ?? undefined)
  : `<div class="tt-row"><div><b>${info.tip}</b></div></div>`));
PREFS.onApply(() => { if (view) HUD.renderHud(PLAYER.displayState() ?? view, me); });
B.resetCam();

$('#btnGuide').onclick = () => GL.open();
$('#btnSettings').onclick = () => PREFS.open();
$('#btnLog').onclick = () => { const l = $('#log'); l.classList.toggle('hidden'); $('#btnLog').classList.toggle('on', !l.classList.contains('hidden')); };
let follow = true, locked = false;
$('#camFollow').classList.add('on');
$('#camFollow').onclick = () => { follow = !follow; B.setFollow(follow); $('#camFollow').classList.toggle('on', follow); };
$('#camLock').onclick = () => { locked = !locked; B.setLocked(locked); $('#camLock').textContent = locked ? '🔒' : '🔓'; $('#camLock').classList.toggle('on', locked); };
$('#camReset').onclick = () => B.resetCam();
$('#btnRoll').onclick = () => HUD.onRoll();
$('#btnJudi').onclick = () => HUD.onJudi();
document.querySelectorAll('#rx button').forEach(b => { b.onclick = () => sess?.react(b.textContent); });
$('#chatForm').onsubmit = e => {
  e.preventDefault();
  const t = $('#chatIn').value.trim();
  if (t && sess) sess.chat(t);
  $('#chatIn').value = '';
};

const roomParam = MENU.cleanCode(params.get('room'));
MENU.initMenu({
  onCreate: createRoom,
  onJoin: (prof, code, password) => joinRoom(prof, code, password),
  onBot: (prof, { bots, preset }) => startBot({ name: prof.name, avatar: prof.avatar, color: prof.color, bots, preset }),
  onGuide: () => GL.open(),
  onSettings: () => PREFS.open(),
}, { roomCode: roomParam });

LOBBY.initLobby({
  onSettings: patch => {
    if (!sess?.isOwner) return;
    if (typeof patch.password === 'string') myPass = patch.password;
    sess.owner('settings', { patch });
  },
  onAddBot: () => { if (sess?.isOwner) sess.owner('add_bot'); },
  onRemove: async (i, seat) => {
    if (!sess?.isOwner) return;
    if (!seat.bot) {
      const ok = await HUD.modal('info', `<h3>Keluarkan ${esc(seat.name)}?</h3><p>Dia akan dikeluarkan dari room ini.</p>`,
        [{ label: 'Keluarkan', value: true, cls: 'yellow' }, { label: 'Batal', value: false }], { esc: false, primary: 1 });
      if (!ok) return;
    }
    sess?.owner('remove', { seat: i });
  },
  onStart: () => { if (sess?.isOwner) sess.owner('start'); },
  onReady: v => sess?.ready(v),
  onLeave: () => leaveToMenu(),
  onChat: t => sess?.chat(t),
  onCopy: link => copyText(link).then(ok => PLAYER.toast(ok ? '🔗 Link disalin' : 'Salin manual ya', ok ? 'Kirim ke teman-temanmu.' : link, ok ? 'good' : '', true, true)),
});

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try {
    const i = $('#lbLink'); i.focus(); i.select();
    return document.execCommand('copy');
  } catch { return false; }
}

const roomLink = code => location.origin + location.pathname + '?room=' + code;
// URL = ?room=KODE (refresh/kembali ke room yang sama). Parameter dev lain (?dev=1&fps=…) dipertahankan.
const setUrl = code => {
  const q = new URLSearchParams(dev ? location.search : '');
  q.delete('room');
  const rest = q.toString();
  try { history.replaceState(null, '', code ? `?room=${code}${rest ? '&' + rest : ''}` : location.pathname + (rest ? '?' + rest : '')); } catch {}
};

// ---------- overlay jaringan ----------

function overlay(kind, title, msg = '', btn = null, spin = true) {
  overlayKind = kind;
  $('#netTitle').textContent = title;
  $('#netMsg').textContent = msg;
  $('#netSpin').classList.toggle('hidden', !spin);
  const b = $('#netBtn');
  b.classList.toggle('hidden', !btn);
  if (btn) { b.textContent = btn.label; b.onclick = btn.onClick; b.className = 'stick big' + (btn.yellow ? ' yellow' : ''); }
  $('#netOverlay').classList.remove('hidden');
  if (btn && !spin) b.focus();
}
function hideOverlay(kind) {
  if (kind && overlayKind !== kind) return;
  overlayKind = null;
  $('#netOverlay').classList.add('hidden');
}
const toMenuBtn = { label: '🏠 KEMBALI KE MENU', onClick: () => leaveToMenu(), yellow: true };

// ---------- sesi online ----------

const connect = () => wsConnect();

function newOnlineSession() {
  const s = new GameSession({ clock, storage, connect, whenIdle: fn => PLAYER.whenIdle(fn) });
  mode = 'online';
  sess = s;
  wire(s);
  return s;
}

function createRoom(prof) {
  SFX.unlock();
  const s = newOnlineSession();
  myPass = '';
  overlay('create', 'Membuat room…', 'Menyambung ke server.', { label: 'Batal', onClick: () => leaveToMenu() });
  s.create({ name: prof.name, avatar: prof.avatar, color: prof.color });
}

function joinRoom(prof, code, password) {
  SFX.unlock();
  const s = newOnlineSession();
  myPass = '';
  overlay('join', `Mencari room ${code}…`, 'Menyambung ke server. Biasanya cuma sedetik.', { label: 'Batal', onClick: () => leaveToMenu() });
  s.join({ code, name: prof.name, avatar: prof.avatar, color: prof.color, password });
}

// Refresh / buka link lagi: ?room=KODE + token tersimpan → kembali ke kursi. true bila ada yang dilanjutkan.
function resumeOnLoad() {
  if (auto || !roomParam) return false;
  const saved = storage.get(clientKey(roomParam));
  if (!saved?.token) return false;
  const prof = MENU.profile();
  const s = newOnlineSession();
  overlay('join', `Menyambung lagi ke room ${roomParam}…`, 'Kembali ke kursimu.', { label: 'Batal', onClick: () => leaveToMenu() });
  s.join({ code: roomParam, name: saved.name ?? prof.name, avatar: saved.avatar ?? prof.avatar, color: prof.color });
  return true;
}

function wire(s) {
  s.on('state', m => { if (sess === s) onState(m); });
  s.on('lobby', m => { if (sess === s) onLobby(m); });
  s.on('chat', m => {
    if (sess !== s) return;
    if (m.seat == null) {   // penonton (Ruling R47): tanpa bidak → Riwayat + banner kecil
      if (screen === 'lobby' || screen === 'end') LOBBY.addChat(m.name ?? '👀', '#8a8fa8', m.text);
      if (screen === 'game') { addLog(`💬 ${m.name}: ${m.text}`); PLAYER.toast(`💬 ${m.name}`, m.text); }
      return;
    }
    const p = playersNow()[m.seat];
    if (screen === 'lobby' || screen === 'end') LOBBY.addChat(p?.name ?? `Kursi ${m.seat + 1}`, p?.color ?? '#999', m.text);
    if (screen === 'game') { PLAYER.say(m.seat, m.text, true); addLog(`💬 ${nameOf(m.seat)}: ${m.text}`); }
  });
  s.on('react', m => {
    if (sess !== s || screen !== 'game') return;
    if (m.seat == null) PLAYER.reactFree(m.emoji); else PLAYER.react(m.seat, m.emoji);
  });
  s.on('live', m => { if (sess !== s || screen !== 'game') return; CASINO.onLive(m); AUDIT.onLive(m); });
  s.on('status', st => { if (sess === s) onStatus(st); });
  s.on('reject', m => {
    if (sess !== s) return;
    leaveToMenu(REJECT_TEXT[m.reason] ?? 'Ditolak host.');
    if (m.reason === REJECT.BAD_PASSWORD) MENU.askPassword();
  });
  s.on('end', m => { if (sess === s) onEnd(m); });
  s.on('notice', m => { if (sess === s) PLAYER.toast('Belum bisa', m.text, 'bad'); });
  s.on('error', e => console.warn('[sesi]', e));
}

const playersNow = () => (screen === 'game' || screen === 'end') && view ? view.players : (lastLobby?.seats ?? []);

function onStatus(st) {
  const c = sess?.client;
  if (st === 'connected') {
    if (overlayKind === 'reconnect') PLAYER.toast('Tersambung lagi', 'Game lanjut.', 'good');
    hideOverlay('reconnect'); hideOverlay('join'); hideOverlay('create');
    if (c?.code) setUrl(c.code);
  } else if (st === 'reconnecting') {
    if (screen === 'end') return;      // hasil tetap terlihat
    overlay('reconnect', 'Menyambung ulang…', 'Koneksi ke server putus sebentar. Kamu balik ke kursimu begitu tersambung lagi.',
      { label: 'Keluar', onClick: () => leaveToMenu() });
  } else if (st === 'ended' && screen === 'end' && !sess.left) {
    // Koneksi putus setelah game selesai: Main Lagi tidak bisa lagi.
    sess.endedForGood = true;
    END.updateEnd({ note: END_TEXT.selesai, againLabel: '🏠 KE MENU' });
    if (waitLobby) leaveToMenu(END_TEXT.selesai);
  }
}

function onEnd(m) {
  if (m.reason === 'over') return;          // hasil akhir lewat state
  if (sess?.left) return;
  const text = END_TEXT[m.reason] ?? 'Sesi berakhir.';
  if (m.reason === 'tidak_terhubung' || m.reason === 'dikeluarkan' && screen === 'lobby') { leaveToMenu(text); return; }
  if (screen === 'end') { END.updateEnd({ note: text, againLabel: '🏠 KE MENU' }); waitLobby = false; lobbyAfterOver = false; sess.endedForGood = true; return; }
  if (screen === 'menu' && !overlayKind) { MENU.error(text); return; }
  HUD.setTimer(null);
  overlay('ended', text, m.reason === 'server_hilang' ? 'Sudah dicoba menyambung ulang selama 5 menit.' : '', toMenuBtn, false);
}

// ---------- lobby ----------

function onLobby(m) {
  lastLobby = m;
  const host = !!sess?.isOwner;
  if (waitLobby) lobbyAfterOver = true;      // klien sudah menunggu di lobby: host membukanya sekarang
  if (screen === 'end' && !host) {
    // Host membuka lobby lagi (Main Lagi). Pemain yang masih melihat hasil diberi tahu; yang sudah menekan Main Lagi
    // langsung masuk.
    lobbyAfterOver = true;
    if (!waitLobby) { END.updateEnd({ note: 'Host sudah membuka lobby lagi.', againLabel: '🔁 MAIN LAGI' }); return; }
  }
  if (screen === 'game' && view && !view.over) return;   // tidak terjadi; jaga-jaga
  showLobbyScreen();
}

function showLobbyScreen() {
  if (!lastLobby || !sess) return;
  const host = sess.isOwner;
  const enter = screen !== 'lobby';
  if (enter) {
    leaveGameScreen();
    screen = 'lobby';
    MENU.hide();
    hideOverlay('join'); hideOverlay('resume'); hideOverlay('create');
  }
  const code = sess.code;
  LOBBY.showLobby({ lobby: lastLobby, isHost: host, mySeat: sess.mySeat, spectator: sess.spectator, code, link: roomLink(code),
    password: host ? myPass : '', waiting: !host && waitLobby && !lobbyAfterOver });
}

// ---------- mode bot ----------

function startBot(p) {
  botParams = p;
  SFX.unlock();
  mode = 'bot';
  MENU.hide();
  startBotGame({
    name: p.name, avatar: p.avatar ?? '🙂', color: p.color, bots: p.bots, preset: p.preset, clock, rand,
    // dev: &prop=1 properti di preset mana pun; &basic=1 pengaturan dasar (papan 100, tanpa koin; isi preset Kilat dulu, R51)
    settings: { ...(dev && params.get('basic') === '1' ? { size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, turnSec: 15 } : {}),
      ...(dev && params.get('prop') === '1' ? { property: true } : {}) },
    botDelayMs: auto ? num('delay', 60) : undefined,
    whenIdle: fn => PLAYER.whenIdle(fn),
    onReady: s => { sess = s; wire(s); },
  });
}

// ---------- permainan ----------

function enterGame(state) {
  LOBBY.hideLobby();
  END.hideEnd();
  MENU.hide();
  hideOverlay('join'); hideOverlay('resume');
  screen = 'game';
  waitLobby = false; lobbyAfterOver = false;
  if (PREFS.cfg.music && !auto) SFX.startMusic();
  $('#hud').classList.remove('hidden');
  $('#camtip').style.opacity = 1;
  setTimeout(() => { $('#camtip').style.opacity = 0; }, 7000);
  if (auto) B.setQuality(params.get('q') || 'low');   // uji otomatis: render seringan mungkin (swiftshader)
  PLAYER.configure({ auto, instant: !auto ? false : params.get('instant') === '1' ? true : params.get('instant') === '0' ? false : 'others',
    autoFactor: num('speed', 0.03) });
  HUD.configure({
    send: a => sess?.intent(a),
    onModal: kind => { G.modals.push(kind); if (auto) console.log('[modal]', kind); },
    auto: auto ? () => chooseAction(viewForTargets(view), me, rand) : null,
  });
  // Kasino (R48) dan Audit (R49): aksi selalu untuk kursi saya; pilihan yang sedang disusun ditonton lewat LIVE.
  const send = a => sess?.intent({ ...a, p: me });
  const autoAct = auto ? () => chooseAction(viewForTargets(view), me, rand) : null;
  CASINO.configure({ send, live: d => sess?.live(d), auto: autoAct });
  AUDIT.configure({ send, live: d => sess?.live(d), auto: autoAct });
  $('#logList').replaceChildren();
  G.started = Date.now(); G.ended = 0;
  setupBoard(state);
  view = state; stateAt = Date.now();
  addLog(`Permainan dimulai! ${nameOf(state.turn)} jalan duluan.`);
}

function leaveGameScreen() {
  clearTimeout(autoTimer);
  PLAYER.closeCardDialog();
  CASINO.reset(); AUDIT.reset();
  HUD.closeModal(undefined);
  HUD.setTimer(null);
  END.hideEnd();
  $('#hud').classList.add('hidden');
  SFX.stopMusic();
  view = null;
}

const nameOf = i => view?.players[i]?.name ?? `Kursi ${i + 1}`;

function setupBoard(state) {
  const key = `${state.size}|${state.settings.property}|${!!state.settings.rezeki}`;
  if (key !== boardKey) {
    board = boardOf(state);
    const opts = { props: !!state.settings.property, kpr: !!state.settings.rezeki };
    B.buildBoard(board, opts);
    GL.setBoard(board, opts);
    boardKey = key;
    B.resetCam();
  }
  GL.setRoom(state.settings);
  B.setupPawns(state.players, $('#labels'));
  PLAYER.reset(state);
  HUD.gateReset();
}

// Ruling R47: penonton melihat badge "Kamu menonton"; semua melihat jumlah penonton.
function renderSpectators(n) {
  const el = $('#specPill'), watching = !!sess?.spectator;
  $('#hud').classList.toggle('spectating', watching);
  el.classList.toggle('hidden', !watching && !n);
  el.innerHTML = watching ? `<b>👀 Kamu menonton</b><span>${n > 1 ? `· ${n}<span class="long"> penonton</span>` : ''}</span>`
    : `👀 ${n}<span class="long">&nbsp;penonton</span>`;
}

function onState(m) {
  me = sess.mySeat;
  if (screen !== 'game' && screen !== 'end' || (view?.over && !m.state.over) || !view) {
    hostSeatSeen = m.hostSeat ?? null;
    enterGame(m.state);
    HUD.renderHud(view, me, { online: m.online });
    if (sess.spectator) {
      PLAYER.toast('👀 Kamu menonton', 'Game sudah jalan. Kamu bisa ikut main di ronde berikutnya (Main Lagi).', 'good', true);
      addLog('👀 Kamu bergabung sebagai penonton.');
    }
  }
  renderSpectators(m.spectators ?? 0);
  // "<nama> sekarang jadi host" setelah pemilik room keluar / lama putus.
  if (m.hostSeat != null && m.hostSeat >= 0 && hostSeatSeen != null && m.hostSeat !== hostSeatSeen) {
    const nm = m.hostSeat === me ? 'Kamu' : m.state.players[m.hostSeat]?.name;
    PLAYER.toast(`👑 ${nm} sekarang jadi host`, 'Host bisa mengatur Main Lagi setelah game selesai.', 'good');
    addLog(`👑 ${nm} sekarang jadi host.`);
  }
  if (m.hostSeat != null) hostSeatSeen = m.hostSeat;
  clearTimeout(autoTimer);
  HUD.gateBatchStart();
  PLAYER.playEvents(m.events ?? [], m.state, {
    me, board,
    log: line => addLog(line),
    onStep: disp => HUD.renderHud(disp, me),
    onDone: st => afterBatch(m, st),
  });
}

function afterBatch(m, st) {
  HUD.gateBatchDone(st, m.seq);
  if (screen !== 'game' && screen !== 'end') return;
  view = st; stateAt = Date.now();
  G.lastSeq = m.seq;
  HUD.renderHud(view, me, { online: m.online });
  HUD.setTimer(m.timerMs);
  HUD.syncDecision(view);
  CASINO.sync(view, me, { timerMs: m.timerMs });
  AUDIT.sync(view, me);
  if (view.over) return gameOver();
  maybeAck();
  const pend = view.pending;
  if (auto && pend?.kind === 'turn' && pend.p === me) {
    const seq = m.seq;
    autoTimer = setTimeout(() => {
      if (G.lastSeq !== seq || view?.over) return;
      sess.intent(chooseAction(viewForTargets(view), me, rand));
    }, 120);
  }
}

// Ruling R46: giliran saya berhenti di pending 'ack' sampai kartu Jurus/Nasib saya ditutup. Kartu masih terbuka →
// ACK dikirim saat OKE/Esc/ketuk di luar; sudah ditutup (atau tidak pernah tampil, mis. tab tersembunyi) → sekarang.
let ackSeq = null;
function maybeAck() {
  const pend = view?.pending;
  if (!sess || screen !== 'game' || view.over || pend?.kind !== 'ack' || pend.p !== me || me == null) return;
  if ((PLAYER.cardDialogOpen() || CASINO.resultOpenForMe()) && !auto) return;
  if (ackSeq === G.lastSeq) return;
  ackSeq = G.lastSeq;
  sess.intent({ type: 'ACK', p: me });
}
PLAYER.onCardClose(() => { if (HUD.gateIdle()) maybeAck(); });
CASINO.onClose(() => { if (HUD.gateIdle()) maybeAck(); });

function gameOver() {
  if (screen === 'end') return;
  screen = 'end';
  G.ended = Date.now();
  HUD.setTimer(null);
  $('#btnRoll').disabled = true;
  $('#btnJudi').hidden = true;
  SFX.stopMusic();
  PLAYER.clearToasts();
  if (dev) console.log(`[game] selesai dalam ${((G.ended - G.started) / 1000).toFixed(1)} s, ronde ${view.round}, modal: ${[...new Set(G.modals)].join(',') || '-'}`);
  const host = !!sess?.isOwner;
  END.showEndScreen(view, me, {
    toast: (t, msg, k) => PLAYER.toast(t, msg, k, true, true),
    onAgain: playAgain,
    onLeave: () => leaveToMenu(),
    note: mode === 'online' && !host ? 'Main Lagi: kembali ke lobby yang sama, tunggu host.' : '',
  });
}

function playAgain() {
  if (mode === 'bot') { const p = botParams; leaveToMenu(); startBot(p); return; }
  if (!sess || sess.endedForGood) { leaveToMenu(); return; }
  if (sess.isOwner) { if (!sess.backToLobby()) leaveToMenu(); return; }
  waitLobby = true;
  // Sampai host membuka lobby: tampilkan kursi dari game yang baru selesai (klien yang masuk lagi lewat token di
  // tengah game belum pernah menerima LOBBY).
  if (!lobbyAfterOver && view) {
    lastLobby = { seats: view.players.map((p, i) => ({ name: p.name, avatar: p.avatar, color: p.color, bot: p.bot,
      host: i === hostSeatSeen, ready: false, online: true })), settings: view.settings, hasPassword: !!lastLobby?.hasPassword,
    notes: [] };
  }
  showLobbyScreen();
}

// Keluar ke menu dari mana pun: server diberi tahu (LEAVE); pemilik yang keluar menyerahkan "host" ke pemain berikutnya.
function leaveToMenu(msg = '') {
  const s = sess;
  sess = null;
  s?.leave();
  mode = null;
  leaveGameScreen();
  LOBBY.hideLobby();
  hideOverlay();
  screen = 'menu';
  GL.setRoom(null);
  lastLobby = null; waitLobby = false; lobbyAfterOver = false; hostSeatSeen = null; myPass = '';
  setUrl(null);
  MENU.show(msg);
}

// ---------- riwayat & jam ----------

function addLog(line) {
  if (!line) return;
  const ol = $('#logList'), li = document.createElement('li');
  li.textContent = line;
  ol.appendChild(li);
  while (ol.children.length > 300) ol.firstChild.remove();
}

setInterval(() => {
  if (!view) return;
  HUD.tick();
  const ms = view.elapsedMs + (view.over ? 0 : Date.now() - stateAt);
  const lim = view.settings.timeLimitMin ? ` / ${fmtClock(view.settings.timeLimitMin * 60000)}` : '';
  HUD.setClock(`⏱ ${fmtClock(ms)}${lim} · R${view.round}`);
}, 250);

// Tidak ada leave() saat tab ditutup/refresh: pemain yang refresh harus kembali ke kursinya lewat token (server hanya
// menandai kursinya putus). Host mode bot hanya hidup di memori halaman ini.

if (auto) startBot({ name: 'Kamu', bots: Math.max(1, Math.min(9, num('bots', 9))), preset: ['normal', 'seumur'].includes(params.get('preset')) ? params.get('preset') : 'normal' });
else resumeOnLoad();
if (dev) Object.assign(G, { B, HUD, PLAYER, esc, END, storage, CASINO, AUDIT });
requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; }));
// &stat=1: fps dan kemajuan tiap 5 detik di konsol (mengukur kecepatan uji otomatis).
if (dev && params.get('stat') === '1') {
  let frames = 0;
  (function f() { frames++; requestAnimationFrame(f); })();
  setInterval(() => { console.log(`[stat] fps=${(frames / 5).toFixed(1)} round=${view?.round} seq=${G.lastSeq}`); frames = 0; }, 5000);
}
