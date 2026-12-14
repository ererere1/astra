# ASTRA Astranet Inbox Bridge (Chrome Extension)

Ekstensi ini membaca konten pesan Astranet yang sedang dibuka di Chrome (setelah user login) lalu mengirimnya ke aplikasi lokal ASTRA Asset Delivery.

## Keamanan
- Tidak mengambil cookie/session/token Astranet.
- Tidak bypass MFA/CAPTCHA/login.
- Hanya berjalan saat user klik extension (user-initiated).
- Mengirim data hanya ke URL aplikasi lokal yang dikonfigurasi + bridge key.

## Install (Chrome)
1. Buka `chrome://extensions`
2. Aktifkan **Developer mode**
3. Klik **Load unpacked**
4. Pilih folder `extension/` dari project ini

## Konfigurasi
1. Buka aplikasi lokal: halaman **Astranet Inbox**
2. Login sebagai admin untuk melihat **Bridge Key**
3. Di extension popup isi:
   - App URL: `http://localhost:3000` (atau port Anda)
   - Bridge Key: nilai dari halaman Astranet Inbox
4. Klik **Test Koneksi**

## Pakai
1. Login ke `https://astranet.astra.co.id/` di Chrome
2. Buka inbox/pesan tiket
3. Klik extension -> **Baca Halaman** (opsional) -> **Kirim ke App**
4. Buka aplikasi lokal -> **Astranet Inbox** -> Extract/Review/Generate

## Fallback
Jika auto-read tidak akurat (DOM Astranet berubah), copy isi pesan lalu paste di popup/app lalu kirim manual.
