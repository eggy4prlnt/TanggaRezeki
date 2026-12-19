// app.js — boot halaman dan layar permainan (Task 12). Menu/lobby online menyusul di Task 13; untuk sekarang menu
// memulai mode lawan bot. Alur: sesi (session.js) → 'state' {state, events} → player.playEvents (animasi berurutan)
// → HUD dirender dari state tersaring → modal keputusan / tombol → intent kembali ke sesi.
//
// Dev: ?dev=1&auto=1&preset=kilat|normal|seumur → 9 bot, kursi sendiri autopilot (modal tetap tampil lalu diklik
// otomatis), animasi kecepatan maksimum (pengali durasi 0.03, grafis rendah). Di headless (swiftshader ±10 fps) itu
// masih ±2 commit/detik — Seumur (±1000 commit) tidak muat 10 menit — jadi mode otomatis bawaannya menerapkan batch
// giliran pemain lain seketika (khusus dev) dan hanya menganimasikan giliran sendiri. &instant=0: semua dianimasikan;
// &instant=1: tidak ada animasi sama sekali. Opsional: &bots=3, &speed=<pengali durasi>, &delay=<ms jeda bot>, &stat=1,
// &prop=1 (properti menyala). window.__game memuat pengait uji (modals: jenis modal yang tampil).
import * as B from './board3d.js';
import * as PREFS from './prefs.js';
import * as GL from './glossary.js';
import * as SFX from './sfx.js';
import * as HUD from './hud.js';
import * as PLAYER from './player.js';
import { getBoard } from '../core/boards.js';
import { boardOf } from '../core/state.js';
import { chooseAction } from '../core/bot.js';
import { startBotGame } from './session.js';
import { clock, rand } from './runtime.js';
import { fmtClock, viewForTargets, esc } from './describe.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const dev = params.get('dev') === '1';
const auto = dev && params.get('auto') === '1';
const num = (k, d) => (params.has(k) && Number.isFinite(+params.get(k)) ? +params.get(k) : d);

let sess = null, me = 0, board = null, view = null, stateAt = 0, boardKey = '';
let autoTimer = null;
// Status uji/dev (jenis modal yang tampil, waktu mulai/selesai). Hanya dipasang ke window.__game bila ?dev=1.
const G = { modals: [], started: 0, ended: 0, get session() { return sess; }, get state() { return view; } };
if (dev) window.__game = G;

// ---------- boot ----------
B.init($('#scene'));
board = getBoard(100);
B.buildBoard(board);
GL.setBoard(board);
PREFS.apply();
B.setTipProvider(info => (info.tile ? GL.tileTip(info.tile, PLAYER.displayState() ?? undefined)
  : `<div class="tt-row"><div><b>${info.tip}</b></div></div>`));
PREFS.onApply(() => { if (view) HUD.renderHud(PLAYER.displayState() ?? view, me); });
B.resetCam();

$('#btnMenuGuide').onclick = () => GL.open();
$('#btnMenuSettings').onclick = () => PREFS.open();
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

// Menu (sementara, Task 13 menggantinya): nama, jumlah bot, mode.
let bots = 3, preset = 'normal';
$('#botCount').textContent = bots;
$('#botMinus').onclick = () => { bots = Math.max(1, bots - 1); $('#botCount').textContent = bots; };
$('#botPlus').onclick = () => { bots = Math.min(9, bots + 1); $('#botCount').textContent = bots; };
document.querySelectorAll('#presetSeg button').forEach(b => {
  b.onclick = () => {
    preset = b.dataset.v;
    document.querySelectorAll('#presetSeg button').forEach(x => x.classList.toggle('on', x === b));
    $('#presetNote').textContent = PRESET_NOTE[preset];
  };
});
const PRESET_NOTE = {
  kilat: 'Papan 100, tanpa koin. Cepat, ±10–15 menit.',
  normal: 'Papan 150, koin Rezeki, syarat pensiun: nikah.',
  seumur: 'Papan 200, properti, KPR, syarat lengkap, 2 generasi.',
};
$('#presetNote').textContent = PRESET_NOTE[preset];
$('#btnStart').onclick = () => start({ name: ($('#inName').value || 'Kamu').trim().slice(0, 14), bots, preset });

// ---------- game ----------

function start({ name, bots: n, preset: pr }) {
  SFX.unlock();
  if (PREFS.cfg.music && !auto) SFX.startMusic();
  $('#menu').classList.add('hidden');
  $('#hud').classList.remove('hidden');
  setTimeout(() => { $('#camtip').style.opacity = 0; }, 7000);
  if (auto) B.setQuality(params.get('q') || 'low');   // uji otomatis: render seringan mungkin (swiftshader)
  PLAYER.configure({ auto, instant: !auto ? false : params.get('instant') === '1' ? true : params.get('instant') === '0' ? false : 'others',
    autoFactor: num('speed', 0.03) });
  HUD.configure({
    send: a => sess?.intent(a),
    onModal: kind => { G.modals.push(kind); if (auto) console.log('[modal]', kind); },
    auto: auto ? pend => chooseAction(viewForTargets(view), me, rand) : null,
  });
  G.started = Date.now();
  startBotGame({
    name, avatar: '🙂', bots: n, preset: pr, clock, rand,
    settings: dev && params.get('prop') === '1' ? { property: true } : {},   // dev: properti di preset mana pun
    botDelayMs: auto ? num('delay', 60) : undefined,
    gate: fn => PLAYER.whenIdle(fn),
    onReady: s => wire(s),
  });
}

function wire(s) {
  sess = s;
  s.on('state', onState);
  s.on('chat', m => { PLAYER.say(m.seat, m.text, true); addLog(`💬 ${nameOf(m.seat)}: ${m.text}`); });
  s.on('react', m => PLAYER.react(m.seat, m.emoji));
  s.on('end', m => { if (m.reason !== 'over') addLog(`Sesi berakhir (${m.reason}).`); });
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
  B.setupPawns(state.players, $('#labels'));
  PLAYER.reset(state);
}

let firstState = true;
function onState(m) {
  me = sess.mySeat;
  if (firstState) {
    firstState = false;
    setupBoard(m.state);
    view = m.state; stateAt = Date.now();
    HUD.renderHud(view, me, { online: m.online });
    addLog(`Permainan dimulai! ${nameOf(m.state.turn)} jalan duluan.`);
  }
  clearTimeout(autoTimer);
  PLAYER.playEvents(m.events ?? [], m.state, {
    me, board,
    log: line => addLog(line),
    onStep: disp => HUD.renderHud(disp, me),
    onDone: st => afterBatch(m, st),
  });
}

function afterBatch(m, st) {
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
      if (G.lastSeq !== seq || view.over) return;
      sess.intent(chooseAction(viewForTargets(view), me, rand));
    }, 120);
  }
}

function gameOver() {
  if (G.ended) return;
  G.ended = Date.now();
  HUD.setTimer(null);
  $('#btnRoll').disabled = true;
  SFX.stopMusic();
  if (dev) console.log(`[game] selesai dalam ${((G.ended - G.started) / 1000).toFixed(1)} s, ronde ${view.round}, modal: ${[...new Set(G.modals)].join(',') || '-'}`);
  HUD.showEnd(view, me, { onLeave: leave });
}

function leave() {
  sess?.leave();
  sess = null;
  location.href = location.pathname;   // kembali ke menu (Task 13: layar menu/lobby tanpa muat ulang)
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

if (auto) start({ name: 'Kamu', bots: Math.max(1, Math.min(9, num('bots', 9))), preset: ['kilat', 'normal', 'seumur'].includes(params.get('preset')) ? params.get('preset') : 'normal' });
if (dev) Object.assign(G, { B, HUD, PLAYER, esc });
requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; }));
// &stat=1: fps dan kemajuan tiap 5 detik di konsol (mengukur kecepatan uji otomatis).
if (dev && params.get('stat') === '1') {
  let frames = 0;
  (function f() { frames++; requestAnimationFrame(f); })();
  setInterval(() => { console.log(`[stat] fps=${(frames / 5).toFixed(1)} round=${view?.round} seq=${G.lastSeq}`); frames = 0; }, 5000);
}
