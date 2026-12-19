// guide-check.mjs — cek Panduan Simbol & keterangan sorot di browser headless (Edge/Chrome, CDP).
//  1. Menu (tanpa room): panduan umum, semua tab.
//  2. Game pengaturan dasar (dev auto &basic=1): hanya tab dasar.
//  3. Game Seumur Hidup (dev auto): tab Rezeki/Properti/Pensiun & Generasi/Skor; screenshot tiap tab;
//     sorot mouse sungguhan (pointermove di kanvas) sampai menemukan petak properti dan petak KPR → screenshot tooltip.
// Pakai: node tools/guide-check.mjs [--url=http://localhost:5180/main.html] [--out=tools/out/guide]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const i = a.indexOf('='); return [a.slice(2, i), a.slice(i + 1)]; }));
const BASE = opt.url || 'http://localhost:5180/main.html', OUT = resolve(opt.out || 'tools/out/guide');
mkdirSync(OUT, { recursive: true });
const exe = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(p => existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], problems = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(ok ? 'OK  ' : 'FAIL', name, extra); };

const profile = mkdtempSync(join(tmpdir(), 'tr-guide-'));
const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1600,900', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const k = ++id; waiting.set(k, { res, rej }); ws.send(JSON.stringify({ id: k, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (expr, ms = 30000) => { const t = Date.now(); for (;;) { let v = null; try { v = await ev(expr); } catch {} if (v) return v; if (Date.now() - t > ms) return null; await sleep(250); } };
const shot = async f => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(OUT, f), Buffer.from(s.data, 'base64')); console.log('  📷', join(OUT, f)); };
const go = async q => { await send('Page.navigate', { url: BASE + q }); await sleep(300); if (!(await until('!!window.__ready', 30000))) throw new Error('not ready ' + q); };
const TABS = `[...document.querySelectorAll('#guide .gtabs button')].map(b => b.dataset.t).join(',')`;
const openGuide = async (tab = 'petak') => { await ev(`document.querySelector('#guide').classList.add('hidden')`); await ev(`document.querySelector('#btnGuide').click()`);
  if (tab !== 'petak') await ev(`document.querySelector('#guide .gtabs button[data-t="${tab}"]').click()`); await sleep(300); };
const guideText = `document.querySelector('#guide .gbody').textContent`;

// Sorot mouse sungguhan (pointermove di kanvas) di tengah petak-petak `tiles` sampai tooltip berisi `needle`.
// Posisi layar petak dari board3d.tileScreen (alat uji); raycast + tooltip tetap jalur aslinya.
const HOVER = (tiles, needle) => `(async () => {
  const B3 = await import('/src/ui/board3d.js');
  const cv = document.querySelector('#scene canvas'), tip = document.querySelector('#tip3d');
  const raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  for (const n of ${JSON.stringify(tiles)}) {
    const { x, y } = B3.tileScreen(n);
    cv.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
    await raf(); await raf();
    if (!tip.classList.contains('hidden') && tip.innerText.includes(${JSON.stringify(needle)})) return { n, x, y, text: tip.innerText };
  }
  return null; })()`;

async function main() {
  let port = null;
  for (let i = 0; i < 150 && !port; i++) { const f = join(profile, 'DevToolsActivePort'); if (existsSync(f)) port = +readFileSync(f, 'utf8').split('\n')[0]; else await sleep(100); }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('log error: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });

  // 1. menu
  await go('?dev=1');
  await openGuide();
  const menuTabs = await ev(TABS);
  check('menu: panduan umum, semua tab', menuTabs === 'petak,ular,jurus,nasib,rezeki,properti,pensiun,skor,aturan', menuTabs);
  await openGuide('jurus');
  const mj = await ev(guideText);
  check('menu: Santet untuk ketiga intensitas', /4 \(Santai\) \/ 6 \(Normal\) \/ 8 \(Brutal\)/.test(mj));
  await shot('01-menu-jurus.png');

  // 2. Pengaturan dasar (dulu preset Kilat, R51)
  await go('?dev=1&auto=1&basic=1&delay=3000');
  await until(`window.__game.screen === 'game'`, 30000);
  await openGuide();
  const kTabs = await ev(TABS);
  check('Dasar: hanya tab dasar', kTabs === 'petak,ular,jurus,nasib,aturan', kTabs);
  const kp = await ev(guideText);
  check('Dasar: papan 100, tanpa properti/KPR', kp.includes('(100 petak)') && !kp.includes('Petak Properti') && !kp.includes('Petak KPR'));
  await shot('02-dasar-petak.png');
  await openGuide('jurus');
  check('Dasar (Normal): Santet mundur 6', (await ev(guideText)).includes('Lawan mundur 6 petak'));

  // 3. Seumur Hidup
  await go('?dev=1&auto=1&preset=seumur&delay=150');
  await until(`window.__game.screen === 'game'`, 30000);
  await sleep(25000);                                   // beberapa ronde: ada properti/rumah terbeli
  await openGuide();
  const sTabs = await ev(TABS);
  check('Seumur: semua tab mekanik', sTabs === 'petak,ular,jurus,nasib,rezeki,properti,pensiun,skor,aturan', sTabs);
  const n = { petak: '(200 petak)', ular: 'Tangga (naik)', jurus: 'Intensitas: Normal', nasib: 'Arisan Dadakan', rezeki: 'Modal awal',
    properti: 'Properti di papan ini', pensiun: 'Syarat Lengkap', skor: 'Syarat pensiun', aturan: 'Senggolan' };
  let i = 3;
  for (const [t, needle] of Object.entries(n)) {
    await openGuide(t);
    const txt = await ev(guideText);
    check(`Seumur tab ${t}`, txt.includes(needle), needle);
    await shot(`${String(i++).padStart(2, '0')}-seumur-${t}.png`);
  }
  await ev(`document.querySelector('#guide').classList.add('hidden')`);
  // sorot: matikan ikut-bidak, reset kamera supaya papan diam
  await ev(`(() => { const f = document.querySelector('#camFollow'); if (f.classList.contains('on')) f.click(); document.querySelector('#camReset').click(); })()`);
  await sleep(800);
  const owned = await ev(`Object.keys(window.__game.state.owners).length`);
  const board = await ev(`(async () => { const { getBoard } = await import('/src/core/boards.js'); const b = getBoard(200); return { props: b.properties.map(p => p.tile), kpr: b.kpr }; })()`);
  const ownedTiles = await ev(`Object.keys(window.__game.state.owners).map(Number)`);
  const hp = await ev(HOVER(owned ? ownedTiles : board.props, owned ? 'Milik' : 'Properti:'));
  check(`hover petak properti (${owned ? 'ada pemilik' : 'belum ada pemilik'})`, !!hp && /Harga|harga/.test(hp.text) && /sewa/.test(hp.text), hp ? hp.text.replace(/\n/g, ' ⏎ ') : 'tidak ketemu');
  if (hp) await shot(`${String(i++).padStart(2, '0')}-hover-properti.png`);
  const hk = await ev(HOVER(board.kpr, 'Petak KPR'));
  check('hover petak KPR', !!hk && hk.text.includes('beli rumah seharga'), hk ? hk.text.replace(/\n/g, ' ⏎ ') : 'tidak ketemu');
  if (hk) await shot(`${String(i++).padStart(2, '0')}-hover-kpr.png`);
  ws.close();
}

try { await main(); } catch (e) { problems.push('GAGAL: ' + e.message); }
finally { proc.kill(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
problems.forEach(p => console.error(p));
const ok = results.length && results.every(Boolean) && !problems.length;
console.log(ok ? `OK: ${results.length}/${results.length}` : `FAIL: ${results.filter(Boolean).length}/${results.length} lulus, ${problems.length} masalah`);
process.exit(ok ? 0 : 1);
