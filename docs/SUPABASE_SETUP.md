# Mengaktifkan Sinkronisasi Cloud Supabase

WarnetKu tetap dapat dipakai sepenuhnya secara lokal/offline. Cloud bersifat
opsional dan dipakai untuk menyinkronkan satu workspace antara HP, tablet kasir,
dan PC operator.

> Jangan pernah memasukkan **service-role key** atau password database ke
> WarnetKu. Aplikasi hanya membutuhkan **Project URL** dan **anon/publishable key**.
> Anon key aman berada di client karena akses data dibatasi Row Level Security
> dan sesi Supabase Auth.

## 1. Buat project Supabase

1. Masuk ke [Supabase Dashboard](https://supabase.com/dashboard).
2. Pilih **New project**.
3. Beri nama, misalnya `warnetku`.
4. Buat password database yang kuat dan simpan di password manager. Password ini
   tidak dimasukkan ke WarnetKu.
5. Pilih region terdekat, lalu tunggu project selesai dibuat.

## 2. Jalankan schema

1. Di project Supabase, buka **SQL Editor**.
2. Pilih **New query**.
3. Buka file [`supabase/schema.sql`](../supabase/schema.sql) dari repository ini.
4. Salin seluruh isi file ke SQL Editor.
5. Pilih **Run**.

Schema membuat tabel `profiles`, `workspaces`, `workspace_members`,
`workspace_state`, dan `sync_events`, mengaktifkan Row Level Security, membuat
policy anggota workspace, trigger `updated_at`, indeks, serta menambahkan
`workspace_state` ke publikasi Realtime. File ini dirancang aman dijalankan ulang.

Anon key tanpa login tidak diberi policy untuk membaca workspace. Pengguna hanya
dapat membaca/mengubah workspace tempat ia menjadi anggota.

## 3. Aktifkan Email

1. Buka **Authentication → Providers → Email**.
2. Aktifkan provider Email.
3. Untuk pemakaian pribadi, konfirmasi email dapat tetap aktif. Pengguna baru
   harus membuka tautan konfirmasi sebelum masuk.
4. Atur panjang password minimal 8 karakter bila tersedia.

WarnetKu mendukung daftar/masuk dengan email dan password, username cloud unik,
serta atur ulang password melalui email.

## 4. Atur redirect URL

Buka **Authentication → URL Configuration**.

- **Site URL:** `https://clover-cmd.github.io/WarnetKu/`
- Tambahkan **Redirect URLs**:
  - `https://clover-cmd.github.io/WarnetKu/`
  - `http://localhost:5173/`

Tambahkan URL deployment lain yang benar-benar dipakai. Jangan memakai wildcard
longgar untuk deployment produksi.

## 5. Aktifkan Google melalui Supabase (opsional)

1. Buat OAuth Client ID tipe Web application di Google Cloud Console.
2. Di Supabase, buka **Authentication → Providers → Google**.
3. Aktifkan provider dan masukkan Client ID serta Client Secret dari Google.
4. Salin callback URL yang ditampilkan Supabase ke **Authorized redirect URIs**
   pada OAuth client Google.
5. Pastikan redirect URL WarnetKu pada langkah 4 sudah ditambahkan.

Client Secret Google hanya dimasukkan ke Supabase Dashboard, bukan ke WarnetKu.

## 6. Ambil Project URL dan anon key

Di Supabase Dashboard:

1. Buka **Project Settings → API** atau tombol **Connect**.
2. Salin **Project URL**, bentuknya `https://xxxx.supabase.co`.
3. Salin **anon key** atau **publishable key**.
4. Jangan menyalin service-role/secret key.

## 7. Pasang di WarnetKu

Cara termudah di setiap perangkat:

1. Buka WarnetKu.
2. Di layar login, pilih **Pengaturan Cloud Supabase**, atau masuk lokal lalu buka
   **Pengaturan → Cloud & Sinkronisasi Supabase**.
3. Tempel Project URL dan anon/publishable key.
4. Pilih **Simpan & Uji Koneksi**.

Untuk deployment sendiri, konfigurasi juga dapat diberikan saat build:

```bash
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_xxxx
npm run build
```

Lihat [`.env.example`](../.env.example). Jangan commit `.env` berisi konfigurasi
pribadi bila repository deployment tidak ingin membagikannya, walaupun anon key
sendiri bukan rahasia server.

## 8. Masuk dan migrasi data

- Akun cloud baru mendapat workspace cloud kosong.
- Bila sudah punya data lokal, masuk lokal terlebih dahulu, buka
  **Pengaturan → Cloud & Sinkronisasi Supabase**, masuk cloud, lalu pilih:
  - **UPLOAD** untuk mengganti workspace cloud dengan workspace lokal aktif.
  - **DOWNLOAD** untuk membuka workspace cloud dan mengganti data lokal aktif.
- WarnetKu mengunduh backup JSON lokal sebelum upload/download yang menimpa.
- Setelah cloud aktif, perubahan disinkronkan otomatis dengan debounce saat online.
- Saat offline, perubahan masuk antrean perangkat dan dikirim ketika online lagi.
- Jika dua perangkat mengubah revision yang sama, WarnetKu menampilkan konflik.
  Pilih versi cloud, versi perangkat ini, atau unduh backup keduanya terlebih dahulu.

## 9. Uji dua perangkat

1. Pasang Project URL dan anon key yang sama di perangkat A dan B.
2. Masuk dengan akun cloud yang sama.
3. Di perangkat A, buat PC uji atau ubah nama warnet.
4. Tunggu status **Tersinkron**.
5. Di perangkat B, tunggu Realtime atau pilih **Sinkronkan Sekarang**.
6. Pastikan perubahan muncul.
7. Putuskan internet perangkat B, buat perubahan, lalu sambungkan lagi dan
   pastikan antrean terkirim.
8. Jangan menguji konflik dengan data operasional penting sebelum backup JSON dibuat.

## Keamanan

- Password cloud ditangani Supabase Auth dan tidak disimpan WarnetKu.
- Service-role key melewati RLS dan tidak pernah boleh berada di browser/APK.
- RLS hanya mengizinkan pemilik/anggota workspace mengakses state dan riwayat sinkronisasi.
- Login username memakai fungsi RPC terbatas yang hanya mengembalikan email untuk
  username tepat. Gunakan password kuat karena username dapat ditebak.
- Backup JSON tetap disarankan sebelum migrasi, ganti perangkat, atau menyelesaikan konflik.

## Batas paket gratis

Batas database, bandwidth, autentikasi, Realtime, dan masa tidak aktif mengikuti
kebijakan Supabase yang berlaku saat project dibuat. Periksa halaman Usage/Billing
project secara berkala. WarnetKu menyimpan state workspace sebagai JSONB; penggunaan
warnet kecil umumnya ringan, tetapi riwayat sesi/transaksi bertahun-tahun tetap
menambah ukuran data. Ekspor dan arsipkan backup JSON secara berkala.
