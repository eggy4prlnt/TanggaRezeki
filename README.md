# Tangga Rezeki by Yuyun

Game ular tangga online bertema kehidupan orang Indonesia. 2–10 kursi per room, kursi kosong bisa diisi bot.
Jalan langsung di browser (Chrome, Edge, Firefox desktop): HTML + JS ES modules, tanpa build, tanpa backend.
Three.js dan PeerJS diambil dari CDN; pemain saling tersambung langsung (WebRTC) lewat server sinyal PeerJS gratis.

## Cara main singkat

1. Menu awal punya dua pilihan: **🏠 Buat Room** atau **🚪 Gabung Room**. Buat Room → isi nama, avatar, warna →
   bagikan link (tombol SALIN LINK) ke teman. Teman membuka link: form Gabung langsung terbuka dengan kodenya, tinggal
   isi nama lalu **GABUNG**. Atau **🤖 Main lawan bot** untuk main sendiri.
2. Di lobby, host memilih preset (**🏃 Kilat**, **🎲 Normal**, **🏠 Seumur Hidup**) atau mengatur sendiri, menambah bot,
   lalu menekan **MULAI**.
3. Di giliranmu: boleh pakai 1 kartu Jurus dulu (maks. 3 di tangan), lalu **LEMPAR DADU**. Tangga naik, ular turun,
   petak 🃏 memberi kartu Jurus, petak ❓ kartu Nasib. Mendarat di petak yang ada bidaknya = senggolan.
4. Petak akhir harus pas; kelebihan memantul. Mekanik panjang (Rezeki, Properti, Syarat pensiun, Generasi) mengubah
   cara menang: buka **📖 Panduan Simbol** di dalam game. Isinya mengikuti room yang sedang dimainkan (ukuran papan,
   ular & tangga papan itu, nilai kartu sesuai intensitas, plus tab Rezeki / Properti / Pensiun & Generasi / Skor
   bila mekaniknya menyala). Arahkan mouse ke petak untuk keterangannya (termasuk pemilik, harga, sewa properti, KPR).
5. Kalau host putus, game menunggu "Host menyambung ulang…"; kalau host tidak kembali dalam 20 detik, pemain cadangan
   otomatis mengambil alih. Pemain yang refresh kembali ke kursinya.

## Menjalankan lokal

> Sejak Ruling R42 main online lewat server Node milik sendiri (bukan PeerJS lagi). Bagian README lain yang
> menyebut PeerJS/TURN/GitHub Pages sudah usang dan akan ditulis ulang.

Butuh Node.js ≥ 22.13 (disarankan 24). Server yang sama melayani situs statis, WebSocket `/ws`, dan menyimpan room
di SQLite (`DB_PATH`, bawaan `data/tangga-rezeki.db`):

```
npm install
PORT=5173 npm start          # atau: docker compose up -d --build  (port 8080, volume untuk DB)
```

Buka <http://localhost:5173/> untuk halaman depan (landing); game-nya ada di <http://localhost:5173/main.html>.
Link lama `/?room=KODE` (dan parameter pengembang) otomatis diteruskan ke `main.html`. Untuk main online di satu komputer, buka beberapa jendela (atau profil browser
berbeda, karena token kursi disimpan di localStorage). Mode pengembang: tambahkan `?dev=1` di URL `main.html`.

## Menjalankan tes

```
node --test
```

Pemeriksaan browser (butuh Edge/Chrome terpasang dan server statis di port 5180:
`npx -y http-server -p 5180 -c-1 -s`):

| Perintah | Isi |
|---|---|
| `node tools/smoke.mjs "http://localhost:5180/main.html?dev=1&auto=1&preset=kilat" tools/out/kilat.png --until=#end` | satu game otomatis (1 autopilot + 9 bot) sampai layar akhir; gagal bila ada error halaman. Preset `normal` / `seumur` juga. |
| `node tools/guide-check.mjs` | Panduan Simbol di menu, Kilat, Seumur Hidup + sorot petak properti & KPR |
| `node tools/online-check.mjs` | 4 browser lewat PeerJS sungguhan: gabung, tolak, refresh, pindah host, layar akhir, Main Lagi |
| `node tools/ten-check.mjs` | 10 kursi: 1 host + 4 klien (5 browser, PeerJS sungguhan) + 5 bot, Kilat, sampai layar akhir, dan mengukur durasinya |

## Deploy ke GitHub Pages

1. Push repo ini ke GitHub (mis. `git remote add origin https://github.com/<akun>/tangga-rezeki.git`, lalu
   `git push -u origin main`). Di root: `index.html` (halaman depan), `landing.css`, `landing.js`, `assets/landing/` (screenshot), dan game: `main.html`, `style.css`, `src/`.
2. Di GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, pilih branch `main`
   dan folder **`/ (root)`**, lalu **Save**.
3. Tunggu 1–2 menit; halaman depan ada di `https://<akun>.github.io/tangga-rezeki/`, game di `…/main.html`.
   Link room (`…/main.html?room=KODE`) bisa langsung dibagikan; link lama `…/?room=KODE` tetap jalan (diteruskan).

Tidak ada langkah build. Folder `preview/`, `docs/`, `sim/`, `tests/`, `tools/` ikut ter-upload tapi tidak dipakai game.
Setiap rilis yang mengubah protokol: naikkan `VERSION` di `src/config.js` supaya pemain dengan versi lama ditolak
dengan pesan yang jelas, bukan error aneh.

## Koneksi antarjaringan dan TURN

Pemain tersambung langsung (peer-to-peer). Server STUN gratis (`src/config.js` → `ICE_SERVERS`) cukup untuk
sebagian besar jaringan rumah dan HP. Di jaringan yang ketat (NAT simetris: sebagian jaringan kantor/kampus,
beberapa operator seluler) koneksi langsung bisa gagal; gejalanya: gabung room berhenti di "tidak terhubung"
padahal kodenya benar, atau satu pemain terus "📴 putus". Obatnya server **TURN** (perantara lalu lintas).

Kalau jaringan host putus sekitar 35 detik (tab host masih terbuka), pemain cadangan mengambil alih dari salinan
terakhirnya, jadi langkah ~35 detik terakhir bisa terulang/batal; game tetap lanjut (Ruling R13).

Menambah TURN:

1. Siapkan server TURN: layanan dengan kredensial sementara (mis. Cloudflare Realtime TURN, Metered, Twilio)
   atau coturn sendiri dengan `use-auth-secret`.
2. Tambahkan entrinya ke `ICE_SERVERS` di `src/config.js`:
   ```js
   export const ICE_SERVERS = [
     { urls: 'stun:stun.l.google.com:19302' },
     { urls: 'stun:stun.cloudflare.com:3478' },
     { urls: ['turn:turn.contoh.id:3478?transport=udp', 'turns:turn.contoh.id:5349'], username: '…', credential: '…' },
   ];
   ```
   Kalau ada TURN, gabung yang gagal lewat jalur langsung otomatis dicoba sekali lagi lewat relay
   (`iceTransportPolicy: 'relay'`, lihat `src/net/transport-peer.js`).
3. **Jangan commit kredensial TURN statis** — repo GitHub Pages bisa dibaca siapa pun. Pakai kredensial berumur
   pendek: isi saat deploy dari layanan pembuat kredensial (mis. fungsi serverless kecil), atau buat kredensial
   yang kedaluwarsa dalam beberapa jam khusus untuk sesi main itu lalu hapus lagi.

## Keseimbangan

Simulasi semua kursi bot (`src/core/bot.js`), dihitung 8 detik per giliran:

```
node sim/simulate.mjs --preset kilat|normal|seumur --players 10 --games 2000
```

Hasil akhir (10 pemain, 2000 game, seed 1):

| Preset | Target | Giliran rata-rata · median · p90 | Ronde rata-rata | Menit rata-rata · p90 |
|---|---|---|---|---|
| Kilat (papan 100) | 150–225 giliran (20–30 mnt) | 207,5 · 201 · 289 | 21,8 | 27,7 · 38,5 |
| Normal (papan 150) | 337–450 giliran (45–60 mnt) | 396,6 · 371 · 581 | 41,3 | 52,9 · 77,5 |
| Seumur Hidup (papan 200, 2 generasi) | 450–899 giliran (≥ 60 mnt) | 727,3 · 719 · 907 | 74,6 | 97,0 · 120,9 |

Sebelum penyetelan: Kilat 493,3 giliran (65,8 mnt), Normal 353,7 giliran (47,2 mnt), Seumur Hidup
tidak pernah selesai (0 dari 50 game dalam 20.000 aksi: syarat Lengkap tidak terkejar).

Rujukan pemain lebih sedikit (300 game): Kilat 2 pemain 53,8 / 6 pemain 134,3 giliran;
Normal 97,3 / 224,4; Seumur Hidup 171,6 / 450,4.

Yang disetel:
- Tata letak ular & tangga (Task 11, Ruling R15): di semua papan tidak ada ular/tangga yang bersilangan,
  ujung bawah dan atas bergeser paling banyak 3 kolom, dan jarak antarsegmen minimal 0,8 petak
  (dicek `tests/board-layout.test.mjs`). Karena itu panjang tiap ular/tangga mengikuti kolomnya.
- Papan 100: 10 tangga (naik 17–23), 9 ular (turun 11–17), tidak ada ular di 93–99, petak Jurus 10 → 6.
- Papan 150: 11 tangga, 15 ular (beberapa lebih panjang, turun sampai 29); tidak ada ular/tangga di petak awal fase.
- Papan 200: 21 tangga (naik 19–41), 18 ular (turun 6–20), petak Jurus 20 → 10, petak KPR 4 → 10.
- `BAL`: `sogokPerTile` 1 → 2, `housePrice` 80 → 60, `savingsMin` 100 → 50.
- Rezeki mati: kartu Nasib yang hasilnya hanya koin tidak ikut diundi.
- Kartu Nasib berjudul fase (Remaja, Merantau, Punya Usaha, Punya Cucu) hanya diundi di fase itu (Ruling R37).
- Bot membeli properti bila sisa koinnya setelah membayar ≥ 30 (`BOT.propKeep`, Ruling R38); dulu bot menahan
  cadangan Syarat Lengkap (110 koin) sehingga hampir tidak pernah membeli. Kini properti dimiliki di semua game
  Seumur Hidup simulasi (rata-rata ±6 petak bertuan di akhir game).

## Uji rilis (Task 14)

Semua dijalankan di satu mesin Windows (Edge headless, swiftshader), 19 Desember 2026.

- `node --test`: 254 tes lulus.
- Uji asap tiga preset (`tools/smoke.mjs … --until=#end`, 1 autopilot + 9 bot): Kilat 20 s, Normal 76 s,
  Seumur Hidup 134 s sampai layar akhir, tanpa exception / console.error (favicon 404 sudah hilang).
- Panduan & sorot (`tools/guide-check.mjs`): 17/17.
- **Uji 10 kursi** (`tools/ten-check.mjs`): 1 host + 4 klien di 5 browser terisolasi, lewat server sinyal PeerJS
  sungguhan, + 5 bot, preset Kilat. Kelimanya gabung lewat link, main sampai layar akhir, tanpa error halaman: 14/14.
- **Belum diuji: 2 perangkat di jaringan berbeda** (mis. laptop + HP tethering). Itu tidak bisa dilakukan dari
  mesin uji ini; semua uji online di atas berjalan di satu mesin (koneksi WebRTC lokal). Pemilik perlu mencobanya
  sekali setelah deploy: buat room di laptop, buka link di HP yang memakai data seluler. Kalau HP berhenti di
  "tidak terhubung" atau terus "📴 putus", tambahkan TURN (lihat bagian *Koneksi antarjaringan dan TURN*).

### Durasi nyata satu game Kilat, 10 kursi

Diukur dengan `tools/ten-check.mjs` (5 "manusia" + 5 bot, papan 100, giliran 15 detik, animasi kecepatan Normal):

| Diukur | Hasil |
|---|---|
| Durasi (klik MULAI → layar akhir) | **18 menit 5 detik** |
| Giliran · ronde | 184 giliran · 19 ronde |
| Rata-rata per giliran | 5,9 detik (bot dan manusia) |

Batasan pengukuran: "manusia" di sini pengeklik otomatis yang melempar dadu 2–5 detik setelah tombol aktif, menjawab
dialog tangkis setelah 1,5 detik, dan tidak pernah memakai kartu Jurus sendiri; tidak ada yang ngobrol, ragu, atau
pindah tab. Satu game saja, sedangkan panjang game sangat bervariasi (simulasi: Kilat rata-rata 206 giliran, p90
289). Dengan 5,9 detik per giliran, game rata-rata ≈ 20 menit dan game panjang (p90) ≈ 28 menit; pemain sungguhan
biasanya lebih lambat dari pengeklik otomatis, jadi perkiraan **20–30 menit** dari tabel *Keseimbangan* tetap
masuk akal.
