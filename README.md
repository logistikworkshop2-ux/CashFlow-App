# CashFlow

Aplikasi pencatatan pemasukan dan pengeluaran (satu file HTML statis) dengan backend Supabase (Postgres + satu Edge Function `api`) dan bukti transaksi di Google Drive lewat Apps Script.

- Database + API: Supabase Postgres + Edge Function `supabase/functions/api/index.ts`.
- Auth: token sesi sendiri di tabel `users` (bukan Supabase Auth).
- Bukti transaksi: Google Drive lewat jembatan `apps-script/Code.gs`.
- Frontend: `src/` (sumber) → `dist/index.html` dan `docs/index.html` (hasil build, siap dipakai).

## Struktur

| Path | Isi |
| --- | --- |
| `src/` | Sumber frontend (`index.html`, `styles.css`, `app.js`) |
| `scripts/build.js` | Build 1 file HTML (CSS, JS, library vendor, worker PDF ikut inline) |
| `dist/index.html` | Hasil build (untuk dipakai langsung / file lokal) |
| `docs/` | Salinan hasil build untuk GitHub Pages |
| `vendor/` | Library pihak ketiga yang di-inline saat build |
| `supabase/` | Migrasi SQL + Edge Function `api` |
| `apps-script/Code.gs` | Jembatan Google Drive (Web App) |
| `PANDUAN-TESTING.md` | Langkah uji dan deploy |

## Build

Butuh Node.js. Tidak perlu kunci rahasia apa pun.

```bash
API_URL="https://<project>.supabase.co/functions/v1/api" \
DRIVE_URL="https://script.google.com/macros/s/<id>/exec" \
node scripts/build.js
```

Hasil: `dist/index.html` dan `docs/index.html` (isinya sama). Jangan pernah menaruh `service_role` key di frontend. Kunci anon juga tidak ditanam ke hasil build; Edge Function `api` memakai `verify_jwt = false`.

## Deploy ke GitHub Pages

1. Buat repo **public** di GitHub, lalu push isi folder ini. File `supabasekey.md` sudah masuk `.gitignore` sehingga tidak ikut ter-push.
2. Buka repo → **Settings → Pages**.
3. Source: **Deploy from a branch**. Branch: **main**, folder: **/docs**. Simpan.
4. Tunggu 1–2 menit. Alamat aplikasi: `https://<username>.github.io/<repo>/`.
5. Di Google Sites, pasang lewat **Insert → Embed → By URL** ke alamat itu. Jangan pakai **Embed code** (alamat iframe-nya acak tiap muat sehingga token login hilang saat refresh).
6. Untuk tablet, sebaiknya buka alamat GitHub Pages langsung di browser (bisa ditambahkan ke Home Screen), bukan lewat iframe.

Setiap kali `src/` diubah: build ulang, lalu commit dan push `dist/index.html` dan `docs/index.html`.

## Apps Script (jembatan Drive)

File `apps-script/Code.gs` tidak berisi kunci. Isi konfigurasi di Apps Script:

- **Project Settings → Script Properties**: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `API_URL`, atau
- isi objek `KONFIG` di `Code.gs` lalu jalankan `setup()` sekali.

Lalu Deploy sebagai Web App (`Execute as: Me`, `Who has access: Anyone`).

## Keamanan

- `supabasekey.md` berisi kunci rahasia dan hanya ada di komputer Anda (tidak di repo).
- Kunci `service_role` hanya boleh ada di secret Edge Function dan Script Properties Apps Script.
- Akun admin bawaan di migrasi (`admin@demo.local` / `admin123`) wajib diganti kata sandinya saat login pertama.
