# CashFlow — Migrasi Supabase

Folder ini adalah proyek migrasi mandiri. Proyek lama di root (`backend/`, `src/`, `dist/`, `scripts/`, `vendor/`) **tidak diubah**.

## Arsitektur

- **Database + API**: Supabase Postgres + satu Edge Function `api` (`supabase/functions/api/index.ts`) pengganti `backend/Code.gs`.
- **Auth**: PBKDF2-HMAC-SHA256 lama (`pbkdf2$sha256$<iter>$<salt>$<hash>`), 1000 iterasi, salt = dua UUID tanpa strip. Bukan Supabase Auth.
- **Sesi**: kolom `token` + `token_expires_at` di tabel `users`, TTL 21600 detik, satu sesi aktif per user, `sesi_versi` untuk invalidasi.
- **Bukti transaksi**: file tetap di Google Drive (`Laporan-Keuangan/Bukti/<Nama (email)>`). Supabase hanya simpan `bukti_file_id`, `bukti_url` (`drive://<id>`), `bukti_nama`, dan baris `uploads` untuk verifikasi. Supabase Storage tidak dipakai.
- **Jembatan Drive**: file mandiri `apps-script/Code.gs` di-deploy sebagai Web App. Hanya melayani `drive.upload` dan `drive.get`.
- **RLS**: aktif tanpa policy; akses DB hanya lewat `service_role` di Edge Function dan Apps Script.
- **Header CORS**: Edge Function mengirim `Access-Control-Allow-Origin: *` agar `dist/index.html` bisa diuji langsung dari `file://`.
- **JWT Supabase**: `verify_jwt = false` di `supabase/config.toml`, karena frontend memakai token sesi sendiri.

## Aksi API (24 aksi, sama seperti `Code.gs` + `admin.users.delete` + aksi admin transaksi)

`login`, `register`, `logout`, `me`, `auth.changePassword`, `auth.forgotPassword`, `auth.resetPassword`, `auth.resetPasswordDirect`, `transactions.list/create/update/delete`, `upload`, `bukti.get`, `admin.reports`, `admin.transactions`, `admin.transactions.update/delete/restore`, `admin.users.list/create/update/delete`, `admin.audit.list`. `admin.users.delete` khusus admin dan hanya untuk akun `role = 'user'`.

## Kunci bulan & hapus lunak transaksi

- User hanya dapat menambah, mengubah, dan menghapus transaksi pada bulan kalender berjalan (WIB, UTC+7). Transaksi bulan sebelumnya terkunci (`FORBIDDEN`) di server dan tombolnya diganti label "Terkunci" di UI.
- Admin bebas mengubah/menghapus transaksi user termasuk bulan terkunci lewat `admin.transactions.update/delete/restore` (panel detail admin). Tanpa alasan wajib, tetapi tercatat di `audit_log` (`admin_trx_update/delete/restore`, data lama dan baru).
- Hapus transaksi adalah hapus lunak: kolom `dihapus_pada` dan `dihapus_oleh` diisi. Transaksi terhapus tidak ikut saldo/laporan dan bisa dipulihkan admin. Migrasi: `0003_lock_soft_delete.sql`.
- `admin.transactions` mengembalikan transaksi terhapus juga (dengan penanda); `transactions.list` dan `admin.reports` mengabaikannya.

Bentuk respons: `{ok:true, data}` atau `{ok:false, code, error}`. Kode error: `AUTH`, `FORBIDDEN`, `VALIDATION`, `CONFLICT`, `NOT_FOUND`, `RATE_LIMIT`, `BAD_REQUEST`, `SETUP`, `ERROR`.

## Jembatan Drive (`apps-script/Code.gs`)

Deploy sebagai **Web App**: `Execute as: Me`, `Who has access: Anyone`.

Kontrak (opsi A, tanpa kunci rahasia bersama):
- `drive.upload` terima `{action:'drive.upload', filename, mime, dataBase64, token}`. Token dicek lewat `POST` ke `API_URL` dengan `{action:'me', token}`. Validasi 5 MB, tipe JPG/PNG/PDF, dan magic bytes. Simpan file privat ke `Laporan-Keuangan/Bukti/<Nama (email)>`. Balas `{ok:true, data:{file_id, url:'drive://'+id, name, private:true}}`.
- `drive.get` terima `{action:'drive.get', file_id}`. Hanya melayani `file_id` yang ada di tabel `uploads` atau dipakai `transactions`. Balas `{ok:true, data:{file_id, name, mime, dataUrl}}`.

`apps-script/Code.gs` tidak berisi kunci; salin ke Apps Script lalu isi Script Properties (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `API_URL`) atau isi objek `KONFIG` di file itu lalu jalankan `setup()` sekali. `uji()` memeriksa koneksi.

## Langkah deploy

Lihat `PANDUAN-TESTING.md` untuk urutan lengkap sebelum deploy publik.

1. Jalankan `supabase/migrations/0001_init.sql` di Supabase SQL Editor. Migrasi ini membuat 7 tabel, RLS, dan seed admin `admin@demo.local` / `admin123` (wajib ganti kata sandi saat login pertama).
2. Copy `apps-script/Code.gs` ke Apps Script, isi Script Properties (atau `KONFIG` + `setup()`), jalankan `uji()`. Deploy sebagai Web App dan salin URL `/exec`.
3. Set secret Edge Function: `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` (otomatis di Supabase), plus `DRIVE_APPS_SCRIPT_URL` = URL `/exec` Apps Script.
4. Deploy: `supabase functions deploy api --no-verify-jwt` (atau dengan `supabase/config.toml` yang sudah ada).
5. Build frontend:
   ```bash
   API_URL="https://<project>.supabase.co/functions/v1/api" \
   DRIVE_URL="https://script.google.com/macros/s/<id>/exec" \
   node scripts/build.js
   ```
   Hasil: `dist/index.html` dan `docs/index.html` (1 file HTML, library vendor inline, tanpa kunci rahasia). Untuk GitHub Pages, push repo lalu atur Settings > Pages ke branch `main` folder `/docs`.

## Catatan

- `auth.forgotPassword` menyimpan token di `reset_tokens` (1 jam). Pengiriman email belum dikonfigurasi; butuh integrasi SMTP / Resend bila tautan reset dikirim otomatis.
- `upload` di Edge Function memvalidasi file lalu meneruskannya ke `drive.upload` dan mencatat baris `uploads`. File tidak pernah disimpan di Supabase Storage.
- `bukti.get` memeriksa pemilik transaksi atau admin, lalu mengambil `dataUrl` lewat `drive.get`.
- `admin.audit.list` dipangkas ke 1000 baris terakhir seperti backend lama.
- File `supabasekey.md` berisi **service_role** (bukan anon key). Jangan disalin ke frontend, sudah masuk `.gitignore`, dan rotasi kuncinya setelah testing selesai.
