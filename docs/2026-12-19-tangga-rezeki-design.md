# Tangga Rezeki by Yuyun — Dokumen Rancangan

Tanggal: 19 Desember 2026
Status: draf untuk disetujui (sudah melalui pembacaan reviewer; jawaban pemilik soal host putus dan rilis sekaligus sudah dimasukkan)
Referensi tampilan dan rasa main: preview lokal di `tangga-rezeki/preview/` (dibuka lewat `npx http-server` di folder itu).

Penandaan di dokumen ini:
- Tanpa tanda: sudah diputuskan oleh pemilik proyek di percakapan.
- **[keputusan builder-awal]**: diputuskan oleh Claude saat menulis dokumen, belum dikonfirmasi pemilik. Boleh diubah kalau ada alasan kuat; catat perubahannya.
- **[serahkan ke builder]**: sengaja dibiarkan ke pembangun.

---

## 1. Apa dan kenapa

Tangga Rezeki adalah game **ular tangga online** bertema **perjalanan hidup orang Indonesia** (WNI), dengan nada satir dan lucu. Petak awal adalah lahir, petak akhir adalah pensiun dengan tenang. Tangga adalah keberuntungan khas Indonesia (orang dalam, lolos CPNS, konten viral, menang arisan). Ular adalah musibah khas Indonesia (pinjol, judol, investasi bodong, PHK, ditilang).

Game ini dimainkan **bareng teman dari rumah masing-masing**, di laptop/PC lewat browser, sampai **10 orang** dalam satu room, mirip cara main game "Kehidupan WNI" (game Monopoli bertema Indonesia di itch.io) yang dipakai sebagai referensi.

Yang membuat game ini beda dari ular tangga biasa:
1. **Rame saling ngerjain.** Pemain memegang kartu Jurus untuk menyerang, menjebak, dan menangkis satu sama lain.
2. **Bisa dimainkan lama dan dalam**, seperti Monopoli: ada Rezeki (koin), properti, syarat pensiun, dan beberapa generasi.
3. **Host mengatur room di awal.** Semua mekanik besar bisa dinyalakan/dimatikan host di lobby, jadi satu game bisa jadi permainan kilat 20 menit atau "seumur hidup" lebih dari satu jam.

Ukuran keberhasilan: sekelompok teman (sampai 10 orang) bisa membuka satu link, masuk ke room, dan menyelesaikan satu game sampai layar penghargaan tanpa macet, tanpa desync, sambil ketawa karena saling ngerjain.

## 2. Tujuan, bukan-tujuan, dan anti-tujuan

### Tujuan
- Multiplayer online 2–10 pemain dari perangkat masing-masing, lewat kode room atau link undangan.
- Mode lawan bot (main sendiri) dan bot untuk mengisi kursi kosong di room online.
- Papan 3D isometrik yang kameranya bisa diatur, dengan gaya visual seperti preview.
- Lima mekanik "panjang" yang bisa diatur host: ukuran papan, Rezeki, syarat pensiun, generasi, properti.
- Pengaturan room lengkap dengan preset sekali klik.

### Bukan tujuan (tidak dikerjakan di versi ini)
- Optimasi HP/tablet. Target utama laptop/PC; HP cukup "tidak rusak parah", tidak wajib nyaman.
- Akun, login, statistik di cloud, daftar teman.
- Daftar lobby publik. Masuk room hanya lewat kode/link.
- Rilis bertahap. **Semua fitur di dokumen ini dirilis sekaligus** dalam satu versi; tidak ada tenggat yang ditetapkan.
- Server game sendiri. Semua statis; tidak ada backend wajib.

### Anti-tujuan (gagal walaupun "jalan")
- **Terlalu mirip Kehidupan WNI.** Boleh terinspirasi mekaniknya, tapi nama, teks kartu, aset, dan tampilan harus milik sendiri. Jangan menyalin teks, gambar, atau kode dari game itu.
- **Lama tapi membosankan.** Kalau game panjang hanya karena papan lebih besar dan isinya cuma lempar dadu, itu gagal. Panjangnya harus berasal dari keputusan pemain (pakai kartu, beli properti, kejar syarat pensiun).
- **Pemain yang tertinggal jadi tidak berdaya.** Pemain yang terus dikerjai harus tetap punya alat untuk membalas (kartu hiburan, penyeimbang).
- **Room macet karena satu orang.** Pemain AFK atau putus tidak boleh menahan 9 orang lain.

## 3. Batasan teknis

- **Hosting statis**: GitHub Pages atau server statis milik sendiri. Tidak ada build server wajib.
- **Teknologi** (mengikuti referensi): HTML + CSS + JavaScript ES modules tanpa framework, **Three.js** untuk 3D, **PeerJS** (server signaling publik PeerJS cloud) untuk koneksi P2P WebRTC. Pustaka dimuat dari CDN lewat importmap, seperti di preview.
- **Koneksi**: STUN gratis. Ada satu file konfigurasi (misalnya `config.js`) tempat server TURN bisa ditambahkan nanti tanpa mengubah kode. Kredensial TURN statis tidak boleh ditanam di kode.
- **Browser**: Chrome, Edge, Firefox versi terbaru di desktop.
- **Bahasa antarmuka**: Bahasa Indonesia santai.
- **Kinerja**: 10 bidak + dekorasi harus lancar di laptop biasa pada grafis "Sedang". Pengaturan grafis Rendah/Sedang/Tinggi sudah ada di preview.

## 4. Pengalaman pemain (alur layar)

1. **Menu utama**: logo, isi nama, pilih avatar/warna, tombol **Buat Room**, **Gabung Room** (isi kode), **Main Lawan Bot**, **📖 Panduan**, **⚙️ Pengaturan**.
2. **Lobby**:
   - Menampilkan kode room 6 karakter dan tombol salin link undangan.
   - Daftar kursi (2–10). Host bisa menambah/menghapus bot dan mengeluarkan pemain.
   - Panel **Pengaturan Room** (§7). Hanya host yang bisa mengubah; pemain lain melihatnya secara langsung.
   - Chat lobby dan tombol "Siap". Host menekan **Mulai** kalau minimal 2 peserta (manusia atau bot).
3. **Permainan**: papan 3D, daftar pemain di kiri, kartu di bawah, tombol LEMPAR DADU kanan bawah, notifikasi di atas, tombol kamera/riwayat/panduan/pengaturan kanan atas, bar emoji reaksi dan chat. Semua elemen ini sudah ada di preview.
4. **Akhir game**: peringkat, penghargaan lucu, tombol **📸 Simpan Gambar** dan **📤 Bagikan** yang membuat gambar papan peringkat (permintaan pemilik, 19 Des 2026), tombol **Main Lagi** (kembali ke lobby yang sama dengan pengaturan yang sama) dan **Keluar**.

## 5. Aturan dasar (selalu aktif)

Semua ini sudah berjalan di preview dan menjadi acuan:

- **Giliran berurutan.** Di gilirannya, pemain boleh memakai **paling banyak 1 kartu Jurus**, lalu melempar **1 dadu (1–6)**.
- **Tangga** naik, **ular** turun. Tiap kejadian muncul dengan judul dan teks lucu.
- **Petak akhir harus pas.** Kelebihan langkah memantul mundur.
- **Senggolan**: mendarat di petak yang sudah ada bidak lain membuat bidak lama terdorong mundur 2 (tidak berlaku di petak 1).
- **Petak Jurus**: dapat 1 kartu Jurus.
- **Petak Nasib**: ambil kartu Nasib acak, lempar dadu, hasilnya dari tabel di kartu.
- **Kartu hiburan**: kena ular = dapat 1 kartu Jurus.
- **Tangan maksimal 3 kartu.** Kartu lawan rahasia; hanya jumlahnya yang terlihat.
- **Penyeimbang**: pemain di posisi paling belakang punya peluang lebih besar dapat kartu. **[serahkan ke builder]** bentuk persisnya.
- **Waktu giliran** sesuai pengaturan room. Kalau habis, giliran dimainkan otomatis (dadu dilempar, kartu tidak dipakai).

### 5.1 Kartu Jurus (dari preview)

| Kartu | Jenis | Efek |
|---|---|---|
| 🪆 Santet | Serang | Lawan mundur 6 petak |
| 🚓 Tilang | Serang | Lawan kehilangan 1 giliran |
| 🔄 Tukar Nasib | Usil | Tukar posisi dengan lawan |
| 🏍️ Begal | Usil | Rampas 1 kartu acak lawan |
| 📱 Sebar Pinjol | Jebakan | Pasang jebakan di depan lawan; yang mendarat mundur 10 |
| 🗺️ Salah Jalan | Usil | Lemparan dadu lawan berikutnya jalan mundur |
| ↩️ Putar Balik | Siasat (diri sendiri) | Lemparan dadumu berikutnya jalan mundur |
| 🤝 Orang Dalam | Tangkis | Batalkan serangan ke kamu |
| 📿 Ruqyah | Pantul | Pantulkan serangan ke pengirimnya |

- Kartu tangkis dipakai **saat diserang**, di luar giliran sendiri, lewat dialog dengan batas waktu singkat (preview: 8 detik).
- Kalau Rezeki aktif, kartu tambahan yang memakai koin boleh ditambahkan (§8.2). Isi tumpukan kartu dan jumlah tiap kartu mengikuti pengaturan **Intensitas kartu** (§7).

### 5.2 Kartu Nasib
8 kartu di preview (Kondangan, Mudik Lebaran, Ikut Demo, Grup WA Keluarga, Serangan Fajar, Dijulidin Tetangga, Lomba 17 Agustus, Ditawari MLM), masing-masing dengan tabel dadu. Kalau Rezeki aktif, hasilnya boleh juga berupa koin. **[serahkan ke builder]** menambah kartu Nasib baru, terutama untuk fase-fase baru.

## 6. Online

### 6.1 Arsitektur
- **Host-authoritative P2P**: browser host memegang state asli. Pemain lain mengirim **niat** (lempar dadu, pakai kartu X ke Y, tangkis, beli properti). Host memvalidasi, menjalankan aturan, lalu mengirim **state terbaru** ke semua pemain.
- Host menyaring state per penerima: kartu di tangan pemain lain, isi tumpukan kartu, dan benih acak **tidak** dikirim.
- Dadu diacak di host dengan `crypto.getRandomValues`.
- Animasi di tiap klien dijalankan dari perubahan state (atau dari daftar kejadian yang dikirim bersama state), sehingga semua orang melihat kejadian yang sama dalam urutan yang sama.
- Bot berjalan di browser host.
- **[serahkan ke builder]** format pesan, nama pesan, dan apakah dikirim state penuh atau patch.

### 6.2 Room
- Kode room 6 karakter tanpa huruf/angka yang mirip (tanpa I, O, 0, 1).
- Link undangan berisi kode room (misalnya `?room=ABC123`).
- Password room opsional.
- Nama pemain harus unik di satu room.
- Cek versi game saat bergabung; versi berbeda ditolak dengan pesan jelas.

### 6.3 Ketahanan koneksi
- Detak PING/PONG berkala. Pemain yang tidak merespons dalam batas waktu dianggap putus.
- Pemain putus atau AFK (2 giliran berturut-turut tanpa aksi) **digantikan autopilot** sampai dia kembali. Autopilot tidak menunggu timer penuh. **[keputusan builder-awal]**
- Pemain yang tersambung lagi (refresh/putus sebentar) kembali ke kursinya lewat token sesi yang disimpan di browser.
- Kalau koneksi langsung gagal, coba sekali lagi lewat TURN (kalau dikonfigurasi).

### 6.4 Selama menunggu giliran
- Emoji reaksi melayang di atas bidak dan chat singkat, terlihat semua pemain.
- Dialog tangkis saat diserang.
- **[keputusan builder-awal]** Animasi giliran pemain lain boleh sedikit lebih cepat daripada giliran sendiri.

### 6.5 Bergabung di tengah game
**[keputusan builder-awal]** Tidak bisa. Pemain baru hanya bisa masuk saat lobby. Pemain lama yang putus bisa kembali ke kursinya.

### 6.6 Host putus, refresh, atau pergi
Game **harus tetap berjalan** walaupun host refresh, putus sebentar, **atau pergi sama sekali** (keputusan pemilik, 19 Des 2026: pakai pindah host otomatis).
- Browser host menyimpan **seluruh state asli** (termasuk kartu di tangan semua pemain, tumpukan kartu, keadaan pengacak, pengaturan room, token sesi pemain) ke penyimpanan lokal browser setiap kali ada aksi. Karena itu state game harus bisa diserialisasi penuh sejak awal.
- Setelah refresh, host otomatis memakai ulang ID room yang sama dan memulihkan game dari simpanan itu.
- Selama host belum kembali, pemain lain melihat layar **"Host menyambung ulang…"** dan tetap menunggu, tidak dikeluarkan.
- **Pindah host otomatis**: host terus mengirim salinan state lengkap ke **dua host cadangan** (pemain manusia yang tersambung, urut sesuai waktu bergabung). Kalau host tidak kembali dalam **20 detik**, cadangan pertama mengambil alih dan semua pemain otomatis menyambung ke host baru. Kalau cadangan pertama juga tidak ada, cadangan kedua mengambil alih 10 detik kemudian. Setelah pindah, host baru langsung memilih cadangan baru.
- Kursi host lama dimainkan autopilot. Kalau host lama kembali, dia masuk sebagai pemain biasa ke kursinya.
- Kalau tidak ada pemain manusia yang tersisa untuk menjadi host, atau tidak ada host yang bisa dihubungi dalam 60 detik, game berakhir untuk semua dengan pesan jelas.
- Konsekuensi yang diterima pemilik: host dan host cadangan secara teknis bisa melihat kartu semua pemain lewat devtools.

## 7. Pengaturan Room (diatur host di lobby)

| Pengaturan | Pilihan | Bawaan |
|---|---|---|
| Ukuran papan | 100 / 150 / 200 petak | 100 |
| Rezeki (koin) | Mati / Nyala, dengan modal awal Sedikit / Sedang / Banyak | Mati |
| Syarat pensiun | Mati / Ringan / Lengkap | Mati |
| Generasi | 1 / 2 / 3 | 1 |
| Properti | Mati / Nyala | Mati |
| Intensitas kartu Jurus | Santai / Normal / Brutal | Normal |
| Waktu giliran | 10 / 15 / 30 / 60 detik | 30 |
| Batas waktu game | Bebas / 30 / 60 / 90 menit | Bebas |
| Jumlah kursi | 2–10, kursi kosong bisa diisi bot | — |
| Password | Opsional | Kosong |

Ketergantungan antar pengaturan:
- **Properti** dan **Syarat pensiun Lengkap** membutuhkan Rezeki. Kalau host menyalakan salah satunya, Rezeki ikut menyala otomatis dan diberi keterangan.
- Kalau **Batas waktu** habis sebelum ada pemenang, pemenang ditentukan dari **skor** (§8.6).

### 7.1 Preset sekali klik

| Preset | Isi | Perkiraan durasi (10 pemain) |
|---|---|---|
| 🏃 Kilat | 100 petak, semua mekanik panjang mati, giliran 15 detik | ±20–30 menit |
| 🎲 Normal | 150 petak, Rezeki nyala, syarat pensiun Ringan, giliran 30 detik | ±45–60 menit |
| 🏠 Seumur Hidup | 200 petak, semua mekanik nyala, syarat Lengkap, 2 generasi | 1 jam lebih |

Durasi di atas adalah perkiraan **waktu nyata dengan pemain manusia**, bukan target keras. Builder mengukurnya dengan simulasi (lihat §11) dan menyesuaikan angka keseimbangan supaya mendekati target ini. **[keputusan builder-awal]** Untuk simulasi, anggap satu giliran manusia ±8 detik (animasi ±4 detik + mikir/klik ±4 detik). Supaya Kilat masuk ke kisarannya, builder **boleh** mengubah tata letak ular/tangga papan 100 dan angka kartu (misalnya Santet/Pinjol pada intensitas Santai), asal rasa main preview tetap sama: dadu 1, saling ngerjain, harus pas di petak akhir.

## 8. Mekanik panjang

### 8.1 Ukuran papan dan fase hidup
- 100 petak: 6 fase seperti preview (Bayi & Balita, Sekolah, Kuliah, Kerja, Nikah & Keluarga, Pensiun).
- 150 dan 200 petak: fase tambahan **Remaja, Merantau, Punya Usaha, Punya Cucu**. Urutan dan rentang petak tiap fase **[serahkan ke builder]**, asal urutannya masuk akal sebagai perjalanan hidup.
- Tiap fase punya warna, bangunan penanda di pinggir papan, dan ular/tangga yang ceritanya sesuai fase.
- Papan tetap berbentuk grid zig-zag (boustrophedon). Ukuran grid untuk 150/200 **[serahkan ke builder]** (misalnya 10×15 atau 12×12+), asal kamera bawaan memperlihatkan seluruh papan.
- Tata letak ular dan tangga untuk tiap ukuran dibuat tetap (bukan acak), tidak saling silang dengan jelek, dan diseimbangkan lewat simulasi.

### 8.2 Rezeki (koin)
Mata uang game. Diusulkan bernama **"Rezeki"** dengan ikon koin.
- **Sumber**: modal awal, **gajian** saat melewati batas fase tertentu, tangga tertentu, kartu Nasib, sewa properti.
- **Pengeluaran**: membeli kartu Jurus di petak Jurus (alih-alih gratis), **sogok** untuk lolos dari ular (bayar sejumlah koin dan tidak turun), cicilan Pinjol, membeli properti, membayar sewa.
- **Utang Pinjol**: kalau Rezeki aktif, kena Pinjol (ular atau jebakan) juga memberi utang yang ditagih tiap beberapa giliran sampai lunas.
- **Bangkrut**: **[keputusan builder-awal]** pemain tidak tersingkir. Koin tidak bisa negatif; kekurangan dibayar dengan mundur petak atau kehilangan kartu.
- Angka-angka (modal, gaji, harga) **[serahkan ke builder]**, diseimbangkan lewat simulasi.

### 8.3 Syarat pensiun
- **Mati**: siapa pun yang pertama sampai petak akhir menang (aturan preview).
- **Ringan**: harus sudah **Nikah**.
- **Lengkap**: harus **Nikah + Punya Rumah + Tabungan** minimal sejumlah koin.
- **Cara mendapat syarat** **[keputusan builder-awal]**:
  - *Nikah*: otomatis saat pertama kali masuk fase Nikah & Keluarga, atau lewat kejadian khusus di fase itu (builder pilih salah satu dan jelaskan di Panduan).
  - *Punya Rumah*: membeli rumah di petak khusus "KPR" dengan Rezeki.
  - *Tabungan*: punya koin minimal sejumlah tertentu saat sampai petak akhir.
- **Kalau sampai petak akhir tanpa syarat lengkap**: ditolak dengan pesan lucu ("Belum boleh pensiun, kerja lagi!"), lalu mundur ke awal fase sebelumnya. **[keputusan builder-awal]**
- Status syarat tiap pemain terlihat di daftar pemain sebagai ikon kecil.

### 8.4 Generasi
- Saat pemain memenuhi pensiun di generasi 1 sampai generasi terakhir-1, dia **tidak langsung menang**. Dia mencatat poin pensiun, lalu memulai lagi dari petak 1 sebagai **anaknya** dengan **warisan** (sebagian koin dan properti, misalnya 50%). **[keputusan builder-awal]**
- Pemain lain terus bermain di generasinya masing-masing; pemain tidak harus berada di generasi yang sama.
- Game berakhir saat ada pemain yang pensiun di **generasi terakhir**. Pemenang ditentukan dari **skor total semua generasi** (§8.6), bukan hanya siapa yang pertama.
- Bidak generasi berikutnya punya tanda kecil (misalnya angka generasi atau mahkota).

### 8.5 Properti
- Petak tertentu (bukan tangga/ular/Jurus/Nasib) bisa dibeli: **Warung, Kos-kosan, Kontrakan, Ruko**, dan sejenisnya sesuai fase.
- Pemain yang mendarat di properti kosong boleh membeli. Pemain lain yang mendarat di properti milik orang harus membayar **sewa** ke pemiliknya.
- Properti terlihat di papan 3D sebagai bangunan kecil berwarna pemilik.
- **[serahkan ke builder]** harga, sewa, upgrade, dan jumlah petak properti.
- Harus terasa beda dari Monopoli/Kehidupan WNI: tidak ada set warna, lelang, atau gadai. Properti di sini lebih ke "usaha sampingan" yang memberi koin.

### 8.6 Skor
Dipakai saat batas waktu habis dan saat ada generasi:
**[keputusan builder-awal]** skor = posisi petak + bonus pensiun per generasi + nilai koin + nilai properti + bonus syarat pensiun yang sudah dipenuhi. Bobot persisnya **[serahkan ke builder]**, ditampilkan jelas di layar akhir dan di Panduan.

## 9. Tampilan dan rasa main (sudah disetujui lewat preview)

- **Gaya visual**: latar biru langit, papan isometrik krem dengan bingkai navy, petak berwarna per fase, UI gaya stiker (garis tepi navy 3px, bayangan tebal), font Nunito.
- **Papan 3D** dengan Three.js: ular berbelang yang rebah di papan, tangga kayu, bidak 3D, dadu 3D membulat, dunia sekitar (jalan kotak bersudut bulat mengikuti papan, bangunan per fase dengan papan nama, pohon kelapa, rumah kampung, tiang listrik, gerobak bakso, bendera, awan), papan reklame judul **"Tangga Rezeki by Yuyun"**.
- **Kamera**: kiri-drag putar, kanan-drag geser, scroll zoom, tombol ikut bidak, kunci kamera, reset. Keterangan muncul saat ikon disorot.
- **Keterangan simbol**: menyorot petak/ular/tangga/bangunan memunculkan keterangan; panel **📖 Panduan Simbol** berisi semua simbol, ular & tangga, kartu, aturan. Panduan harus mencakup mekanik panjang yang aktif di room tersebut.
- **Suara**: efek suara dan musik latar bernuansa koplo (dibuat dengan WebAudio di preview).
- **Pengaturan pemain** (lokal, bukan room): musik, efek suara, volume, grafis Rendah/Sedang/Tinggi, guncangan kamera, kecepatan animasi, nama di atas bidak, balon obrolan bot.
- **Kehidupan**: balon obrolan bot, reaksi bidak (jingkrak, lemas, gemetar), kartu terbang, konfeti, asap santet.
- **Penghargaan akhir** lucu (Korban Pinjol Sejati, Raja Orang Dalam, Dukun Kampung, Samsak Tetangga, ditambah penghargaan untuk mekanik baru seperti Juragan Kos atau Raja Utang).

**[keputusan builder-awal]** Kode preview boleh dipakai ulang sebagai titik awal (terutama papan 3D, dekorasi, suara, UI), tapi harus dirapikan supaya aturan permainan terpisah dari tampilan, karena aturan itu yang dijalankan host dan diuji.

## 10. Bot
- Bot bisa mengisi kursi di mode offline dan online.
- Perilaku dasar seperti preview: cenderung menyerang pemain yang memimpin, memakai Putar Balik untuk menghindari ular, menangkis 75% waktu.
- Bot harus bisa memainkan semua mekanik panjang dengan masuk akal (membeli properti kalau mampu, mengejar syarat pensiun, menyogok ular kalau mampu).
- **[serahkan ke builder]** tingkat kesulitan bot (boleh satu tingkat saja).

## 11. Pengujian dan keseimbangan
- Aturan permainan harus bisa dijalankan **tanpa tampilan** (di Node), supaya bisa diuji otomatis dan disimulasikan ribuan kali.
- Simulasi dipakai untuk mengukur jumlah ronde dan durasi tiap preset, lalu angka keseimbangan disesuaikan supaya mendekati target §7.1. Sebagai acuan: aturan preview dengan 10 pemain rata-rata 34 ronde (337 giliran), satu giliran bot ±4,4 detik.
- Uji online minimal: 2 browser berbeda di jaringan berbeda, lalu 10 tab/peserta sekaligus, termasuk putus-sambung pemain, host refresh di tengah game (game harus lanjut dengan state yang sama), dan host yang tidak kembali.

## 12. Yang diserahkan ke builder
- Struktur file dan modul, format protokol jaringan.
- Angka keseimbangan (modal, gaji, harga, sewa, isi tumpukan kartu per intensitas).
- Tata letak ular/tangga dan rentang fase untuk papan 150/200.
- Kartu Nasib dan kartu Jurus tambahan yang sesuai tema.
- Bentuk penyeimbang untuk pemain paling belakang.
- Detail animasi dan audio di luar yang sudah ada di preview.
