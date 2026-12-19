# Tangga Rezeki by Yuyun

Ular tangga online bertema perjalanan hidup orang Indonesia. Lahir di petak 1, sekolah, kuliah, merantau, kerja,
nikah, lalu (semoga) pensiun dengan tenang. Di jalan kamu bisa naik lewat *orang dalam*, turun gara-gara *pinjol*,
ditilang pas lagi buru-buru, atau disantet teman sendiri. Siapa yang pensiun duluan?

**▶ Main sekarang: https://games.0000x.my.id/tanggarezeki/**

2–10 pemain per room, kursi kosong bisa diisi bot. Main langsung di browser, tanpa akun, tanpa instal.

![Papan 3D Tangga Rezeki di tengah game](docs/screenshots/papan.webp)

## Kenapa ada game ini

Ular tangga itu game pertama yang dimainkan hampir semua orang, tapi aslinya cuma lempar dadu lalu pasrah. Tangga
Rezeki menambahkan yang bikin ramai kalau main bareng teman: kartu untuk saling ngerjain, kejadian sehari-hari
yang relate (kondangan, mudik, grup WA keluarga, MLM), dan mode panjang dengan koin, rumah, properti, dan anak cucu
untuk yang mau main lebih lama. Satu orang buat room, bagikan link ke grup, langsung main.

## Fitur

- **Online 2–10 pemain** lewat link undangan atau kode room 6 huruf; room bisa diberi password.
- **Bot** untuk mengisi kursi kosong, plus mode **🤖 Main lawan bot** untuk main sendiri.
- **Papan 3D** (Three.js) dengan 3 ukuran: 100, 150, 200 petak. Tiap papan punya fase hidup, ular, dan tangga
  sendiri, lengkap dengan kota kecil di sekelilingnya.
- **9 kartu Jurus** untuk menyerang, mengusili, atau menangkis lawan (Santet, Tilang, Begal, Orang Dalam, Ruqyah, …).
- **20 kartu Nasib** dengan kejadian khas Indonesia; sebagian hanya muncul di fase hidup tertentu.
- **Mekanik panjang** yang bisa dinyalakan per room: Rezeki (koin), Properti, Syarat pensiun, sampai 3 Generasi.
- **3 preset** (🏃 Kilat, 🎲 Normal, 🏠 Seumur Hidup; durasi lihat [Preset](#preset)) atau atur sendiri.
- **Juara 1, 2, 3**: yang pensiun duluan tidak mengakhiri game; game jalan terus sampai tiga pemain pensiun.
- **Kartu besar** untuk Jurus yang dimainkan dan kartu Nasib: tetap terbuka sampai ditutup, dan giliran baru pindah
  setelah pemainnya menekan OKE.
- **Penonton**: buka link room yang sudah mulai → ikut menonton (dan ngobrol), dapat kursi di Main Lagi.
- **Panduan Simbol** di dalam game yang isinya mengikuti room yang sedang dimainkan, dan keterangan tiap petak
  saat kursor diarahkan ke papan.
- **Layar akhir** dengan peringkat, rincian skor, penghargaan konyol, dan gambar hasil untuk dibagikan ke grup.
- **Tahan putus**: refresh, ganti jaringan, atau server restart tidak membuat kursimu hilang.
- **Obrolan** di lobby dan di game, plus tombol reaksi cepat.
- Pengaturan grafis (Rendah/Sedang/Tinggi), kecepatan animasi, musik, dan efek suara. Tata letak khusus layar HP.

## Screenshot

| | |
|---|---|
| ![Halaman depan](docs/screenshots/landing.webp) | ![Menu awal](docs/screenshots/menu.webp) |
| **Halaman depan** (`index.html`) | **Menu**: Buat Room, Gabung Room, atau main lawan bot |
| ![Lobby room online](docs/screenshots/lobby.webp) | ![Papan di tengah game](docs/screenshots/papan.webp) |
| **Lobby**: 3 pemain + 3 bot, preset Seumur Hidup | **Papan** di tengah game, kartu Jurus di tangan |
| ![Memilih korban kartu Santet](docs/screenshots/jurus.webp) | ![Dompet dan detail pemain](docs/screenshots/dompet.webp) |
| **Kartu Jurus**: Santet, pilih korbannya | **Dompet** (kanan bawah) dan **detail pemain** (klik nama di daftar) |
| ![Layar akhir](docs/screenshots/akhir.webp) | ![Gambar hasil untuk dibagikan](docs/screenshots/share.webp) |
| **Layar akhir**: peringkat, skor, penghargaan | **Gambar hasil** dari tombol 📸 Simpan Gambar |

<img src="docs/screenshots/hp.webp" width="260" alt="Tangga Rezeki di layar HP (390×844): daftar pemain, papan, dompet, dan kartu Jurus">

*Di HP (390×844): daftar pemain di atas, papan di tengah, dompet dan kartu di bawah.*

## Cara main

1. Buka situsnya, klik **MAINKAN**. Di menu pilih **🏠 Buat Room**, isi nama, pilih avatar dan warna.
2. Di lobby, tekan **🔗 SALIN LINK** dan kirim ke teman. Teman yang membuka link langsung ke form Gabung dengan kode
   terisi; atau mereka pilih **🚪 Gabung Room** dan ketik kodenya.
3. Host memilih preset atau mengatur room sendiri, menambah bot (**+ Bot**), lalu menekan **▶ MULAI** setelah
   semua siap.
4. Di giliranmu: boleh pakai **1 kartu Jurus** dulu, lalu **LEMPAR DADU**. Bidak jalan sesuai angka dadu (1–6).
5. Bingung dengan simbol di papan? Buka **📖 Panduan** di pojok kanan atas, atau arahkan kursor ke petaknya.

### Aturan ringkas

Semua angka di bawah diambil dari kode (`src/core/`) dan sama dengan isi Panduan Simbol di dalam game.

**Dasar**

- Semua mulai dari petak 1 (🍼 Lahir). Tujuan akhir petak terakhir (🏖️ Pensiun) dan **harus pas**: kalau
  angka dadu kelebihan, sisa langkah memantul mundur.
- **Tangga** naik, **ular** turun. Kena ular = dapat 1 kartu Jurus hiburan.
- **Senggolan**: mendarat di petak yang sudah ada bidaknya, bidak lama terdorong mundur 2 petak (kecuali di petak 1).
- Petak **🃏 Jurus** memberi 1 kartu Jurus. Petak **❓ Nasib** memberi kartu kejadian, lalu lempar dadu untuk
  menentukan hasilnya.
- **Kejar-kejaran**: pemain paling belakang dengan tangan kosong punya peluang 50% dapat 1 kartu di awal giliran.
- **Waktu giliran** 10–60 detik (pengaturan room). Kalau habis, dadu dilempar otomatis; 2 giliran diam berturut-turut
  → kursimu dijalankan autopilot sampai kamu bergerak lagi.
- **Kartu besar.** Kartu Jurus yang dimainkan siapa pun, kartu Nasib, dan kartu Jurus yang kamu dapat tampil besar
  dan tidak menutup sendiri (OKE, Esc, atau ketuk di luar). Kalau di giliranmu kamu mendapat kartu atau mengambil
  Nasib, giliran baru pindah setelah kamu menekan OKE (atau waktu giliranmu habis). Bot menunggu ±2,5 detik.
- **Finis.** Mendarat pas di petak akhir dengan syarat pensiun lengkap (di generasi terakhir) = finis: juara 1, 2, 3
  menurut urutan finis. Bidak tetap di petak akhir dan pemainnya menonton (tidak dapat giliran lagi). Game selesai
  saat 3 pemain finis (2 pemain: 1 finis; 3 pemain: 2), atau batas waktu habis. Sisanya diurutkan dari skor.

**Fase hidup.** Papan dibagi jadi fase berwarna, masing-masing dengan gedungnya di pinggir papan:

| Papan | Fase |
|---|---|
| 100 | Bayi & Balita · Sekolah · Kuliah · Kerja · Nikah & Keluarga · Pensiun |
| 150 | + Remaja dan Merantau |
| 200 | + Remaja, Merantau, Punya Usaha, dan Punya Cucu (10 fase) |

**Kartu Jurus.** Maksimal 3 kartu di tangan, 1 kartu per giliran, dan kartu lawan rahasia.

| Kartu | Jenis | Efek |
|---|---|---|
| 🪆 Santet | serang | Lawan mundur 4 / 6 / 8 petak (intensitas Santai / Normal / Brutal) |
| 🚓 Tilang | serang | Lawan kehilangan 1 giliran |
| 🔄 Tukar Nasib | serang | Tukar posisi dengan lawan |
| 🏍️ Begal | serang | Rampas 1 kartu acak lawan |
| 📱 Sebar Pinjol | serang | Pasang jebakan di depan lawan; yang kena mundur 6 / 10 / 12 |
| 🗺️ Salah Jalan | serang | Lemparan dadu lawan berikutnya jalan mundur |
| ↩️ Putar Balik | diri sendiri | Lemparan dadumu berikutnya jalan mundur (kabur dari ular, atau balik ke kaki tangga) |
| 🤝 Orang Dalam | tangkis | Batalkan serangan ke kamu |
| 📿 Ruqyah | tangkis | Pantulkan serangan ke pengirimnya |

Saat diserang, kamu punya 8 detik untuk menangkis kalau memegang Orang Dalam atau Ruqyah.

**Kartu Nasib.** Kondangan, Mudik Lebaran, Grup WA Keluarga, Serangan Fajar, Lomba 17 Agustus, Ditawari MLM, Bonus
Akhir Tahun, dan lainnya. Hasilnya ditentukan lemparan dadu. Kartu berjudul fase (mis. *Merantau: Kos Murah*,
*Punya Cucu: Jadi Babysitter*) hanya muncul untuk pemain yang sedang di fase itu. Kalau Rezeki mati, kartu yang
hasilnya cuma koin tidak ikut diundi.

**Rezeki (koin 💰).** Kalau menyala:

- Modal awal 20 / 40 / 70 koin (Sedikit / Sedang / Banyak). Koin tidak pernah minus dan tidak ada yang tersingkir.
- **Gajian** +15 koin tiap pertama kali masuk fase baru.
- Kartu di petak Jurus tidak gratis lagi: **10 koin**.
- **Sogok ular**: mendarat di kepala ular dan koin cukup → bayar 10 + 2 × panjang ular, tidak jadi turun.
- **Utang pinjol**: kena jebakan Pinjol atau ular pinjol → utang +30, ditagih 10 koin tiap 3 giliranmu sampai lunas.
- **Kurang bayar**: tiap 5 koin kekurangan = mundur 1 petak (maks. 10 petak).
- Petak **🏠 KPR**: kesempatan beli rumah seharga 60 koin.

**Properti.** Butuh Rezeki. Mendarat di petak PROPERTI yang belum ada pemiliknya → boleh dibeli; pemain lain yang
mendarat di situ bayar sewa ke kamu. Harga properti ikut dihitung di skor dan turun ke generasi berikutnya.
Tidak ada set warna, lelang, atau gadai.

**Syarat pensiun.**

- **Mati**: siapa pun yang mendarat pas di petak akhir langsung pensiun (finis).
- **Ringan**: harus sudah Nikah (otomatis saat pertama kali masuk fase Nikah & Keluarga).
- **Lengkap**: Nikah + punya rumah (KPR) + tabungan minimal 50 koin.
- Syarat belum lengkap → *"Belum boleh pensiun, kerja lagi!"*: balik ke awal fase Nikah & Keluarga.

**Generasi (1–3).** Pensiun sebelum generasi terakhir belum berarti finis: skor generasi dicatat, lalu kamu
mulai lagi dari petak 1 sebagai anakmu. Anak mewarisi 50% koin; rumah, properti, kartu, dan utang ikut turun.
Pensiun di generasi terakhir = finis (juara menurut urutan finis, lihat di atas).

**Skor** (mengurutkan pemain yang belum finis di akhir game): +1 per petak, +100 per generasi yang pensiun,
+1 per koin, +1 × harga properti, +15 per syarat pensiun yang terpenuhi. Seri → yang posisinya lebih jauh.

## Preset

| Preset | Papan | Rezeki | Syarat pensiun | Generasi | Properti | Waktu giliran | Durasi simulasi (10 pemain) |
|---|---|---|---|---|---|---|---|
| 🏃 Kilat | 100 | mati | Mati | 1 | mati | 15 dtk | rata-rata 287 giliran ≈ 38 menit |
| 🎲 Normal | 150 | Sedang | Ringan | 1 | mati | 30 dtk | rata-rata 577 giliran ≈ 77 menit |
| 🏠 Seumur Hidup | 200 | Sedang | Lengkap | 2 | nyala | 30 dtk | rata-rata 931 giliran ≈ 124 menit |

Ketiganya memakai intensitas Jurus Normal dan tanpa batas waktu. Durasi dihitung 8 detik per giliran; lihat
[Keseimbangan](#keseimbangan). Sejak game jalan terus sampai 3 pemain finis, game 10 pemain ±1,3–1,5× lebih lama
dari label preset di menu (Kilat ±20–30, Normal ±45–60 menit); dengan pemain lebih sedikit game jauh lebih pendek,
dan **Batas waktu game** (30/60/90 menit) bisa dipakai untuk memotongnya.

## Pengaturan room

Hanya host yang bisa mengubah; pemain lain melihatnya langsung di lobby.

| Pengaturan | Pilihan | Keterangan |
|---|---|---|
| Ukuran papan | 100 · 150 · 200 | Jumlah petak. Makin besar, makin lama. |
| Rezeki (modal awal) | Mati · Sedikit · Sedang · Banyak | Koin untuk gaji, beli kartu, sogok ular, properti. |
| Syarat pensiun | Mati · Ringan · Lengkap | Ringan: harus nikah. Lengkap: nikah, rumah, tabungan. |
| Generasi | 1 · 2 · 3 | Setelah pensiun, anak melanjutkan dari petak 1. |
| Properti | Mati · Nyala | Beli petak usaha, tarik sewa dari lawan. |
| Intensitas Jurus | Santai · Normal · Brutal | Seberapa sakit kartu serangan. |
| Waktu giliran | 10 · 15 · 30 · 60 detik | Habis → dadu dilempar otomatis. |
| Batas waktu game | Bebas · 30 · 60 · 90 menit | Waktu habis → yang sudah finis di depan, sisanya dari skor. |
| Jumlah kursi | 2–10 | Kursi kosong bisa diisi bot. |
| Password | bebas (maks. 20 karakter) | Kosong = tanpa password. Pemain lain hanya melihat "🔒 Pakai password". |

Properti atau syarat Lengkap tanpa Rezeki otomatis menyalakan Rezeki (Sedang), karena keduanya butuh koin.
Host juga bisa mengeluarkan pemain dan menghapus bot di lobby. Setelah game selesai, **🔁 Main Lagi** membawa semua
kembali ke lobby yang sama dengan pengaturan yang sama.

**Penonton.** Membuka link atau kode room yang game-nya sudah mulai = masuk sebagai penonton (room berpassword tetap
minta password). Penonton melihat papan, daftar pemain, Riwayat, dan kartu besar, bisa ngobrol (nama tampil
"👀 Nama") dan kirim reaksi, tapi tidak punya kursi, kartu, atau dadu, dan tidak pernah ditunggu. Maksimal 20
penonton per room. Di **Main Lagi**, penonton dapat kursi kalau masih ada yang kosong.

## Mode lawan bot

**🤖 Main lawan bot** di menu: pilih 1–9 bot dan preset, lalu main sendiri. Game berjalan seluruhnya di browser
(tanpa koneksi ke server room), jadi tetap jalan walau server room sedang tidak bisa dihubungi; halaman dan aset
tetap perlu dimuat dari situsnya.

## Arsitektur online

```
 browser ──── HTTPS: index.html, main.html, src/, assets/ ────┐
 browser ──── WebSocket /ws (JSON) ───────────────────────────┤  server/main.mjs  (Node ≥ 22.13)
 browser ──── … sampai 10 kursi per room ─────────────────────┘     ├─ satu HostSession per room (aturan, bot, timer)
                                                                    └─ SQLite: simpanan room (node:sqlite)
```

- **Server adalah host.** Satu proses Node melayani situs statis dan WebSocket `/ws` di origin yang sama. Tiap room
  punya satu `HostSession` (`src/net/host.js`) di server: dadu, kartu, bot, dan timer giliran semua dijalankan di
  sana. Browser hanya mengirim aksi (lempar dadu, pakai kartu, jawab dialog) dan menerima keadaan baru; dadu dan
  aturan tidak bisa diubah dari browser pemain. Kartu lawan tidak pernah dikirim ke browser lain.
- **Simpanan SQLite.** Setiap perubahan room disimpan (paling lambat 0,5 detik kemudian) ke satu tabel di
  `DB_PATH`. Saat server start, semua room dipulihkan. Token kursi dan password room hanya disimpan sebagai hash
  SHA-256.
- **Menyambung ulang.** Browser menyimpan token kursinya di localStorage. Refresh, putus Wi-Fi sebentar, atau server
  restart → layar "Menyambung ulang…", browser mencoba lagi (jeda 1–8 detik) dan kembali ke kursi yang sama. Setelah
  5 menit tanpa kabar dari server, browser menyerah dan menawarkan kembali ke menu.
- **Pemilik room berpindah.** Pembuat room memegang tombol pengaturan (👑). Kalau ia keluar atau putus lebih dari
  30 detik, kepemilikan pindah ke pemain manusia lain ("👑 Budi sekarang jadi host"). Game tetap jalan karena yang
  menjalankannya server, bukan browser pemilik.
- **Jeda otomatis.** Selama tidak ada satu pun pemain manusia tersambung, timer giliran dan bot berhenti.
- **Room kedaluwarsa** (dihapus dari memori dan SQLite) kalau tidak ada pemain tersambung dan tidak ada aktivitas:
  lobby 2 jam, game berjalan 6 jam, game selesai 30 menit.
- **Versi.** Browser dan server harus sama versinya (`VERSION` di `src/config.js`); versi lain ditolak dengan pesan
  yang jelas. Naikkan `VERSION` setiap kali protokol berubah.
- **Pengamanan dasar:** pesan maks. 16 KB, batas laju per koneksi, batas jumlah room dan koneksi, pesan pertama
  harus datang dalam 10 detik, ping WebSocket tiap 30 detik, semua aksi divalidasi di server.

Browser pemain masih mengambil Three.js dan font Nunito dari CDN (jsDelivr, Google Fonts), jadi pemain perlu
internet biasa; server sendiri tidak butuh akses keluar.

## Menjalankan lokal

Butuh **Node.js ≥ 22.13** (disarankan 24, karena memakai `node:sqlite` bawaan Node).

```sh
npm install
npm start
```

Buka <http://localhost:8080/> untuk halaman depan, atau langsung <http://localhost:8080/main.html> untuk game.
Ganti port dengan `PORT=3000 npm start`. Room tersimpan di `data/tangga-rezeki.db` (tidak ikut git).

Untuk mencoba main online sendirian, buka beberapa jendela dengan **profil browser berbeda** (atau satu jendela
biasa + satu jendela InPrivate/Incognito), karena token kursi disimpan per profil. Teman di jaringan yang sama bisa
membuka `http://<IP-komputermu>:8080/`. Mode pengembang: tambahkan `?dev=1` di URL `main.html`.

Link lama `/?room=KODE` otomatis diteruskan ke `main.html?room=KODE`. Cek kesehatan server: `GET /healthz`.

## Deploy dengan Docker

```sh
docker compose up -d --build
```

Container (`node:24-alpine`, user non-root) mendengarkan port 8080 dan menyimpan database di volume `tangga-data`
(`/data/tangga-rezeki.db`), jadi room tetap ada setelah `docker compose restart` atau update image. Healthcheck
memanggil `/healthz`. Saat dihentikan (SIGTERM), server menyimpan semua room dulu.

Update ke versi baru: `git pull && docker compose up -d --build`.

### Variabel lingkungan

| Variabel | Bawaan | Isi |
|---|---|---|
| `PORT` | `8080` | Port HTTP + WebSocket. |
| `HOST` | `0.0.0.0` | Alamat yang didengarkan. `127.0.0.1` kalau hanya diakses lewat reverse proxy di mesin yang sama. |
| `DB_PATH` | `data/tangga-rezeki.db` (Docker: `/data/tangga-rezeki.db`) | File SQLite simpanan room. |
| `MAX_ROOMS` | `500` | Room maksimal sekaligus; lebih dari itu, Buat Room ditolak ("server penuh"). |
| `MAX_CONNS` | `2000` | Koneksi WebSocket maksimal. |
| `MAX_CONNS_PER_IP` | `0` (tanpa batas) | Koneksi maksimal per alamat IP. Di belakang proxy butuh `TRUST_PROXY=1`. |
| `TRUST_PROXY` | mati | `1` = alamat klien diambil dari header `X-Forwarded-For` (hanya kalau server di belakang reverse proxy yang kamu kendalikan). |

> ⚠️ **`TR_DEV_HOOKS` jangan pernah dinyalakan di server sungguhan.** Variabel ini hanya untuk alat uji
> (`tools/online-check.mjs`): ia membuka pesan uji yang bisa memindahkan semua bidak ke dekat garis finis.

### HTTPS dan `wss://` lewat reverse proxy

Situs yang dibuka lewat `https://` harus memakai WebSocket aman (`wss://`); game otomatis memakai `wss://` kalau
halamannya HTTPS. Taruh server di belakang reverse proxy yang memegang sertifikat dan meneruskan header upgrade
WebSocket. Contoh untuk domain `game.contoh.id`, server di port 8080 pada mesin yang sama:

**Caddy** (sertifikat otomatis; WebSocket diteruskan tanpa pengaturan tambahan):

```caddyfile
game.contoh.id {
    reverse_proxy 127.0.0.1:8080
}
```

**nginx:**

```nginx
server {
    listen 443 ssl;
    server_name game.contoh.id;
    ssl_certificate     /etc/letsencrypt/live/game.contoh.id/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/game.contoh.id/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 120s;   # > interval ping WebSocket server (30 detik)
    }
}
```

Di belakang proxy, set `TRUST_PROXY=1` (dan kalau perlu `MAX_CONNS_PER_IP`), lalu ubah `ports` di
`docker-compose.yml` menjadi `"127.0.0.1:8080:8080"` supaya port 8080 tidak terbuka langsung ke internet.

**Di sub-path** (mis. `https://contoh.id/tanggarezeki/`): semua alamat di game relatif terhadap folder halaman,
termasuk WebSocket (`…/tanggarezeki/ws`). Proxy cukup membuang awalan path sebelum meneruskan ke server:

```nginx
location /tanggarezeki/ {
    proxy_pass http://127.0.0.1:8080/;   # garis miring di akhir = awalan /tanggarezeki/ dibuang
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Di Caddy: `handle_path /tanggarezeki/* { reverse_proxy 127.0.0.1:8080 }`. Buka dengan garis miring di akhir
(`/tanggarezeki/`, bukan `/tanggarezeki`) supaya alamat relatifnya benar.

## Struktur folder

```
index.html, landing.css, landing.js, landing-sky.js   halaman depan
main.html, style.css                                  halaman game
assets/landing/                                       gambar halaman depan
src/
  config.js        VERSION
  core/            aturan murni tanpa DOM: state, engine, papan, kartu, balance, bot, skor, settings
    rules/         gerak, Jurus, Rezeki, Properti, pensiun
  net/             host.js (HostSession), client.js, protocol.js, transport WebSocket + memori, sha256
  ui/              Three.js (board3d, decor), HUD, lobby, menu, layar akhir, gambar share, panduan, suara
server/            main.mjs (HTTP + /ws), rooms.mjs (room + kedaluwarsa), db.mjs (SQLite), static.mjs
tests/             node --test
sim/               simulasi semua-bot untuk keseimbangan
tools/             pemeriksaan di browser headless (Edge/Chrome lewat CDP)
docs/              dokumen desain, rencana, screenshot README
preview/           prototipe visual awal (tidak dipakai game)
Dockerfile, docker-compose.yml
```

## Tes, simulasi, dan alat

```sh
npm test            # node --test: 242 tes (aturan, papan, host/klien, server WebSocket + SQLite, UI murni)
```

Pemeriksaan browser memakai Edge atau Chrome yang terpasang (headless, lewat CDP). Sebagian butuh server yang sudah
jalan di port tertentu:

| Perintah | Butuh | Isi |
|---|---|---|
| `node tools/online-check.mjs` | — (menjalankan server sendiri di 5203) | Beberapa browser terisolasi: buat room, gabung lewat link dan kode, penolakan, refresh, server dimatikan dan dinyalakan lagi, pindah pemilik, layar akhir, gambar share, Main Lagi, mode bot |
| `node tools/ten-check.mjs` | `PORT=5203 npm start` | 10 kursi: 5 browser + 5 bot, Kilat sampai layar akhir, mengukur durasi nyata |
| `node tools/smoke.mjs "http://localhost:5180/main.html?dev=1&auto=1&preset=kilat" tools/out/kilat.png --until=#end` | `PORT=5180 npm start` | Satu game otomatis (1 autopilot + 9 bot) sampai layar akhir; gagal bila ada error halaman |
| `node tools/guide-check.mjs` | `PORT=5180 npm start` | Panduan Simbol dan keterangan sorot petak |
| `node tools/play-check.mjs` | `PORT=5180 npm start` | Satu kursi diklik seperti manusia (dadu, kartu, dialog) |
| `node tools/perf-check.mjs` | — | Beban render tiap level grafis |
| `node sim/simulate.mjs --preset kilat --players 10 --games 2000` | — | Simulasi semua-bot (lihat di bawah) |

Hasil dan screenshot alat-alat ini masuk ke `tools/out/` (tidak ikut git).

## Keseimbangan

Simulasi semua kursi bot (`src/core/bot.js`), dihitung 8 detik per giliran:

```sh
node sim/simulate.mjs --preset kilat|normal|seumur --players 10 --games 2000
```

Hasil (10 pemain, 2000 game, seed 1), dengan akhir game "sampai 3 pemain finis" (Ruling R45):

| Preset | Target label | Giliran rata-rata · median · p90 | Ronde rata-rata | Menit rata-rata · p90 |
|---|---|---|---|---|
| Kilat (papan 100) | 150–225 giliran (20–30 mnt) | 286,8 · 279 · 375 | 31,2 | 38,2 · 50,0 |
| Normal (papan 150) | 337–450 giliran (45–60 mnt) | 577,3 · 547 · 821 | 62,9 | 77,0 · 109,5 |
| Seumur Hidup (papan 200, 2 generasi) | 450–899 giliran (≥ 60 mnt) | 930,5 · 920 · 1099 | 98,7 | 124,1 · 146,5 |

Sebelum R45 (game selesai di pemain pertama yang finis) angkanya 207,9 / 396,9 / 720,9 giliran (27,7 / 52,9 /
96,1 menit), jadi Kilat dan Normal dengan 10 pemain sekarang di atas target labelnya. Papan sengaja belum disetel
ulang; pakai Batas waktu game kalau perlu.

Dengan pemain lebih sedikit (300 game): Kilat 2 pemain 52,1 / 6 pemain 185,6 giliran; Normal 88,3 / 363,6;
Seumur Hidup 187,6 / 619,7. (2 pemain tetap selesai di finis pertama.)

Satu game Kilat sungguhan dengan 10 kursi (5 browser yang diklik otomatis + 5 bot, `tools/ten-check.mjs`) selesai
dalam 18 menit 5 detik (184 giliran, rata-rata 5,9 detik per giliran) — diukur sebelum R43–R46 (langkah bidak
2× lebih pelan, giliran menunggu kartu ditutup), jadi giliran sungguhan sekarang sedikit lebih lama.

Yang disetel supaya angka di atas tercapai:

- Tata letak ular & tangga: tidak ada yang bersilangan, ujung bawah dan atas bergeser paling banyak 3 kolom, jarak
  antarsegmen minimal 0,8 petak (dicek `tests/board-layout.test.mjs`).
- Papan 100: 10 tangga, 9 ular, tidak ada ular di petak 93–99, 6 petak Jurus. Papan 150: 11 tangga, 15 ular.
  Papan 200: 21 tangga, 18 ular, 10 petak Jurus, 10 petak KPR.
- Sogok ular 10 + 2/petak, rumah 60 koin, tabungan syarat Lengkap 50 koin.
- Bot membeli properti kalau sisa koinnya setelah membayar masih ≥ 30, jadi properti benar-benar dimiliki di game
  Seumur Hidup (rata-rata ±6 petak bertuan di akhir game simulasi).

## Batasan yang diketahui

- **Satu proses server.** Semua room hidup di memori satu proses Node (disimpan ke SQLite). Belum ada cara membagi
  beban ke beberapa server; untuk main bareng teman satu VPS kecil lebih dari cukup.
- **Butuh internet ke CDN.** Three.js dan font diambil dari jsDelivr dan Google Fonts.
- **Desktop lebih nyaman.** Di HP bisa main (ada tata letak khusus ≤ 600 px), tapi papan 3D kecil dan GPU HP lama
  bisa berat; pilih grafis Rendah di ⚙️ Pengaturan.
- **Uji online baru di satu mesin.** Semua uji multi-pemain otomatis berjalan di satu komputer (beberapa browser
  terpisah). Main dari perangkat dan jaringan yang berbeda belum diuji otomatis.
- **Tidak ada akun dan riwayat.** Identitas pemain hanya nama + token di browser; ganti browser = pemain baru.
  Room yang sudah kedaluwarsa hilang.
- **Bahasa Indonesia saja.**

## Kredit

Dibuat oleh **Yuyun**. Papan 3D memakai [Three.js](https://threejs.org/), font [Nunito](https://fonts.google.com/specimen/Nunito),
server memakai [ws](https://github.com/websockets/ws).

## Lisensi

Belum ada lisensi — all rights reserved.
