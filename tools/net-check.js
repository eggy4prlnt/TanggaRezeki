// net-check.js — halaman uji manual PeerJS (Task 10/10b). Satu tab host, satu atau lebih tab klien; semua pesan dicatat.
// Task 10b: tab klien cadangan bisa menjadi host (become_host → takeOver); tab host yang dimuat ulang memakai
// resumeHost (coba dulu bergabung ke hostGen+1 sebagai pemain).
// Status dan log juga tersedia di window.netCheck untuk diperiksa lewat devtools/CDP.
import { HostSession, STORAGE_KEY } from '../src/net/host.js';
import { ClientSession } from '../src/net/client.js';
import { peerHostTransport, peerConnect, peerDisconnect, peerSignalingOk } from '../src/net/transport-peer.js';
import { newRoomCode } from '../src/net/protocol.js';
import { takeOver, resumeHost } from '../src/net/migration.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const role = params.get('role') ?? 'client';
const lines = [];
const t0 = Date.now();

function log(...args) {
  const line = `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s ${args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}`;
  lines.push(line);
  $('log').textContent += line + '\n';
  $('log').scrollTop = 1e9;
}
function setStatus(s) { $('status').textContent = s; window.netCheck.status = s; }
function button(label, fn) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => { try { fn(); } catch (e) { log('ERROR', e.message); } };
  $('controls').append(b);
}

const clock = { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };
// Beberapa tab di satu browser berbagi localStorage: tiap tab memakai awalan kunci sendiri (?ns=…, bawaan
// 'host' atau nama klien) supaya token/simpanan host tidak tertukar — seperti browser yang berbeda.
const ns = (params.get('ns') ?? (role === 'host' ? 'host' : params.get('name') ?? 'Ani')) + ':';
const storage = {
  get: k => { const v = localStorage.getItem(ns + k); return v == null ? null : JSON.parse(v); },
  set: (k, v) => localStorage.setItem(ns + k, JSON.stringify(v)),
  remove: k => localStorage.removeItem(ns + k),
};
const rand = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const brief = m => ({ ...m, state: m.state ? `{round:${m.state.round},turn:${m.state.turn},over:${m.state.over}}` : undefined,
  events: m.events?.map(e => e.type) });

window.netCheck = { role, status: '…', lines };
// retry=false (pindah host): ID hostGen baru yang sudah dipakai = cadangan lain sudah jadi host → gabung ke sana.
const listen = (code, retry = true) => g => peerHostTransport(code, g, { retryUnavailable: retry,
  onRetry: ms => log(`host: ID gen ${g} masih dipakai, coba lagi… ${ms} ms`) });

function wireHost(host, label) {
  window.netCheck.host = host;
  window.netCheck.hostGen = host.hostGen;
  host.on('lobby', m => log(label, 'LOBBY', m.seats.map(s => `${s.name}${s.online ? '' : '(off)'}`).join(', ')));
  host.on('state', m => log(label, 'STATE', brief(m)));
  host.on('chat', m => log(label, 'CHAT', m));
  host.on('end', m => log(label, 'END', m));
  host.on('superseded', m => { log(label, 'MUNDUR: ada host gen', m.hostGen); setStatus(`host mundur (gen ${m.hostGen} hidup)`); });
  setStatus(`host ${host.code} gen ${host.hostGen} siap`);
  log(label, 'siap, gen', host.hostGen, 'kursi', host.hostSeat);
}

function wireClient(client, name) {
  window.netCheck.client = client;
  client.on('status', s => {
    if (window.netCheck.host && !window.netCheck.host.disposed) return;
    setStatus(`klien ${name}: ${s}`);
    log('status', s, 'kursi', client.seat, 'gen', client.hostGen);
    if (s === 'ended') peerDisconnect();
  });
  client.on('lobby', m => log('LOBBY', m.seats.map(s => `${s.name}${s.online ? '' : '(off)'}`).join(', ')));
  client.on('state', m => log('STATE', brief(m)));
  client.on('chat', m => log('CHAT', m));
  client.on('react', m => log('REACT', m));
  client.on('reject', m => log('REJECT', m));
  client.on('end', m => log('END', m));
}

async function runHost() {
  let saved = storage.get(STORAGE_KEY);
  const code = params.get('code') ?? saved?.code ?? newRoomCode(rand);
  if (saved && saved.code !== code) { storage.remove(STORAGE_KEY); saved = null; } // simpanan room lain
  button('Tambah bot', () => window.netCheck.host.addBot());
  button('Mulai', () => window.netCheck.host.start());
  button('Lempar dadu (host)', () => { const h = window.netCheck.host; h.localIntent({ type: 'ROLL', p: h.hostSeat }); });
  button('Tutup room', () => window.netCheck.host.close());
  if (saved) {
    // Dimuat ulang: coba dulu hostGen+1 sebagai pemain, baru memakai ID lama (resumeHost).
    log('host: ada simpanan gen', saved.hostGen, '— cek dulu apakah game sudah pindah host');
    const ctl = resumeHost({ storage, clock, rand, listen: listen(code), connect: ({ code, hostGen, onAnswer }) => peerConnect(code, hostGen, { onAnswer }),
      onHost: h => { log('host: tidak ada host baru, dipulihkan dari simpanan, seq', h.seq); wireHost(h, 'host'); },
      onClient: c => { log('host: game sudah pindah → masuk sebagai pemain, gen', c.hostGen); wireClient(c, 'host-lama'); setStatus(`klien host-lama: ${c.status}`); },
      onNone: e => { log('host: tidak bisa dilanjutkan', e?.message ?? ''); setStatus('tidak bisa dilanjutkan'); } });
    window.netCheck.resume = ctl;
    if (ctl) return;
    log('host: simpanan tidak layak, buat room baru');
  }
  setStatus(`host ${code}: mendaftarkan ID…`);
  const t = Date.now();
  const transport = await listen(code)(0);
  log('host: ID terdaftar', transport.id, `setelah ${Date.now() - t} ms`);
  const connect = ({ code, hostGen, onAnswer }) => peerConnect(code, hostGen, { onAnswer });
  const host = new HostSession({ transport, storage, clock, rand, code, hostPlayer: { name: 'Host', avatar: '😎' }, connect });
  wireHost(host, 'host');
  // R13: host ini digantikan (mis. sempat kehilangan jaringan) → bergabung ke host baru sebagai pemain.
  host.on('superseded', e => {
    const c = new ClientSession({ connect, storage, clock, signalingOk: peerSignalingOk });
    wireClient(c, 'host-lama');
    c.join({ code: e.code, name: e.name, avatar: e.avatar, token: e.token, hostGen: e.hostGen });
  });
}

function runClient() {
  const code = params.get('code');
  const name = params.get('name') ?? 'Ani';
  // Tiap percobaan dicatat dengan hasilnya (jenis galat) untuk memeriksa bukti pindah host.
  const connect = ({ code, hostGen, onAnswer }) => {
    const t = Date.now();
    const answered = () => { log('coba gen', hostGen, 'dijawab signaling', Date.now() - t, 'ms'); onAnswer?.(); };
    return peerConnect(code, hostGen, { onAnswer: answered }).then(c => { log('coba gen', hostGen, 'terbuka', Date.now() - t, 'ms'); return c; },
      e => { log('coba gen', hostGen, 'gagal', e?.type ?? e?.message, Date.now() - t, 'ms', 'sinyal', peerSignalingOk()); throw e; });
  };
  const client = new ClientSession({ connect, storage, clock, signalingOk: peerSignalingOk });
  wireClient(client, name);
  client.on('become_host', ({ snapshot, hostGen, seat }) => {
    log('PINDAH HOST: kursi', seat, 'menjadi host gen', hostGen, 'dari snapshot seq', snapshot.seq);
    setStatus(`klien ${name}: menjadi host gen ${hostGen}…`);
    const t = Date.now();
    Promise.resolve(takeOver({ snapshot, hostGen, mySeat: seat, listen: listen(code, false), storage, clock, rand, connect, client }))
      .then(h => {
        if (!h) return log('ID gen', hostGen, 'sudah dipakai cadangan lain → gabung sebagai pemain');
        log('host baru: ID terdaftar setelah', Date.now() - t, 'ms');
        wireHost(h, 'host-baru');
      },
        e => { log('ERROR takeOver', e.message); setStatus('gagal menjadi host: ' + e.message); });
  });
  button('Lempar dadu', () => client.intent({ type: 'ROLL', p: client.seat }));
  button('Chat "halo"', () => client.chat('halo'));
  button('Keluar', () => client.leave());
  client.join({ code, name, avatar: '🐱' });
}

if (role === 'host') runHost().catch(e => { log('ERROR host', e.type ?? '', e.message); setStatus('host gagal: ' + e.message); });
else runClient();
