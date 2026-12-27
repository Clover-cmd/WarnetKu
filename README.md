# WarnetKu

**Kelola warnet sejernih kaca.**

WarnetKu adalah aplikasi open source untuk mengelola warnet dan game center kecil:
billing, member, kasir, stok, keuangan, dan operator dalam satu dashboard
ber-UI *Liquid Glass* yang responsif di HP, tablet, dan PC operator.

Dibuat oleh **Fikri** · TikTok [@gtfelaina](https://www.tiktok.com/@gtfelaina) · GitHub [Clover-cmd](https://github.com/Clover-cmd)

## Demo dan unduhan

- **Demo web (GitHub Pages):** https://clover-cmd.github.io/WarnetKu/
- **APK Android:** https://github.com/Clover-cmd/WarnetKu/releases/download/v0.2.0/warnetku-v0.2.0.apk
- **Checksum SHA-256:** https://github.com/Clover-cmd/WarnetKu/releases/download/v0.2.0/warnetku-v0.2.0.apk.sha256
- **Semua rilis:** https://github.com/Clover-cmd/WarnetKu/releases

Demo Pages dan APK akan tersedia setelah repository dipublish, GitHub Pages
aktif, dan tag `v0.2.0` dirilis.

### Memasang APK (sideload)

1. Unduh `warnetku-v0.2.0.apk` dari GitHub Release.
2. Buka file APK di HP Android 8.0 atau lebih baru.
3. Jika Android meminta izin, izinkan pemasangan dari browser/file manager
   yang dipakai (**Install unknown apps**), lalu lanjutkan pemasangan.
4. Untuk memeriksa integritas file, bandingkan SHA-256 APK dengan isi
   `warnetku-v0.2.0.apk.sha256`.

APK v0.2.0 **debug-signed** untuk sideload dan pengujian, bukan build
release-signed untuk Play Store. Jika kunci penandatanganan berubah pada
versi berikutnya, Android mungkin meminta aplikasi lama di-uninstall sebelum
memasang versi baru; backup data JSON terlebih dahulu.

## Fitur

- **Dashboard** — pendapatan hari/minggu/bulan, status PC, pelanggan aktif, antrean,
  sesi hampir habis, stok rendah, grafik pendapatan dan jam ramai.
- **PC & Denah** — CRUD PC (spesifikasi, monitor, keyboard, mouse, headset), status
  kosong/dipakai/booking/maintenance/rusak, catatan kerusakan, riwayat perbaikan,
  dan denah ruangan yang posisinya bisa diatur.
- **Billing & Sesi** — mulai, jeda, lanjut, tambah waktu, pindah PC, akhiri sesi;
  tarif per jam, paket 1/3/5 jam, paket malam, paket member; timer real-time;
  tagihan PC + makanan/minuman/print/layanan; diskon, pajak, biaya layanan;
  pembayaran tunai/QRIS/transfer/saldo member; kembalian; status belum lunas;
  struk digital yang bisa dicetak atau disimpan.
- **Member & Pelanggan** — saldo, poin dan level, top-up, riwayat bermain,
  booking PC, antrean, catatan pelanggan bermasalah.
- **Kasir & Stok** — produk makanan/minuman/voucher/aksesoris, stok masuk/keluar,
  peringatan stok rendah, harga modal/jual/keuntungan, layanan print/fotokopi/scan/top-up game.
- **Keuangan** — pemasukan/pengeluaran (listrik, internet, sewa, gaji, maintenance),
  laporan harian/mingguan/bulanan, grafik pendapatan, PC/paket/produk terlaris, ekspor CSV.
- **Operator & Shift** — peran pemilik/admin/operator, PIN lokal, shift dan serah
  terima kas dengan hitung selisih, riwayat aktivitas.
- **Notifikasi billing selesai** — pengingat opsional 5 menit sebelum selesai dan
  notifikasi saat waktu habis, lengkap dengan PC, pelanggan, paket, dan total sementara.
  Android memakai Capacitor Local Notifications terjadwal; web/PWA memakai Notification API.
- **Pengaturan** — profil warnet, jam operasional, tarif, paket, pajak/biaya layanan,
  notifikasi, tema gelap/terang, backup/restore JSON dengan validasi ketat, data contoh
  atau mulai kosong.
- **Login username/password lokal** — buat akun langsung di perangkat/browser ini,
  masuk tanpa Google, tampil/sembunyi password, recovery code sekali tampil untuk
  reset password lokal, ubah password, dan hapus akun beserta workspace-nya.
- **Login Google opsional** — tombol resmi Google Identity Services tetap tersedia
  sebagai alternatif setelah OAuth Web Client ID dikonfigurasi. Profil akun menentukan
  workspace lokal; logout/ganti akun tersedia di sidebar/HP.
- **Data awal kosong** — akun baru tidak mendapat PC, paket, member, produk, sesi,
  transaksi, antrean, booking, atau pendapatan contoh. Onboarding hanya mengatur
  profil warnet, tarif, dan jumlah PC awal opsional.
- **Prediksi Jam Ramai** — perkiraan okupansi PC per jam hari ini dan 7 hari ke
  depan dari riwayat sesi nyata, jam puncak/sepi, tingkat keyakinan, dasar data,
  dan saran operasional sederhana. Bila riwayat belum cukup, aplikasi menampilkan
  empty state jujur, bukan angka contoh.
- **Sinkronisasi cloud Supabase opsional** — akun email/username/password, reset
  password, Google OAuth melalui Supabase, migrasi workspace lokal ke cloud,
  autosync, antrean offline, Realtime/polling, riwayat sinkronisasi, dan pilihan
  eksplisit saat konflik revision. Lihat [panduan Supabase](docs/SUPABASE_SETUP.md).
- **Local-first & offline** — mode lokal tetap bekerja tanpa cloud; data tersimpan
  di browser perangkat (localStorage), bisa dipasang sebagai PWA dan terpisah per akun.

## Batasan yang jujur

- Versi ini mengelola billing dari **dashboard operator**. Mengunci/mengendalikan
  PC pelanggan secara remote membutuhkan aplikasi client terpisah di setiap PC —
  itu direncanakan sebagai fase berikutnya.
- QRIS/transfer adalah **pencatatan metode pembayaran**, bukan payment gateway.
- Akun username/password **lokal** tetap tersedia dan tidak sinkron antar perangkat.
  Password lokal disimpan sebagai hash PBKDF2-SHA256 dengan salt acak. Simpan
  recovery code yang ditampilkan sekali saat daftar; tanpa kode itu password lokal
  tidak dapat dipulihkan. Untuk sinkronisasi, gunakan akun cloud Supabase opsional.
- PIN operator adalah pengaman lokal di perangkat, bukan autentikasi server.
  Pemilik dari akun lokal/Google tidak wajib memakai PIN.
- Login Google Identity Services lama tetap membaca ID token di browser untuk
  workspace lokal. Sinkronisasi cloud memakai Supabase Auth dan Row Level Security
  setelah pemilik menjalankan `supabase/schema.sql` serta memasang Project URL dan
  anon/publishable key. Cloud tidak aktif otomatis tanpa konfigurasi tersebut.
- Di APK Android, login web Google dapat dibatasi origin WebView. Native Google
  Sign-In belum termasuk; gunakan demo web/PWA bila tombol web tidak menyelesaikan login.
- Notifikasi Android memerlukan izin notifikasi Android 13+ dan perlu diuji di HP
  pengguna. Jadwal dibatalkan/dijadwalkan ulang saat sesi dijeda, ditambah waktu,
  dipindah PC, diakhiri, atau operator logout. Notifikasi web bergantung izin browser
  dan service worker, bukan push server; toast in-app tetap ditampilkan saat aplikasi terbuka.
- Data mode lokal hanya ada di browser/perangkat ini. Data akun cloud tersinkron ke
  project Supabase pemilik setelah dikonfigurasi; backup JSON tetap disarankan.
  Logout tidak menghapus workspace lokal.

## Menjalankan

```bash
npm install
npm run dev      # mode pengembangan
npm test         # unit test
npm run build    # build produksi ke dist/
npx cap sync android  # sinkronkan build web ke proyek Android
```

Saat pertama membuat akun lokal atau masuk dengan akun Google, workspace benar-benar
kosong dan onboarding muncul. Untuk mulai tanpa Google, pilih **Buat Akun**, isi
username dan password minimal 8 karakter, lalu simpan recovery code yang ditampilkan
sekali sebelum melanjutkan. Data contoh Warnet Jemi hanya dimuat bila pengguna memilih **Muat Data
Contoh** di Pengaturan. PIN pada data contoh adalah Pemilik `1234`, Admin `2222`,
dan Operator `0000`; jangan gunakan PIN contoh untuk operasional sungguhan.

## Mengaktifkan login Google (opsional)

Login lokal dapat dipakai tanpa konfigurasi apa pun. Untuk alternatif Google, WarnetKu tidak membawa OAuth Client ID bawaan. Pemilik deployment perlu membuat
**OAuth 2.0 Client ID** tipe **Web application** di Google Cloud Console:

1. Buka Google Cloud Console → **APIs & Services → Credentials**.
2. Pilih **Create Credentials → OAuth client ID → Web application**.
3. Pada **Authorized JavaScript origins**, tambahkan:
   - `https://clover-cmd.github.io`
   - `http://localhost:5173`
   - origin deployment lain yang dipakai, bila ada.
4. Salin Client ID yang berakhiran `.apps.googleusercontent.com`.
5. Untuk demo, buka WarnetKu → **Pengaturan Login Google**, tempel Client ID, lalu simpan.
   Client ID tersimpan lokal di browser tersebut.
6. Untuk deployment sendiri, Client ID juga dapat diberikan saat build:

```bash
VITE_GOOGLE_CLIENT_ID=1234567890-xxxx.apps.googleusercontent.com npm run build
```

Setelah Client ID valid dan origin terdaftar, tombol resmi **Masuk dengan Google**
muncul di layar login. WarnetKu tidak meminta password Google.

## Mengaktifkan sinkronisasi Supabase (opsional)

Mode lokal tidak membutuhkan konfigurasi. Untuk menyinkronkan HP, tablet kasir,
dan PC operator, buat project Supabase, jalankan
[`supabase/schema.sql`](supabase/schema.sql), aktifkan Email/Google, tambahkan
redirect URL `https://clover-cmd.github.io/WarnetKu/` dan
`http://localhost:5173/`, lalu masukkan Project URL + anon/publishable key di
**Pengaturan Cloud Supabase**. Jangan pernah memasukkan service-role key.
Panduan lengkap Bahasa Indonesia: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

## Teknologi

TypeScript, React, Vite, PWA (manifest + service worker), Capacitor Android
(package `io.github.clovercmd.warnetku`, Android 8.0/API 26+), localStorage, dan
Supabase Auth/Postgres/Realtime opsional untuk sinkronisasi cloud. Tidak ada pelacakan.

## Kontribusi

Lihat [CONTRIBUTING.md](CONTRIBUTING.md). Ide fase berikutnya: client pengunci PC,
laporan PDF, dan mode TV untuk menampilkan antrean.

## Lisensi

MIT — lihat [LICENSE](LICENSE).
