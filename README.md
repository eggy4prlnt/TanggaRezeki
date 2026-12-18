# Tangga Rezeki by Yuyun

Game ular tangga online bertema kehidupan orang Indonesia.

## Menjalankan tes

```
node --test
```

## Keseimbangan

Simulasi semua kursi bot (`src/core/bot.js`), dihitung 8 detik per giliran:

```
node sim/simulate.mjs --preset kilat|normal|seumur --players 10 --games 2000
```

Hasil akhir (10 pemain, 2000 game, seed 1):

| Preset | Target | Giliran rata-rata · median · p90 | Ronde rata-rata | Menit rata-rata · p90 |
|---|---|---|---|---|
| Kilat (papan 100) | 150–225 giliran (20–30 mnt) | 206,3 · 201 · 289 | 21,7 | 27,5 · 38,5 |
| Normal (papan 150) | 337–450 giliran (45–60 mnt) | 393,7 · 365 · 576 | 41,0 | 52,5 · 76,8 |
| Seumur Hidup (papan 200, 2 generasi) | 450–899 giliran (≥ 60 mnt) | 778,1 · 768 · 1007 | 80,2 | 103,7 · 134,3 |

Sebelum penyetelan: Kilat 493,3 giliran (65,8 mnt), Normal 353,7 giliran (47,2 mnt), Seumur Hidup
tidak pernah selesai (0 dari 50 game dalam 20.000 aksi: syarat Lengkap tidak terkejar).

Rujukan pemain lebih sedikit (300 game): Kilat 2 pemain 53,8 / 6 pemain 134,3 giliran;
Normal 97,3 / 224,4; Seumur Hidup 215,9 / 507,9.

Yang disetel:
- Tata letak ular & tangga (Task 11, Ruling R15): di semua papan tidak ada ular/tangga yang bersilangan,
  ujung bawah dan atas bergeser paling banyak 3 kolom, dan jarak antarsegmen minimal 0,8 petak
  (dicek `tests/board-layout.test.mjs`). Karena itu panjang tiap ular/tangga mengikuti kolomnya.
- Papan 100: 10 tangga (naik 17–23), 9 ular (turun 11–17), tidak ada ular di 93–99, petak Jurus 10 → 6.
- Papan 150: 11 tangga, 15 ular (beberapa lebih panjang, turun sampai 29); tidak ada ular/tangga di petak awal fase.
- Papan 200: 21 tangga (naik 19–41), 18 ular (turun 6–20), petak Jurus 20 → 10, petak KPR 4 → 10.
- `BAL`: `sogokPerTile` 1 → 2, `housePrice` 80 → 60, `savingsMin` 100 → 50.
- Rezeki mati: kartu Nasib yang hasilnya hanya koin tidak ikut diundi.
