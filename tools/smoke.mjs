// smoke.mjs — buka satu halaman di Edge/Chrome headless lewat CDP, kumpulkan error, simpan screenshot.
// Pakai: node tools/smoke.mjs <url> <out.png> [--w=1600 --h=900 --wait=ms --until=<selector> --timeout=ms --log]
// --until: setelah siap, tunggu sampai document.querySelector(selector) ada (mis. '#end' = layar akhir game) dalam
// --timeout ms (bawaan 600000); tidak tercapai = gagal. --log: cetak console.log halaman.
// Keluar dengan kode 1 bila ada exception halaman (Runtime.exceptionThrown), console.error,
// atau halaman tidak memberi tanda siap (window.__ready) dalam batas waktu. Error jaringan (Log) hanya dicetak. Node 24 (WebSocket global).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const [url, outPng] = args;
if (!url || !outPng){ console.error('Pakai: node tools/smoke.mjs <url> <out.png> [--w=1600 --h=900 --wait=1500]'); process.exit(2); }
const W = +(opt.w || 1600), H = +(opt.h || 900), SETTLE = +(opt.wait || 1500), READY_MS = 30000;
const UNTIL = opt.until || null, UNTIL_MS = +(opt.timeout || 600000), LOG = 'log' in opt;

const CANDIDATES = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const exe = CANDIDATES.find(p => existsSync(p));
if (!exe){ console.error('Browser tidak ditemukan (set BROWSER=path).'); process.exit(2); }

const profile = mkdtempSync(join(tmpdir(), 'tr-smoke-'));
const browser = spawn(exe, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let exitCode = 0;
const problems = [], warnings = [];   // warnings (mis. 404 favicon) dicetak, tidak menggagalkan

async function devtoolsPort(){
  const f = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150; i++){
    if (existsSync(f)){ const [port] = readFileSync(f, 'utf8').split('\n'); if (port) return +port; }
    await sleep(100);
  }
  throw new Error('DevToolsActivePort tidak muncul');
}

async function main(){
  const port = await devtoolsPort();
  let page = null;
  for (let i = 0; i < 50 && !page; i++){
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = list.find(t => t.type === 'page');
    if (!page) await sleep(100);
  }
  if (!page) throw new Error('tab halaman tidak ditemukan');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => {
    const k = ++id; waiting.set(k, { res, rej }); ws.send(JSON.stringify({ id: k, method, params }));
  });
  let loaded = false;
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)){ const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown'){
      const d = m.params.exceptionDetails;
      problems.push(`EXCEPTION: ${d.exception?.description || d.text} @ ${d.url || ''}:${d.lineNumber}`);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'log' && (LOG || String(m.params.args[0]?.value ?? '').startsWith('[game]'))){
      console.log('  page:', m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error'){
      problems.push('console.error: ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error'){
      warnings.push(`log error: ${m.params.entry.text} ${m.params.entry.url || ''}`);
    } else if (m.method === 'Page.loadEventFired') loaded = true;
  };

  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  const t0 = Date.now();
  while (!loaded && Date.now() - t0 < READY_MS) await sleep(100);
  let ready = false;
  while (Date.now() - t0 < READY_MS){
    const r = await send('Runtime.evaluate', { expression: '!!window.__ready', returnByValue: true });
    if (r.result.value){ ready = true; break; }
    await sleep(200);
  }
  if (!ready) problems.push('halaman tidak memberi tanda siap (window.__ready) dalam ' + READY_MS / 1000 + ' detik');
  if (ready && UNTIL){
    const t1 = Date.now();
    let hit = false;
    while (Date.now() - t1 < UNTIL_MS && !problems.some(p => p.startsWith('EXCEPTION'))){
      const r = await send('Runtime.evaluate', { expression: '!!document.querySelector(' + JSON.stringify(UNTIL) + ')', returnByValue: true });
      if (r.result.value){ hit = true; break; }
      await sleep(1000);
    }
    const secs = ((Date.now() - t1) / 1000).toFixed(1);
    if (hit) console.log('until ' + UNTIL + ' tercapai setelah ' + secs + ' s');
    else problems.push('until ' + UNTIL + ' TIDAK tercapai dalam ' + secs + ' s');
  }
  await sleep(SETTLE);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  mkdirSync(dirname(resolve(outPng)), { recursive: true });
  writeFileSync(outPng, Buffer.from(shot.data, 'base64'));
  console.log('screenshot →', outPng);
  ws.close();
}

try { await main(); }
catch (e){ problems.push('SMOKE GAGAL: ' + e.message); }
finally {
  browser.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
warnings.forEach(w => console.warn('peringatan:', w));
if (problems.length){ exitCode = 1; problems.forEach(p => console.error(p)); }
else console.log('OK: tanpa exception / console.error');
process.exit(exitCode);
