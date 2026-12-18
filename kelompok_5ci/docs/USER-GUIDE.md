# User Guide — Dapur Chikara

Versi: 1.0.0 
Tanggal: 16 Desember 2026
Kelompok: Kelas Informatika 5C — Kelompok 5
Anggota:
- Sabbicarel Edward Piris (2488010014)
- Indri Setiawati (2488010077)
- 
Mata Kuliah: Pemrograman Mobile I
Dosen: Mohamad Firdaus, M.Kom
Universitas Islam Negeri Siber Syekh Nurjati Cirebon

> Panduan ini ditulis dari APK versi di atas. Bila versi aplikasi berubah,
> periksa kembali langkah dan screenshot di bawah — jangan mengikuti panduan
> dari versi lama. Screenshot di panduan ini diambil dari APK di perangkat,
> bukan dari mockup.

## Daftar Isi

1. Pengantar
2. Cara Instalasi
3. Akun & Peran
4. Panduan per Fitur
  - 4.1 Beranda, Katalog Menu & New Arrivals
  - 4.2 Keranjang Belanja, Alamat, Saldo & Checkout
  - 4.3 Pesanan Saya, Riwayat & Bantuan
  - 4.4 Pengaturan Tema (Dark Mode), Bahasa & Profil Akun
  - 4.5 Dashboard & Manajemen Produk (Admin)
  - 4.6 Rekomendasi Produk (Fitur AI)
5. Troubleshooting
6. FAQ
7. Changelog

## 1. Pengantar

**Dapur Chikara** adalah aplikasi pemesanan roti dan kue berbasis *mobile* untuk pelanggan dan pengelola toko Dapur Chikara — pelanggan dapat menelusuri katalog menu, melihat produk terbaru (*New Arrivals*), mencari dan menyaring produk, mengelola alamat pengiriman dan saldo, memesan melalui keranjang belanja hingga *checkout*, serta mendapatkan rekomendasi menu yang relevan, sementara admin mengelola katalog produk (tambah, ubah, dan hapus menu) serta pembaruan rekomendasi toko secara terpusat.

Pengguna panduan ini: Pelanggan (User) dan Pengelola Toko (Admin) Dapur Chikara.

## 2. Cara Instalasi

File instalasi (`.apk`) diperoleh dari hasil *build* Android pada Expo Application Services (EAS Build) melalui dashboard proyek Expo (`expo.dev` $\rightarrow$ tab **Builds** $\rightarrow$ pilih *build* Android yang berstatus *Finished* $\rightarrow$ unduh file `.apk`).

1. Unduh file `.apk` Dapur Chikara ke perangkat Android atau komputer.
2. Pada perangkat Android fisik, buka file `.apk` melalui pengelola file, izinkan instalasi dari sumber tidak dikenal (*Install unknown apps*) bila diminta, lalu ketuk **Install**. *(Bila memasang lewat emulator Waydroid di Linux, jalankan `waydroid app install nama_file.apk`; bila lewat BlueStacks di Windows, seret file `.apk` ke jendela emulator).*
3. Buka aplikasi **Dapur Chikara** dari layar utama perangkat.
4. Saat pertama kali dibuka, aplikasi menampilkan layar transisi awal (*Splash Transition*) dan halaman pengenalan (*OnboardingScreen*), lalu mengarahkan pengguna ke layar autentikasi atau beranda sesuai status sesi login.

- File APK: `dapur-chikara.apk` *(isi nama file lengkap & tanggal build dari Expo Dashboard)*
- Versi: `1.0.0` 
- Perangkat yang diuji: Perangkat Android (Infinix Note 40 via `scrcpy`) / Emulator Android (Waydroid / BlueStacks)
<img width="720" height="1600" alt="WhatsApp Image 2026-12-17 at 06 45 11" src="https://github.com/user-attachments/assets/8d05718c-486b-46b8-a7d8-b3a7dae6f0b8" />

## 3. Akun & Peran

Aplikasi Dapur Chikara memiliki dua peran utama yang dibedakan berdasarkan akun pada basis data Supabase:

1. **Pelanggan (User):**
   - **Cara mendaftar:** Membuka halaman pendaftaran (`Signup.js` / `AuthScreen.js`), mengisi data akun yang diminta, lalu mengirimkan pendaftaran ke Supabase Auth.
   - **Cara masuk:** Masuk menggunakan kredensial akun terdaftar pada halaman login (`Login.js` / `AuthScreen.js`).
   - **Hak akses:** Menjelajahi beranda, katalog menu, *New Arrivals*, pencarian/filter produk, detail produk, rekomendasi menu, keranjang belanja, pengelolaan alamat pengiriman, saldo, *checkout*, riwayat pesanan, pengaturan tema (*Dark Mode*), bahasa, serta profil akun.
2. **Admin:**
   - **Cara mendaftar & masuk:** Masuk melalui layar login menggunakan akun yang telah memiliki peran/hak akses admin pada basis data Supabase.
   - **Hak akses:** Mengakses `AdminDashboardScreen.js` untuk memantau pengelolaan toko, menambahkan produk baru (`AddProductScreen.js`), menyunting data produk (`EditProductScreen.js`), menghapus produk (`HapusProductScreen.js`), serta memperbarui data rekomendasi produk.

### Masuk (Login)

1. Buka aplikasi **Dapur Chikara** — setelah layar pembuka/onboarding selesai, layar autentikasi (`AuthScreen.js` / `Login.js`) tampil.
2. Isi **Email** dan **Password** yang sudah terdaftar.
3. Ketuk tombol masuk sesuai alur autentikasi yang tersedia.
4. Bila pendaftaran memerlukan konfirmasi email dari Supabase, buka kotak masuk atau folder spam pada email untuk melakukan verifikasi terlebih dahulu.
5. Setelah berhasil masuk, sistem memeriksa peran akun dan mengarahkan Pelanggan ke `HomeScreen.js` atau Admin ke `AdminDashboardScreen.js`.

> Perhatian: Pastikan akun yang digunakan untuk pengujian demo sudah terdaftar di proyek Supabase aktif dan tidak menggunakan data kredensial sementara yang belum terverifikasi.
<img width="720" height="1600" alt="WhatsApp Image 2026-12-17 at 00 51 29" src="https://github.com/user-attachments/assets/04d292d6-2e7c-45a4-8385-aa493ec054a1" />
<img width="720" height="1600" alt="WhatsApp Image 2026-12-17 at 00 50 39" src="https://github.com/user-attachments/assets/8a29b1cf-f94d-4b65-a414-3629c4729f91" />
<img width="720" height="1600" alt="WhatsApp Image 2026-12-17 at 00 50 40" src="https://github.com/user-attachments/assets/0eb6b344-4129-458f-af41-7fe4693174b7" />

## 4. Panduan per Fitur

### 4.1 Beranda, Katalog Menu & New Arrivals

- **Tujuan fitur:** Memungkinkan pelanggan melihat sorotan produk unggulan, produk terbaru, melakukan pencarian/filter menu, dan membaca detail roti/kue sebelum membeli.
- **Prasyarat:** Aplikasi terinstal dan terhubung ke jaringan internet untuk memuat data katalog produk dari Supabase.
- **Langkah penggunaan:**
  1. Setelah masuk sebagai pelanggan, buka halaman **Beranda** (`HomeScreen.js`).
  2. Gulir layar untuk melihat bagian produk unggulan, rekomendasi produk, dan sorotan menu.
  3. Ketuk menu **Menu** pada navigasi bawah (`BottomNav.js`) untuk membuka katalog lengkap (`MenuScreen.js`) atau buka bagian **New Arrivals** (`NewArrivalsScreen.js`) untuk melihat produk terbaru.
  4. Gunakan bilah pencarian dan kontrol filter (`SearchMenuControls.js`) untuk menyaring menu berdasarkan kata kunci atau kategori yang diinginkan.
  5. Ketuk salah satu kartu produk untuk membuka halaman **Detail Produk** (`ProductDetailScreen.js`) dan melihat deskripsi serta harga.
  6. Ketuk tombol tambah ke keranjang untuk memasukkan produk ke daftar belanja.
- **Tampilan di layar:** Daftar kartu produk berisi foto, nama roti/kue, harga, kontrol pencarian/filter, serta rincian produk.
- **Bila gagal:** Jika daftar produk tidak muncul, periksa koneksi internet perangkat lalu tarik layar ke bawah (*pull-to-refresh*) atau buka ulang halaman menu.
<img width="720" height="1600" alt="WhatsApp Image 2026-12-17 at 00 50 41" src="https://github.com/user-attachments/assets/8ecebe0a-d0c1-41f8-88cb-a5c281c4e0b0" />
<img width="717" height="1600" alt="WhatsApp Image 2026-12-17 at 08 01 05" src="https://github.com/user-attachments/assets/10ce82c3-d4b1-4260-8aee-0f903b3865f4" />
<img width="717" height="1600" alt="WhatsApp Image 2026-12-17 at 08 03 22" src="https://github.com/user-attachments/assets/6d6c624c-1c07-4d97-bd2f-12d03b9f963d" />

### 4.2 Keranjang Belanja, & Checkout

- **Tujuan fitur:** Mengelola item belanjaan, mengatur alamat pengiriman serta saldo pembayaran, dan menyelesaikan transaksi pemesanan roti/kue.
- **Prasyarat:** Pengguna sudah masuk ke akun pelanggan dan menambahkan minimal satu produk ke keranjang.
- **Langkah penggunaan:**
  1. Ketuk tab **Keranjang** (`CartScreen.js`) pada navigasi bawah.
  2. Periksa daftar item roti/kue yang dipilih; gunakan tombol tambah/kurang jumlah atau hapus item bila ingin mengubah isi keranjang.
  3. Ketuk bagian **Alamat** (`Address.js`) untuk memilih alamat pengiriman yang tersimpan, atau ketuk **Tambah Alamat** (`AddAddress.js`) untuk mengisi alamat baru lalu simpan.
  4. Periksa ringkasan total harga serta kecukupan saldo pembayaran (`saldo.js` & `pembayaran.js`).
  5. Ketuk tombol **Checkout** untuk memproses pesanan.
  6. Tunggu hingga layar konfirmasi **Checkout Berhasil** (`CheckoutSuccessScreen.js`) tampil.
- **Tampilan di layar:** Daftar item keranjang beserta kuantitas, alamat pengiriman terpilih, informasi saldo/total bayar, dan halaman konfirmasi transaksi berhasil.
- **Bila gagal:** Bila muncul peringatan validasi (misalnya alamat belum dipilih, keranjang kosong, atau saldo tidak mencukupi), lengkapi data alamat atau sesuaikan jumlah pesanan sebelum menekan tombol *Checkout* kembali.
<img width="717" height="1600" alt="WhatsApp Image 2026-12-17 at 08 04 31" src="https://github.com/user-attachments/assets/6b087562-7209-4131-ae76-40a6e74cd8d6" />

### 4.3 Pesanan Saya, Riwayat & Bantuan

- **Tujuan fitur:** Memantau daftar transaksi yang sudah dilakukan dan mengakses halaman bantuan pengguna.
- **Prasyarat:** Pengguna sudah masuk ke akun pelanggan.
- **Langkah penggunaan:**
  1. Buka menu **Pesanan Saya** (`MyOrders.js`) dari navigasi aplikasi.
  2. Gulir daftar transaksi untuk melihat rincian pesanan, item yang dibeli, total pembayaran, dan status transaksi.
  3. Untuk bantuan penggunaan aplikasi, buka halaman **Bantuan** (`Support.js`) melalui menu profil/pengaturan.
- **Tampilan di layar:** Kartu riwayat pesanan berdasarkan transaksi yang tersimpan di Supabase serta informasi bantuan pengguna.
- **Bila gagal:** Bila riwayat pesanan belum muncul setelah *checkout*, periksa koneksi internet lalu muat ulang halaman `MyOrders.js`.
<img width="717" height="1600" alt="WhatsApp Image 2026-12-17 at 08 06 42" src="https://github.com/user-attachments/assets/12100812-b7b5-4253-ad92-7dc3913e5860" />

### 4.4 Pengaturan Tema (Dark Mode), Bahasa & Profil Akun

- **Tujuan fitur:** Mengatur data profil akun, mengubah kata sandi, memilih bahasa tampilan, mengganti tema terang/gelap (*Dark Mode*), serta keluar dari akun.
- **Prasyarat:** Pengguna sudah masuk ke dalam aplikasi.
- **Langkah penggunaan:**
  1. Buka halaman **Profil** (`ProfileScreen.js`) atau **Pengaturan** (`Settings.js`).
  2. Ketuk tombol peralihan tema (`AnimatedSwitch.js` / `ThemeContext.js`) untuk mengaktifkan atau menonaktifkan **Dark Mode**.
  3. Ketuk opsi bahasa (`LanguageModal.js`) bila ingin mengganti bahasa antarmuka, atau ketuk opsi ubah kata sandi (`ChangePasswordModal.js`) untuk memperbarui kata sandi akun.
  4. Untuk mengakhiri sesi di perangkat, gulir ke bawah pada halaman profil/pengaturan lalu ketuk tombol **Keluar (Logout)** dan konfirmasi.
- **Tampilan di layar:** Informasi profil pengguna, sakelar *Dark Mode*, modal pengaturan bahasa/sandi, dan tombol keluar akun.
- **Bila gagal:** Jika perubahan kata sandi atau profil gagal tersimpan, pastikan koneksi internet stabil dan kata sandi baru memenuhi ketentuan minimal Supabase Auth.
<img width="717" height="1600" alt="WhatsApp Image 2026-12-17 at 08 08 34" src="https://github.com/user-attachments/assets/67cb84f2-fb49-48e3-a9f6-9f7ed6e6c01d" />

### 4.5 Dashboard & Manajemen Produk (Admin)

- **Tujuan fitur:** Memungkinkan pengelola toko Dapur Chikara memantau operasional dan menambah, menyunting, maupun menghapus katalog produk roti/kue.
- **Prasyarat:** Masuk menggunakan akun dengan peran **Admin**.
- **Langkah penggunaan:**
  1. Setelah masuk sebagai Admin, layar **Dashboard Admin** (`AdminDashboardScreen.js`) tampil.
  2. **Menambah Produk:** Ketuk menu tambah produk untuk membuka `AddProductScreen.js`, isi nama produk, harga, kategori/label, deskripsi, dan gambar pada formulir (`ProductForm.js`), lalu ketuk **Simpan**.
  3. **Mengubah Produk:** Buka `EditProductScreen.js`, pilih produk yang akan diperbarui, ubah data yang diperlukan, lalu ketuk **Simpan Perubahan**.
  4. **Menghapus Produk:** Buka `HapusProductScreen.js`, pilih produk yang sudah tidak tersedia, lalu konfirmasi penghapusan.
- **Tampilan di layar:** Panel dashboard admin, formulir input/edit produk, modal konfirmasi hasil operasi (`ProductResultModal.js`), dan daftar katalog terbaru.
- **Bila gagal:** Jika muncul pesan validasi (`validasiProduk.js`), pastikan seluruh kolom wajib (seperti nama produk dan harga valid) sudah terisi dengan benar sebelum menyimpan.

### 4.6 Rekomendasi Produk (Fitur AI)

- **Tujuan fitur:** Memberikan saran menu roti dan kue yang relevan kepada pelanggan berdasarkan katalog produk serta riwayat transaksi.
- **Prasyarat:** Membuka aplikasi Dapur Chikara pada halaman beranda (`HomeScreen.js`).
- **Langkah penggunaan:**
  1. Masuk ke aplikasi sebagai pelanggan dan buka halaman **Beranda** (`HomeScreen.js`).
  2. Gulir layar menuju bagian **Rekomendasi Produk** (*Recommended for You*).
  3. Amati daftar roti dan kue yang disarankan oleh sistem (dihitung melalui modul rekomendasi `rekomendasi.js`, `modelRekomendasi.js`, *Edge Functions* Supabase, atau inferensi *on-device* `react-native-fast-tflite` pada *development build*).
  4. Ketuk produk rekomendasi untuk membuka detail produk atau langsung memasukkannya ke keranjang belanja.
  5. *(Uji Fallback)* Apabila perangkat berada dalam mode luring (*offline*), pengguna baru belum memiliki riwayat transaksi, atau *native module* TFLite tidak tersedia, sistem tetap menampilkan daftar rekomendasi alternatif secara otomatis melalui mekanisme *fallback* lokal (`susunRekomendasiLokal`).
- **Tampilan di layar:** Deretan kartu produk rekomendasi pada beranda yang dapat diketuk untuk dilihat detailnya atau dipesan.
- **Bila gagal:** Jika rekomendasi gagal dimuat dari server/*Edge Function*, aplikasi secara otomatis beralih ke penyusunan rekomendasi lokal dari katalog tersedia tanpa menyebabkan aplikasi berhenti (*crash*).
<img width="717" height="1600" alt="WhatsApp Image 2026-12-17 at 08 08 35" src="https://github.com/user-attachments/assets/7ba3a6f0-f1da-4263-99f9-ca21ceeff09e" />

## 5. Troubleshooting

1. **Gejala:** Data katalog produk, login, atau transaksi *checkout* gagal dimuat/disimpan.
   - **Penyebab:** Perangkat tidak terhubung ke internet atau variabel konfigurasi Supabase pada `.env` (`EXPO_PUBLIC_SUPABASE_URL` dan `EXPO_PUBLIC_SUPABASE_KEY`) tidak sesuai/terblokir jaringan lokal.
   - **Perbaikan:** Pastikan perangkat terhubung ke jaringan internet yang stabil tanpa pemblokiran domain Supabase, lalu muat ulang layar aplikasi.
2. **Gejala:** Waydroid di Linux menampilkan pesan `ERROR: You must provide 'System OTA' and 'Vendor OTA' URLs.` saat inisialisasi.
   - **Penyebab:** *Service* `waydroid-container` belum aktif atau URL kanal OTA tidak terisi otomatis oleh skrip inisialisasi.
   - **Perbaikan:** Aktifkan layanan dengan `sudo systemctl enable --now waydroid-container` lalu jalankan `sudo waydroid init -s GAPPS -c https://ota.waydro.id/system -v https://ota.waydro.id/vendor`.

## 6. FAQ

- **Apakah aplikasi Dapur Chikara membutuhkan koneksi internet?**
  Ya, untuk proses login/registrasi, memuat katalog produk terbaru, sinkronisasi keranjang/alamat/saldo, transaksi *checkout*, dan pembaruan admin diperlukan koneksi internet ke Supabase. Namun, bila panggilan rekomendasi daring gagal atau luring, mekanisme *fallback* rekomendasi lokal (`susunRekomendasiLokal`) tetap menjaga bagian rekomendasi tampil tanpa *crash*.
- **Bagaimana cara mendapatkan file `.apk` jika *build* dilakukan lewat terminal CLI?**
  Masuk ke dashboard akun Expo di `expo.dev`, pilih proyek aplikasi, buka tab **Builds**, lalu unduh file `.apk` dari *build* Android yang berstatus *Finished*.
- **Apakah *Dark Mode* berlaku di seluruh layar aplikasi?**
  Ya, pengaturan tema dikelola secara global melalui `ThemeContext.js` sehingga perubahan antara mode terang dan *Dark Mode* diterapkan ke layar utama dan komponen antarmuka aplikasi.

## 7. Changelog

| Versi | Tanggal | Perubahan |
| ----- | ------- | --------- |
| 1.0.0 | 15 Desember 2026 | Rilis awal dokumentasi User Guide Dapur Chikara: mencakup alur Splash/Onboarding, Autentikasi & Peran, Katalog & New Arrivals, Pencarian/Filter Menu, Keranjang/Alamat/Saldo/Checkout, Dark Mode, Manajemen Produk Admin, serta Fitur Rekomendasi Produk & Fallback. |

> Aturan: setiap build baru (naik versi) wajib memeriksa ulang panduan ini
> — langkah, screenshot, dan changelog diperbarui bersamaan dengan rilis.
