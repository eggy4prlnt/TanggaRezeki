// net-check.js — halaman uji manual PeerJS (Task 10). Satu tab host, satu tab klien; semua pesan dicatat.
// Status dan log juga tersedia di window.netCheck untuk diperiksa lewat devtools/CDP.
import { HostSession, STORAGE_KEY } from '../src/net/host.js';
import { ClientSession } from '../src/net/client.js';
import { peerHostTransport, peerConnect, peerDisconnect } from '../src/net/transport-peer.js';
import { newRoomCode } from '../src/net/protocol.js';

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
const storage = {
  get: k => { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  remove: k => localStorage.removeItem(k),
};
const rand = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const brief = m => ({ ...m, state: m.state ? `{round:${m.state.round},turn:${m.state.turn},over:${m.state.over}}` : undefined,
  events: m.events?.map(e => e.type) });

window.netCheck = { role, status: '…', lines };

async function runHost() {
  let saved = storage.get(STORAGE_KEY);
  const code = params.get('code') ?? saved?.code ?? newRoomCode(rand);
  if (saved && saved.code !== code) { storage.remove(STORAGE_KEY); saved = null; } // simpanan room lain
  const hostGen = saved?.hostGen ?? 0;
  setStatus(`host ${code}: mendaftarkan ID…`);
  log('host: daftar ID', code, 'gen', hostGen, saved ? '(ada simpanan)' : '(baru)');
  const t = Date.now();
  const transport = await peerHostTransport(code, hostGen, { onRetry: ms => log(`host: ID masih dipakai (unavailable-id), coba lagi… ${ms} ms`) });
  log('host: ID terdaftar', transport.id, `setelah ${Date.now() - t} ms`);
  let host = HostSession.restore({ transport, storage, clock, rand });
  if (host) log('host: dipulihkan dari simpanan, seq', host.seq);
  else host = new HostSession({ transport, storage, clock, rand, code, hostPlayer: { name: 'Host', avatar: '😎' } });
  window.netCheck.host = host;
  host.on('lobby', m => log('host LOBBY', m.seats.map(s => `${s.name}${s.online ? '' : '(off)'}`).join(', ')));
  host.on('state', m => log('host STATE', brief(m)));
  host.on('chat', m => log('host CHAT', m));
  host.on('end', m => log('host END', m));
  setStatus(`host ${code} siap`);
  log('host siap');
  button('Tambah bot', () => host.addBot());
  button('Mulai', () => host.start());
  button('Lempar dadu (host)', () => host.localIntent({ type: 'ROLL', p: host.hostSeat }));
  button('Tutup room', () => host.close());
}

function runClient() {
  const code = params.get('code');
  const name = params.get('name') ?? 'Ani';
  const client = new ClientSession({ connect: ({ code, hostGen }) => peerConnect(code, hostGen), storage, clock });
  window.netCheck.client = client;
  client.on('status', s => {
    setStatus(`klien ${name}: ${s}`);
    log('status', s, 'kursi', client.seat);
    if (s === 'ended') peerDisconnect();
  });
  client.on('lobby', m => log('LOBBY', m.seats.map(s => `${s.name}${s.online ? '' : '(off)'}`).join(', ')));
  client.on('state', m => log('STATE', brief(m)));
  client.on('chat', m => log('CHAT', m));
  client.on('react', m => log('REACT', m));
  client.on('reject', m => log('REJECT', m));
  client.on('end', m => log('END', m));
  button('Lempar dadu', () => client.intent({ type: 'ROLL', p: client.seat }));
  button('Chat "halo"', () => client.chat('halo'));
  button('Keluar', () => client.leave());
  client.join({ code, name, avatar: '🐱' });
}

if (role === 'host') runHost().catch(e => { log('ERROR host', e.type ?? '', e.message); setStatus('host gagal: ' + e.message); });
else runClient();
