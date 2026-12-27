# WarnetKu

**Kelola warnet sejernih kaca.**

WarnetKu adalah aplikasi open source untuk mengelola warnet dan game center kecil:
billing, member, kasir, stok, keuangan, dan operator dalam satu dashboard
ber-UI *Liquid Glass* yang responsif di HP, tablet, dan PC operator.

Dibuat oleh **Fikri** · TikTok [@gtfelaina](https://www.tiktok.com/@gtfelaina) · GitHub [Clover-cmd](https://github.com/Clover-cmd)

## Demo dan unduhan

- **Demo web (GitHub Pages):** https://clover-cmd.github.io/WarnetKu/
- **APK Android:** https://github.com/Clover-cmd/WarnetKu/releases/download/v0.1.0/warnetku-v0.1.0.apk
- **Checksum SHA-256:** https://github.com/Clover-cmd/WarnetKu/releases/download/v0.1.0/warnetku-v0.1.0.apk.sha256
- **Semua rilis:** https://github.com/Clover-cmd/WarnetKu/releases

Demo Pages dan APK akan tersedia setelah repository dipublish, GitHub Pages
aktif, dan tag `v0.1.0` dirilis.

### Memasang APK (sideload)

1. Unduh `warnetku-v0.1.0.apk` dari GitHub Release.
2. Buka file APK di HP Android 8.0 atau lebih baru.
3. Jika Android meminta izin, izinkan pemasangan dari browser/file manager
   yang dipakai (**Install unknown apps**), lalu lanjutkan pemasangan.
4. Untuk memeriksa integritas file, bandingkan SHA-256 APK dengan isi
   `warnetku-v0.1.0.apk.sha256`.

APK v0.1.0 **debug-signed** untuk sideload dan pengujian, bukan build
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
- **Pengaturan** — profil warnet, jam operasional, tarif, paket, pajak/biaya layanan,
  tema gelap/terang, backup/restore JSON dengan validasi ketat, data contoh atau mulai kosong.
- **Local-first & offline** — data tersimpan di browser perangkat (localStorage),
  bisa dipasang sebagai PWA. Tidak butuh akun atau server.

## Batasan yang jujur

- Versi ini mengelola billing dari **dashboard operator**. Mengunci/mengendalikan
  PC pelanggan secara remote membutuhkan aplikasi client terpisah di setiap PC —
  itu direncanakan sebagai fase berikutnya.
- QRIS/transfer adalah **pencatatan metode pembayaran**, bukan payment gateway.
- PIN operator adalah pengaman lokal di perangkat, bukan autentikasi server.
- Data hanya ada di browser perangkat ini; lakukan backup JSON secara berkala.

## Menjalankan

```bash
npm install
npm run dev      # mode pengembangan
npm test         # unit test
npm run build    # build produksi ke dist/
npx cap sync android  # sinkronkan build web ke proyek Android
```

Data contoh terisi otomatis saat pertama dibuka (12 PC, member, produk, transaksi),
sehingga semua fitur bisa langsung dicoba. PIN demo: Pemilik `1234`, Admin `2222`,
Operator `0000`. Ganti PIN lewat menu Operator & Shift sebelum dipakai sungguhan,
atau reset ke data kosong di Pengaturan.

## Teknologi

TypeScript, React, Vite, PWA (manifest + service worker), Capacitor Android
(package `io.github.clovercmd.warnetku`, Android 8.0/API 26+), localStorage.
Tidak ada backend dan tidak ada pelacakan.

## Kontribusi

Lihat [CONTRIBUTING.md](CONTRIBUTING.md). Ide fase berikutnya: client pengunci PC,
sinkronisasi multi-perangkat, laporan PDF, dan mode TV untuk menampilkan antrean.

## Lisensi

MIT — lihat [LICENSE](LICENSE).
