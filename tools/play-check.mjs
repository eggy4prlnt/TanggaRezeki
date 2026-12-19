// play-check.mjs — uji manual otomatis (Task 12 Step 4): buka main.html di Edge/Chrome headless lewat CDP, mulai game
// dari menu, lalu kursi 0 "diklik" seperti manusia: LEMPAR DADU, kadang kartu Jurus + sasaran, dan tombol pertama tiap
// modal keputusan (beli/sogok/tangkis). Jenis modal yang tampil dicatat; screenshot momen penting ke folder keluaran.
// Pakai: node tools/play-check.mjs [--preset=normal] [--bots=3] [--out=tools/out/play] [--timeout=1500000]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), ''] : [a.slice(2, i), a.slice(i + 1)]; }));
const PRESET = opt.preset || 'normal', BOTS = +(opt.bots || 3), OUT = opt.out || 'tools/out/play', LIMIT = +(opt.timeout || 1500000);
const URL = opt.url || 'http://localhost:5180/main.html';
const W = 1600, H = 900;
mkdirSync(OUT, { recursive: true });

const exe = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(p => existsSync(p));
if (!exe) { console.error('Browser tidak ditemukan'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'tr-play-'));
const browser = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--mute-audio', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const problems = [];

async function main() {
  let port = null;
  for (let i = 0; i < 150 && !port; i++) {
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) port = +readFileSync(f, 'utf8').split('\n')[0];
    else await sleep(100);
  }
  let page = null;
  for (let i = 0; i < 50 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    if (!page) await sleep(100);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => {
    const k = ++id; waiting.set(k, { res, rej }); ws.send(JSON.stringify({ id: k, method, params }));
  });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'warning') console.log('  warn:', m.params.args.map(a => a.value ?? a.description).join(' '));
  };
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  const shot = async name => {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, name + '.png'), Buffer.from(s.data, 'base64'));
    console.log('  screenshot', join(OUT, name + '.png'));
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  // Prefs: animasi cepat, tanpa musik (sama seperti pemain yang memilihnya di Pengaturan).
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('tr.prefs.v1', JSON.stringify({ speed: 'fast', music: false, quality: 'low' }))` });
  await send('Page.navigate', { url: URL + '?dev=1' + (opt.query ? '&' + opt.query : '') });
  for (let i = 0; i < 300 && !(await ev('!!window.__ready')); i++) await sleep(100);
  await shot('00-menu');
  // menu: nama, jumlah bot, mode
  await ev(`(() => { document.querySelector('#inName').value = 'Yuyun';
    const want = ${BOTS}; let guard = 20;
    while (+document.querySelector('#botCount').textContent < want && guard--) document.querySelector('#botPlus').click();
    while (+document.querySelector('#botCount').textContent > want && guard--) document.querySelector('#botMinus').click();
    document.querySelector('#presetSeg button[data-v="${PRESET}"]').click();
    document.querySelector('#btnStart').click(); })()`);
  const t0 = Date.now();
  const firstSeen = {}, clicks = { roll: 0, card: 0, modal: 0 };
  let midShot = false, tick = 0;
  while (Date.now() - t0 < LIMIT && !problems.length) {
    await sleep(250);
    tick++;
    const st = await ev(`(() => {
      const end = document.querySelector('#end');
      const modalOn = !document.querySelector('#modal').classList.contains('hidden');
      const roll = document.querySelector('#btnRoll');
      const cards = [...document.querySelectorAll('#hand .card.usable')].filter(b => !b.disabled).length;
      return { end: !!end, modalOn, h3: modalOn ? document.querySelector('#mbox h3')?.textContent : null,
        rollOn: !roll.disabled, cards, modals: window.__game.modals.slice(), round: window.__game.state?.round };
    })()`);
    if (st.end) break;
    for (const k of st.modals) if (!firstSeen[k]) {
      firstSeen[k] = Date.now() - t0;
      await sleep(400);
      await shot('modal-' + k);
    }
    if (st.modalOn) {
      // Tombol pertama (beli / tangkis / sasaran pertama / PAKAI / OKE), kecuali beli kartu dan sogok yang sudah pernah
      // tampil: tolak (tombol terakhir) supaya koin cukup untuk properti dan KPR.
      const last = /Beli kartu|Sogok/.test(st.h3 || '') && (st.modals.filter(k => k === 'buy_card' || k === 'sogok').length > 2);
      await ev(`[...document.querySelectorAll('#mbox button')].at(${last ? -1 : 0})?.click()`);
      clicks.modal++;
      continue;
    }
    if (st.rollOn) {
      if (st.cards && clicks.card < 40 && tick % 3 === 0) {
        await ev(`[...document.querySelectorAll('#hand .card.usable')].find(b => !b.disabled)?.click()`);
        clicks.card++;
      } else {
        await ev(`document.querySelector('#btnRoll').click()`);
        clicks.roll++;
      }
    }
    if (!globalThis.__chat && Date.now() - t0 > 30000) {
      // obrolan + reaksi lewat sesi: balon di atas bidak sendiri + emoji melayang
      globalThis.__chat = true;
      await ev(`(() => { document.querySelector('#chatIn').value = 'Halo semua, gas!'; document.querySelector('#chatForm').requestSubmit();
        document.querySelectorAll('#rx button')[4].click(); })()`);
      await sleep(350);
      await shot('chat-react');
    }
    if (!midShot && Date.now() - t0 > 90000) { midShot = true; await shot('mid-hud'); await ev(`document.querySelector('#btnLog').click()`); await sleep(300); await shot('mid-log'); await ev(`document.querySelector('#btnLog').click()`); }
    if (!st.mid2 && Date.now() - t0 > 300000 && !globalThis.__mid2) { globalThis.__mid2 = true; await shot('mid-hud-2'); }
    if (tick % 240 === 0) console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s, ronde ${st.round}, modal: ${Object.keys(firstSeen).join(',')}`);
  }
  await sleep(1500);
  await shot('end');
  const fin = await ev(`({ end: !!document.querySelector('#end'), modals: window.__game.modals, round: window.__game.state?.round,
    over: window.__game.state?.over, ranking: document.querySelector('#end .rank')?.innerText })`);
  console.log('selesai:', JSON.stringify({ secs: ((Date.now() - t0) / 1000).toFixed(0), end: fin.end, round: fin.round, clicks,
    modalKinds: [...new Set(fin.modals)], modalCounts: fin.modals.reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {}), firstSeen }));
  console.log(fin.ranking);
  if (!fin.end) problems.push('#end tidak tercapai');
  ws.close();
}
try { await main(); } catch (e) { problems.push('GAGAL: ' + e.message); }
finally { browser.kill(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
problems.forEach(p => console.error(p));
process.exit(problems.length ? 1 : 0);
