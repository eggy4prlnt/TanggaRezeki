// online-check.mjs — uji online (Ruling R42) dengan beberapa browser headless terisolasi (Edge/Chrome, CDP) terhadap
// server Node sungguhan (server/main.mjs) yang dijalankan skrip ini sendiri (port 5203, SQLite di folder sementara,
// TR_DEV_HOOKS=1). Tiap "browser" punya --user-data-dir sendiri (localStorage/token terpisah).
//
// Skenario (berurutan; tiap langkah dicatat dengan waktu, screenshot ke tools/out/online/):
//  1. A (Yuyun) Buat Room → B (Budi) gabung lewat link ?room=KODE, C (Cici) lewat kode di menu. D mencoba nama
//     dipakai / password salah (pesan penolakan). Host ganti preset (klien melihatnya), properti nyala, tambah bot.
//  2. Mulai; semua browser "diklik" seperti manusia (LEMPAR DADU, tombol modal, OKE kartu besar R44). Beberapa giliran.
//     D membuka link di tengah game → masuk sebagai penonton (R47), menonton sampai akhir, dapat kursi di Main Lagi.
//  3. C refresh → kembali ke kursinya lewat token.
//  4. Server dimatikan di tengah game → semua melihat "Menyambung ulang…"; server dinyalakan lagi (DB sama) → semua
//     kembali ke kursinya, game lanjut.
//  5. Tab pemilik room A ditutup → setelah ±30 s "👑 Budi sekarang jadi host"; A dibuka lagi → kursinya kembali.
//  6. Akhir game (hook uji DEV near_end), layar akhir, 📸 Simpan Gambar, 📤 Bagikan, share.png.
//  7. Main Lagi → semua kembali ke lobby yang sama dengan pengaturan sama.
//  8. Mode lawan bot (tanpa server) tetap jalan.
// Pakai: node tools/online-check.mjs [--port=5203] [--out=tools/out/online]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), ''] : [a.slice(2, i), a.slice(i + 1)]; }));
const PORT = +(opt.port || 5203);
const BASE = `http://localhost:${PORT}/main.html`;
const OUT = resolve(opt.out || 'tools/out/online');
const W = 1600, H = 900, FPS = +(opt.fps || 1);
mkdirSync(OUT, { recursive: true });
const DL = join(OUT, 'downloads');
rmSync(DL, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });

const exe = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(p => existsSync(p));
if (!exe) { console.error('Browser tidak ditemukan'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now();
const ts = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6) + 's';
const log = (...a) => console.log(ts(), ...a);
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok, extra }); log(ok ? 'OK  ' : 'FAIL', name, extra); };
const browsers = [];

// Server sungguhan (proses terpisah supaya bisa dimatikan dan dinyalakan lagi dengan DB yang sama).
const DBDIR = mkdtempSync(join(tmpdir(), 'tr-online-db-'));
let server = null;
async function startServer() {
  server = spawn(process.execPath, ['server/main.mjs'], { stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: join(DBDIR, 'rooms.db'), TR_DEV_HOOKS: '1' } });
  server.stdout.on('data', d => process.stdout.write('    [server] ' + d));
  server.stderr.on('data', d => process.stdout.write('    [server!] ' + d));
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/healthz`)).ok) return; } catch {}
    await sleep(100);
  }
  throw new Error('server did not start');
}
async function stopServer() {
  if (!server) return;
  const p = server; server = null;
  const done = new Promise(r => p.once('exit', r));
  p.kill();   // Windows: TerminateProcess (seperti crash; simpanan tertunda ≤ 500 ms bisa hilang)
  await done;
}

// Klik otomatis "seperti manusia" di tiap halaman (dipasang sebelum skrip halaman, bertahan saat refresh).
// window.__hold = true → dialog keputusan (beli/sogok) dibiarkan terbuka (tangkis tetap dijawab).
// window.__holdCard = true → kartu besar Jurus/Nasib (R44) dibiarkan terbuka (giliran sendiri menunggu OKE, R46).
const DRIVER = `
  localStorage.setItem('tr.prefs.v1', JSON.stringify({ speed: 'fast', music: false, sfx: false, quality: 'low', chat: false }));
  window.__drive = false; window.__hold = false; window.__holdCard = false;
  setInterval(() => {
    if (!window.__drive) return;
    const $ = s => document.querySelector(s);
    if (!$('#netOverlay') || !$('#netOverlay').classList.contains('hidden')) return;
    if (!window.__holdCard && $('#cardDlg') && !$('#cardDlg').classList.contains('hidden')) { $('#cdOk')?.click(); return; }
    // Kasino (R48/R50): hasil sendiri → OKE; meja terbuka → "Nggak main" (DRIVER tidak menekan JUDI). Audit (R49): jawaban pertama.
    if ($('#casino') && !$('#casino').classList.contains('hidden')) { const b = $('#csOk') || $('#csSkip'); if (b) { b.click(); return; } }
    if ($('#audit .au-box.mine') && !$('#audit').classList.contains('hidden')) {
      const o = [...document.querySelectorAll('#audit .au-opt')].find(x => !x.disabled && !x.classList.contains('live'));
      if (o) { o.click(); return; }
    }
    const modal = $('#modal') && !$('#modal').classList.contains('hidden');
    if (modal) {
      const h3 = $('#mbox h3')?.textContent || '';
      if (window.__hold && !/diserang/i.test(h3)) return;
      const btns = [...document.querySelectorAll('#mbox button')];
      (btns[0])?.click();
      return;
    }
    const roll = $('#btnRoll');
    if (roll && !roll.disabled && !$('#hud').classList.contains('hidden')) roll.click();
  }, 900);
`;

class Page {
  constructor(name, wsUrl) { this.name = name; this.wsUrl = wsUrl; this.problems = []; this.logs = []; }
  async open() {
    const ws = this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    this.id = 0; this.waiting = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && this.waiting.has(m.id)) { const w = this.waiting.get(m.id); this.waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') this.problems.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled') {
        const t = m.params.args.map(a => a.value ?? a.description).join(' ');
        if (m.params.type === 'error') this.problems.push('console.error: ' + t);
        this.logs.push(`[${m.params.type}] ${t}`);
      }
    };
    ws.onclose = () => { for (const w of this.waiting.values()) w.rej(new Error('closed')); this.waiting.clear(); };
    await this.send('Runtime.enable'); await this.send('Page.enable');
    await this.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: DRIVER });
    await this.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL }).catch(() =>
      this.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL }));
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
  async go(url) {
    await this.send('Page.navigate', { url });
    await sleep(300);
    if (!(await this.until('!!window.__ready', 60000))) throw new Error(this.name + ': page not ready');
  }
  async until(expr, ms = 30000, every = 250) {
    const t = Date.now();
    for (;;) {
      let v; try { v = await this.ev(expr); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() - t > ms) return null;
      await sleep(every);
    }
  }
  async shot(file) {
    const s = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, file), Buffer.from(s.data, 'base64'));
    log(`  📷 ${this.name} → ${file}`);
  }
  async close() { try { await this.send('Page.close'); } catch {} try { this.ws.close(); } catch {} }
}

async function launch(name) {
  const profile = mkdtempSync(join(tmpdir(), `tr-online-${name}-`));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-compositing', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--window-size=${W},${H}`, 'about:blank'],
    { stdio: 'ignore' });
  let port = null;
  for (let i = 0; i < 150 && !port; i++) {
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) port = +readFileSync(f, 'utf8').split('\n')[0];
    else await sleep(100);
  }
  const b = { name, proc, profile, port };
  b.firstPage = async () => {
    let t = null;
    for (let i = 0; i < 50 && !t; i++) {
      t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page');
      if (!t) await sleep(100);
    }
    return new Page(name, t.webSocketDebuggerUrl).open();
  };
  b.newPage = async () => {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    return new Page(name, t.webSocketDebuggerUrl).open();
  };
  browsers.push(b);
  return b;
}

// Status ringkas halaman.
const STATUS = `(() => { const g = window.__game, s = g?.session, $ = q => document.querySelector(q);
  const vis = q => !!$(q) && !$(q).classList.contains('hidden');
  return { screen: g?.screen, owner: !!s?.isOwner, seat: s?.mySeat ?? null, code: s?.code ?? null,
    client: s?.client?.status ?? null,
    seq: g?.lastSeq ?? null, round: g?.state?.round ?? null, over: !!g?.state?.over,
    overlay: vis('#netOverlay') ? $('#netTitle').textContent : null,
    modal: vis('#modal') ? $('#mbox h3')?.textContent : null, menuMsg: vis('#menuMsg') ? $('#menuMsg').textContent : null,
    lobby: vis('#lobby'), end: !!$('#end') }; })()`;
const st = p => p.ev(STATUS);
// Unduhan baru: nama baru, atau nama sama dengan waktu ubah lebih baru (Chrome menimpa nama yang sama).
const snapDL = () => new Map(readdirSync(DL).map(f => [f, statSync(join(DL, f)).mtimeMs]));
const newDL = before => readdirSync(DL).find(f => f.endsWith('.png') && (!before.has(f) || statSync(join(DL, f)).mtimeMs > before.get(f)));

async function main() {
  await startServer();
  const [bA, bB, bC, bD] = await Promise.all(['A', 'B', 'C', 'D'].map(launch));
  let A = await bA.firstPage(), B = await bB.firstPage(), C = await bC.firstPage(), D = await bD.firstPage();
  const url = q => BASE + '?dev=1&fps=' + FPS + (q ? '&' + q : '');

  // ---------- 1. menu, buat room, gabung lewat link ----------
  await A.go(url());
  await A.shot('01-menu.png');
  // Menu dua langkah (R26): langkah 1 hanya pilihan; Buat Room → profil + konfirmasi.
  const shown = sel => `!document.querySelector('${sel}').classList.contains('hidden')`;
  check('menu step 1: Buat/Gabung choice shown, form hidden', await A.ev(`${shown('#menuMain')} && !(${shown('#menuForm')})`));
  await A.ev(`document.querySelector('#btnChooseCreate').click()`);
  check('menu step 2a: profile + Buat room button, no code field', await A.ev(
    `${shown('#menuForm')} && ${shown('#btnCreate')} && !!document.querySelector('#menuForm #inName') && document.querySelector('#codeFld').classList.contains('hidden')`));
  await A.ev(`(() => { document.querySelector('#inName').value = 'Yuyun'; document.querySelectorAll('#avatarRow button')[1].click();
    document.querySelectorAll('#colorRow button')[3].click(); document.querySelector('#btnCreate').click(); })()`);
  let t = Date.now();
  const code = await A.until(`window.__game.screen === 'lobby' && window.__game.session.code`, 60000);
  check('host creates room on the server', !!code, `code=${code} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  if (!code) throw new Error('no room');
  const urlNow = await A.ev('location.search');
  check('host URL carries ?room=CODE', urlNow.includes('room=' + code), urlNow);

  const joinAs = async (P, name, extra = '') => {
    await P.go(BASE + `?room=${code}&dev=1&fps=${FPS}${extra}`);
    const pre = await P.ev(`${shown('#menuForm')} && ${shown('#btnJoin')} && ${shown('#codeFld')} && document.querySelector('#inCode').value`);
    await P.ev(`(() => { document.querySelector('#inName').value = '${name}'; document.querySelector('#btnJoin').click(); })()`);
    return pre;
  };
  t = Date.now();
  const preB = await joinAs(B, 'Budi');
  check('?room=CODE opens step 2b (Gabung) with the code filled in', preB === code, preB);
  const okB = await B.until(`window.__game.screen === 'lobby'`, 45000);
  check('B joins via link → lobby', !!okB, `${((Date.now() - t) / 1000).toFixed(1)} s`);
  // C gabung lewat kode di menu (bukan link).
  await C.go(url());
  await C.ev(`document.querySelector('#btnChooseJoin').click()`);
  await C.ev(`(() => { document.querySelector('#inName').value = 'Cici'; document.querySelector('#inCode').value = '${code.toLowerCase()}';
    document.querySelector('#btnJoin').click(); })()`);
  check('C joins via code typed in the menu → lobby', !!(await C.until(`window.__game.screen === 'lobby'`, 45000)));

  // Penolakan: nama dipakai
  await joinAs(D, 'Budi');
  const rej1 = await D.until(`(() => { const m = document.querySelector('#menuMsg'); return !m.classList.contains('hidden') && m.textContent; })()`, 45000);
  check('reject nama_dipakai message', rej1 === 'Nama itu sudah dipakai di room ini', rej1);
  check('after reject the Gabung form stays open with the code', await D.ev(`${shown('#menuForm')} && ${shown('#btnJoin')} && document.querySelector('#inCode').value === '${code}'`));
  await D.shot('02-reject-name.png');

  // Host: preset, properti, password, bot
  await A.ev(`document.querySelector('#lbPresets button[data-p="normal"]').click()`);
  const seen = await B.until(`document.querySelector('#lbPresets button.on')?.dataset.p === 'normal' && document.querySelector('#lbSet button.on[data-k="size"]')?.textContent`, 10000);
  check('client sees host preset change (Normal)', seen === '150', `size=${seen}`);
  await A.ev(`document.querySelector('#lbSet button[data-k="property"][data-v="true"]').click()`);
  const prop = await C.until(`document.querySelector('#lbSet button.on[data-k="property"]')?.textContent === 'Nyala' && !document.querySelector('#lbPresets button.on')`, 10000);
  check('client sees custom setting (Properti Nyala, no preset highlighted)', !!prop);
  const roButtons = await C.ev(`[...document.querySelectorAll('#lbSet .seg button')].every(b => b.disabled) && [...document.querySelectorAll('#lbPresets button')].every(b => b.disabled)`);
  check('non-host settings are read-only', roButtons);
  await A.ev(`(() => { const i = document.querySelector('#lbPass'); i.value = 'rahasia'; i.dispatchEvent(new Event('change')); })()`);
  const pwView = await B.until(`document.querySelector('#lbSet .pw')?.textContent.includes('Pakai password') && document.body.innerHTML.includes('rahasia') === false`, 10000);
  check('client sees "🔒 Pakai password" and never the password itself', !!pwView);
  await joinAs(D, 'Dodi');
  const rej2 = await D.until(`(() => { const m = document.querySelector('#menuMsg'); return !m.classList.contains('hidden') && m.textContent; })()`, 45000);
  const pwField = await D.ev(`!document.querySelector('#inPass').classList.contains('hidden')`);
  check('reject password_salah message + password field shown', rej2 === 'Password salah' && pwField, rej2);
  await D.shot('03-reject-password.png');
  await A.ev(`(() => { const i = document.querySelector('#lbPass'); i.value = ''; i.dispatchEvent(new Event('change')); })()`);
  await A.ev(`document.querySelector('#lbSeats [data-add]').click()`);
  await A.ev(`(() => { document.querySelector('#lbChatIn').value = 'Halo semua!'; document.querySelector('#lbChatForm').requestSubmit(); })()`);
  await B.ev(`document.querySelector('#btnLobbyGo').click()`);   // Siap
  const chatSeen = await C.until(`document.querySelector('#lbChat').textContent.includes('Halo semua!')`, 10000);
  check('lobby chat reaches clients', !!chatSeen);
  const readySeen = await A.until(`document.querySelector('#lbSeats').textContent.includes('✅ Siap')`, 10000);
  check('host sees Budi ready', !!readySeen);
  await sleep(600);
  await A.shot('04-lobby-host.png');
  await B.shot('05-lobby-client.png');

  // ---------- 2. mulai + beberapa giliran ----------
  await A.ev(`document.querySelector('#btnLobbyGo').click()`);
  const started = await Promise.all([A, B, C].map(P => P.until(`window.__game.screen === 'game'`, 20000)));
  check('all three enter the game screen', started.every(Boolean));
  for (const P of [A, B, C]) await P.ev('window.__drive = true');
  await sleep(25000);
  const s2 = await Promise.all([A, B, C].map(st));
  check('turns are being played', s2.every(s => s.seq > 3), JSON.stringify(s2.map(s => [s.owner, s.seat, s.seq, s.round])));
  await B.shot('06-game-client.png');
  // R47: game sudah mulai → D masuk lewat link sebagai penonton
  await joinAs(D, 'Dodi');
  const specD = await D.until(`window.__game.screen === 'game' && window.__game.session.spectator && window.__game.session.mySeat === null
    && !document.querySelector('#specPill').classList.contains('hidden') && document.querySelector('#specPill').textContent`, 45000);
  check('late joiner via link watches as a spectator ("Kamu menonton")', /Kamu menonton/.test(specD || ''), specD);
  const dHud = await D.ev(`({ roll: getComputedStyle(document.querySelector('#btnRoll')).display, hand: document.querySelectorAll('#hand .card').length,
    players: window.__game.state.players.length })`);
  check('spectator has no dice/hand and is not a player', dHud.roll === 'none' && dHud.hand === 0 && dHud.players === 4, JSON.stringify(dHud));
  const dSeq = (await st(D)).seq;
  check('spectator keeps receiving state', !!(await D.until(`window.__game.lastSeq > ${dSeq}`, 30000)));
  const cnt = await A.until(`!document.querySelector('#specPill').classList.contains('hidden') && document.querySelector('#specPill').textContent`, 30000);
  check('players see the spectator count', /1/.test(cnt || ''), cnt);
  await D.shot('06b-spectator.png');

  // R50: tombol 🎰 JUDI di samping LEMPAR DADU, hanya di giliran sendiri sebelum melempar; meja terlihat penonton.
  await A.ev('window.__drive = false');
  await A.ev(`window.__game.session.client.conn.send({ type: 'DEV', op: 'casino' })`);   // semua koin ≥ 150
  const judiShown = `(() => { const b = document.querySelector('#btnJudi'); return !!b && !b.hidden && b.getBoundingClientRect().width > 0; })()`;
  const aTurn = await A.until(`window.__game.state.pending?.kind === 'turn' && window.__game.state.pending.p === window.__game.session.mySeat
    && window.__game.HUD.gateIdle() && !document.querySelector('#btnRoll').disabled`, 90000, 250);
  const judiA = aTurn && await A.until(judiShown, 8000);
  check('R50: JUDI button on own turn before rolling (not for the spectator)', !!judiA && !(await D.ev(judiShown)));
  if (judiA) {
    await A.shot('06c-judi-button.png');
    await A.ev(`document.querySelector('#btnJudi').click()`);
    const tbl = await D.until(`!document.querySelector('#casino').classList.contains('hidden') && !!document.querySelector('#casino .rtable')`, 15000);
    check('R50: roulette table opens live for the spectator', !!tbl);
    await A.until(`!!document.querySelector('#csSkip')`, 10000);
    await A.ev(`document.querySelector('#csSkip').click()`);
    const backA = await A.until(`window.__game.state.pending?.kind === 'turn' && window.__game.state.pending.gambled && window.__game.HUD.gateIdle()`, 10000);
    check('R50: "Nggak main" → same turn continues, JUDI used up', !!backA && !(await A.ev(judiShown)));
  }
  await A.ev('window.__drive = true');

  // ---------- 3. klien refresh → kembali lewat token ----------
  const seatC = (await st(C)).seat;
  t = Date.now();
  await C.send('Page.reload');
  await C.until('!!window.__ready', 30000);
  const backC = await C.until(`window.__game.screen === 'game' && String(window.__game.session?.mySeat)`, 45000);
  await C.ev('window.__drive = true');   // pengeklik otomatis mati lagi setelah halaman dimuat ulang
  check('client refresh rejoins its seat automatically', backC === String(seatC), `seat ${seatC} → ${backC} in ${((Date.now() - t) / 1000).toFixed(1)} s`);

  // ---------- 4. server mati di tengah game → semua menyambung lagi ----------
  await sleep(3000);
  const pre4 = await Promise.all([A, B, C].map(st));
  t = Date.now();
  await stopServer();
  const ovs = await Promise.all([A, B, C].map(P => P.until(`(() => { const o = document.querySelector('#netOverlay'); return !o.classList.contains('hidden') && document.querySelector('#netTitle').textContent; })()`, 20000, 150)));
  check('all players see "Menyambung ulang…" when the server dies', ovs.every(o => o === 'Menyambung ulang…'), `${JSON.stringify(ovs)} after ${((Date.now() - t) / 1000).toFixed(1)} s`);
  await B.shot('07-overlay-reconnecting.png');
  await sleep(2000);
  await startServer();
  t = Date.now();
  const back4 = await Promise.all([A, B, C].map(P => P.until(`window.__game.session.client.status === 'connected' && document.querySelector('#netOverlay').classList.contains('hidden') && String(window.__game.session.mySeat)`, 30000)));
  check('server restart: every tab reconnects to its own seat', back4.join() === pre4.map(s => String(s.seat)).join(), `${back4.join()} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  const seq4 = (await st(B)).seq;
  const cont4 = await B.until(`window.__game.lastSeq > ${seq4}`, 30000);
  const r4 = await st(B);
  check('game continues after the restart from the same round', !!cont4 && r4.round >= pre4[1].round, `round ${pre4[1].round} → ${r4.round}`);
  await sleep(1000);
  await B.shot('08-after-server-restart.png');

  // ---------- 5. tab pemilik room ditutup → "host" pindah ----------
  const seatA = (await st(A)).seat;
  check('A is the room owner', (await st(A)).owner);
  t = Date.now();
  await A.close();
  const passed = await B.until(`window.__game.session.isOwner`, 60000, 500);
  check('owner gone ±30 s → Budi becomes host', !!passed, `${((Date.now() - t) / 1000).toFixed(1)} s`);
  const toastLog = await C.until(`[...document.querySelectorAll('#logList li')].map(l => l.textContent).filter(x => /jadi host/.test(x)).join(' | ')`, 10000);
  check('"Budi sekarang jadi host" announced to others', (toastLog || '').includes('Budi sekarang jadi host'), toastLog);
  await C.shot('09-owner-passed.png');
  t = Date.now();
  A = await bA.newPage();
  await A.go(BASE + `?room=${code}&dev=1&fps=${FPS}`);
  await A.ev('window.__drive = true');
  const backA = await A.until(`window.__game.screen === 'game' && String(window.__game.session.mySeat)`, 60000);
  check('A reopens the invite link → back in its seat as a player', backA === String(seatA), `seat ${backA} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  const NEW = B, OTHER = C, OLD = A;

  // ---------- 6. akhir game ----------
  // Harness saja: majukan semua bidak ke dekat finis lewat host di halaman (supaya game selesai dalam waktu uji).
  await NEW.ev(`window.__game.session.client.conn.send({ type: 'DEV', op: 'near_end' })`);
  t = Date.now();
  const ended = await Promise.all([NEW, OTHER, OLD, D].map(P => P.until(`!!document.querySelector('#end')`, 400000)));
  check('end screen on all players and the spectator', ended.every(Boolean), `${((Date.now() - t) / 1000).toFixed(0)} s`);
  const fin = await NEW.ev(`window.__game.state.result.finishers.length + '/' + window.__game.state.players.length`);
  check('R45: game ends when 3 of 4 have finished', fin === '3/4', fin);
  await sleep(2500);
  await NEW.shot('12-end-host.png');
  await OLD.shot('13-end-client.png');
  // 📸 Simpan Gambar → unduhan
  const before6 = snapDL();
  await NEW.ev(`document.querySelector('#btnSaveImg').click()`);
  let file = null;
  for (let i = 0; i < 120 && !file; i++) { await sleep(250); file = newDL(before6); }
  check('📸 Simpan Gambar downloads tangga-rezeki-YYYYMMDD-HHmm.png', !!file && /^tangga-rezeki-\d{8}-\d{4}\.png$/.test(file), file);
  // 📤 Bagikan: cabang Web Share (distub) lalu fallback (canShare tidak ada) → unduh + salin link + toast
  const shareStub = await NEW.ev(`(async () => { const calls = []; const nav = navigator;
    Object.defineProperty(nav, 'canShare', { configurable: true, value: o => !!o.files });
    Object.defineProperty(nav, 'share', { configurable: true, value: async o => { calls.push(o.files.map(f => [f.name, f.type, f.size])); } });
    document.querySelector('#btnShareImg').click();
    for (let i = 0; i < 40 && !calls.length; i++) await new Promise(r => setTimeout(r, 100));
    return calls; })()`);
  check('📤 Bagikan uses navigator.share({files}) when canShare supports files', shareStub?.length === 1 && shareStub[0][0][1] === 'image/png', JSON.stringify(shareStub));
  const before7 = snapDL();
  const fb = await NEW.ev(`(async () => { const copied = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { copied.push(t); } } }); } catch {}
    await new Promise(r => setTimeout(r, 1500));
    document.querySelector('#btnShareImg').click();
    for (let i = 0; i < 40 && !copied.length; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    return { copied, toast: document.querySelector('#toasts')?.textContent }; })()`);
  let file2 = null;
  for (let i = 0; i < 120 && !file2; i++) { await sleep(250); file2 = newDL(before7); }
  check('📤 Bagikan fallback: download + link copied + toast', !!file2 && fb.copied[0] === new URL('./', BASE).href && /Gambar tersimpan, link disalin/.test(fb.toast || ''),
    `${file2} copied=${JSON.stringify(fb.copied)} toast="${fb.toast}"`);
  await NEW.shot('14-share-toast.png');
  // PNG langsung dari renderShareCard → tools/out/online/share.png
  const b64 = await NEW.ev(`(async () => { const { renderShareCard } = await import('/src/ui/sharecard.js');
    const d = window.__game.END.shareData(window.__game.state);
    const blob = await renderShareCard(d); const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192)); return btoa(s); })()`);
  writeFileSync(join(OUT, 'share.png'), Buffer.from(b64, 'base64'));
  if (file) writeFileSync(join(OUT, 'share-download.png'), readFileSync(join(DL, file)));
  log('  share.png bytes', Buffer.from(b64, 'base64').length);
  // 10 pemain dengan nama panjang + 4 penghargaan (tata letak terpadat)
  const b64b = await NEW.ev(`(async () => { const { renderShareCard } = await import('/src/ui/sharecard.js');
    const { PRESETS } = await import('/src/core/settings.js');
    const C = ['#e6194b','#3cb44b','#ffe119','#4363d8','#f58231','#911eb4','#46f0f0','#f032e6','#bcf60c','#fabebe'];
    const A = ['🙂','😎','🤠','🥳','😺','🐶','🐸','🐼','🦊','🤖'];
    const players = C.map((c, i) => ({ name: i === 3 ? 'Namanya Panjang Sekali Banget Pokoknya' : 'Pemain ' + (i + 1), avatar: A[i], color: c }));
    const blob = await renderShareCard({ ranking: players.map((_, p) => ({ p, total: 900 - p * 61 })), players, settings: PRESETS.seumur,
      awards: [0, 3, 5, 9].map((p, k) => ({ p, title: ['Korban Pinjol Sejati', 'Raja Orang Dalam', 'Dukun Kampung', 'Juragan Kos'][k], why: 'contoh alasan ' + k })),
      date: new Date(), link: new URL('./', location.href).href });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192)); return btoa(s); })()`);
  writeFileSync(join(OUT, 'share-10.png'), Buffer.from(b64b, 'base64'));

  // ---------- 7. Main Lagi ----------
  for (const P of [NEW, OTHER, OLD]) await P.ev('window.__drive = false');
  await OLD.ev(`document.querySelector('#btnAgain').click()`);          // klien dulu: menunggu host
  const waitA = await OLD.until(`window.__game.screen === 'lobby' && !document.querySelector('#lbWait').classList.contains('hidden')`, 5000);
  check('client Main Lagi before host → lobby with "Menunggu host…"', !!waitA);
  await OLD.shot('15-lobby-waiting.png');
  await NEW.ev(`document.querySelector('#btnAgain').click()`);
  const lobH = await NEW.until(`window.__game.screen === 'lobby' && window.__game.session.code`, 10000);
  const lobA = await OLD.until(`document.querySelector('#lbWait').classList.contains('hidden') && document.querySelector('#lbCode').textContent`, 10000);
  const noteO = await OTHER.until(`document.querySelector('#endNote')?.textContent.includes('membuka lobby')`, 10000);
  await OTHER.ev(`document.querySelector('#btnAgain').click()`);
  const lobO = await OTHER.until(`window.__game.screen === 'lobby' && document.querySelector('#lbCode').textContent`, 10000);
  check('Main Lagi → everyone in the same lobby (same code)', lobH === code && lobA === code && lobO === code, `${lobH} ${lobA} ${lobO}; note=${!!noteO}`);
  const sameSet = await OLD.ev(`document.querySelector('#lbSet button.on[data-k="size"]').textContent + '/' + document.querySelector('#lbSet button.on[data-k="property"]').textContent`);
  check('same settings in the new lobby', sameSet === '150/Nyala', sameSet);
  await D.ev(`document.querySelector('#btnAgain').click()`);
  const dSeat = await D.until(`window.__game.screen === 'lobby' && !window.__game.session.spectator && window.__game.session.mySeat`, 15000);
  check('R47: Main Lagi gives the spectator a free seat', dSeat >= 1, `seat ${dSeat}`);
  await D.shot('16b-spectator-seated.png');
  await sleep(500);
  await NEW.shot('16-lobby-again-host.png');

  // ---------- 8. mode lawan bot tetap lokal ----------
  for (const P of [NEW, OTHER, OLD, D]) for (const pr of P.problems) check(`no page errors (${P.name})`, false, pr);
  for (const P of [NEW, OTHER, OLD, D]) { P.problems = []; await P.close(); }
  try { bD.proc.kill(); } catch {}
  const Bot = await bA.newPage();
  await Bot.go(BASE + '?dev=1&fps=' + FPS);
  await Bot.ev(`document.querySelector('#btnBotMode').click()`);
  await sleep(500);
  await Bot.ev(`document.querySelector('#btnStart').click()`);
  const botOn = await Bot.until(`window.__game.screen === 'game'`, 20000);
  await Bot.ev('window.__drive = true');
  const bseq = await Bot.until(`window.__game.lastSeq > 6 && window.__game.lastSeq`, 90000);
  check('bot mode starts and plays (no server involved)', !!botOn && !!bseq, `seq ${bseq}`);
  await Bot.shot('17-bot-mode.png');
  for (const pr of Bot.problems) check('no page errors (bot mode)', false, pr);

  for (const P of [A, B, C, D]) for (const pr of P.problems) check(`no page errors (${P.name})`, false, pr);
}

try { await main(); } catch (e) { check('scenario crashed', false, e.stack); }
for (const b of browsers) { try { b.proc.kill(); } catch {} }
await stopServer();
await sleep(500);
const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} OK`);
if (bad.length) { for (const r of bad) console.log('FAIL', r.name, r.extra); process.exit(1); }
