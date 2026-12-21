# ASTRA Astranet Inbox Reader (Chrome Extension)

Ekstensi ini membaca daftar tiket pada halaman Astranet **Check Inbox**, membuka modal detail **Complete Problem Information** untuk satu tiket yang dipilih user, lalu mengirim hasil ekstraksi ke aplikasi lokal ASTRA Asset Delivery.

## Keamanan

- Tidak mengambil cookie/session/token Astranet.
- Tidak bypass MFA/CAPTCHA/login.
- Hanya berjalan saat user menekan tombol di popup.
- Hanya mengklik Action icon pada baris yang Ticket Number-nya dipilih user.
- Tidak menekan Submit, Cancel, Approve, Assign, atau mengubah status tiket.
- Hanya mengirim data ke App URL yang dikonfigurasi + Bridge Key.
- Permission `tabs` hanya dipakai untuk menemukan tab Astranet/NetFlow; URL tab tidak dikirim ke server selain status NetFlow yang berisi URL halaman NetFlow.

## Install

1. Buka `chrome://extensions`.
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked** atau, jika sudah terpasang, klik tombol reload pada kartu extension.
4. Pilih folder `extension/` dari project ini.
5. Reload halaman Astranet agar content script aktif di semua frame.

## Konfigurasi

1. Buka aplikasi lokal → halaman **Astranet Inbox**.
2. Login sebagai admin untuk melihat **Bridge Key**.
3. Di extension popup isi:
   - App URL: `http://localhost:3000` (atau port yang dipakai).
   - Bridge Key: dari halaman Astranet Inbox.
4. Klik **Test Koneksi** pada bagian fallback untuk memastikan bridge valid.

## Pakai

1. Login ke Astranet di Chrome.
2. Buka `https://astranet.astra.co.id/group/guest/check-inbox`.
3. Klik ikon extension, lalu pilih tab **Astranet Inbox**.
4. Klik **Refresh Tickets**; popup menampilkan **Jumlah tiket ditemukan**.
5. Pilih satu Ticket Number.
6. Klik **Buka Detail Tiket** → extension mengklik Action icon pada baris tiket tersebut.
7. Klik **Extract Ticket** → extension menggulir modal hingga bawah, membaca seluruh bagian, lalu mengekstrak Problem Description, Tag ID, Ticket Number, dan Note.
8. Periksa ringkasan. Jika Tag ID tidak ditemukan atau beberapa kandidat ditemukan, lakukan review manual.
9. Klik **Send to Local App**.
10. Di aplikasi lokal → **Astranet Inbox**, pilih tiket, lengkapi User dan FS Update, lalu **Generate Dokumen** untuk DOCX/PDF.

## Status Popup

- `Check Inbox Detected`
- `Ticket Detail Opened`
- `Reading Ticket Detail`
- `Extraction Completed`
- `Extraction Failed`

## Diagnostik

Jika `Refresh Tickets` menghasilkan `0 tiket`:

1. Buka fallback **Fallback: paste manual / koneksi / diagnostik**.
2. Centang **Aktifkan logging diagnostik DevTools**.
3. Klik **Jalankan Diagnostik** lalu **Salin Diagnostik**.
4. Tempel hasil diagnostik ke chat/issue untuk analisis. Diagnostik hanya berisi URL frame, struktur tabel, dan header yang terdeteksi; tidak berisi cookie, token, atau Bridge Key.

## Fallback

Jika struktur DOM Astranet berubah sehingga auto-read gagal, popup menampilkan error spesifik. Bagian **Fallback: paste manual** tetap tersedia untuk memasukkan isi tiket secara manual.

## NetFlow Analyzer Bridge

Extension ini memanggil endpoint JSON yang sama dengan website NetFlow Analyzer dari tab Chrome yang sudah login, lalu mengirim data yang sudah dinormalisasi ke aplikasi lokal melalui endpoint bridge yang sama.

### Cara pakai

1. Install/reload extension sampai versi **0.4.1** terlihat di popup.
2. Pastikan perangkat terhubung ke Wi-Fi intranet Astra dan buka `https://a000s-drnfa01.corp.ai.astra.co.id:8061`.
3. Login melalui website NetFlow Analyzer menggunakan akun Astra.
4. Isi App URL dan Bridge Key di popup extension (Bridge Key tersedia di halaman Astranet Inbox atau NetFlow Analyzer untuk admin).
5. Popup akan membuka tab **NetFlow Analyzer** otomatis jika tab NetFlow ditemukan, dan status dikirim otomatis. Tombol **Kirim Status** bisa dipakai kapan saja.
6. Untuk IP Groups: isi query lalu **Baca IP Groups**, pilih grup dari dropdown, kemudian **Kirim IP Groups**. Status **Cek Halaman** juga menampilkan `groups:<jumlah>` dan `keys:<field response>` untuk diagnostik.
7. Di aplikasi lokal buka **NetFlow Analyzer**, klik **Refresh Koneksi**, lalu **Cari** dan **Pilih** grup.
8. Untuk Resolve IP: pilih atau isi **DeviceID** dari hasil **Baca IP Groups**, klik **Baca Resolve IP** lalu **Kirim Resolve IP**. Tidak perlu membuka tab `Source → Resolve IP` secara manual.
9. Di aplikasi lokal, data Resolve IP akan muncul pada grup yang dipilih setelah **Refresh Data**.

### Keamanan NetFlow

- Tidak mengambil cookie, token, session, atau header request NetFlow Analyzer.
- Tidak menulis response mentah ke file atau log; hanya data yang dinormalisasi yang dikirim ke App URL.
- Tidak meminta password NetFlow Analyzer di aplikasi lokal/extension.
- Tidak mengirim data ke host selain App URL yang dikonfigurasi dan hanya ke host NetFlow Analyzer yang ditentukan untuk pembacaan.
- Jika endpoint tidak tersedia, pembaca DOM lama tetap dipakai sebagai fallback.
