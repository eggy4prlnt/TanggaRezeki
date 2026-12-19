// app.js — boot halaman dan alur layar (spek §4): menu → lobby (online) → permainan → layar akhir, plus mode lawan bot.
// Alur data permainan: sesi (session.js) → 'state' {state, events} → player.playEvents (animasi berurutan) → HUD dari
// state tersaring → modal keputusan / tombol → intent kembali ke sesi. Tidak ada logika aturan di sini.
//
// Online (PeerJS): Buat Room → HostSession di ID peer host; Gabung → ClientSession. Overlay jaringan: "Host menyambung
// ulang…" (host_reconnecting), "Pindah host ke <nama>…" (masa pindah host / host_migrating), "Host tidak bisa
// dihubungi. Game berakhir." (ended). R12: become_host → takeOver (GameSession, transport PeerJS hostGen baru);
// peerDisconnect saat berakhir/keluar; host ditutup saat keluar. Saat halaman dimuat: simpanan host (tr.host.v1) →
// resumeHost (langsung masuk game; host lama yang sudah digantikan masuk sebagai pemain, R13); ?room=KODE + token
// tersimpan → bergabung lagi otomatis.
//
// Dev: ?dev=1&auto=1&preset=kilat|normal|seumur → 9 bot, kursi sendiri autopilot (modal tetap tampil lalu diklik
// otomatis), animasi kecepatan maksimum. Mode otomatis menerapkan batch giliran pemain lain seketika (R16).
// &instant=0: semua dianimasikan; &instant=1: tanpa animasi. Opsional: &bots=3, &speed=, &delay=, &stat=1, &prop=1.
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
import { getBoard } from '../core/boards.js';
import { boardOf } from '../core/state.js';
import { chooseAction } from '../core/bot.js';
import { GameSession, startBotGame } from './session.js';
import { HostSession } from '../net/host.js';
import { ClientSession, clientKey } from '../net/client.js';
import { resumeHost } from '../net/migration.js';
import { MIGRATION } from '../net/migration-timing.js';
import { newRoomCode, REJECT } from '../net/protocol.js';
import { peerHostTransport, peerConnect, peerSignalingOk, peerDisconnect } from '../net/transport-peer.js';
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
  [REJECT.VERSION]: 'Versi game kamu beda dengan host. Refresh halaman dulu',
  [REJECT.STARTED]: 'Game sudah mulai',
};
const END_TEXT = {
  host_hilang: 'Host tidak bisa dihubungi. Game berakhir.',
  tidak_terhubung: 'Room tidak ditemukan atau tidak bisa dihubungi. Cek lagi kodenya.',
  dikeluarkan: 'Kamu dikeluarkan dari room oleh host.',
  host_pergi: 'Host menutup room.',
  selesai: 'Host sudah keluar dari room.',
};

// ---------- keadaan halaman ----------
let sess = null;              // GameSession aktif
let mode = null;              // 'bot' | 'online'
let screen = 'menu';          // 'menu' | 'lobby' | 'game' | 'end'
let me = 0, board = null, view = null, stateAt = 0, boardKey = '';
let lastLobby = null;         // LOBBY terakhir
let lobbyAfterOver = false;   // host sudah membuka lobby lagi setelah game selesai (klien)
let waitLobby = false;        // klien menekan Main Lagi sebelum host membuka lobby
let hostSeatSeen = null, hostGenSeen = null;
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
  onSettings: patch => { try { sess?.host?.setSettings(patch); } catch (e) { console.warn(e); } },
  onAddBot: () => { try { sess?.host?.addBot(); } catch (e) { console.warn(e); } },
  onRemove: async (i, seat) => {
    if (!sess?.host) return;
    if (!seat.bot) {
      const ok = await HUD.modal('info', `<h3>Keluarkan ${esc(seat.name)}?</h3><p>Dia akan dikeluarkan dari room ini.</p>`,
        [{ label: 'Keluarkan', value: true, cls: 'yellow' }, { label: 'Batal', value: false }], { esc: false, primary: 1 });
      if (!ok) return;
    }
    try { sess?.host?.kick(i); } catch (e) { console.warn(e); }
  },
  onStart: () => { try { sess?.host?.start(); } catch (e) { PLAYER.toast('Belum bisa mulai', e.message, 'bad'); } },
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

const connect = ({ code, hostGen, onAnswer }) => peerConnect(code, hostGen, { onAnswer });

function newOnlineSession() {
  const s = new GameSession({ clock, rand, storage, connect, signalingOk: peerSignalingOk,
    disconnect: () => { peerDisconnect(); }, gate: fn => PLAYER.whenIdle(fn) });
  // Pindah host: browser ini menjadi host hostGen baru (ID lama sudah tidak terdaftar → jangan menunggu ID).
  s.net.listen = g => peerHostTransport(s.code, g, { retryUnavailable: false });
  mode = 'online';
  sess = s;
  wire(s);
  return s;
}

function peerReady() {
  if (typeof globalThis.Peer === 'function') return true;
  MENU.error('PeerJS gagal dimuat. Cek koneksi internet lalu muat ulang halaman. (Main Lawan Bot tetap bisa.)');
  return false;
}

async function createRoom(prof) {
  if (!peerReady()) return;
  SFX.unlock();
  overlay('create', 'Membuat room…', 'Mendaftarkan kode room ke server.', { label: 'Batal', onClick: () => leaveToMenu() });
  const code = newRoomCode(rand);
  const s = newOnlineSession();
  let transport;
  try { transport = await peerHostTransport(code, 0); } catch (e) {
    if (sess !== s) return;
    leaveToMenu('Gagal membuat room. Cek koneksi internet lalu coba lagi.');
    return;
  }
  if (sess !== s) { transport.destroy(); return; }   // dibatalkan
  const host = new HostSession({ transport, storage, clock, rand, hostPlayer: prof, code, connect });
  s.attachHost(host);
  setUrl(code);
  hideOverlay();
  onLobby(host.lobby);
}

function joinRoom(prof, code, password) {
  if (!peerReady()) return;
  SFX.unlock();
  const s = newOnlineSession();
  overlay('join', `Mencari room ${code}…`, 'Menyambung ke host. Biasanya beberapa detik.', { label: 'Batal', onClick: () => leaveToMenu() });
  s.join({ code, name: prof.name, avatar: prof.avatar, color: prof.color, password });
}

// Refresh: simpanan host → pulihkan; ?room + token → gabung lagi. true bila ada yang dilanjutkan.
function resumeOnLoad() {
  if (auto || typeof globalThis.Peer !== 'function') return false;
  const snap = HostSession.savedSnapshot({ storage, clock });
  if (snap && (!roomParam || roomParam === snap.code)) {
    const s = newOnlineSession();
    overlay('resume', `Memulihkan room ${snap.code}…`, snap.state ? 'Game kamu dilanjutkan sebentar lagi.' : 'Membuka lobby lagi.');
    const ctl = resumeHost({
      storage, clock, rand, connect,
      listen: g => peerHostTransport(snap.code, g),
      createClient: () => new ClientSession({ connect, storage, clock, signalingOk: peerSignalingOk }),
      onHost: host => {
        if (sess !== s) { host.close(); return; }
        s.attachHost(host);
        setUrl(host.code);
        hideOverlay();
        if (host.state) s.emitCurrent(); else onLobby(host.lobby);
      },
      onClient: client => {
        if (sess !== s) { client.leave(); return; }
        s.attachClient(client);
        setUrl(client.code);
        PLAYER.toast('Game sudah pindah host', 'Kamu lanjut sebagai pemain di kursimu.', '');
      },
      onNone: () => { if (sess === s) leaveToMenu('Room lama tidak bisa dipulihkan.'); },
    });
    if (!ctl) { leaveToMenu(); return false; }
    s.resumeCtl = ctl;
    return true;
  }
  if (roomParam) {
    const saved = storage.get(clientKey(roomParam));
    if (saved?.token) {
      const prof = MENU.profile();
      const s = newOnlineSession();
      overlay('join', `Menyambung lagi ke room ${roomParam}…`, 'Kembali ke kursimu.', { label: 'Batal', onClick: () => leaveToMenu() });
      s.join({ code: roomParam, name: saved.name ?? prof.name, avatar: saved.avatar ?? prof.avatar, color: prof.color });
      return true;
    }
  }
  return false;
}

function wire(s) {
  s.on('state', m => { if (sess === s) onState(m); });
  s.on('lobby', m => { if (sess === s) onLobby(m); });
  s.on('chat', m => {
    if (sess !== s) return;
    const p = playersNow()[m.seat];
    if (screen === 'lobby' || screen === 'end') LOBBY.addChat(p?.name ?? `Kursi ${m.seat + 1}`, p?.color ?? '#999', m.text);
    if (screen === 'game') { PLAYER.say(m.seat, m.text, true); addLog(`💬 ${nameOf(m.seat)}: ${m.text}`); }
  });
  s.on('react', m => { if (sess === s && screen === 'game') PLAYER.react(m.seat, m.emoji); });
  s.on('status', st => { if (sess === s) onStatus(st); });
  s.on('reject', m => {
    if (sess !== s) return;
    leaveToMenu(REJECT_TEXT[m.reason] ?? 'Ditolak host.');
    if (m.reason === REJECT.BAD_PASSWORD) MENU.askPassword();
  });
  s.on('end', m => { if (sess === s) onEnd(m); });
  s.on('role', r => {
    if (sess !== s) return;
    if (r === 'client' && s.client && screen !== 'menu' && !s.resumeCtl) {
      // Host ini digantikan (R13): lanjut sebagai pemain di kursinya.
      overlay('reconnect', 'Game sudah pindah host', 'Kamu lanjut sebagai pemain di kursimu…');
    }
  });
  s.on('error', e => console.warn('[sesi]', e));
}

const playersNow = () => (screen === 'game' || screen === 'end') && view ? view.players : (lastLobby?.seats ?? []);

function onStatus(st) {
  const c = sess?.client;
  if (st === 'connected') {
    if (overlayKind === 'reconnect' || overlayKind === 'migrate') PLAYER.toast('Tersambung lagi', 'Game lanjut.', 'good');
    hideOverlay('reconnect'); hideOverlay('migrate'); hideOverlay('join'); hideOverlay('resume');
    if (c) setUrl(c.code);
  } else if (st === 'host_reconnecting') {
    if (screen === 'end') return;      // hasil tetap terlihat
    overlay('reconnect', 'Host menyambung ulang…', 'Tunggu sebentar ya. Game lanjut begitu host kembali.');
  } else if (st === 'ended' && screen === 'end' && !sess.left) {
    // Host pergi setelah game selesai: Main Lagi tidak bisa lagi.
    sess.endedForGood = true;
    END.updateEnd({ note: END_TEXT.selesai, againLabel: '🏠 KE MENU' });
    if (waitLobby) leaveToMenu(END_TEXT.selesai);
  } else if (st === 'host_migrating') {
    overlay('migrate', 'Pindah host ke kamu…', 'Host lama tidak kembali. Browser kamu jadi host baru.');
  }
}

// Masa pindah host (lewat 20 detik tanpa host): tampilkan siapa cadangan pertama.
setInterval(() => {
  const c = sess?.client;
  if (overlayKind !== 'reconnect' || !c || c.status !== 'host_reconnecting') return;
  if (Date.now() - c.lastMsgAt < MIGRATION.takeoverMs) return;
  const nxt = c.succession?.[0];
  if (nxt == null || !view?.players[nxt]) return;
  const t = nxt === c.seat ? 'Pindah host ke kamu…' : `Pindah host ke ${view.players[nxt].name}…`;
  if ($('#netTitle').textContent !== t) {
    $('#netTitle').textContent = t;
    $('#netMsg').textContent = 'Host lama tidak kembali. Semua pemain pindah otomatis.';
  }
}, 500);

function onEnd(m) {
  if (m.reason === 'over') return;          // hasil akhir lewat state
  if (sess?.left) return;
  const text = END_TEXT[m.reason] ?? 'Sesi berakhir.';
  if (m.reason === 'tidak_terhubung' || m.reason === 'dikeluarkan' && screen === 'lobby') { leaveToMenu(text); return; }
  if (screen === 'end') { END.updateEnd({ note: text, againLabel: '🏠 KE MENU' }); waitLobby = false; lobbyAfterOver = false; sess.endedForGood = true; return; }
  if (screen === 'menu' && !overlayKind) { MENU.error(text); return; }
  HUD.setTimer(null);
  overlay('ended', text, m.reason === 'host_hilang' ? 'Tidak ada host yang bisa dihubungi dalam 60 detik.' : '', toMenuBtn, false);
}

// ---------- lobby ----------

function onLobby(m) {
  lastLobby = m;
  const host = sess?.role === 'host';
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
  const host = sess.role === 'host';
  const enter = screen !== 'lobby';
  if (enter) {
    leaveGameScreen();
    screen = 'lobby';
    MENU.hide();
    hideOverlay('join'); hideOverlay('resume'); hideOverlay('create');
  }
  const code = sess.code;
  LOBBY.showLobby({ lobby: lastLobby, isHost: host, mySeat: sess.mySeat, code, link: roomLink(code),
    password: host ? sess.host.settings.password : '', waiting: !host && waitLobby && !lobbyAfterOver });
}

// ---------- mode bot ----------

function startBot(p) {
  botParams = p;
  SFX.unlock();
  mode = 'bot';
  MENU.hide();
  startBotGame({
    name: p.name, avatar: p.avatar ?? '🙂', bots: p.bots, preset: p.preset, clock, rand,
    settings: dev && params.get('prop') === '1' ? { property: true } : {},   // dev: properti di preset mana pun
    botDelayMs: auto ? num('delay', 60) : undefined,
    gate: fn => PLAYER.whenIdle(fn),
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
  $('#logList').replaceChildren();
  G.started = Date.now(); G.ended = 0;
  setupBoard(state);
  view = state; stateAt = Date.now();
  addLog(`Permainan dimulai! ${nameOf(state.turn)} jalan duluan.`);
}

function leaveGameScreen() {
  clearTimeout(autoTimer);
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

function onState(m) {
  me = sess.mySeat;
  if (screen !== 'game' && screen !== 'end' || (view?.over && !m.state.over) || !view) {
    hostSeatSeen = m.hostSeat ?? null; hostGenSeen = m.hostGen ?? null;
    enterGame(m.state);
    HUD.renderHud(view, me, { online: m.online });
  }
  // "<nama> sekarang jadi host" setelah pindah host.
  if (m.hostSeat != null && hostSeatSeen != null && (m.hostSeat !== hostSeatSeen || (m.hostGen ?? 0) > (hostGenSeen ?? 0))) {
    const nm = m.hostSeat === me ? 'Kamu' : m.state.players[m.hostSeat]?.name;
    if (m.hostSeat !== hostSeatSeen) {
      PLAYER.toast(`👑 ${nm} sekarang jadi host`, 'Game lanjut seperti biasa.', 'good');
      addLog(`👑 ${nm} sekarang jadi host.`);
    }
    hideOverlay('reconnect'); hideOverlay('migrate');
  }
  if (m.hostSeat != null) hostSeatSeen = m.hostSeat;
  if (m.hostGen != null) hostGenSeen = m.hostGen;
  if (sess.role === 'host') { hideOverlay('migrate'); hideOverlay('reconnect'); }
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
  if (view.over) return gameOver();
  const pend = view.pending;
  if (auto && pend?.kind === 'turn' && pend.p === me) {
    const seq = m.seq;
    autoTimer = setTimeout(() => {
      if (G.lastSeq !== seq || view?.over) return;
      sess.intent(chooseAction(viewForTargets(view), me, rand));
    }, 120);
  }
}

function gameOver() {
  if (screen === 'end') return;
  screen = 'end';
  G.ended = Date.now();
  HUD.setTimer(null);
  $('#btnRoll').disabled = true;
  SFX.stopMusic();
  PLAYER.clearToasts();
  if (dev) console.log(`[game] selesai dalam ${((G.ended - G.started) / 1000).toFixed(1)} s, ronde ${view.round}, modal: ${[...new Set(G.modals)].join(',') || '-'}`);
  const host = sess?.role === 'host';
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
  if (sess.role === 'host') { if (!sess.backToLobby()) leaveToMenu(); return; }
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

// Keluar ke menu dari mana pun: sesi ditinggalkan (host: room ditutup untuk semua; klien: putus, R12).
function leaveToMenu(msg = '') {
  const s = sess;
  sess = null;
  s?.resumeCtl?.stop?.();
  s?.leave();
  if (mode === 'online') peerDisconnect();
  mode = null;
  leaveGameScreen();
  LOBBY.hideLobby();
  hideOverlay();
  screen = 'menu';
  GL.setRoom(null);
  lastLobby = null; waitLobby = false; lobbyAfterOver = false; hostSeatSeen = null; hostGenSeen = null;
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

// Tidak ada leave() saat tab ditutup/refresh: untuk sesi online itu akan mengirim END dan menghapus simpanan host
// (tr.host.v1), padahal host yang refresh harus melanjutkan game dan klien kembali lewat token. Penutupan tab
// ditangani transport (onClosing → dispose); host bot hanya hidup di memori halaman ini.

if (auto) startBot({ name: 'Kamu', bots: Math.max(1, Math.min(9, num('bots', 9))), preset: ['kilat', 'normal', 'seumur'].includes(params.get('preset')) ? params.get('preset') : 'normal' });
else resumeOnLoad();
if (dev) Object.assign(G, { B, HUD, PLAYER, esc, END, storage });
requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; }));
// &stat=1: fps dan kemajuan tiap 5 detik di konsol (mengukur kecepatan uji otomatis).
if (dev && params.get('stat') === '1') {
  let frames = 0;
  (function f() { frames++; requestAnimationFrame(f); })();
  setInterval(() => { console.log(`[stat] fps=${(frames / 5).toFixed(1)} round=${view?.round} seq=${G.lastSeq}`); frames = 0; }, 5000);
}
