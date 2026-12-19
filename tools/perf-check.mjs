// perf-check.mjs — ukur beban render tiap level grafis (R30). Server statis sendiri di port 5203, Edge/Chrome headless
// lewat CDP (swiftshader = GPU lemah, mirip laptop kentang), 1600×900, mode dev auto (?dev=1&auto=1).
// Untuk tiap level (low/medium/high) × papan (100 = pengaturan dasar, 150 = normal, 200 = seumur):
//   idle   — bot "berpikir" 10 menit (&delay=600000): papan diam, hanya hiasan/HUD yang bergerak
//   active — game bot sungguhan dengan animasi normal (&instant=0&speed=1&delay=900)
// dicatat: renderer.info (draw call, segitiga, geometri, tekstur), frame dirender per detik, waktu frame (selang rAF)
// rata-rata + p95, biaya JS per frame, dan CPU semua proses browser (SystemInfo.getProcessInfo) selama jendela ukur.
// Math.random dan crypto.getRandomValues diganti PRNG berbenih supaya hiasan + jalannya game sama tiap run.
// Screenshot keadaan idle (kamera awal) → tools/out/perf/<tag>-<level>-<papan>.png. --tips: sampel tooltip di grid
// layar (untuk membandingkan perilaku tooltip sebelum/sesudah).
// Pakai: node tools/perf-check.mjs [--tag=after] [--levels=low,medium,high] [--boards=100,200] [--window=6000] [--tips]
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), ''] : [a.slice(2, i), a.slice(i + 1)]; }));
const TAG = opt.tag || 'run', LEVELS = (opt.levels || 'low,medium,high').split(','), BOARDS = (opt.boards || '100,200').split(',').map(Number);
const WIN = +(opt.window || 6000), TIPS = 'tips' in opt, PHASES = (opt.phases || 'idle,active').split(',');
const PORT = 5203, W = 1600, H = 900;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tools/out/perf');
mkdirSync(OUT, { recursive: true });
const PRESET = { 100: 'normal&basic=1', 150: 'normal', 200: 'seumur' };

// ── server statis (hanya port 5203) ──
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = resolve(ROOT, '.' + (p.endsWith('/') ? p + 'index.html' : p));
  if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(f));
});
await new Promise((ok, bad) => { server.once('error', bad); server.listen(PORT, '127.0.0.1', ok); });

const exe = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(p => existsSync(p));
if (!exe) { console.error('Browser tidak ditemukan'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'tr-perf-'));
const browser = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const problems = [];

// PRNG berbenih + prefs (level dari ?q=) sebelum skrip halaman berjalan
const INJECT = `(() => {
  let s = 0x9e3779b9;
  const r = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  Math.random = r;
  const orig = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = a => { if (a instanceof Uint32Array) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(r() * 4294967296); return a; } return orig(a); };
  const q = new URLSearchParams(location.search).get('q');
  if (q) localStorage.setItem('tr.prefs.v1', JSON.stringify({ quality: q, music: false, sfx: false }));
})()`;

async function cdp(wsUrl, onEvent = () => {}) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
    onEvent(m);
  };
  return { ws, send: (method, params = {}) => new Promise((res, rej) => { const k = ++id; waiting.set(k, { res, rej }); ws.send(JSON.stringify({ id: k, method, params })); }) };
}
const stat = a => {
  if (!a.length) return { avg: 0, p95: 0 };
  const s = [...a].sort((x, y) => x - y);
  return { avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2), p95: +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(2) };
};

async function main() {
  let port = null;
  for (let i = 0; i < 150 && !port; i++) {
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) port = +readFileSync(f, 'utf8').split('\n')[0]; else await sleep(100);
  }
  const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const bro = await cdp(ver.webSocketDebuggerUrl);
  const cpu = async () => (await bro.send('SystemInfo.getProcessInfo')).processInfo.reduce((a, p) => a + p.cpuTime, 0);
  let page = null;
  for (let i = 0; i < 50 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    if (!page) await sleep(100);
  }
  const { send } = await cdp(page.webSocketDebuggerUrl, m => {
    if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  });
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });

  const results = [];
  for (const size of BOARDS) for (const level of LEVELS) for (const phase of PHASES) {
    const q = phase === 'idle' ? '&delay=600000&speed=1&instant=0' : '&delay=900&speed=1&instant=0';
    const url = `http://127.0.0.1:${PORT}/main.html?dev=1&auto=1&bots=3&preset=${PRESET[size]}&q=${level}${q}`;
    await send('Page.navigate', { url });
    await sleep(500);
    for (let i = 0; i < 300 && !(await ev(`!!(window.__ready && window.__game && window.__game.screen === 'game')`)); i++) await sleep(100);
    await sleep(phase === 'idle' ? 6000 : 3000);                    // idle: tunggu giliran pertama + kamera tenang
    await ev(`window.__game.B.perfProbe('start')`);
    const c0 = await cpu(), t0 = Date.now();
    await sleep(WIN);
    const c1 = await cpu(), secs = (Date.now() - t0) / 1000;
    const p = await ev(`window.__game.B.perfProbe('stop')`);
    const iv = p.ticks.slice(1).map((t, i) => t - p.ticks[i]);
    const r = {
      size, level, phase, calls: p.calls, triangles: p.triangles, geometries: p.geometries, textures: p.textures, programs: p.programs,
      objects: p.objects, pixelRatio: p.pixelRatio, buffer: p.buffer.join('×'), antialias: p.antialias,
      renderedFps: +(p.renders.length / secs).toFixed(1), frame: stat(iv), jsPerFrame: stat(p.renders.map(x => x[1])),
      cpuPct: +((c1 - c0) / secs * 100).toFixed(0),
    };
    if (process.env.POKES) console.log(p.pokes);
    results.push(r);
    console.log(`${size} ${level.padEnd(6)} ${phase.padEnd(6)} calls=${r.calls} tris=${r.triangles} geo=${r.geometries} tex=${r.textures} obj=${r.objects} ` +
      `fps=${r.renderedFps} frame=${r.frame.avg}/${r.frame.p95}ms js=${r.jsPerFrame.avg}/${r.jsPerFrame.p95}ms cpu=${r.cpuPct}% ` +
      `buf=${r.buffer} aa=${r.antialias}`);
    if (phase === 'idle') {
      await ev(`(() => { window.__game.B.setFollow(false); window.__game.B.resetCam(); })()`);
      await sleep(1500);
      const s = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(OUT, `${TAG}-${level}-${size}.png`), Buffer.from(s.data, 'base64'));
      if (TIPS) {
        const tips = [];
        for (let y = 60; y < H - 40; y += 45) for (let x = 40; x < W - 30; x += 60) {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
          await sleep(60);
          tips.push(await ev(`(() => { const t = document.querySelector('#tip3d'); return !t || t.classList.contains('hidden') ? '' : t.innerText.split('\\n')[0]; })()`));
        }
        writeFileSync(join(OUT, `${TAG}-tips-${level}-${size}.json`), JSON.stringify(tips));
        console.log(`  tooltip: ${tips.filter(Boolean).length}/${tips.length} titik grid kena`);
      }
    }
  }
  writeFileSync(join(OUT, `${TAG}.json`), JSON.stringify(results, null, 1));
  console.log('hasil →', join(OUT, `${TAG}.json`));
}
try { await main(); } catch (e) { problems.push('GAGAL: ' + e.message); }
finally { browser.kill(); server.close(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
problems.forEach(p => console.error(p));
process.exit(problems.length ? 1 : 0);
