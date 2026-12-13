# k5_recommender: hybrid filtering Chikara Bake

Model rekomendasi produk personal untuk bagian **Recommended for You** di aplikasi Chikara Bake.
Sumber sinyalnya adalah **riwayat keranjang** dan **riwayat pesanan** tiap user, ditambah **isi produk**
(teks, kategori, dan tag).

Versi model: `chikara-hybrid-tags-v1.0.0`

## Cara kerja singkat

### 1. Bobot interaksi
Tiap pasangan (user, produk) diberi satu bobot:

- Beli: `3 × (1 + ln(jumlah))`
- Tambah ke keranjang: `1 × (1 + ln(jumlah_tambah))`
- Jika produk dibeli dan juga ditambah ke keranjang, kedua bobot dijumlahkan.

Pakai `ln` supaya pembelian berulang tidak membuat bobot melonjak.

### 2. Fitur konten produk
Tiap produk diubah jadi vektor dari beberapa blok. Tiap blok dinormalisasi L2, lalu dikali bobotnya:

| Blok | Sumber | Bobot |
|---|---|---|
| `tfidf` | nama + deskripsi | 1.0 |
| `category` | kategori (one-hot) | 1.0 |
| `taste`, `texture`, `ingredient`, `drink_base`, `temperature` | tag | 0.5 |
| `aroma`, `character`, `occasion` | tag | 0.35 |

Tag dibaca dari tabel `tags` dan `product_tags` (kolom `tag_type` menentukan blok mana).
Produk tanpa tag tetap bisa direkomendasikan lewat TF-IDF dan kategori.

### 3. Model BPR dengan embedding
```
vektor_produk(i) = E[i] + F[i]·W
skor(user, i)    = P[user] · vektor_produk(i) + bias[i]
```
- `P[user]`: profil selera user (dipelajari).
- `E[i]`: embedding bebas hasil perilaku (collaborative).
- `F[i]·W`: embedding dari fitur konten (content-based).
- Gabungan `E` dan `F·W` inilah yang membuat model **hybrid**.
- BPR dilatih dengan pasangan "produk yang disukai lawan produk yang belum pernah disentuh user",
  optimizer Adam, dimensi default 16, 60 epoch.
- **Produk baru** (belum pernah dibeli) tetap punya skor lewat `F[i]·W`. Embedding `E`-nya diset 0 dan bias-nya diisi median bias produk yang sudah pernah dipakai.

### 4. Strategi per user
| Kondisi user | Strategi | Kolom `strategi` |
|---|---|---|
| Menyentuh **3 produk berbeda atau lebih** | Hybrid BPR | `hybrid` |
| Menyentuh 1 sampai 2 produk berbeda | Content-based (cosine profil konten) | `content_based` |
| Belum punya riwayat | Tidak dibuat; Home menampilkan Best Sellers saja | tidak ada baris |

### 5. Penjelasan rekomendasi
Setiap baris hasil menyimpan `score_details` (JSON): rincian kontribusi skor
(collaborative, tfidf, category, tiap grup tag, bias) dan `why`, yaitu sampai 3 tag yang paling
cocok dengan selera user (misalnya "manis", "renyah"). Bagian ini bisa dipakai untuk fitur
"kenapa produk ini direkomendasikan".

## Dua tempat model dijalankan

| | `train.py` (di repo ini) | Edge Function `index.ts` + `_shared/recommender_model.js` |
|---|---|---|
| Fungsi | Eksperimen dan evaluasi akademik | Produksi: hitung ulang dan simpan ke database |
| Data | CSV hasil ekspor Supabase | Langsung dari database lewat RPC |
| Metrik | Ya (Precision@5, Recall@5, coverage) | Tidak (`not_evaluated_during_update`) |
| Pemicu | Manual | Setelah checkout (satu user) atau tombol Admin (semua user) |

Preprocessing dan dekomposisi skor sudah diuji paritas antara Python dan JavaScript.
Lintasan optimizer BPR **tidak dijamin identik angka demi angka**, jadi angka skor produksi
bisa sedikit berbeda dari `train.py`.

Alur Edge Function (`index.ts`):
1. Verifikasi sesi login (JWT).
2. `scope: "all"` hanya untuk Admin: dicek lewat `profiles.role = 'admin'` **dan** RPC `boleh_latih_rekomendasi`.
3. Catat run (`rekomendasi_mulai_run`), ambil data (`rekomendasi_data_latih`), hitung (`hitungRekomendasi`).
4. Simpan hasil (`rekomendasi_simpan_hasil`), tutup run (`rekomendasi_selesaikan_run`) dengan status `success` atau `failed`.
5. Dari checkout, kegagalan **tidak memblokir** checkout (respons 200 dengan `non_blocking: true`). Dari Admin, kegagalan dikembalikan sebagai 500.

## Menjalankan `train.py`
```bash
cd k5_recommender
pip install -r requirements.txt

# 1) Uji pipeline dengan data SINTETIS (bukan hasil penelitian)
python train.py --source synthetic

# 2) Data asli
python train.py --source csv --data-dir data/real
```

Opsi: `--seeds` (default 5), `--dim` (16), `--epochs` (60), `--lr` (0.02), `--reg` (0.05),
`--k` (5), `--cold-frac` (0.2), `--target semua|beli`, `--out-dir`.

Konstanta di `train.py` yang bisa dibahas di paper: `W_BELI` (3.0), `W_KERANJANG` (1.0), dan `BLOCK_CONFIG` (bobot tiap blok fitur).

### Menyiapkan data asli
Di Supabase > SQL Editor, jalankan tiap query lalu **Download CSV**, simpan di `k5_recommender/data/real/`.
Sesuaikan nama tabel/kolom jika berbeda di database kamu.

| File | Wajib | Kolom |
|---|---|---|
| `products.csv` | ya | `id, nama, kategori, deskripsi` |
| `penjualan.csv` | ya | `user_id, product_id, jumlah, created_at` |
| `keranjang_log.csv` | tidak | `user_id, product_id, aksi, created_at` (hanya `aksi = 'tambah'` dipakai) |
| `tags.csv` | tidak, tapi disarankan | `id, slug, tag_type, label_id` |
| `product_tags.csv` | tidak, tapi disarankan | `product_id, tag_id` |

`tags.csv` dan `product_tags.csv` harus ada **keduanya**; kalau salah satu hilang, tag diabaikan
dan model hanya memakai TF-IDF dan kategori.

Data pribadi: `user_id` hanya berupa kode acak, tapi jangan unggah CSV mentah ke repo publik.

### File keluaran (`artifacts/<sumber>/`)
| File | Isi |
|---|---|
| `metrics.json` | Parameter, jumlah data, dan hasil evaluasi |
| `rekomendasi.csv` | `user_id, product_id, skor, strategi, score_details, rank` untuk semua produk tiap user |
| `user_embeddings.npy` | Matriks `P` (user × dim) |
| `item_embeddings.npy` | Vektor produk `E + F·W` (produk × dim), urutan sesuai `index.json` |
| `item_bias.npy` | Bias tiap produk |
| `index.json` | Urutan `users` dan `items` untuk file `.npy` di atas |
| `feature_vocabulary.json` | Kosakata tiap blok fitur (kata TF-IDF, kategori, slug tag) |

`user_embeddings.npy` hanya berisi user yang memenuhi syarat hybrid (3 produk berbeda atau lebih).
Semua file `.npy` dan `index.json` hanya keluaran untuk analisis; aplikasi tidak membacanya.

## Evaluasi (untuk laporan / jurnal)
- **Precision@5** = rata-rata (jumlah produk relevan di 5 teratas / 5)
- **Recall@5** = rata-rata (jumlah produk relevan di 5 teratas / jumlah produk relevan user)
- **Coverage** = proporsi katalog yang pernah muncul di daftar teratas
- Produk yang sudah ada di data training tidak ikut dianggap relevan.
- Dibandingkan dengan 3 baseline: **Popularity**, **Content-only** (cosine), **CF-only** (BPR tanpa fitur konten).
  Selisih Hybrid vs CF-only adalah ablation untuk menunjukkan kontribusi komponen konten.
- Dua skenario:
  - `standard`: 20% interaksi terakhir tiap user disembunyikan (split berdasarkan waktu)
  - `cold_item`: 20% produk disembunyikan seluruhnya dari training (cold-start item)
- Hasil dirata-rata dari beberapa seed (`--seeds`), dilaporkan sebagai mean ± std.
- `--target beli` menganggap hanya pembelian sebagai item relevan (lebih ketat dari `semua`).
- Sebuah metode ditandai `status: "insufficient_data"` jika kurang dari 5 user yang dievaluasi
  atau kurang dari 5 pasangan (user, produk) relevan. **Hasil dengan status ini tidak boleh
  dipresentasikan sebagai performa model.**

## Hasil & batasan yang jujur
- Angka dari `--source synthetic` hanya membuktikan kode berjalan. Pembangkit data sintetis dibuat dari selera berbasis kategori dan kata kunci, jadi **tidak boleh dilaporkan sebagai hasil penelitian**.
- **Status data saat ini:** 2 user, 17 produk, 6 interaksi, jauh di bawah ambang evaluasi. `metrics.json` saat ini berisi `insufficient_data`; jalankan ulang `train.py` setelah produk dan transaksi bertambah.
- Kumpulkan data sebanyak mungkin (mis. minta 30 sampai 50 teman mencoba aplikasi lewat QR Expo Go dan berbelanja), lalu laporkan juga jumlah user, produk, dan interaksi. Data kecil menghasilkan simpangan baku besar.
- Setiap checkout melatih ulang model dari seluruh data. Aman untuk skala sekarang, tapi perlu dipikirkan ulang jika data sudah besar.

## Di aplikasi
- Home menampilkan **Recommended for You** sebagai grid 2 kolom, maksimal 4 baris (**8 produk**), diambil lewat `ambilIdRekomendasi(8)`.
- Agar grid terisi penuh, pastikan hasil yang disimpan ke tabel `rekomendasi` minimal 8 produk per user.
- User tanpa riwayat tidak melihat bagian ini; mereka tetap melihat Best Sellers.

## Memasukkan hasil `train.py` ke database (opsional / manual)
Produksi sudah memakai Edge Function, jadi langkah ini hanya perlu jika ingin memasukkan hasil `train.py` secara manual:
1. Ambil `artifacts/<sumber>/rekomendasi.csv`.
2. Di Supabase jalankan `truncate public.rekomendasi;`, lalu import CSV lewat **Table Editor > rekomendasi > Insert > Import data from CSV**.
   Sesuaikan kolom dengan skema tabel `rekomendasi` (kolom `score_details` berisi JSON).
