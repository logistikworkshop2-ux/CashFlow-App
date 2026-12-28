/**
 * CashFlow — Jembatan Google Drive untuk backend Supabase.
 *
 * File ini BUKAN pengganti backend. Tugasnya hanya dua:
 *   1) drive.upload — simpan file bukti ke folder Laporan-Keuangan/Bukti/<Nama (email)>
 *   2) drive.get    — kirim isi file bukti sebagai data URL
 *
 * Semua aturan bisnis (auth, transaksi, admin) tetap di Edge Function `api`.
 * Proyek lama di root TIDAK diubah; file ini berdiri sendiri.
 *
 * Keamanan (opsi A, tanpa kunci rahasia bersama):
 *   - drive.upload memeriksa `token` dengan memanggil Edge Function (aksi `me`).
 *   - drive.get hanya melayani file_id yang sudah terdaftar di tabel `uploads`
 *     atau dipakai oleh baris `transactions`.
 * Konfigurasi TIDAK disimpan di file ini. Copy file ini ke Apps Script, lalu isi
 * Script Properties (Project Settings > Script Properties) dengan SUPABASE_URL,
 * SUPABASE_SERVICE_KEY, dan API_URL. Alternatif: isi objek KONFIG di bawah lalu
 * jalankan setup() sekali. Setelah itu Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 *
 * CATATAN: SUPABASE_SERVICE_KEY adalah kunci rahasia (service_role). Jangan
 * commit, tempel, atau bagikan nilainya di repo publik.
 */

/* =========================================================
 * 1. Konfigurasi — sudah terisi, siap copy ke Apps Script
 * ========================================================= */
var KONFIG = {
  SUPABASE_URL: '',
  SUPABASE_SERVICE_KEY: '',
  API_URL: ''
};

var PROP_KEYS = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'API_URL'];

var ROOT_FOLDER = 'Laporan-Keuangan';
var BUKTI_SUBFOLDER = 'Bukti';
var MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
var MIME_DIIZINKAN = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'application/pdf': 'pdf' };

/* =========================================================
 * 2. Titik masuk HTTP
 * ========================================================= */
function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return balas_(gagal_('Format permintaan tidak valid.', 'BAD_REQUEST'));
  }

  var action = String(body.action || '');
  try {
    if (action === 'drive.upload') return balas_(driveUpload_(body));
    if (action === 'drive.get') return balas_(driveGet_(body));
    if (action === 'ping') return balas_(sukses_({ ok: true, folder: namaFolderBukti_() }));
    return balas_(gagal_('Aksi tidak dikenal: ' + action, 'BAD_REQUEST'));
  } catch (err) {
    return balas_(gagal_((err && err.message) || String(err), (err && err.kode) || 'ERROR'));
  }
}

function doGet() {
  return ContentService
    .createTextOutput('CashFlow Drive bridge aktif. Gunakan POST.')
    .setMimeType(ContentService.MimeType.TEXT);
}

function balas_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sukses_(data) { return { ok: true, data: data }; }

function gagal_(pesan, kode) {
  return { ok: false, code: kode || 'ERROR', error: pesan };
}

/* =========================================================
 * 3. Setup & pemeriksaan
 * ========================================================= */
/**
 * Simpan konfigurasi dari objek KONFIG ke Script Properties.
 * Jalankan sekali dari editor Apps Script setelah KONFIG diisi.
 */
function setup() {
  var kosong = PROP_KEYS.filter(function (k) {
    return !String(KONFIG[k] || '').trim();
  });
  if (kosong.length) {
    throw new Error('Lengkapi dulu KONFIG: ' + kosong.join(', '));
  }
  var props = {};
  PROP_KEYS.forEach(function (k) { props[k] = String(KONFIG[k]).trim().replace(/\/+$/, ''); });
  PropertiesService.getScriptProperties().setProperties(props, false);

  var folder = folderBukti_();
  var pesan = [
    'Konfigurasi tersimpan.',
    'Folder bukti: ' + folder.getName() + ' (id ' + folder.getId() + ')',
    'Langkah berikut: Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.',
    'Setelah itu tempel URL /exec ke secret DRIVE_APPS_SCRIPT_URL di Supabase.'
  ].join('\n');
  Logger.log(pesan);
  return pesan;
}

/**
 * Uji cepat tanpa unggah file: cek konfigurasi + folder + koneksi Supabase.
 */
function uji() {
  var hasil = [];
  var cfg = ambilKonfigurasi_();
  hasil.push('SUPABASE_URL: ' + cfg.SUPABASE_URL);
  hasil.push('API_URL: ' + cfg.API_URL);
  hasil.push('Kunci Supabase: ' + (cfg.SUPABASE_SERVICE_KEY ? 'terisi' : 'KOSONG'));
  hasil.push('Folder bukti: ' + folderBukti_().getName());

  try {
    var baris = supabaseGet_('/rest/v1/uploads?select=file_id&limit=1');
    hasil.push('Supabase REST: OK (' + baris.length + ' baris contoh)');
  } catch (err) {
    hasil.push('Supabase REST: GAGAL — ' + err.message);
  }

  try {
    var res = UrlFetchApp.fetch(cfg.API_URL, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify({ action: 'me', token: 'uji-token-palsu' }),
      muteHttpExceptions: true
    });
    hasil.push('Edge Function: HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 160));
  } catch (err) {
    hasil.push('Edge Function: GAGAL — ' + err.message);
  }

  var teks = hasil.join('\n');
  Logger.log(teks);
  return teks;
}

/* =========================================================
 * 4. Aksi drive.upload
 * ========================================================= */
function driveUpload_(req) {
  var cfg = ambilKonfigurasi_();
  var user = verifikasiToken_(cfg, String(req.token || '').trim());

  var filename = sanitizeFilename_(req.filename);
  var mime = String(req.mime || '').toLowerCase();
  var kindDiharapkan = MIME_DIIZINKAN[mime];
  if (!kindDiharapkan) throw err_('Tipe file harus JPG, PNG, atau PDF.', 'VALIDATION');

  var b64 = String(req.dataBase64 || '').replace(/^data:[^,]*,/, '');
  if (!b64) throw err_('File kosong.', 'VALIDATION');
  if (b64.length > Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 200) {
    throw err_('Ukuran file maksimal 5 MB.', 'VALIDATION');
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(b64);
  } catch (e) {
    throw err_('File tidak valid.', 'VALIDATION');
  }
  if (!bytes || !bytes.length) throw err_('File kosong.', 'VALIDATION');
  if (bytes.length > MAX_UPLOAD_BYTES) throw err_('Ukuran file maksimal 5 MB.', 'VALIDATION');
  if (detectFileKind_(bytes) !== kindDiharapkan) {
    throw err_('Isi file tidak sesuai dengan tipe JPG/PNG/PDF yang dipilih.', 'VALIDATION');
  }

  var folder = folderPengguna_(user);
  var tanggal = String(req.tanggal || '').trim();
  var namaAkhir = /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal + '_' + filename : filename;
  var namaFile = Utilities.getUuid().replace(/-/g, '').slice(0, 8) + '_' + namaAkhir;
  var file = folder.createFile(Utilities.newBlob(bytes, mime, namaFile));
  // File TIDAK dibagikan publik. Akses hanya lewat drive.get + aksi bukti.get.

  var fid = file.getId();
  try {
    catatUpload_(cfg, {
      file_id: fid,
      user_id: String(user.id || ''),
      nama: namaAkhir,
      mime: mime,
      url: 'drive://' + fid
    });
  } catch (e) {
    // Baris uploads gagal dicatat: hapus file agar tidak jadi yatim di Drive.
    try { file.setTrashed(true); } catch (_) { /* abaikan */ }
    throw err_((e && e.message) || 'Gagal mencatat bukti di database.', (e && e.kode) || 'ERROR');
  }

  return sukses_({
    file_id: fid,
    url: 'drive://' + fid,
    name: namaAkhir,
    private: true
  });
}

/**
 * Catat baris `uploads` supaya Edge Function mengenali file_id saat transaksi disimpan.
 * Kunci service_role dipakai dari Script Properties, bukan dari permintaan browser.
 */
function catatUpload_(cfg, row) {
  var res = UrlFetchApp.fetch(cfg.SUPABASE_URL + '/rest/v1/uploads', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      apikey: cfg.SUPABASE_SERVICE_KEY,
      Authorization: 'Bearer ' + cfg.SUPABASE_SERVICE_KEY,
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    payload: JSON.stringify(row),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw err_('Gagal mencatat bukti di database (' + code + ').', 'ERROR');
  }
}

/* =========================================================
 * 5. Aksi drive.get
 * ========================================================= */
function driveGet_(req) {
  var cfg = ambilKonfigurasi_();
  var fid = String(req.file_id || '').trim();
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fid)) throw err_('Bukti tidak ditemukan.', 'NOT_FOUND');
  if (!fileTerdaftar_(fid)) throw err_('Bukti tidak ditemukan.', 'NOT_FOUND');

  var file;
  try {
    file = DriveApp.getFileById(fid);
  } catch (e) {
    throw err_('File bukti tidak ditemukan di Drive.', 'NOT_FOUND');
  }
  if (file.isTrashed && file.isTrashed()) throw err_('File bukti sudah dihapus.', 'NOT_FOUND');

  var blob = file.getBlob();
  var mime = String(blob.getContentType() || '').toLowerCase();
  if (!MIME_DIIZINKAN[mime]) {
    throw err_('Tipe file bukti tidak didukung.', 'VALIDATION');
  }

  return sukses_({
    file_id: fid,
    name: String(blob.getName() || 'bukti').slice(0, 200),
    mime: mime,
    dataUrl: 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes())
  });
}

/**
 * File boleh dibaca bila tercatat di `uploads` (baru diunggah) atau dipakai transaksi.
 */
function fileTerdaftar_(fid) {
  var q = encodeURIComponent(fid);
  var up = supabaseGet_('/rest/v1/uploads?select=file_id&file_id=eq.' + q + '&limit=1');
  if (up && up.length) return true;
  var trx = supabaseGet_('/rest/v1/transactions?select=id&bukti_file_id=eq.' + q + '&limit=1');
  return !!(trx && trx.length);
}

/* =========================================================
 * 6. Verifikasi token lewat Edge Function (aksi `me`)
 * ========================================================= */
function verifikasiToken_(cfg, token) {
  if (!token) throw err_('Bukti tidak valid: sesi tidak ditemukan.', 'AUTH');

  var res = UrlFetchApp.fetch(cfg.API_URL, {
    method: 'post',
    contentType: 'text/plain;charset=utf-8',
    payload: JSON.stringify({ action: 'me', token: token }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    throw err_('Gagal memeriksa sesi ke server (' + res.getResponseCode() + ').', 'ERROR');
  }

  var out;
  try {
    out = JSON.parse(res.getContentText());
  } catch (e) {
    throw err_('Respons server tidak valid.', 'ERROR');
  }
  if (!out || !out.ok || !out.data || !out.data.user) {
    throw err_((out && out.error) || 'Sesi tidak valid atau sudah berakhir.', (out && out.code) || 'AUTH');
  }
  return out.data.user;
}

/* =========================================================
 * 7. Supabase REST (khusus pemeriksaan kepemilikan file)
 * ========================================================= */
function supabaseGet_(path) {
  var cfg = ambilKonfigurasi_();
  var res = UrlFetchApp.fetch(cfg.SUPABASE_URL + path, {
    method: 'get',
    headers: {
      apikey: cfg.SUPABASE_SERVICE_KEY,
      Authorization: 'Bearer ' + cfg.SUPABASE_SERVICE_KEY,
      Accept: 'application/json'
    },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var teks = res.getContentText();
  if (code < 200 || code >= 300) {
    throw err_('Supabase menolak permintaan (' + code + '). Periksa SUPABASE_URL dan kunci service_role.', 'ERROR');
  }
  try {
    return JSON.parse(teks || '[]');
  } catch (e) {
    return [];
  }
}

function ambilKonfigurasi_() {
  var p = PropertiesService.getScriptProperties().getProperties();
  var out = {};
  PROP_KEYS.forEach(function (k) {
    // Script Properties menang bila diisi; kalau kosong, pakai KONFIG di atas.
    out[k] = String(p[k] || KONFIG[k] || '').trim().replace(/\/+$/, '');
  });
  var kosong = PROP_KEYS.filter(function (k) { return !out[k]; });
  if (kosong.length) {
    throw err_('Konfigurasi belum lengkap: ' + kosong.join(', '), 'SETUP');
  }
  return out;
}

/* =========================================================
 * 8. Folder Drive
 * ========================================================= */
function folderBukti_() {
  var props = PropertiesService.getScriptProperties();
  var cached = props.getProperty('FOLDER_BUKTI_ID');
  if (cached) {
    try { return DriveApp.getFolderById(cached); } catch (e) { /* buat ulang di bawah */ }
  }

  var it = DriveApp.getFoldersByName(ROOT_FOLDER);
  var root = it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER);
  var subs = root.getFoldersByName(BUKTI_SUBFOLDER);
  var bukti = subs.hasNext() ? subs.next() : root.createFolder(BUKTI_SUBFOLDER);
  props.setProperty('FOLDER_BUKTI_ID', bukti.getId());
  return bukti;
}

function folderPengguna_(user) {
  var bukti = folderBukti_();
  var name = namaFolderPengguna_(user);
  var it = bukti.getFoldersByName(name);
  return it.hasNext() ? it.next() : bukti.createFolder(name);
}

function namaFolderPengguna_(user) {
  var nama = String((user && user.nama) || '').trim();
  var email = String((user && user.email) || '').trim();
  var id = String((user && user.id) || '').trim();
  var label = nama && email ? nama + ' (' + email + ')' : (nama || email || id || 'pengguna');
  return (sanitizeFilename_(label) || 'pengguna').slice(0, 100);
}

function namaFolderBukti_() { return ROOT_FOLDER + '/' + BUKTI_SUBFOLDER; }

/* =========================================================
 * 9. Utilitas
 * ========================================================= */
function err_(pesan, kode) {
  var e = new Error(pesan);
  e.kode = kode || 'ERROR';
  return e;
}

function sanitizeFilename_(name) {
  var s = String(name || 'bukti')
    .replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return (s || 'bukti').slice(0, 120);
}

function toU8_(b) { return b < 0 ? b + 256 : b; }

function detectFileKind_(bytes) {
  var b = function (i) { return toU8_(bytes[i]); };
  var n = bytes.length;
  if (n >= 8 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47 &&
      b(4) === 0x0D && b(5) === 0x0A && b(6) === 0x1A && b(7) === 0x0A) return 'png';
  if (n >= 3 && b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF) return 'jpeg';
  if (n >= 5 && b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2D) return 'pdf';
  return '';
}
