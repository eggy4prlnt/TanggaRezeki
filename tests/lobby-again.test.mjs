// lobby-again.test.mjs — Task 13 tambahan jaringan: "Main Lagi" (OWNER again → lobby room yang sama, klien
// tetap duduk), warna pilihan pemain di HELLO, dan hostSeat di STATE (toast "<nama> sekarang jadi host").
// R42: pemilik room ("Host", kursi 0) adalah ClientSession biasa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNet } from '../src/net/transport-memory.js';
import { HostSession, COLORS } from '../src/net/host.js';
import { ClientSession, clientKey } from '../src/net/client.js';
import { chooseAction } from '../src/core/bot.js';
import { makeRand } from '../sim/rng.mjs';
import { fakeClock, memStorage } from './net-helpers.mjs';

const CODE = 'ABCDEF';

function world() {
  const net = createMemoryNet(), clock = fakeClock();
  const host = new HostSession({ transport: net.hostTransport, clock, rand: makeRand(1), botDelayMs: 0, code: CODE });
  const mk = (name, color) => {
    const st = memStorage();
    const c = new ClientSession({ connect: () => net.connect(), storage: st, clock });
    const rec = { c, st, lobbies: [], states: [], ends: [] };
    c.on('lobby', m => rec.lobbies.push(m));
    c.on('state', m => rec.states.push(m));
    c.on('end', m => rec.ends.push(m));
    c.join({ code: CODE, name, avatar: '🐱', color });
    return rec;
  };
  const owner = mk('Host', COLORS[5]);
  return { net, clock, host, mk, owner };
}

// Mainkan sampai selesai: host dan klien memilih aksi bot untuk kursinya sendiri.
function playToEnd(w, clients) {
  const r = makeRand(7);
  for (let i = 0; i < 400000 && !w.host.state.over; i++) {
    const s = w.host.state, p = s.pending.p;
    if (p === 0) w.owner.c.intent(chooseAction(s, 0, r));
    else {
      const cl = clients.find(c => c.c.seat === p);
      if (cl) cl.c.intent(chooseAction(s, p, r)); else w.clock.advance(10);
    }
  }
  assert.ok(w.host.state.over);
}

test('player colour choice: requested colour used when free, otherwise the next free one', () => {
  const w = world();
  const a = w.mk('Ani', COLORS[2]);
  const b = w.mk('Budi', COLORS[2]);      // sudah dipakai Ani
  const c = w.mk('Cici', '#123456');      // bukan warna yang dikenal
  const seats = w.host.lobby.seats;
  assert.equal(seats[0].color, COLORS[5], 'owner colour from HELLO');
  assert.equal(seats[a.c.seat].color, COLORS[2]);
  assert.notEqual(seats[b.c.seat].color, COLORS[2]);
  assert.ok(COLORS.includes(seats[c.c.seat].color));
  assert.equal(new Set(seats.map(s => s.color)).size, 4, 'colours stay unique');
});

test('STATE carries hostSeat', () => {
  const w = world();
  const a = w.mk('Ani');
  w.host.start();
  assert.equal(a.states.at(-1).hostSeat, 0);
});

test('Main Lagi: host returns to the same lobby; clients keep their seat and can play a second game', () => {
  const w = world();
  const a = w.mk('Ani'), b = w.mk('Budi');
  w.host.addBot();
  w.host.setSettings({ size: 150, turnSec: 60, rezeki: 'banyak' });
  w.host.start();
  assert.equal(w.host.backToLobby(), false, 'not while the game is running');
  assert.equal(w.owner.c.isOwner, true);
  assert.equal(a.c.isOwner, false);
  playToEnd(w, [a, b]);
  assert.equal(a.ends.at(-1).reason, 'over');
  assert.equal(a.st.get(clientKey(CODE)), null, 'finished game token not kept in storage');
  // Budi menutup tab sebelum Main Lagi: kursinya dihapus.
  b.c.leave();
  w.clock.advance(100);
  const seqBefore = w.host.seq;
  a.c.owner('again');                       // bukan pemilik: diabaikan
  assert.ok(w.host.state?.over);
  assert.equal(w.owner.c.owner('again'), true);
  assert.equal(w.host.state, null);
  const lob = a.lobbies.at(-1);
  assert.deepEqual(lob.seats.map(s => s.name), ['Host', 'Ani', 'Bot 1']);
  assert.equal(lob.settings.size, 150, 'same settings');
  assert.equal(lob.settings.turnSec, 60);
  assert.equal(lob.seats[1].ready, false, 'humans press Siap again');
  assert.equal(a.c.seat, 1);
  assert.equal(a.c.status, 'connected');
  assert.equal(a.c.over, false);
  assert.equal(a.st.get(clientKey(CODE)).seat, 1, 'token saved again for refresh in the new lobby');
  assert.equal(w.host.snapshot().state, null, 'saved room is a lobby again');
  assert.equal(w.host.code, CODE);
  // Game kedua
  a.c.ready(true);
  assert.equal(w.host.lobby.seats[1].ready, true);
  w.host.start();
  const st = a.states.at(-1);
  assert.equal(st.state.over, false);
  assert.ok(st.seq > seqBefore, 'seq keeps increasing so the client accepts the new game');
  assert.equal(st.state.players.length, 3);
  assert.equal(st.state.settings.size, 150);
  // Klien yang refresh di game kedua kembali ke kursinya lewat token.
  const again = new ClientSession({ connect: () => w.net.connect(), storage: a.st, clock: w.clock });
  a.c.conn.close();                          // tab di-refresh (bukan tombol Keluar)
  again.join({ code: CODE, name: 'Ani', avatar: '🐱' });
  assert.equal(again.status, 'connected');
  assert.equal(again.seat, 1);
});

test('Main Lagi drops kicked seats and keeps the host seat index valid', () => {
  const w = world();
  const a = w.mk('Ani');
  w.host.addBot();
  w.host.start();
  w.host.kick(1);
  assert.equal(a.ends.at(-1).reason, 'dikeluarkan');
  playToEnd(w, []);
  w.host.backToLobby();
  assert.deepEqual(w.host.lobby.seats.map(s => s.name), ['Host', 'Bot 1']);
  assert.equal(w.host.hostSeat, 0);
  w.host.start();
  assert.equal(w.host.state.players.length, 2);
});
