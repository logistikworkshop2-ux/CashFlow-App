# Panduan Testing Web App Sebelum Deploy Publik

Tujuan: aplikasi `supabase-migrasi/dist/index.html` bisa dipakai untuk testing penuh (login, transaksi, unggah/melihat bukti Drive) sebelum dipublikasikan.

Proyek Supabase: `https://hiljbqeewippxbpuavdh.supabase.co` (dari `supabasekey.md`).
URL Apps Script deploy: `https://script.google.com/macros/s/AKfycbzH_QFxJPXxBxgQSuZK5dSJnw3MelBveb0CSwaT0IUYAAndmGjP6Su4pF4bX8vsXexayQ/exec`.
Folder bukti Google Drive: `https://drive.google.com/drive/folders/1j-sIwowVjdl7wi7-QL2fJZrSRJkew5Iv?usp=sharing` (`Laporan-Keuangan/Bukti`, subfolder per pengguna dibuat otomatis).
Status sekarang: langkah 1-4 selesai. Edge Function `api` terdeploy dengan CORS aktif, Apps Script sudah mencatat baris `uploads`, dan alur API teruji penuh lewat skrip (login → unggah bukti → transaksi + bukti → lihat bukti → hapus). Yang tersisa: uji di browser (langkah 5) dan rotasi kunci service_role.

---

## Langkah 1 — Tabel di Supabase (SUDAH SELESAI)

Tabel `users`, `transactions`, `uploads` sudah ada; akun admin `admin@demo.local` / `admin123` sudah dibuat. Langkah ini tidak perlu diulang kecuali proyek dibuat ulang.

---

## Langkah 2 — Jembatan Drive di Apps Script (SUDAH SELESAI)

Web App sudah di-deploy dan menjawab `ping` dengan `{"ok":true,"data":{"ok":true,"folder":"Laporan-Keuangan/Bukti"}}`. URL `/exec` ada di `supabasekey.md` dan sudah dipakai di `dist/index.html`. Folder tujuan `Laporan-Keuangan/Bukti` juga sudah ada di Drive (link ada di `supabasekey.md`).

> File bukti disimpan di Google Drive akun yang menjalankan Web App, di folder `Laporan-Keuangan/Bukti/<Nama (email)>`. File tidak dibagikan publik.

---

## Langkah 3 — Deploy Edge Function `api` (SUDAH SELESAI)

Cara A — lewat Supabase Dashboard (tanpa install CLI):

1. Buka **Edge Functions > Create a new function** (atau **Functions > Deploy**), nama `api`.
2. Salin isi `supabase-migrasi/supabase/functions/api/index.ts` ke editor.
3. Tambahkan secret di **Edge Functions > Secrets**:
   - `SUPABASE_URL` = `https://hiljbqeewippxbpuavdh.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = kunci dari `supabasekey.md`
   - `DRIVE_APPS_SCRIPT_URL` = URL `/exec` dari langkah 2
4. Pastikan verifikasi JWT **dimatikan** (`verify_jwt = false`; file `supabase/config.toml` sudah berisi ini. Di Dashboard, matikan opsi *Verify JWT* bila ada).
5. Deploy. Cek URL function: `https://hiljbqeewippxbpuavdh.supabase.co/functions/v1/api`.

Cara B — lewat Supabase CLI (bila sudah terpasang):

```bash
cd supabase-migrasi
supabase link --project-ref hiljbqeewippxbpuavdh
supabase secrets set DRIVE_APPS_SCRIPT_URL="https://script.google.com/macros/s/<id>/exec"
supabase functions deploy api --no-verify-jwt
```

Pemeriksaan cepat dari terminal:

```bash
curl -s -X POST https://hiljbqeewippxbpuavdh.supabase.co/functions/v1/api \
  -H "Content-Type: text/plain" \
  -d '{"action":"me","token":"uji-token-palsu"}'
```

Respons yang benar: `{"ok":false,"code":"AUTH","error":"Sesi tidak valid atau sudah berakhir. Silakan masuk lagi."}`. Bila `404`, function belum terdeploy. Bila `401`, verifikasi JWT masih aktif.

Setelah function aktif, jalankan lagi `uji()` di Apps Script — `Edge Function` harus menampilkan `HTTP 200` dengan kode `AUTH`.

---

## Langkah 4 — Build file HTML untuk testing (SUDAH SELESAI)

`dist/index.html` sudah ter-build dengan URL API Supabase dan URL `/exec` Apps Script (library vendor inline). Buka langsung di browser (double-click); tidak perlu server lokal. Header CORS sudah ditambahkan ke Edge Function agar `file://` boleh memanggil API.

Build yang sama juga menulis `docs/index.html` untuk GitHub Pages. Hasil build tidak memuat kunci rahasia apa pun. Langkah hosting di GitHub Pages ada di `README.md`. Jangan pakai menu **Embed code** Google Sites; pakai **Embed by URL** agar sesi tidak hilang saat refresh.

Bila URL Apps Script berubah setelah deploy ulang, build lagi:

```bash
cd supabase-migrasi
API_URL="https://hiljbqeewippxbpuavdh.supabase.co/functions/v1/api" \
DRIVE_URL="<URL /exec baru>" \
node scripts/build.js
```

---

## Langkah 5 — Uji alur utama (SUDAH SELESAI)

Teruji lewat API dan lewat browser (Chromium/Playwright, file `dist/index.html` dibuka langsung): login, ganti kata sandi wajib, tambah transaksi dengan bukti PNG, bukti terunggah ke Apps Script (HTTP 302), baris `uploads` tercatat, saldo berubah, klik **Lihat Bukti** membuka tab baru dengan gambar dari `bukti.get`, hapus transaksi jalan. Tidak ada error console.

Catatan: akun pengelola hanya membuka panel admin (sama seperti proyek lama). Untuk mencatat transaksi, pakai akun biasa.
1. Masuk dengan `admin@demo.local` / `admin123`. Akan diminta mengganti kata sandi; simpan kata sandi baru.
2. Tambah transaksi tanpa bukti: isi tanggal, uraian, qty, satuan, harga, pilih Masuk/Keluar, Simpan. Cek saldo berubah.
3. Ubah dan hapus transaksi. Cek saldo dihitung ulang.
4. Tambah transaksi **dengan bukti** (JPG/PNG/PDF, maks 5 MB). Cek:
   - File muncul di Google Drive > `Laporan-Keuangan/Bukti/<Nama (email)>`.
   - Klik bukti pada tabel → terbuka di tab baru lewat `bukti.get`.
5. Buka panel admin: laporan per pengguna, kelola pengguna, log audit.
6. Keluar lalu masuk lagi dengan kata sandi baru; sesi lama tidak berlaku.

---

## Catatan keamanan

`supabasekey.md` berisi kunci **service_role** (payload JWT `role: service_role`, bukan anon). Kunci itu memberi akses penuh ke database dan **tidak boleh** ditaruh di frontend. Setelah testing selesai, rotasi kunci di **Project Settings > API > Service Role Key > Rotate**, lalu perbarui nilai di Apps Script (`setup()` ulang) dan secret Edge Function.
