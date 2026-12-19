// hidden-check.mjs — cek fix-round-1 #2: tab host disembunyikan di tengah animasi (rAF dimatikan) tidak boleh
// memacetkan game. Butuh server di :5180 (R4). Pemakaian: node tools/hidden-check.mjs
// Hasil yang diharapkan: ronde bertambah selama tersembunyi, #end tercapai, errors 0.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const exe = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = mkdtempSync(join(tmpdir(), 'tr-hidden-'));
const b = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--hide-scrollbars', '--window-size=1600,900', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let port; while (!port) { const f = join(profile, 'DevToolsActivePort'); if (existsSync(f)) port = +readFileSync(f, 'utf8').split('\n')[0]; else await sleep(100); }
let page; while (!page) { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); if (!page) await sleep(100); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const w = new Map(); const errs = []; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { w.get(m.id)?.(m.result); w.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown' || (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')) errs.push(JSON.stringify(m.params).slice(0, 300)); };
const send = (method, params = {}) => new Promise(r => { const k = ++id; w.set(k, r); ws.send(JSON.stringify({ id: k, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://localhost:5180/main.html?dev=1&auto=1&preset=kilat&instant=0' });
await sleep(12000);
const ev = async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true })).result.value;
const before = await ev('window.__game.state.round');
// tab disembunyikan di tengah animasi (rAF dihentikan juga: ganti requestAnimationFrame dengan no-op)
await ev("window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); 1");
const t1 = Date.now();
await sleep(20000);
const mid = await ev('({ round: window.__game.state.round, end: !!document.querySelector("#end") })');
console.log('hidden: round before', before, 'after 20 s hidden', JSON.stringify(mid));
await ev("window.requestAnimationFrame = window.__raf; Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); 1");
let end = false; const t2 = Date.now();
while (!end && Date.now() - t2 < 300000) { end = await ev('!!document.querySelector("#end")'); await sleep(1000); }
const ok = end && mid.round > before && errs.length === 0;
console.log('visible again → end', end, ((Date.now() - t2) / 1000).toFixed(0) + ' s; errors', errs.length, errs.join(' | '));
console.log(ok ? 'OK' : 'GAGAL'); b.kill(); process.exit(ok ? 0 : 1);
