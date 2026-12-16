# Skrip Video Demo — Dapur Chikara

Versi aplikasi: 1.0.0 *(sesuaikan dengan `version` di `app.json`)*
Tanggal build APK: 15 Desember 2026 
Durasi target: 5–10 menit (rekomendasi pengajaran dari deck Pertemuan 13 —
bukan angka RPS/rubrik; yang dinilai adalah kelengkapan alur dan kejelasan
narasi, bukan durasi persisnya). Skrip di bawah berdurasi ±6 menit.
Perangkat rekam: HP Android / Emulator Linux (Waydroid / `scrcpy`)
Perekam layar: OBS Studio / Perekam layar perangkat

> Video mengikuti user guide (`docs/USER-GUIDE.md`) — urutan adegan sama dengan
> urutan panduan, supaya penonton bisa mengikuti panduan sambil menonton.
> Rekam dari APK / build di perangkat, bukan dari Expo Go: perilaku rilis
> (termasuk label rekomendasi dan fallback) terlihat jelas pada build perangkat.

## Checklist sebelum merekam

- [x] APK / build yang terinstal sudah disesuaikan dengan versi & tanggal build di atas
- [x] Data yang tampil adalah data REAL dari Supabase, bukan data dummy
- [x] Sudah menyiapkan akun uji (Pelanggan & Admin — catat nama peran saja, JANGAN tulis password)
- [x] Notifikasi dimatikan; tidak ada data pribadi (email/nama pelanggan asli) di layar
- [x] Suara jelas; bila merekam perangkat fisik atau `scrcpy`, pencahayaan & layar jelas
- [x] Bagian Rekomendasi Produk sudah dicoba sekali sebelum merekam (tahu hasil rekomendasi & fallback-nya)

## Adegan

| No | Waktu | Adegan | Narasi (yang diucapkan) |
| -- | ----- | ------ | ----------------------- |
| 1 | 0:00–0:40 | Pembuka & Splash/Onboarding | "Halo, ini Dapur Chikara — aplikasi pemesanan roti dan kue berbasis mobile untuk pelanggan dan pengelola toko. Video ini mendemokan aplikasi versi 1.0.0 di perangkat." [Tunjukkan transisi pembuka / onboarding lalu arahkan ke halaman autentikasi.] |
| 2 | 0:40–1:15 | Login / Registrasi | "Saya masuk menggunakan akun terdaftar yang terhubung ke Supabase Auth, lalu sistem mengarahkan tampilan sesuai peran akun." [Isi kredensial akun uji dan ketuk tombol masuk.] |
| 3 | 1:15–2:05 | Beranda, Katalog, Pencarian & New Arrivals | "Di halaman Beranda dan Menu, pelanggan bisa melihat daftar roti dan kue, produk terbaru di New Arrivals, memakai fitur pencarian dan filter menu, serta membuka detail produk." [Geser katalog, coba pencarian/filter, lalu buka satu detail produk.] |
| 4 | 2:05–3:10 | Keranjang, Alamat, & Checkout | "Saya tambahkan produk ke keranjang, cek alamat pengiriman, lalu melakukan checkout hingga transaksi tercatat di Supabase dan muncul di riwayat pesanan." [Atur item di keranjang, periksa alamat, lakukan checkout sampai konfirmasi dan riwayat pesanan tampil.] |
| 5 | 3:10–4:25 | Rekomendasi Produk (Fitur AI & Fallback) | "Di bagian Rekomendasi Produk pada Beranda, sistem menyusun saran menu berdasarkan data katalog dan riwayat transaksi melalui modul rekomendasi, Edge Function Supabase, atau runtime TFLite bila aktif. Bila layanan atau model tidak tersedia, sistem otomatis beralih ke fallback rekomendasi lokal agar tampilan tetap aman tanpa crash." [Tunjukkan kartu rekomendasi dan jelaskan alur utamanya serta mekanisme fallback lokalnya apa adanya.] |
| 6 | 4:25–5:20 | Dark Mode, Profil & Panel Admin | "Aplikasi juga mendukung pengaturan tampilan termasuk Dark Mode, pengelolaan profil dan pengaturan, serta panel Admin untuk menambah, mengedit, atau menghapus katalog produk." [Tunjukkan perpindahan Dark Mode/pengaturan serta alur singkat dashboard/kelola produk Admin.] |
| 7 | 5:20–6:00 | Penutup | "Itu demo Dapur Chikara versi 1.0.0. Yang masih perlu disempurnakan: pengujian penuh eas-cli pada jaringan bebas blokir/SSL inspection serta kelengkapan metrik akhir dan video final. Terima kasih." |

## Checklist sebelum merekam

- [x] APK / build yang terinstal sudah disesuaikan dengan versi & tanggal build di atas
- [x] Data yang tampil adalah data REAL dari Supabase, bukan data dummy
- [x] Sudah menyiapkan akun uji (Pelanggan & Admin)
- [x] Notifikasi dimatikan; tidak ada data pribadi (email/nama pelanggan asli) di layar
- [x] Suara jelas; bila merekam perangkat fisik atau `scrcpy`, pencahayaan & layar jelas
- [x] Bagian Rekomendasi Produk sudah dicoba sekali sebelum merekam (tahu hasil rekomendasi & fallback-nya)
