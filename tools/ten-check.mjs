// ten-check.mjs — uji 10 peserta (Task 14 Step 3): 1 host + 4 klien (5 browser headless terisolasi, PeerJS cloud
// sungguhan) + 5 bot, preset Kilat, sampai layar akhir. Sekaligus mengukur durasi nyata satu game.
//
// "Manusia" disimulasikan pengeklik otomatis: LEMPAR DADU diklik setelah jeda pikir acak 2–5 detik sejak tombolnya
// aktif; dialog (tangkis) dijawab tombol pertama setelah 1,5 detik. Pengeklik tidak memakai kartu Jurus (bot memakai).
// Prefs pemain: kecepatan animasi Normal (bawaan), musik/sfx mati, grafis Rendah. Durasi dihitung dari klik MULAI
// sampai #end tampil di layar host; giliran dihitung dari event 'turn' di host.
// Pakai: node tools/ten-check.mjs [--url=http://localhost:5180/main.html] [--out=tools/out/ten] [--think=2000-5000]
//        [--speed=normal|fast] [--timeout=min]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), ''] : [a.slice(2, i), a.slice(i + 1)]; }));
const BASE = opt.url || 'http://localhost:5180/main.html', OUT = resolve(opt.out || 'tools/out/ten');
const [TH0, TH1] = (opt.think || '2000-5000').split('-').map(Number);
const SPEED = opt.speed || 'normal', TIMEOUT_MIN = +(opt.timeout || 75);
const W = 1600, H = 900;
mkdirSync(OUT, { recursive: true });
const exe = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(p => existsSync(p));
if (!exe) { console.error('Browser tidak ditemukan'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(7) + 's', ...a);
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok, extra }); log(ok ? 'OK  ' : 'FAIL', name, extra); };
const procs = [];

const DRIVER = `
  localStorage.setItem('tr.prefs.v1', JSON.stringify({ speed: '${SPEED}', music: false, sfx: false, quality: 'low', chat: true }));
  window.__drive = false; window.__clicks = 0;
  let rollSeen = 0, rollWait = 0, modalSeen = 0;
  setInterval(() => {
    if (!window.__drive) return;
    const $ = s => document.querySelector(s), now = Date.now();
    if (!$('#netOverlay') || !$('#netOverlay').classList.contains('hidden')) return;
    const modal = $('#modal') && !$('#modal').classList.contains('hidden');
    if (modal) {
      if (!modalSeen) modalSeen = now;
      if (now - modalSeen < 1500) return;
      modalSeen = 0;
      document.querySelector('#mbox button')?.click();
      return;
    }
    modalSeen = 0;
    const roll = $('#btnRoll');
    if (roll && !roll.disabled && !$('#hud').classList.contains('hidden')) {
      if (!rollSeen) { rollSeen = now; rollWait = ${TH0} + Math.random() * ${TH1 - TH0}; }
      if (now - rollSeen >= rollWait) { roll.click(); window.__clicks++; rollSeen = 0; }
    } else rollSeen = 0;
  }, 200);
`;

class Page {
  constructor(name, wsUrl) { this.name = name; this.wsUrl = wsUrl; this.problems = []; this.peerMisses = 0; }
  async open() {
    const ws = this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    this.id = 0; this.waiting = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && this.waiting.has(m.id)) { const w = this.waiting.get(m.id); this.waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') this.problems.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        const t = m.params.args.map(a => a.value ?? a.description).join(' ');
        if (/ERROR PeerJS:.*Could not connect to peer/.test(t)) this.peerMisses++;
        else this.problems.push('console.error: ' + t);
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/peerjs|0\.peerjs\.com/i.test(m.params.entry.url || ''))
        this.problems.push('log error: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    };
    ws.onclose = () => { for (const w of this.waiting.values()) w.rej(new Error('closed')); this.waiting.clear(); };
    await this.send('Runtime.enable'); await this.send('Page.enable'); await this.send('Log.enable');
    await this.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: DRIVER });
    return this;
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      if (this.ws.readyState !== 1) return rej(new Error('ws closed'));
      const k = ++this.id; this.waiting.set(k, { res, rej }); this.ws.send(JSON.stringify({ id: k, method, params }));
    });
  }
  async ev(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`${this.name}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  }
  async go(url) { await this.send('Page.navigate', { url }); await sleep(300); if (!(await this.until('!!window.__ready', 60000))) throw new Error(this.name + ': not ready'); }
  async until(expr, ms = 30000, every = 500) {
    const t = Date.now();
    for (;;) { let v = null; try { v = await this.ev(expr); } catch {} if (v) return v; if (Date.now() - t > ms) return null; await sleep(every); }
  }
  async shot(file) { const s = await this.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(OUT, file), Buffer.from(s.data, 'base64')); log(`  📷 ${join(OUT, file)}`); }
}

async function launch(name) {
  const profile = mkdtempSync(join(tmpdir(), `tr-ten-${name}-`));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-compositing', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
  procs.push(proc);
  let port = null;
  for (let i = 0; i < 150 && !port; i++) { const f = join(profile, 'DevToolsActivePort'); if (existsSync(f)) port = +readFileSync(f, 'utf8').split('\n')[0]; else await sleep(100); }
  let t = null;
  for (let i = 0; i < 50 && !t; i++) { t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'); if (!t) await sleep(100); }
  return new Page(name, t.webSocketDebuggerUrl).open();
}

async function main() {
  const NAMES = ['Yuyun', 'Budi', 'Cici', 'Dodi', 'Euis'];
  const pages = await Promise.all(NAMES.map(launch));
  const [A, ...clients] = pages;
  // host: fps 10 (animasinya menentukan jeda bot); klien: fps 2 (hemat CPU; tween tetap berbasis waktu)
  await A.go(BASE + '?dev=1&fps=10');
  await A.ev(`(() => { document.querySelector('#btnChooseCreate').click(); document.querySelector('#inName').value = 'Yuyun'; document.querySelector('#btnCreate').click(); })()`);
  const code = await A.until(`window.__game.screen === 'lobby' && window.__game.session.code`, 60000);
  check('host membuat room', !!code, code);
  if (!code) throw new Error('no room');
  await A.ev(`document.querySelector('#lbPresets button[data-p="kilat"]').click()`);
  for (const [i, P] of clients.entries()) {
    await P.go(BASE + `?room=${code}&dev=1&fps=2`);
    await P.ev(`(() => { document.querySelector('#inName').value = '${NAMES[i + 1]}'; document.querySelector('#btnJoin').click(); })()`);
    const ok = await P.until(`window.__game.screen === 'lobby'`, 60000);
    check(`${NAMES[i + 1]} gabung lewat link`, !!ok);
    await P.ev(`document.querySelector('#btnLobbyGo').click()`);   // siap
  }
  for (let i = 0; i < 5; i++) { await A.ev(`document.querySelector('#lbSeats [data-add]')?.click()`); await sleep(400); }
  await A.until(`document.querySelectorAll('#lbSeats .bd.ok').length === 4 && document.querySelectorAll('#lbSeats li').length === 10`, 15000);
  const lobbyInfo = await A.ev(`({ rows: [...document.querySelectorAll('#lbSeats li')].map(li => li.innerText.replace(/\\s+/g, ' ').trim()),
    preset: document.querySelector('#lbPresets button.on')?.dataset.p })`);
  check('lobby: 10 kursi (host + 4 klien siap + 5 bot), preset Kilat', lobbyInfo.rows.length === 10 && lobbyInfo.preset === 'kilat',
    JSON.stringify(lobbyInfo));
  await A.shot('01-lobby-10.png');

  await A.ev(`(() => { window.__turns = 0; window.__game.session.on('state', m => { window.__turns += (m.events || []).filter(e => e.type === 'turn').length; }); })()`);
  await A.ev(`document.querySelector('#btnLobbyGo').click()`);
  const tStart = Date.now();
  const inGame = await Promise.all(pages.map(P => P.until(`window.__game.screen === 'game'`, 30000)));
  check('kelima browser masuk layar game', inGame.every(Boolean));
  for (const P of pages) await P.ev('window.__drive = true');
  const settings = await A.ev(`JSON.stringify(window.__game.state.settings)`);
  log('settings', settings);

  let shotMid = false, last = 0;
  for (;;) {
    const s = await A.ev(`({ end: !!document.querySelector('#end') && window.__game.screen === 'end', round: window.__game.state?.round, turns: window.__turns,
      over: !!window.__game.state?.over, pos: window.__game.state?.players.map(p => p.pos) })`).catch(() => null);
    const min = (Date.now() - tStart) / 60000;
    if (s && Date.now() - last > 60000) { last = Date.now(); log(`menit ${min.toFixed(1)} · ronde ${s.round} · giliran ${s.turns} · posisi ${s.pos?.join(',')}`); }
    if (!shotMid && min > 3) { shotMid = true; await A.shot('02-game-host.png'); await clients[1].shot('03-game-client.png'); }
    if (s?.end) break;
    if (min > TIMEOUT_MIN) { check('game selesai sebelum batas waktu uji', false, `${TIMEOUT_MIN} menit`); break; }
    await sleep(2000);
  }
  const ms = Date.now() - tStart;
  const fin = await A.ev(`({ round: window.__game.state.round, turns: window.__turns, reason: window.__game.state.result?.reason,
    winner: window.__game.state.players[window.__game.state.result?.winner]?.name, bots: window.__game.state.players.filter(p => p.bot).length,
    humans: window.__game.state.players.filter(p => !p.bot).length, autopilot: window.__game.state.players.filter(p => p.autopilot).map(p => p.name),
    elapsedMs: window.__game.state.elapsedMs })`);
  const endAll = await Promise.all(clients.map(P => P.until(`!!document.querySelector('#end') && window.__game.screen === 'end'`, 60000)));
  check('host sampai layar akhir', !!fin.reason, JSON.stringify(fin));
  check('keempat klien sampai layar akhir', endAll.every(Boolean));
  await sleep(1500);
  await A.shot('04-end-host.png'); await clients[0].shot('05-end-client.png');
  const clicks = await Promise.all(pages.map(P => P.ev('window.__clicks')));
  const mm = Math.floor(ms / 60000), ss = Math.round((ms % 60000) / 1000);
  log(`DURASI: ${mm} mnt ${ss} dtk (${(ms / 1000).toFixed(0)} s) · ${fin.turns} giliran · ${fin.round} ronde · ${(ms / 1000 / Math.max(1, fin.turns)).toFixed(1)} s/giliran · klik dadu manusia ${clicks.join('/')}`);
  writeFileSync(join(OUT, 'result.json'), JSON.stringify({ ms, ...fin, clicks, think: [TH0, TH1], speed: SPEED, code }, null, 2));
  for (const P of pages) {
    check(`tanpa error halaman (${P.name})`, P.problems.length === 0, P.problems.slice(0, 3).join(' | ') + (P.peerMisses ? ` peerMisses=${P.peerMisses}` : ''));
  }
}

try { await main(); } catch (e) { check('skenario', false, e.stack); }
finally { for (const p of procs) { try { p.kill(); } catch {} } }
const bad = results.filter(r => !r.ok);
console.log(bad.length ? `FAIL ${bad.length}/${results.length}` : `OK ${results.length}/${results.length}`);
process.exit(bad.length ? 1 : 0);
