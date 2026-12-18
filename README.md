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
| Kilat (papan 100) | 150–225 giliran (20–30 mnt) | 204,0 · 200 · 280 | 21,5 | 27,2 · 37,3 |
| Normal (papan 150) | 337–450 giliran (45–60 mnt) | 395,4 · 376 · 547 | 41,2 | 52,7 · 72,9 |
| Seumur Hidup (papan 200, 2 generasi) | 450–899 giliran (≥ 60 mnt) | 730,7 · 721 · 905 | 75,4 | 97,4 · 120,7 |

Sebelum penyetelan: Kilat 493,3 giliran (65,8 mnt), Normal 353,7 giliran (47,2 mnt), Seumur Hidup
tidak pernah selesai (0 dari 50 game dalam 20.000 aksi: syarat Lengkap tidak terkejar).

Rujukan pemain lebih sedikit (300 game): Kilat 2 pemain 49,7 / 6 pemain 127,2 giliran;
Normal 94,6 / 237,9; Seumur Hidup 200,0 / 467,8.

Yang disetel:
- Papan 100: 9 tangga (lebih panjang), 9 ular lebih pendek (turun 10–14) dan tidak ada ular di 93–99,
  petak Jurus 10 → 6.
- Papan 150: kepala ular di petak awal fase Pensiun (126) dipindah ke 124; ular 148 dihapus.
- Papan 200: 24 tangga (±8 petak sekali, naik ±28), 18 ular pendek, petak Jurus 20 → 10, petak KPR 4 → 10.
- `BAL`: `sogokPerTile` 1 → 2, `housePrice` 80 → 60, `savingsMin` 100 → 50.
- Rezeki mati: kartu Nasib yang hasilnya hanya koin tidak ikut diundi.
