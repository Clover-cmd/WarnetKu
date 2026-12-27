# Berkontribusi ke WarnetKu

Terima kasih sudah mau membantu WarnetKu, aplikasi open source manajemen warnet
buatan Fikri (GitHub Clover-cmd, TikTok @gtfelaina).

## Cara mulai

```bash
npm install
npm run dev
npm test
npm run build
```

## Pedoman

- Bahasa antarmuka dan dokumentasi: Bahasa Indonesia.
- UI mengikuti gaya Liquid Glass yang sudah ada; hindari emoji dekorasi.
- Fitur baru yang menyentuh uang/stok/saldo wajib disertai unit test di
  `src/logic.test.ts` atau file test baru.
- Perubahan format data harus menaikkan `version` state dan memperbarui
  validasi di `src/validate.ts` agar backup lama tetap aman ditolak/dimigrasi.
- Jangan menambahkan pelacakan, iklan, atau panggilan jaringan tanpa diskusi;
  WarnetKu adalah aplikasi local-first.
- Jelaskan batasan fitur secara jujur di README bila ada.

## Melaporkan bug

Sertakan langkah reproduksi, tangkapan layar, dan bila perlu file backup JSON
(hapus data pribadi dulu) agar mudah ditelusuri.
