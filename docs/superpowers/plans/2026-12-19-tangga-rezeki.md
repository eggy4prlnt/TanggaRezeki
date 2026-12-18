# Tangga Rezeki — Rencana Implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun game ular tangga online "Tangga Rezeki by Yuyun" (2–10 pemain, P2P host-authoritative, bot, papan 3D) lengkap dengan lima mekanik panjang yang diatur host, dalam satu rilis statis.

**Architecture:** Aturan permainan adalah inti murni di `src/core/` (tanpa DOM, tanpa jaringan, tanpa `Date`/`Math.random`): `apply(state, action, rand) → {state, events}` atas state JSON yang bisa diserialisasi. Lapisan `src/net/` menjalankan inti itu di browser host (lewat transport abstrak: PeerJS di produksi, memori di tes), menyimpan state ke `localStorage` untuk pemulihan host, dan mengirim state yang sudah disaring ke tiap pemain. Lapisan `src/ui/` (diturunkan dari `preview/`) hanya memutar `events` sebagai animasi dan menggambar state; mode lawan bot memakai host yang sama tanpa pemain jarak jauh.

**Tech Stack:** HTML + CSS + JavaScript ES modules tanpa build, Three.js 0.160.0 dan PeerJS 1.5.x dari CDN lewat importmap, WebAudio. Tes dengan `node --test` (Node 24, tanpa dependensi npm).

**Spec:** `docs/2026-12-19-tangga-rezeki-design.md` (baca bersama rencana ini; nomor § di bawah merujuk ke sana).

## Global Constraints

- Hosting statis (GitHub Pages / server statis). Tidak ada backend wajib, tidak ada langkah build.
- HTML + CSS + JS ES modules tanpa framework; Three.js dan PeerJS dari CDN lewat importmap. Tidak ada `package.json` dependensi; tes memakai `node --test` bawaan.
- Browser target: Chrome, Edge, Firefox terbaru di desktop. HP tidak wajib nyaman.
- Semua teks antarmuka dalam **Bahasa Indonesia santai**. Judul: **"Tangga Rezeki by Yuyun"**.
- Jangan menyalin teks, gambar, atau kode dari game "Kehidupan WNI".
- 2–10 kursi per room; kursi kosong bisa diisi bot.
- Kode room 6 karakter dari alfabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (tanpa I, O, 0, 1).
- Dadu dan semua keacakan di host memakai `crypto.getRandomValues`, disuntikkan ke inti sebagai `rand(n)`.
- STUN gratis; TURN hanya lewat `src/config.js`. Tidak boleh ada kredensial TURN statis di kode.
- Tangan maksimal **3** kartu; maksimal **1** kartu Jurus per giliran; dialog tangkis **8 detik**.
- Senggolan: bidak lama mundur **2** (tidak berlaku di petak 1). Petak akhir harus pas; kelebihan memantul.
- Santet mundur **6**, Pinjol (jebakan) mundur **10**, Tilang **1** giliran (nilai intensitas Normal).
- AFK: **2** giliran berturut-turut tanpa aksi → autopilot tanpa menunggu timer penuh.
- Host putus/refresh: game lanjut; pemain menunggu di layar "Host menyambung ulang…". Host tidak kembali dalam **20 detik** → **cadangan pertama** mengambil alih (cadangan kedua +10 detik). Host mengirim state lengkap ke **2** cadangan (manusia tersambung, urut waktu gabung). Tidak ada host terjangkau dalam **60 detik** atau tidak ada manusia tersisa → game berakhir. ID peer host: `PEER_PREFIX + code + '-' + hostGen` (hostGen mulai 0, naik 1 tiap pindah host).
- Pemain baru tidak bisa masuk di tengah game; pemain lama kembali ke kursinya lewat token sesi.
- Bawaan pengaturan room: papan 100, Rezeki Mati, Syarat pensiun Mati, Generasi 1, Properti Mati, Intensitas Normal, Waktu giliran 30, Batas waktu Bebas.
- Properti atau Syarat pensiun Lengkap menyala → Rezeki ikut menyala otomatis.
- Kode `preview/` tidak diubah; file dari sana disalin ke `src/ui/` lalu disesuaikan.

## Review Focus

1. **Host refresh saat ada keputusan tertunda** (misalnya dialog tangkis atau tawaran beli properti sedang terbuka): setelah host kembali, keputusan yang sama muncul lagi ke pemain yang sama dengan batas waktu baru, dan tidak ada aksi yang terjadi dua kali. → tes di Task 9 (`restore re-issues pending decision`).
2. **Pemain yang sedang ditunggu putus** (gilirannya, atau dia target serangan yang harus menangkis): host tidak macet; autopilot atau timeout menyelesaikannya. → tes di Task 9 (`disconnected defender resolves by timeout`).
3. **Gabung yang ditolak**: room penuh, nama sama, password salah, versi beda, atau game sudah mulai → pemain melihat alasan jelas dalam Bahasa Indonesia, bukan layar kosong. → tes di Task 9 (`join rejections`).
4. **Rantai efek di satu langkah** (Nasib memindahkan ke tangga → ujungnya kepala ular → jebakan → senggolan; atau bolak-balik antar petak Nasib): selesai tanpa loop tak berujung dan tanpa lompat ke luar 1..ukuran papan. → tes di Task 3 (`chain terminates`).
6. **Pindah host saat ada aksi yang sedang dikirim**: aksi yang sudah diterapkan host lama (dan sudah ada di salinan cadangan) tidak diterapkan dua kali; aksi yang belum sampai boleh hilang dan pemain cukup mengulang. Tidak pernah ada dua host aktif sekaligus. → tes di Task 10b (`no double host`, `no double apply`).
5. **Batas waktu habis di tengah rantai keputusan** (misalnya saat menunggu tawaran beli): game tidak berakhir di tengah efek; berakhir setelah giliran itu selesai, dengan skor. → tes di Task 7 (`time up waits for turn end`).

---

## Struktur file

```
tangga-rezeki/
  index.html                 # shell + importmap (Three, PeerJS)
  style.css                  # dari preview/style.css + gaya lobby/ekonomi
  src/
    config.js                # VERSION, PEER_PREFIX, ICE servers (STUN + slot TURN)
    core/                    # aturan murni, bisa jalan di Node
      boards.js              # papan 100/150/200: fase, ular, tangga, petak khusus, koordinat
      cards.js               # definisi Jurus & Nasib, tumpukan per intensitas
      balance.js             # SEMUA angka keseimbangan (ekonomi, skor, warisan)
      settings.js            # skema pengaturan room, preset, normalize()
      state.js               # createGame()
      engine.js              # apply(): giliran, gerak, keputusan tertunda
      rules/move.js          # jalan, mantul, tangga/ular, senggol, rantai petak
      rules/jurus.js         # main kartu, tangkis, efek, penyeimbang
      rules/rezeki.js        # gaji, bayar, utang pinjol, sogok, beli kartu
      rules/property.js      # properti, sewa, KPR
      rules/retire.js        # syarat pensiun, generasi, akhir game
      score.js               # skor & penghargaan
      bot.js                 # chooseAction()
      view.js                # saring state & events per penonton
    net/
      protocol.js            # tipe pesan, cek versi, kode room
      transport-memory.js    # transport untuk tes
      transport-peer.js      # transport PeerJS (host & klien)
      host.js                # HostSession: lobby, giliran, timer, AFK, simpan/pulih
      client.js              # ClientSession: gabung, kirim niat, sambung ulang
    ui/
      app.js                 # entry: menu → lobby → game → akhir
      board3d.js decor.js sfx.js prefs.js glossary.js   # dari preview, disesuaikan
      hud.js                 # daftar pemain, tangan, toast, modal, riwayat
      player.js              # pemutar events → animasi/suara/toast
      lobby.js menu.js endscreen.js
  sim/simulate.mjs           # simulasi keseimbangan (Node)
  tests/*.test.mjs
  tools/smoke.mjs            # uji asap UI headless (Edge/Chrome via CDP)
  README.md
```

## Kontrak bersama (dipakai banyak task)

**State** (`src/core/state.js`, JSON murni, tanpa fungsi/kelas):

```js
GameState = {
  v: 1, settings: RoomSettings, size: 100|150|200,
  round: 1, turn: 0,                // indeks kursi yang sedang giliran
  elapsedMs: 0,                     // diisi host, untuk batas waktu
  players: [{ id, name, bot, color, avatar,
    pos: 1, cards: [], skip: 0, reverse: false,
    coins: 0, debt: 0, debtTick: 0,
    married: false, house: false, gen: 1, genScores: [],
    seenPhases: [], idleTurns: 0, autopilot: false,
    stats: { snakes, ladders, attacksSent, attacksTaken, blocks, rentPaid, rentGot, debtMax } }],
  deck: [], discard: [], traps: { /* tile: ownerIdx */ }, owners: { /* tile: ownerIdx */ },
  pending: Pending | null, over: false, result: null,
}
Pending = { kind: 'turn'|'defend'|'buy_card'|'buy_prop'|'buy_house'|'sogok', p, ...data, then: Continuation|null }
```

`then` (kelanjutan setelah keputusan) **harus berupa data** (misalnya `{ step: 'afterSnake', p, tile, depth }`), bukan closure, supaya state bisa disimpan dan dipulihkan.

**Aksi** (semua membawa `p` = indeks kursi pengirim):
`{type:'PLAY_CARD', p, card, target}`, `{type:'ROLL', p}`, `{type:'DEFEND', p, card: 'ORDAL'|'RUQYAH'|null}`, `{type:'DECIDE', p, yes: boolean}`, `{type:'TIMEOUT', p}`, `{type:'TIME_UP'}`.

**Events** (urutan = urutan animasi):
`turn{p}`, `skip{p}`, `dice{p,n}`, `move{p,path}`, `bounce{p}`, `ladder{p,from,to}`, `snake{p,from,to}`, `sogok{p,tile,cost}`, `senggol{p,by,from,to}`, `card_gain{p,card,reason}`, `card_play{p,card,target}`, `defend{p,card,result:'cancel'|'reflect'}`, `effect{p,kind,by,from?,to?,tile?,card?}` (kind: `santet|tilang|swap|begal|trap_set|reverse`), `trap{p,tile,from,to}`, `nasib{p,title,roll,text}`, `coins{p,delta,reason}`, `buy{p,what:'card'|'prop'|'house',tile?,price}`, `rent{p,owner,tile,amount}`, `married{p}`, `retire_reject{p,from,to,missing}`, `retire{p,gen,score}`, `newgen{p,gen,coins}`, `over{reason:'finish'|'time',ranking}`.

**`rand(n)`**: fungsi yang mengembalikan bilangan bulat `0..n-1`. Host memberi versi `crypto`; tes memberi versi berurutan/terkendali.

---

### Task 1: Repo, harness tes, dan definisi papan

**Files:**
- Create: `.gitignore`, `README.md` (judul + cara menjalankan tes saja dulu), `src/core/boards.js`, `tests/boards.test.mjs`

**Interfaces:**
- Produces:
  - `getBoard(size: 100|150|200) → Board`
  - `Board = { size, cols, rows, phases:[{id,name,color,from,to,building}], ladders:[{from,to,title,text}], snakes:[{from,to,title,text}], jurus:number[], nasib:number[], kpr:number[], properties:[{tile,name,price,rent}], icons:{[tile]:emoji} }`
  - `phaseOf(board, n) → phase`, `tileCoord(board, n) → {col,row}` (zig-zag dari kiri bawah, baris ganjil ke kanan, genap ke kiri; `col` 0..cols-1, `row` 0..rows-1)

- [ ] **Step 1: `git init` di `tangga-rezeki/`, buat `.gitignore` (`node_modules/`, `*.log`, `.superpowers/`).**

- [ ] **Step 2: Tulis tes yang gagal di `tests/boards.test.mjs`**

```js
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { getBoard, phaseOf, tileCoord } from '../src/core/boards.js';
for (const size of [100, 150, 200]) test(`board ${size} valid`, () => {
  const b = getBoard(size);
  assert.equal(b.cols * b.rows, size);
  // fase menutup 1..size tanpa celah
  let next = 1; for (const ph of b.phases){ assert.equal(ph.from, next); next = ph.to + 1; } assert.equal(next, size + 1);
  const ends = new Set();
  for (const l of b.ladders){ assert.ok(l.from < l.to && l.to < size && l.from > 1); for (const t of [l.from, l.to]){ assert.ok(!ends.has(t), `dobel ${t}`); ends.add(t); } }
  for (const s of b.snakes){ assert.ok(s.from > s.to && s.from < size && s.to >= 1); for (const t of [s.from, s.to]){ assert.ok(!ends.has(t), `dobel ${t}`); ends.add(t); } }
  const special = [...b.jurus, ...b.nasib, ...b.kpr, ...b.properties.map(p => p.tile)];
  assert.equal(new Set(special).size, special.length);
  for (const t of special){ assert.ok(!ends.has(t) && t > 1 && t < size); }
  assert.ok(b.ladders.length >= Math.round(size * 0.07) && b.snakes.length >= Math.round(size * 0.09));
  assert.ok(b.kpr.length >= 3 && b.properties.length >= Math.round(size * 0.08));
});
test('100 sama dengan preview', () => {
  const b = getBoard(100);
  assert.deepEqual(b.phases.map(p => p.name), ['Bayi & Balita','Sekolah','Kuliah','Kerja','Nikah & Keluarga','Pensiun']);
  assert.deepEqual(b.ladders.map(l => [l.from, l.to]), [[4,25],[13,32],[21,42],[36,57],[50,71],[63,82],[69,91]]);
});
test('fase tambahan', () => {
  assert.deepEqual(getBoard(150).phases.map(p => p.name), ['Bayi & Balita','Sekolah','Remaja','Kuliah','Merantau','Kerja','Nikah & Keluarga','Pensiun']);
  assert.deepEqual(getBoard(200).phases.map(p => p.name), ['Bayi & Balita','Sekolah','Remaja','Kuliah','Merantau','Kerja','Punya Usaha','Nikah & Keluarga','Punya Cucu','Pensiun']);
});
test('koordinat zig-zag', () => {
  const b = getBoard(150);
  assert.deepEqual(tileCoord(b, 1), { col: 0, row: 0 });
  assert.deepEqual(tileCoord(b, b.cols), { col: b.cols - 1, row: 0 });
  assert.deepEqual(tileCoord(b, b.cols + 1), { col: b.cols - 1, row: 1 });
  assert.equal(phaseOf(b, 150).name, 'Pensiun');
});
```

- [ ] **Step 3: Jalankan `node --test tests/` → FAIL (modul tidak ada).**

- [ ] **Step 4: Implementasi `src/core/boards.js`**
  - Papan 100: salin fase, ular, tangga, petak Jurus/Nasib, ikon dari `preview/data.js` (10×10). Tambahkan `kpr` (3 petak di fase Kerja/Nikah) dan `properties` (≥8 petak, nama sesuai fase: Warung, Kos-kosan, Kontrakan, Ruko, Laundry, Fotokopi, Bengkel, Konter Pulsa…; harga naik per fase, sewa = `round(price × 0.25)`).
  - Papan 150 (**15 kolom × 10 baris**) dan 200 (**20 × 10**): fase sesuai tes, tiap fase punya ular/tangga bertema fase itu (judul + teks lucu, tidak menyalin Kehidupan WNI), petak Jurus ±1 per 10 petak, Nasib ±1 per 12, warna fase baru yang serasi dengan palet pastel preview, `building` = nama bangunan pinggir papan (mis. Remaja → "WARNET", Merantau → "TERMINAL", Punya Usaha → "RUKO", Punya Cucu → "TAMAN").
  - Tata letak ini awal; Task 8 boleh menggesernya untuk keseimbangan.

- [ ] **Step 5: `node --test tests/` → PASS.**

- [ ] **Step 6: Commit** `git add -A && git commit -m "feat(core): board definitions 100/150/200"`

---

### Task 2: Kartu, angka keseimbangan, dan pengaturan room

**Files:**
- Create: `src/core/cards.js`, `src/core/balance.js`, `src/core/settings.js`, `tests/settings.test.mjs`, `tests/cards.test.mjs`

**Interfaces:**
- Produces:
  - `JURUS` (sama dengan `preview/data.js`: SANTET, TILANG, TUKAR, BEGAL, PINJOL, ORDAL, SALAH, PUTAR, RUQYAH dengan `kind`, `name`, `icon`, `color`, `bg`, `tag`, `desc`).
  - `NASIB: [{title, text, rows:[[lo,hi,text,{move?,card?,skip?,coins?}]]}]` — 8 kartu preview, ditambah ≥6 kartu baru untuk fase baru dan ≥4 hasil `coins` (dipakai hanya saat Rezeki menyala; saat mati, `coins` diabaikan).
  - `buildDeck(intensity: 'santai'|'normal'|'brutal') → string[]` dan `effectValues(intensity) → {santet, pinjol}`; Normal = tumpukan preview (`SANTET×3, TILANG×2, TUKAR, BEGAL×2, PINJOL×2, ORDAL×3, RUQYAH, SALAH×2, PUTAR×2`) dengan santet 6 / pinjol 10; Santai = serangan dikurangi ±40%, tangkisan ditambah, santet 4 / pinjol 6; Brutal = serangan +50%, santet 8 / pinjol 12.
  - `BAL` di `balance.js`: satu objek berisi semua angka (lihat Step 3). Semua rule membaca dari sini.
  - `DEFAULTS`, `PRESETS: {kilat, normal, seumur}`, `normalize(s) → {settings, notes: string[]}`.
  - `RoomSettings = { size, rezeki: false|'sedikit'|'sedang'|'banyak', retire: 'mati'|'ringan'|'lengkap', generations: 1|2|3, property: boolean, intensity, turnSec: 10|15|30|60, timeLimitMin: 0|30|60|90, seats: 2..10, password: '' }`

- [ ] **Step 1: Tulis tes yang gagal**

```js
// tests/settings.test.mjs
import { DEFAULTS, PRESETS, normalize } from '../src/core/settings.js';
test('bawaan', () => assert.deepEqual(DEFAULTS, { size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, intensity: 'normal', turnSec: 30, timeLimitMin: 0, seats: 10, password: '' }));
test('properti menyalakan rezeki', () => {
  const { settings, notes } = normalize({ ...DEFAULTS, property: true });
  assert.equal(settings.rezeki, 'sedang'); assert.equal(notes.length, 1);
});
test('lengkap menyalakan rezeki', () => assert.equal(normalize({ ...DEFAULTS, retire: 'lengkap' }).settings.rezeki, 'sedang'));
test('nilai liar dijepit', () => { const s = normalize({ ...DEFAULTS, seats: 99, turnSec: 7, size: 123 }).settings; assert.deepEqual([s.seats, s.turnSec, s.size], [10, 30, 100]); });
test('preset', () => {
  assert.deepEqual(pickKeys(PRESETS.kilat), { size: 100, rezeki: false, retire: 'mati', generations: 1, property: false, turnSec: 15 });
  assert.deepEqual(pickKeys(PRESETS.normal), { size: 150, rezeki: 'sedang', retire: 'ringan', generations: 1, property: false, turnSec: 30 });
  assert.deepEqual(pickKeys(PRESETS.seumur), { size: 200, rezeki: 'sedang', retire: 'lengkap', generations: 2, property: true, turnSec: 30 });
});
// tests/cards.test.mjs: buildDeck('normal') sama dengan tumpukan preview (diurutkan); santai punya lebih sedikit SANTET+PINJOL+TILANG dan lebih banyak ORDAL+RUQYAH daripada normal; brutal kebalikannya; effectValues sesuai angka di atas; setiap NASIB row menutup 1..6 tanpa celah.
```

- [ ] **Step 2: `node --test tests/` → FAIL.**

- [ ] **Step 3: Implementasi.** Nilai awal `BAL` (akan disetel di Task 8):

| Kunci | Nilai awal |
|---|---|
| `startCoins` | sedikit 20 / sedang 40 / banyak 70 |
| `salary` | 15 per fase pertama kali dimasuki (per generasi) |
| `cardPrice` | 10 (beli di petak Jurus saat Rezeki menyala) |
| `sogokBase`, `sogokPerTile` | 10 + 1 per petak yang dihindari |
| `pinjolDebt`, `debtPay`, `debtEvery` | utang 30, bayar 10 tiap 3 giliran sendiri |
| `housePrice` | 80 |
| `savingsMin` | 100 (Syarat Lengkap) |
| `shortfallTilesPer` | 5 koin kekurangan = mundur 1 petak, maks 10 |
| `inheritCoins` | 0.5 |
| `score` | `tile: 1/petak, retire: 100/generasi, coin: 1, propValue: 1×harga, req: 15 per syarat` |
| `catchupChance` | 0.5 (pemain paling belakang dan tangan kosong) |

- [ ] **Step 4: `node --test tests/` → PASS.**  **Step 5: Commit** `feat(core): cards, balance, room settings`

---

### Task 3: State dan gerak dasar

**Files:**
- Create: `src/core/state.js`, `src/core/engine.js`, `src/core/rules/move.js`, `tests/move.test.mjs`, `tests/helpers.mjs`

**Interfaces:**
- Consumes: `getBoard`, `phaseOf` (Task 1); `buildDeck`, `NASIB`, `BAL`, `normalize` (Task 2).
- Produces:
  - `createGame(settings, seats:[{id,name,bot,color,avatar}], rand) → GameState` (kocok tumpukan, beri 1 kartu awal tiap pemain, koin awal bila Rezeki, `pending = {kind:'turn', p:0, cardUsed:false}`).
  - `apply(state, action, rand) → {state, events}`; input tidak dimutasi (`structuredClone`). Aksi tidak sah → `throw new RuleError(code)` (`code`: `'not_your_turn'|'bad_action'|'bad_card'|'bad_target'|'game_over'`).
  - `tests/helpers.mjs`: `seqRand(values)` (mengembalikan nilai berurutan, `% n`), `game(overrides)` (bikin state kecil yang mudah diatur).

- [ ] **Step 1: Tulis tes yang gagal** (`tests/move.test.mjs`), masing-masing dengan papan 100 dan Rezeki mati:
  - `roll moves by dice`: pos 1, dadu 3 → pos 4… tetapi 4 adalah kaki tangga → event `ladder{from:4,to:25}`, pos 25.
  - `snake drops and gives consolation card`: pos 24, dadu 2 → 26 → `snake{from:26,to:6}`, `card_gain{reason:'hiburan'}`.
  - `bounce at end`: pos 98, dadu 5 → path `[99,100,99,98,97]`, event `bounce`, lalu 97 adalah kepala ular → `snake{from:97,to:77}`, pos akhir 77.
  - `exact finish wins (retire mati)`: pos 97 dicegah ular dengan menaruh pemain di 96, dadu 4 → pos 100 → `retire`, `over{reason:'finish'}`.
  - `senggol pushes 2, not on tile 1`: dua pemain; B di 8, A dari 5 dadu 3 → B ke 6 (event `senggol`). Pemain di 1 tidak didorong.
  - `skip consumes turn`: `skip:1` → event `skip`, giliran pindah, `skip` jadi 0.
  - `reverse moves backward and clears`: `reverse:true`, pos 10, dadu 4 → pos 6, `reverse:false`, tidak di bawah 1.
  - `jurus tile gives card (max 3)`: mendarat di 7 dengan 3 kartu → tidak bertambah.
  - `nasib applies row`: atur `rand` supaya kartu Kondangan dan dadu 5 → `move:+4`.
  - `chain terminates`: susun papan uji (lewat `game({ boardOverride })`) dengan Nasib yang terus memindahkan ke Nasib lain → `apply` selesai, kedalaman rantai ≤ 5, pos di dalam 1..size.
  - `turn order wraps and round increments`.

- [ ] **Step 2: FAIL.**

- [ ] **Step 3: Implementasi** — `engine.js` hanya mengatur pending/giliran dan memanggil `rules/move.js`: `rollAndMove(state, p, rand, ev)`, `resolveTile(state, p, rand, ev, depth)` dengan batas `depth ≤ 5`. Urutan di satu petak: jebakan → tangga/ular → petak Jurus → petak Nasib (rekursif) → senggol. Keputusan (beli/sogok) belum ada di task ini; titik sisipnya ditandai di `resolveTile`.

- [ ] **Step 4: PASS.**  **Step 5: Commit** `feat(core): game state and movement rules`

---

### Task 4: Kartu Jurus dan tangkisan

**Files:**
- Create: `src/core/rules/jurus.js`, `tests/jurus.test.mjs`
- Modify: `src/core/engine.js` (aksi `PLAY_CARD`, `DEFEND`, `TIMEOUT` untuk pending `defend`)

**Interfaces:**
- Produces: `validTargets(state, p, card) → number[]`, `playCard(state, action, rand, ev)`, `resolveDefense(state, action, rand, ev)`.

- [ ] **Step 1: Tes gagal**, satu per perilaku:
  - Santet −6 (Normal) / −4 (Santai); Tilang `skip+1`; Tukar menukar `pos`; Begal memindah 1 kartu acak (gagal diam-diam bila target kosong, kartu tetap terpakai); Pinjol memasang `traps[tile]=p` di 1–6 petak depan target, bukan di tangga/ular/100; Salah Jalan `reverse=true` untuk target (tidak bisa ke target yang sudah `reverse` atau di petak 1); Putar Balik `reverse=true` untuk diri sendiri.
  - `defend pending when target holds defense`: target punya ORDAL → `pending.kind==='defend'`, `pending.p===target`, efek belum terjadi.
  - `ORDAL cancels`, `RUQYAH reflects to attacker` (Tukar yang dipantulkan = tetap menukar; Begal yang dipantulkan = target membegal penyerang).
  - `defend timeout = no defense` (aksi `TIMEOUT` dari host).
  - `second card same turn rejected` (`bad_action`), `card not in hand rejected` (`bad_card`), `invalid target rejected` (`bad_target`).
  - `trap triggers once for others, not owner`, dan hilang setelah kena.
  - `catch-up`: di awal giliran, pemain dengan `pos` terendah (tanpa seri) dan tangan kosong dapat kartu bila `rand(100) < BAL.catchupChance*100`.

- [ ] **Step 2: FAIL.  Step 3: Implementasi** (efek pakai `effectValues(settings.intensity)`).  **Step 4: PASS.  Step 5: Commit** `feat(core): jurus cards and defenses`

---

### Task 5: Rezeki (koin)

**Files:**
- Create: `src/core/rules/rezeki.js`, `tests/rezeki.test.mjs`
- Modify: `src/core/rules/move.js` (titik sisip keputusan), `src/core/engine.js` (aksi `DECIDE`/`TIMEOUT` untuk `buy_card` dan `sogok`)

**Interfaces:**
- Produces: `pay(state, p, amount, reason, ev) → void` (koin tidak pernah negatif; kekurangan → mundur `min(10, ceil(short / BAL.shortfallTilesPer))` petak tanpa memicu petak baru, event `coins` + `move`), `gain(state, p, amount, reason, ev)`, `paySalary(state, p, ev)`, `tickDebt(state, p, ev)`.

- [ ] **Step 1: Tes gagal** (semua dengan `rezeki:'sedang'` kecuali disebut):
  - `start coins` 40; `rezeki off → all coin effects ignored` (koin tetap 0, tidak ada pending beli/sogok, kartu Jurus gratis seperti Task 3).
  - `salary once per phase per generation`: masuk fase baru → +15; turun lewat ular lalu masuk lagi → tidak dibayar lagi.
  - `jurus tile becomes purchase`: mendarat di petak Jurus dengan koin ≥10 → `pending.kind==='buy_card'`; `DECIDE yes` → −10, dapat kartu; `no`/`TIMEOUT` → tidak dapat. Koin <10 → tidak ada tawaran.
  - `snake offers sogok`: kepala ular 26→6, koin cukup → `pending.kind==='sogok'`, biaya `10 + 20`; `yes` → tetap di 26, event `sogok`; `no` → turun.
  - `pinjol adds debt`: kena ular "Kena Pinjol" atau jebakan Pinjol → `debt += 30`; tiap giliran sendiri ke-3 bayar 10 lewat `pay`.
  - `shortfall moves back`: koin 3, harus bayar 10 → koin 0, mundur 2.
  - `nasib coins`: hasil Nasib `coins:+20` menambah koin.
  - `continuation survives JSON`: setelah `pending.kind==='sogok'`, `apply(JSON.parse(JSON.stringify(state)), DECIDE)` memberi hasil sama dengan tanpa round-trip.

- [ ] **Step 2: FAIL.  Step 3: Implementasi** (keputusan memakai `pending.then`, data murni).  **Step 4: PASS.  Step 5: Commit** `feat(core): rezeki economy`

---

### Task 6: Properti, KPR, dan syarat pensiun

**Files:**
- Create: `src/core/rules/property.js`, `src/core/rules/retire.js`, `tests/property.test.mjs`, `tests/retire.test.mjs`
- Modify: `src/core/rules/move.js`, `src/core/engine.js`

**Interfaces:**
- Produces: `onPropertyTile(state, p, tile, ev)` (memasang pending `buy_prop` atau membayar sewa), `onKprTile`, `canRetire(state, p) → {ok, missing: ('nikah'|'rumah'|'tabungan')[]}`, `retireOrReject(state, p, rand, ev)`.

- [ ] **Step 1: Tes gagal:**
  - Properti (`property:true`): petak kosong + koin cukup → `buy_prop`; beli → `owners[tile]=p`, −harga, event `buy`. Pemain lain mendarat → `rent` ke pemilik (lewat `pay`, jadi bisa mundur bila kurang). Pemilik mendarat → tidak terjadi apa-apa. `property:false` → petak properti adalah petak biasa.
  - KPR: mendarat di petak `kpr` dengan koin ≥80 dan `house:false` → `buy_house`; beli → `house:true`.
  - Nikah: masuk fase "Nikah & Keluarga" pertama kali → `married:true`, event `married`.
  - `retire ringan rejects unmarried`: sampai 100 tanpa nikah → `retire_reject{missing:['nikah']}`, pos = awal fase sebelum Pensiun.
  - `retire lengkap`: perlu nikah + rumah + koin ≥100; daftar `missing` sesuai kekurangan.
  - `retire mati`: langsung pensiun.

- [ ] **Step 2: FAIL.  Step 3: Implementasi.  Step 4: PASS.  Step 5: Commit** `feat(core): property, KPR, retirement requirements`

---

### Task 7: Generasi, skor, batas waktu, penghargaan

**Files:**
- Create: `src/core/score.js`, `tests/generation.test.mjs`, `tests/score.test.mjs`
- Modify: `src/core/rules/retire.js`, `src/core/engine.js` (aksi `TIME_UP`)

**Interfaces:**
- Produces: `scoreOf(state, p) → {total, parts:{tiles, retire, coins, props, reqs}}`, `ranking(state) → [{p, total}]` (urut turun, seri dipecah oleh `pos` lalu indeks kursi), `awards(state) → [{p, title, why}]`.

- [ ] **Step 1: Tes gagal:**
  - `generations: 2`: pensiun di gen 1 → event `retire{gen:1}`, lalu `newgen{gen:2}`, pos 1, koin `floor(coins × 0.5)`, properti & `house` tetap, `married` direset, `seenPhases` direset, kartu tetap; game belum selesai.
  - Pensiun di generasi terakhir → `over{reason:'finish'}`; pemenang = peringkat 1 menurut `ranking` (bukan otomatis yang pensiun).
  - `generations: 1` → pemenang adalah yang pensiun (skor tetap dihitung untuk tampilan).
  - `time up waits for turn end`: `TIME_UP` saat `pending.kind==='buy_prop'` → ditandai `state.timeUp=true`, game berakhir tepat setelah pending `turn` berikutnya akan dibuat, event `over{reason:'time'}`.
  - `scoreOf` memakai bobot `BAL.score`.
  - `awards` minimal: Korban Pinjol Sejati (paling banyak kena pinjol/debtMax), Raja Orang Dalam (blok terbanyak), Dukun Kampung (serangan terkirim terbanyak), Samsak Tetangga (diserang terbanyak), Juragan Kos (sewa diterima terbanyak, hanya bila properti aktif), Raja Utang (debtMax tertinggi, hanya bila Rezeki aktif); penghargaan tanpa pemenang (nilai 0) tidak ditampilkan.

- [ ] **Step 2: FAIL.  Step 3: Implementasi.  Step 4: PASS.  Step 5: Commit** `feat(core): generations, scoring, time limit, awards`

---

### Task 8: Bot, simulasi, dan penyetelan keseimbangan

**Files:**
- Create: `src/core/bot.js`, `sim/simulate.mjs`, `tests/bot.test.mjs`
- Modify (penyetelan): `src/core/balance.js`, `src/core/boards.js`, `src/core/cards.js`

**Interfaces:**
- Produces: `chooseAction(state, p, rand) → Action` untuk pending apa pun milik `p` (giliran: mungkin `PLAY_CARD` dulu, lalu `ROLL`; `defend`: tangkis 75% bila punya kartu; beli kartu bila koin ≥ harga+20; beli properti bila koin ≥ harga+30; KPR bila koin ≥ harga+20 dan syarat rumah dibutuhkan; sogok bila koin ≥ biaya+20 dan ular turun ≥ 15 petak). Perilaku serangan sama dengan `botPlan` di `preview/game.js`.
- `node sim/simulate.mjs --preset kilat|normal|seumur --players 10 --games 2000` mencetak: rata-rata/median/p90 ronde, giliran, perkiraan menit dengan **8 detik/giliran**, dan rata-rata event per jenis.

- [ ] **Step 1: Tes gagal** (`tests/bot.test.mjs`): untuk tiap preset × {2, 6, 10} pemain × 200 game, semua kursi bot dengan `rand` ber-seed: setiap game selesai (`over`) dalam < 5000 aksi, tidak ada `RuleError`, koin tidak pernah negatif, pos selalu 1..size, total kartu (tangan+tumpukan+buangan) konstan.

- [ ] **Step 2: FAIL.  Step 3: Implementasi bot + simulator.  Step 4: PASS.**

- [ ] **Step 5: Setel keseimbangan** sampai `simulate` untuk 10 pemain memenuhi (rata-rata giliran × 8 detik): **Kilat 20–30 menit (150–225 giliran)**, **Normal 45–60 menit (337–450)**, **Seumur Hidup ≥ 60 menit (≥ 450, dan < 900)**. Yang boleh diubah: angka `BAL`, tata letak ular/tangga (termasuk papan 100), komposisi tumpukan per intensitas. Rasa main tetap: 1 dadu, saling ngerjain, harus pas. Catat angka akhir hasil simulasi di `README.md` bagian "Keseimbangan".

- [ ] **Step 6: Commit** `feat(core): bots, simulator, balance tuning`

---

### Task 9: Penyaringan, protokol, dan HostSession

**Files:**
- Create: `src/config.js`, `src/core/view.js`, `src/net/protocol.js`, `src/net/transport-memory.js`, `src/net/host.js`, `tests/view.test.mjs`, `tests/host.test.mjs`

**Interfaces:**
- `config.js`: `VERSION = '1.0.0'`, `PEER_PREFIX = 'tangga-rezeki-v1-'`, `ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]` plus komentar cara menambah TURN.
- `view.js`: `viewFor(state, seat) → state` (tangan orang lain jadi `{count}`, `deck`/`discard` jadi jumlah), `eventsFor(events, seat)` (`card_gain.card` jadi `null` untuk selain pemiliknya).
- `protocol.js`: `newRoomCode(rand) → string`, `MSG` konstanta. Klien→host: `HELLO{version,name,avatar,token?,password?}`, `INTENT{action}`, `READY{ready}`, `CHAT{text}`, `REACT{emoji}`, `PONG`. Host→klien: `WELCOME{seat,token,code}`, `REJECT{reason}` (`'penuh'|'nama_dipakai'|'password_salah'|'versi_beda'|'sudah_mulai'`), `LOBBY{seats,settings,notes}`, `STATE{seq,state,events,hostGen,succession}` (`succession` = kursi cadangan berurutan), `BACKUP{snapshot}` (hanya ke 2 cadangan teratas; `snapshot` = objek yang sama dengan simpanan `tr.host.v1`), `CHAT`, `REACT`, `PING`, `END{reason}`.
- `transport-memory.js`: `createMemoryNet() → { hostTransport, connect(): Conn }`; `Transport = { onConnection(cb) }`, `Conn = { send(msg), onMessage(cb), onClose(cb), close() }`.
- `host.js`: `new HostSession({ transport, storage, clock, rand, hostPlayer, code })` dengan metode `setSettings(s)`, `addBot()`, `removeSeat(seat)`, `kick(seat)`, `start()`, `localIntent(action)`, `on(event, cb)` (`'lobby'|'state'|'chat'|'react'|'end'`), `static restore({ transport, storage, clock, rand }) → HostSession|null`. `storage = { get(k), set(k,v), remove(k) }`, `clock = { now(), setTimeout(fn,ms), clearTimeout(id) }`.

- [ ] **Step 1: Tes gagal** (`tests/view.test.mjs`): tangan lawan tersembunyi, tangan sendiri utuh, tumpukan jadi jumlah, `card_gain` lawan tersembunyi.

- [ ] **Step 2: Tes gagal** (`tests/host.test.mjs`, memakai transport memori + jam palsu):
  - `join rejections`: room penuh, nama dipakai, password salah, versi beda, game sudah mulai → masing-masing `REJECT` dengan `reason` yang sesuai, koneksi ditutup.
  - `start broadcasts filtered state`: tiap klien menerima `STATE` yang lolos `viewFor` miliknya.
  - `intent from wrong seat ignored` (tidak ada `STATE` baru, host tidak crash).
  - `turn timer`: tidak ada aksi selama `turnSec` → host mengirim `TIMEOUT`/aksi autopilot; `idleTurns` naik.
  - `AFK autopilot after 2 idle turns`: giliran berikutnya dimainkan bot segera (< 1,5 detik jam palsu); aksi apa pun dari kursi itu mematikan `autopilot`.
  - `disconnected defender resolves by timeout`: klien target menutup koneksi saat `defend` → setelah 8 detik jam palsu, efek serangan terjadi dan giliran lanjut.
  - `reconnect with token keeps seat`: klien putus lalu `HELLO{token}` → `WELCOME` dengan kursi yang sama, `autopilot` mati.
  - `saves after every action`: `storage.get('tr.host.v1')` berisi `{code, savedAt, state, seats, tokens, settings, elapsedMs}` yang terbaru.
  - `restore re-issues pending decision`: simpan saat `pending.kind==='buy_prop'`, buat host baru dengan `HostSession.restore`, klien tersambung ulang → menerima `STATE` dengan pending yang sama, timer dimulai ulang, aksi `DECIDE` hanya diterapkan sekali.
  - `backup snapshots`: 2 manusia tersambung pertama (selain host) menerima `BACKUP` setelah setiap aksi; yang lain tidak; `succession` di `STATE` sesuai urutan gabung dan berubah saat cadangan putus.
  - `restore refuses stale save`: `savedAt` > 120 detik lalu → `restore` mengembalikan `null` dan menghapus simpanan.
  - `time limit`: `timeLimitMin: 30` → setelah `elapsedMs` mencapai 30 menit (jam palsu), host mengirim `TIME_UP`.
  - `ping drop`: klien tidak membalas `PING` selama 20 detik → dianggap putus (kursi ke autopilot saat gilirannya).

- [ ] **Step 3: FAIL.  Step 4: Implementasi.** Host menjalankan bot dengan jeda kecil (`clock.setTimeout`) supaya UI sempat menganimasikan; untuk tes jeda bisa 0 lewat opsi `botDelayMs`. Simpan ke `storage` setelah setiap `apply`. Satu `seq` naik per `STATE`.

- [ ] **Step 5: PASS.  Step 6: Commit** `feat(net): state filtering, protocol, host session`

---

### Task 10: ClientSession, transport PeerJS, dan pemulihan host di browser

**Files:**
- Create: `src/net/client.js`, `src/net/transport-peer.js`, `tests/client.test.mjs`

**Interfaces:**
- Consumes: Task 9 (`protocol`, `HostSession`, `transport-memory`).
- Produces:
  - `new ClientSession({ connect, storage, clock })` dengan `join({code, name, avatar, password})`, `intent(action)`, `chat(text)`, `react(emoji)`, `on('status'|'lobby'|'state'|'chat'|'react'|'end'|'reject', cb)`. Status: `'connecting'|'connected'|'host_reconnecting'|'ended'`. Token disimpan di `storage` dengan kunci `tr.client.v1.<CODE>`.
  - `transport-peer.js`: `peerHostTransport(code, hostGen) → Promise<Transport>` (Peer dengan id `PEER_PREFIX + code + '-' + hostGen`; bila `unavailable-id`, coba lagi tiap 2 detik sampai 60 detik — PeerJS butuh waktu melepas id lama setelah host refresh), `peerConnect(code, hostGen) → Promise<Conn>` (`reliable: true`; bila gagal dan ada TURN di `ICE_SERVERS`, coba sekali lagi dengan `iceTransportPolicy: 'relay'`). PeerJS diambil dari `window.Peer` (importmap/skrip CDN).

- [ ] **Step 1: Tes gagal** (`tests/client.test.mjs`, transport memori): `host_reconnecting` muncul saat koneksi ke host putus; klien mencoba lagi tiap 3 detik; host baru (dipulihkan) menerima → status kembali `connected` dengan kursi sama; tidak tersambung 60 detik → `ended`. (Pindah host ada di Task 10b.) `REJECT` diteruskan ke `on('reject')`.

- [ ] **Step 2: FAIL.  Step 3: Implementasi.  Step 4: PASS.**

- [ ] **Step 5: Uji manual PeerJS** dengan halaman uji sementara `tools/net-check.html` (dua tab: satu host, satu klien; tampilkan log pesan). Hasil yang diharapkan: klien gabung dengan kode, host refresh → klien menampilkan `host_reconnecting` lalu `connected` lagi. Hapus halaman uji setelah UI Task 13 bisa melakukan hal yang sama.

- [ ] **Step 6: Commit** `feat(net): client session and PeerJS transport`

---

### Task 10b: Pindah host otomatis

**Files:**
- Create: `src/net/migration.js`, `tests/migration.test.mjs`
- Modify: `src/net/host.js`, `src/net/client.js`

**Interfaces:**
- Consumes: `HostSession`, `ClientSession`, `BACKUP`/`succession`/`hostGen` (Task 9–10).
- Produces: `HostSession.fromBackup({ snapshot, transport, storage, clock, rand, mySeat, hostGen }) → HostSession`; di `ClientSession` status tambahan `'host_migrating'` dan event `on('become_host', ({snapshot, hostGen}) => …)` yang dipakai UI untuk membuat host baru di browser itu; `migration.js`: `takeoverDelayMs(rank) → 20000 + 10000 × rank`, `nextHostGen(g) → g + 1`.

- [ ] **Step 1: Tes gagal** (`tests/migration.test.mjs`, transport memori yang mendukung banyak ID peer + jam palsu; host A, klien B (cadangan 1), C (cadangan 2), D):
  - `takeover after 20s`: A ditutup → B, C, D `host_reconnecting`; pada 20 detik B menjadi host `hostGen 1` dari snapshot terakhir; C dan D tersambung ke B dengan kursi sama; `STATE` berikutnya punya `seq` lebih besar dan state sama dengan snapshot; kursi A `autopilot`.
  - `refresh within 20s keeps original host`: A dipulihkan (`HostSession.restore`) di detik 10 → semua kembali ke A, tidak ada pindah host.
  - `second backup takes over`: A dan B hilang → C mengambil alih di 30 detik.
  - `old host returns as player`: setelah B jadi host, A dimuat ulang → A mencoba `hostGen 1` lebih dulu, berhasil, masuk sebagai klien ke kursinya (autopilot mati).
  - `no double host`: host lama yang kembali tidak pernah ikut membuka `hostGen 0` kalau `hostGen 1` hidup; klien hanya menerima `STATE` dari satu host (yang `hostGen`-nya tertinggi).
  - `no double apply`: aksi yang sudah ada di snapshot tidak diterapkan ulang oleh host baru.
  - `no humans left`: semua manusia selain host putus lalu host pergi → setelah 60 detik semua klien `ended`; game dengan hanya host + bot yang host-nya pergi juga berakhir.
  - `new host picks new backups`: setelah B jadi host, C dan D menerima `BACKUP`.

- [ ] **Step 2: FAIL.  Step 3: Implementasi.  Step 4: PASS.**
- [ ] **Step 5: Uji manual PeerJS** dengan `tools/net-check.html` (3 tab): tutup tab host → dalam ±20 detik tab cadangan menjadi host dan tab ketiga lanjut.
- [ ] **Step 6: Commit** `feat(net): automatic host migration`

---

### Task 11: Port papan 3D untuk ukuran papan dan properti

**Files:**
- Create (disalin dari `preview/` lalu diubah): `index.html`, `style.css`, `src/ui/board3d.js`, `src/ui/decor.js`, `src/ui/sfx.js`, `src/ui/prefs.js` (dari `preview/settings.js`), `src/ui/glossary.js`
- Create: `tools/smoke.mjs`

**Interfaces:**
- Consumes: `getBoard`, `tileCoord`, `phaseOf` (Task 1).
- Produces (`board3d.js`): `init(canvasHost)`, `buildBoard(board)` (bisa dipanggil ulang untuk ukuran lain), `tileXZ(n)`, `setupPawns(players)`, `layout(players)`, `hopPath(i, path)`, `climb(i, from, to)`, `slide(i, snakeIdx)`, `setTrap(tile, on)`, `setOwner(tile, ownerColor|null)` (bangunan kecil berwarna pemilik), `setGenMark(i, gen)`, `rollDice3D(n, nearIdx)`, efek (`celebrate`, `squash`, `tremble`, `smoke`, `sparkle`, `shake`), kamera (`resetCam`, `setFollow`, `setLocked`, `setView`), `setQuality`, `setSpeed`, `setShake`, `setTipProvider(fn)`.

- [ ] **Step 1: Salin file preview; ganti impor `data.js` ke `src/core/boards.js`/`cards.js`.**
- [ ] **Step 2: Generalisasi geometri**: papan `cols × rows` berpusat di titik asal (1 unit per petak), tekstur kanvas papan mengikuti rasio, jalan kotak bersudut bulat memakai setengah-lebar x/z terpisah (`hx = cols/2 + 1.35`, `hz = rows/2 + 1.35`), bangunan fase diletakkan berurutan di sekeliling papan dari daftar `board.phases[].building`, posisi pohon/rumah/tiang dihitung relatif terhadap `hx/hz`, jarak kamera awal diskalakan supaya seluruh papan terlihat di 1600×900.
- [ ] **Step 3: Tambah `setOwner` dan `setGenMark`.**
- [ ] **Step 4: Tulis `tools/smoke.mjs`**: menjalankan Edge/Chrome headless lewat CDP (pola dari skrip screenshot preview), membuka URL yang diberikan, mengumpulkan `Runtime.exceptionThrown` dan `console.error`, menyimpan screenshot ke path argumen, keluar dengan kode ≠ 0 bila ada exception. Halaman uji sementara `tools/board-check.html?size=150` memanggil `buildBoard` saja.
- [ ] **Step 5: Verifikasi**: `node tools/smoke.mjs "http://localhost:5173/tools/board-check.html?size=100" out100.png` (lalu 150, 200) → tanpa exception; lihat ketiga screenshot: seluruh papan terlihat, jalan tidak menembus papan, bangunan tidak menumpuk.
- [ ] **Step 6: Commit** `feat(ui): 3D board for 100/150/200 with property markers`

---

### Task 12: Layar permainan (pemutar events, HUD, keputusan)

**Files:**
- Create: `src/ui/player.js`, `src/ui/hud.js`, `src/ui/app.js` (bagian game)
- Modify: `index.html`, `style.css`

**Interfaces:**
- Consumes: `ClientSession`/`HostSession` events (Task 9–10), `board3d` (Task 11), `viewFor` state.
- Produces:
  - `playEvents(events, state, ctx) → Promise` (antre, berurutan; tiap jenis event dari Kontrak bersama punya animasi/suara/toast; event yang tidak dikenal dilewati dengan `console.warn`). Animasi giliran pemain lain memakai kecepatan ×0.75.
  - `renderHud(state, mySeat)`: daftar pemain (posisi, jumlah kartu, koin & utang bila Rezeki, ikon syarat 💍🏠💰 bila syarat pensiun aktif, tanda generasi, tanda 🤖 autopilot/📴 putus), tangan kartu, timer giliran, tombol LEMPAR DADU.
  - Modal keputusan untuk pending milik saya: `defend` (8 detik, tombol kartu tangkis + "Terima nasib"), `buy_card`, `buy_prop`, `buy_house`, `sogok` (harga dan saldo terlihat, hitung mundur sesuai `turnSec`).
  - Tombol emoji reaksi & chat terkirim lewat sesi.
- `?dev=1&auto=1&preset=kilat|normal|seumur` di URL: mode lawan bot dengan 9 bot dan preset itu, kursi sendiri juga autopilot, kecepatan animasi maksimum — dipakai uji asap.

- [ ] **Step 1: Implementasi pemutar events, HUD, modal** (memindahkan logika tampilan dari `preview/game.js`; logika aturan tidak boleh tersisa di UI).
- [ ] **Step 2: Mode lawan bot**: `HostSession` dengan transport tanpa klien jarak jauh, kursi 0 = pemain lokal.
- [ ] **Step 3: Verifikasi**: `node tools/smoke.mjs "http://localhost:5173/?dev=1&auto=1&preset=seumur" game.png` dengan batas waktu 10 menit → layar akhir tercapai (cek elemen `#end` ada), tanpa exception. Ulangi untuk `preset=kilat` dan `preset=normal`.
- [ ] **Step 4: Verifikasi manual**: main 1 game Normal lawan 3 bot; semua modal keputusan muncul setidaknya sekali; koin, utang, syarat, dan pemilik properti tampil benar.
- [ ] **Step 5: Commit** `feat(ui): game screen driven by engine events`

---

### Task 13: Menu, lobby, layar akhir, dan layar "Host menyambung ulang"

**Files:**
- Create: `src/ui/menu.js`, `src/ui/lobby.js`, `src/ui/endscreen.js`
- Modify: `src/ui/app.js`, `index.html`, `style.css`

**Interfaces:**
- Consumes: `HostSession`, `ClientSession`, `peerHostTransport`, `peerConnect`, `PRESETS`, `normalize`, `ranking`, `awards`.
- Produces: alur §4 spek.
  - **Menu**: nama (disimpan lokal), pilih avatar/warna, **Buat Room**, **Gabung Room** (kode), **Main Lawan Bot**, **📖 Panduan**, **⚙️ Pengaturan**. Membuka `?room=KODE` langsung mengisi form gabung.
  - **Lobby**: kode room besar + tombol salin link (`location.origin + location.pathname + '?room=' + code`), daftar kursi (tambah/hapus bot, keluarkan pemain: host saja), panel pengaturan §7 dengan tombol preset 🏃 Kilat / 🎲 Normal / 🏠 Seumur Hidup, catatan dari `normalize` (mis. "Rezeki otomatis nyala karena Properti aktif"), chat, tombol Siap (pemain) / Mulai (host, aktif bila ≥2 peserta). Pemain non-host melihat pengaturan tanpa bisa mengubah.
  - **Layar akhir**: peringkat dengan rincian skor (`scoreOf.parts`), penghargaan, **📸 Simpan Gambar** dan **📤 Bagikan**, **Main Lagi** (kembali ke lobby yang sama dengan pengaturan sama) dan **Keluar**.
  - **Gambar papan peringkat** (`src/ui/sharecard.js`: `renderShareCard({ranking, awards, players, settings, date}) → Promise<Blob>`): kanvas **1080×1350** PNG bergaya stiker game (latar biru langit, kartu krem bergaris navy, font Nunito), isi: judul "Tangga Rezeki by Yuyun", preset/ukuran papan + tanggal, peringkat semua pemain (avatar warna, nama, total skor, 🥇🥈🥉 untuk 3 teratas), maks. 4 penghargaan, dan teks kecil link game (`location.origin + location.pathname`). **📸 Simpan Gambar** mengunduh `tangga-rezeki-<YYYYMMDD-HHmm>.png`; **📤 Bagikan** memakai `navigator.share({ files: [file] })` bila `navigator.canShare` mendukung file, kalau tidak jatuh ke unduh + salin link ke clipboard dengan toast "Gambar tersimpan, link disalin". Tunggu `document.fonts.ready` sebelum menggambar.
  - **Overlay "Host menyambung ulang…"** saat status `host_reconnecting`, berganti "Pindah host ke <nama>…" saat `host_migrating`; toast "<nama> sekarang jadi host" setelah pindah; `become_host` → browser ini membuat `HostSession.fromBackup` dengan transport PeerJS `hostGen` baru dan UI tetap di layar game; `ended` → pesan "Host tidak bisa dihubungi. Game berakhir." + tombol ke menu.
  - **Pesan penolakan** (`REJECT`): `penuh` → "Room sudah penuh", `nama_dipakai` → "Nama itu sudah dipakai di room ini", `password_salah` → "Password salah", `versi_beda` → "Versi game kamu beda dengan host. Refresh halaman dulu", `sudah_mulai` → "Game sudah mulai".
  - **Host refresh**: saat `app.js` dimuat dan `HostSession.restore` mengembalikan sesi, langsung masuk ke game yang dipulihkan.

- [ ] **Step 1: Implementasi.**
- [ ] **Step 2: Verifikasi manual 2 browser** (Edge + Chrome, atau dua profil): buat room, gabung lewat link, ubah preset (klien melihat perubahan), mulai, main beberapa giliran, **refresh host di tengah dialog beli** → klien melihat overlay lalu game lanjut dengan dialog yang sama; **tutup tab host** → dalam ±20 detik browser cadangan menjadi host dan game lanjut; buka lagi tab host lama → dia masuk sebagai pemain.
- [ ] **Step 3: Commit** `feat(ui): menu, lobby, end screen, host reconnect overlay`

---

### Task 14: Panduan untuk mekanik aktif, README, dan uji akhir

**Files:**
- Modify: `src/ui/glossary.js`, `README.md`

**Interfaces:**
- Consumes: semua di atas.

- [ ] **Step 1: Panduan Simbol** mengikuti room yang sedang dimainkan: ukuran papan dan fasenya, ular/tangga papan itu, kartu dengan nilai efek sesuai intensitas, plus tab **Rezeki**, **Properti**, **Pensiun & Generasi**, dan **Skor** yang hanya tampil bila mekaniknya aktif. Keterangan sorot (hover) juga mencakup petak properti (pemilik, harga, sewa) dan KPR.
- [ ] **Step 2: README**: cara main singkat, cara menjalankan lokal (`npx http-server -p 5173 -c-1`), cara deploy ke GitHub Pages (push ke branch, aktifkan Pages dari root), cara menambah TURN di `src/config.js`, hasil keseimbangan dari Task 8.
- [ ] **Step 3: Uji akhir**:
  - `node --test tests/` → semua PASS.
  - Uji asap ketiga preset (Task 12 Step 3) → PASS.
  - Uji 10 peserta: 1 host + 4 tab klien di mesin ini + 5 bot, preset Kilat, sampai layar akhir; lalu 2 perangkat di jaringan berbeda (mis. laptop + HP dengan tethering) bergabung lewat link.
  - Ukur durasi nyata satu game Kilat dengan 10 kursi (manusia + bot) dan catat di README.
- [ ] **Step 4: Commit** `docs: guide for active mechanics, README, release checks`
