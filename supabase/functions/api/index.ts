// CashFlow — Supabase Edge Function `api`
// Pengganti backend/Code.gs. Bukti tetap di Google Drive; DB hanya simpan tautan.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const SB_URL = Deno.env.get('SUPABASE_URL') || '';
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const db = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });

const TOKEN_TTL_SECONDS = 21600;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MIN_PASSWORD_LENGTH = 8;
const PBKDF2_ITERATIONS = 1000;
const PBKDF2_PREFIX = 'pbkdf2$sha256$';
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_SECONDS = 900;
const LOGIN_LOCK_SECONDS = 900;

function appErr(message, code = 'ERROR') {
  const e = new Error(message);
  e.code = code;
  return e;
}
// Frontend sering dibuka dari file:// (origin "null") saat testing lokal.
// Tanpa header CORS di bawah, browser memblokir semua respons.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
  'Access-Control-Max-Age': '86400'
};

function jsonOut(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
function isTrue(v) { return v === true || String(v).toLowerCase() === 'true'; }
function normalizeEmail(v) { return String(v || '').trim().toLowerCase(); }
function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254; }
function newId() { return crypto.randomUUID().replace(/-/g, ''); }
function newSalt() { return crypto.randomUUID() + crypto.randomUUID(); }
function numField(v) {
  if (v === null || v === undefined) return NaN;
  const s = String(v).trim();
  return s === '' ? NaN : Number(s);
}
function isValidDateStr(s) {
  s = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  if (y < 2000 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
// Tanggal hari ini menurut WIB (UTC+7) agar batas bulan tidak meleset di server UTC.
function wibToday() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
// Transaksi bulan sebelum bulan berjalan (WIB) dianggap terkunci.
function isLockedMonth(tanggal) {
  const m = String(tanggal || '').slice(0, 7);
  return /^\d{4}-\d{2}$/.test(m) && m < wibToday().slice(0, 7);
}
const LOCKED_TRX_MSG = 'Transaksi bulan sebelumnya terkunci. Hanya transaksi bulan berjalan yang dapat ditambah, diubah, atau dihapus.';
function isDeletedTrx(t) { return !!(t && t.dihapus_pada); }
function trxAuditDetail(t) {
  return `id=${String(t.id || '')}; tanggal=${String(t.tanggal || '')}; uraian=${String(t.uraian || '').slice(0, 80)}; qty=${t.qty}; harga=${t.harga}; masuk=${t.masuk}; keluar=${t.keluar}`;
}
function validateNama(v) {
  const nama = String(v || '').trim();
  if (!nama) throw appErr('Nama wajib diisi.', 'VALIDATION');
  if (nama.length > 100) throw appErr('Nama maksimal 100 karakter.', 'VALIDATION');
  return nama;
}
function validatePassword(password, email) {
  const p = String(password == null ? '' : password);
  if (p.length < MIN_PASSWORD_LENGTH) throw appErr(`Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`, 'VALIDATION');
  if (p.length > 200) throw appErr('Kata sandi maksimal 200 karakter.', 'VALIDATION');
  if (!p.trim()) throw appErr('Kata sandi tidak boleh kosong.', 'VALIDATION');
  if (email && p.toLowerCase() === normalizeEmail(email)) throw appErr('Kata sandi tidak boleh sama dengan surel.', 'VALIDATION');
  return p;
}
function hex(bytes) {
  return Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function constantTimeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
async function pbkdf2Sha256Hex(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(String(salt)), iterations },
    key, 256
  );
  return hex(bits);
}
async function hashPassword(password, salt, iterations = PBKDF2_ITERATIONS) {
  return PBKDF2_PREFIX + iterations + '$' + await pbkdf2Sha256Hex(password, salt, iterations);
}
async function legacyHash(password, salt) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(salt) + ':' + String(password))));
}
async function verifyPassword(password, salt, stored) {
  stored = String(stored || '');
  if (!stored) return false;
  if (stored.startsWith(PBKDF2_PREFIX)) {
    const iter = parseInt(stored.split('$')[2], 10);
    if (!isFinite(iter) || iter < 1 || iter > 1000000) return false;
    return constantTimeEqual(await hashPassword(password, salt, iter), stored);
  }
  return constantTimeEqual(await legacyHash(password, salt), stored);
}
function publicUser(u, withMeta = false) {
  const out = {
    id: String(u.id), nama: String(u.nama), email: String(u.email),
    role: String(u.role), harus_ganti_password: isTrue(u.harus_ganti_password),
    lokasi: String(u.lokasi || '')
  };
  if (withMeta) {
    out.aktif = isTrue(u.aktif);
    out.dibuat_pada = String(u.dibuat_pada || '');
  }
  return out;
}
function safeBuktiUrl(url) {
  url = String(url || '').trim();
  if (/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/(view|preview)(\?[^\s"'<>]*)?$/.test(url)) return url;
  if (/^drive:\/\/[A-Za-z0-9_-]+$/.test(url)) return url;
  if (/^data:(image\/(png|jpeg)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(url)) return url;
  return '';
}
function cleanTrx(o) {
  let fid = String(o.bukti_file_id || '');
  if (!/^[A-Za-z0-9_-]+$/.test(fid)) fid = '';
  const url = safeBuktiUrl(o.bukti_url);
  if (url.startsWith('drive://')) fid = url.slice(8);
  return {
    id: String(o.id), tanggal: String(o.tanggal), uraian: String(o.uraian),
    qty: Number(o.qty) || 0, satuan: String(o.satuan), harga: Number(o.harga) || 0,
    masuk: Number(o.masuk) || 0, keluar: Number(o.keluar) || 0,
    bukti_file_id: fid, bukti_url: url,
    bukti_nama: String(o.bukti_nama || '').slice(0, 200),
    dibuat_pada: String(o.dibuat_pada || ''), diubah_pada: String(o.diubah_pada || ''),
    dihapus_pada: String(o.dihapus_pada || ''), dihapus_oleh: String(o.dihapus_oleh || '')
  };
}
/* =========================================================
 * Database helpers
 * ========================================================= */
async function selectAll(table, column, value) {
  let builder = db.from(table).select('*');
  if (column !== undefined) builder = builder.eq(column, value);
  const { data, error } = await builder;
  if (error) throw error;
  return data || [];
}
async function findUserByEmail(email) {
  const e = normalizeEmail(email);
  const { data, error } = await db.from('users').select('*').eq('email', e).maybeSingle();
  if (error) throw error;
  return data;
}
async function findUserById(id) {
  const { data, error } = await db.from('users').select('*').eq('id', String(id)).maybeSingle();
  if (error) throw error;
  return data;
}
async function updateUser(id, patch) {
  const { error } = await db.from('users').update(patch).eq('id', id);
  if (error) throw error;
}
async function insertRow(table, row) {
  const { error } = await db.from(table).insert(row);
  if (error) throw error;
  return row;
}
async function deleteRow(table, col, value) {
  const { error } = await db.from(table).delete().eq(col, value);
  if (error) throw error;
}
async function audit(aksi, actor, target = '', detail = '') {
  try {
    await insertRow('audit_log', {
      aktor_id: actor ? String(actor.id || '') : '',
      aktor_email: actor ? String(actor.email || '') : '',
      aksi: String(aksi || ''),
      target: String(target || '').slice(0, 200),
      detail: String(detail || '').slice(0, 500)
    });
    // Pangkas ke 1000 baris terakhir.
    const { data } = await db.from('audit_log').select('id').order('id', { ascending: false }).offset(1000);
    if (data && data.length) {
      await db.from('audit_log').delete().in('id', data.map(r => r.id));
    }
  } catch (_) { /* audit tidak boleh menggagalkan aksi utama */ }
}
async function makeToken(userId, versi) {
  const token = newId() + newId();
  await updateUser(userId, { token, token_expires_at: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString() });
  return token;
}
async function requireUser(token) {
  if (!token) throw appErr('Sesi tidak valid atau sudah berakhir. Silakan masuk lagi.', 'AUTH');
  const { data: u, error } = await db.from('users').select('*').eq('token', String(token)).maybeSingle();
  if (error) throw error;
  if (!u || !isTrue(u.aktif)) throw appErr('Sesi tidak valid atau sudah berakhir. Silakan masuk lagi.', 'AUTH');
  if (!u.token_expires_at || new Date(u.token_expires_at).getTime() <= Date.now()) {
    throw appErr('Sesi tidak valid atau sudah berakhir. Silakan masuk lagi.', 'AUTH');
  }
  return u;
}
async function requireAdmin(token) {
  const u = await requireUser(token);
  if (String(u.role) !== 'admin') throw appErr('Akses ditolak. Hanya pengelola.', 'FORBIDDEN');
  return u;
}
async function userTrx(userId, includeDeleted = false) {
  const rows = await selectAll('transactions', 'user_id', String(userId));
  return includeDeleted ? rows : rows.filter(t => !isDeletedTrx(t));
}

/* =========================================================
 * Rate limit (DB)
 * ========================================================= */
async function getLoginAttempt(email) {
  const { data, error } = await db.from('login_attempts').select('*').eq('email', email).maybeSingle();
  if (error) throw error;
  return data;
}
async function checkLoginLock(email) {
  const rec = await getLoginAttempt(email);
  if (rec && rec.locked_until && new Date(rec.locked_until).getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((new Date(rec.locked_until).getTime() - Date.now()) / 60000));
    throw appErr(`Terlalu banyak percobaan masuk gagal. Coba lagi dalam ${mins} menit.`, 'RATE_LIMIT');
  }
}
async function recordLoginFail(email) {
  const rec = await getLoginAttempt(email);
  const now = Date.now();
  const windowStart = rec ? new Date(rec.window_started).getTime() : now;
  let fails = (rec && now - windowStart < LOGIN_WINDOW_SECONDS * 1000 ? Number(rec.fails || 0) : 0) + 1;
  const lockedUntil = fails >= LOGIN_MAX_FAILS ? new Date(now + LOGIN_LOCK_SECONDS * 1000).toISOString() : null;
  if (lockedUntil) fails = 0;
  await db.from('login_attempts').upsert({ email, fails, locked_until: lockedUntil, window_started: new Date(now).toISOString() });
  return fails >= LOGIN_MAX_FAILS ? LOGIN_MAX_FAILS : fails;
}
async function clearLoginFail(email) {
  await deleteRow('login_attempts', 'email', email);
}
function tooManyLoginsErr() {
  return appErr(`Terlalu banyak percobaan masuk gagal. Coba lagi dalam ${Math.round(LOGIN_LOCK_SECONDS / 60)} menit.`, 'RATE_LIMIT');
}
async function hitRateLimit(key, max, windowSec) {
  const { data, error } = await db.from('rate_limits').select('*').eq('key', key).maybeSingle();
  if (error) throw error;
  const now = Date.now();
  if (data && new Date(data.expires_at).getTime() > now) {
    if (Number(data.hits || 0) >= max) return false;
    await db.from('rate_limits').upsert({ key, hits: Number(data.hits || 0) + 1, expires_at: data.expires_at });
    return true;
  }
  await db.from('rate_limits').upsert({ key, hits: 1, expires_at: new Date(now + windowSec * 1000).toISOString() });
  return true;
}
/* =========================================================
 * Auth — 8 aksi
 * ========================================================= */
async function actionLogin(req) {
  const email = normalizeEmail(req.email);
  const password = String(req.password || '');
  if (!email || !password) throw appErr('Surel dan kata sandi wajib diisi.', 'VALIDATION');
  await checkLoginLock(email);
  const u = await findUserByEmail(email);
  if (!u) {
    await hashPassword(password, 'dummy-salt-tidak-dipakai', PBKDF2_ITERATIONS);
    const fails = await recordLoginFail(email);
    await audit('login_fail', null, email, `percobaan ke-${fails}`);
    if (fails >= LOGIN_MAX_FAILS) throw tooManyLoginsErr();
    throw appErr('Surel atau kata sandi salah.', 'AUTH');
  }
  if (!await verifyPassword(password, u.password_salt, u.password_hash)) {
    const fails = await recordLoginFail(email);
    await audit('login_fail', u, email, `percobaan ke-${fails}`);
    if (fails >= LOGIN_MAX_FAILS) throw tooManyLoginsErr();
    await new Promise(r => setTimeout(r, Math.min(1000, 200 * fails)));
    throw appErr('Surel atau kata sandi salah.', 'AUTH');
  }
  if (!isTrue(u.aktif)) {
    await audit('login_inactive', u, email, '');
    throw appErr('Akun tidak aktif. Hubungi pengelola.', 'AUTH');
  }
  const patch = {};
  if (!String(u.password_hash || '').startsWith(PBKDF2_PREFIX)) {
    const salt = newSalt();
    patch.password_salt = salt;
    patch.password_hash = await hashPassword(password, salt);
  } else {
    const oldIter = parseInt(String(u.password_hash).split('$')[2], 10);
    if (isFinite(oldIter) && oldIter > PBKDF2_ITERATIONS) {
      const salt = newSalt();
      patch.password_salt = salt;
      patch.password_hash = await hashPassword(password, salt);
    }
  }
  if (password === 'admin123' && !isTrue(u.harus_ganti_password)) patch.harus_ganti_password = true;
  if (Object.keys(patch).length) await updateUser(u.id, patch);

  await clearLoginFail(email);
  const token = await makeToken(u.id, u.sesi_versi);
  await audit('login_ok', u, email, '');
  const result = { token, user: publicUser(u) };
  if (String(u.role) !== 'admin') result.transactions = (await userTrx(u.id)).map(cleanTrx);
  return result;
}

async function actionRegister(req) {
  const nama = validateNama(req.nama);
  const email = normalizeEmail(req.email);
  if (!isValidEmail(email)) throw appErr('Surel tidak valid.', 'VALIDATION');
  const password = validatePassword(req.password, email);
  if (!await hitRateLimit('reg:' + email, 5, 3600)) {
    throw appErr('Terlalu banyak percobaan pendaftaran untuk surel ini. Coba lagi nanti.', 'RATE_LIMIT');
  }
  if (await findUserByEmail(email)) {
    await audit('register_fail', null, email, 'surel sudah terdaftar');
    throw appErr('Surel sudah terdaftar. Silakan masuk atau gunakan surel lain.', 'CONFLICT');
  }
  const salt = newSalt();
  const lokasi = String(req.lokasi || '').trim().slice(0, 100);
  const row = {
    id: 'u-' + newId(), nama, email, password_salt: salt,
    password_hash: await hashPassword(password, salt),
    role: 'user', saldo_awal: 0, aktif: true,
    harus_ganti_password: false, sesi_versi: 0, lokasi
  };
  await insertRow('users', row);
  await clearLoginFail(email);
  const token = await makeToken(row.id, 0);
  await audit('register', row, email, nama);
  return { token, user: publicUser(row), transactions: [] };
}

async function actionMe(req) {
  const u = await requireUser(req.token);
  const out = { user: publicUser(u) };
  if (String(u.role) !== 'admin') out.transactions = (await userTrx(u.id)).map(cleanTrx);
  return out;
}

async function actionLogout(req) {
  if (req && req.token) {
    await db.from('users').update({ token: null, token_expires_at: null }).eq('token', String(req.token));
  }
  return true;
}

async function actionChangePassword(req) {
  const u = await requireUser(req.token);
  const oldP = String(req.old_password || '');
  const newP = String(req.new_password || '');
  if (!oldP || !newP) throw appErr('Kata sandi lama dan baru wajib diisi.', 'VALIDATION');
  if (!await verifyPassword(oldP, u.password_salt, u.password_hash)) throw appErr('Kata sandi lama salah.', 'VALIDATION');
  validatePassword(newP, u.email);
  if (newP === oldP) throw appErr('Kata sandi baru harus berbeda dari kata sandi lama.', 'VALIDATION');
  const salt = newSalt();
  const versi = Number(u.sesi_versi || 0) + 1;
  await updateUser(u.id, {
    password_salt: salt, password_hash: await hashPassword(newP, salt),
    harus_ganti_password: false, sesi_versi: versi
  });
  const token = await makeToken(u.id, versi);
  await audit('password_change', u, u.email, '');
  return { token, user: publicUser({ ...u, harus_ganti_password: false }) };
}

async function actionForgotPassword(req) {
  const email = normalizeEmail(req.email);
  if (!email || !isValidEmail(email)) return true;
  const u = await findUserByEmail(email);
  if (!u || !isTrue(u.aktif)) return true;
  if (!await hitRateLimit('fp:' + email, 3, 900)) return true;
  const token = crypto.randomUUID();
  await insertRow('reset_tokens', {
    token, email, expires_at: new Date(Date.now() + 3600 * 1000).toISOString()
  });
  // Pengiriman email tidak tersedia di Edge Function tanpa integrasi SMTP.
  // Token disimpan di tabel reset_tokens untuk pemakaian admin / tahap berikutnya.
  await audit('forgot_password_request', u, email, '');
  return true;
}

async function actionResetPassword(req) {
  const token = String(req.token || '').trim();
  const newP = String(req.new_password || '');
  if (!token) throw appErr('Tautan pengaturan ulang tidak valid atau kadaluarsa.', 'VALIDATION');
  const { data: rt, error } = await db.from('reset_tokens').select('*').eq('token', token).maybeSingle();
  if (error) throw error;
  if (!rt || new Date(rt.expires_at).getTime() <= Date.now()) {
    throw appErr('Tautan pengaturan ulang tidak valid atau kadaluarsa.', 'VALIDATION');
  }
  const u = await findUserByEmail(rt.email);
  if (!u) throw appErr('Pengguna tidak ditemukan.', 'AUTH');
  if (!isTrue(u.aktif)) throw appErr('Akun tidak aktif. Hubungi pengelola.', 'AUTH');
  validatePassword(newP, u.email);
  const salt = newSalt();
  const versi = Number(u.sesi_versi || 0) + 1;
  await updateUser(u.id, {
    password_salt: salt, password_hash: await hashPassword(newP, salt),
    harus_ganti_password: false, sesi_versi: versi
  });
  await deleteRow('reset_tokens', 'token', token);
  const sessionToken = await makeToken(u.id, versi);
  await audit('password_reset', u, u.email, '');
  return { token: sessionToken, user: publicUser({ ...u, harus_ganti_password: false }) };
}

async function actionResetPasswordDirect(req) {
  const email = normalizeEmail(req.email);
  const newP = String(req.new_password || '');
  if (!email || !isValidEmail(email)) throw appErr('Surel tidak valid.', 'VALIDATION');
  const u = await findUserByEmail(email);
  if (!u) throw appErr('Surel tidak terdaftar.', 'AUTH');
  if (!isTrue(u.aktif)) throw appErr('Akun tidak aktif. Hubungi pengelola.', 'AUTH');
  validatePassword(newP, u.email);
  const salt = newSalt();
  const versi = Number(u.sesi_versi || 0) + 1;
  await updateUser(u.id, {
    password_salt: salt, password_hash: await hashPassword(newP, salt),
    harus_ganti_password: false, sesi_versi: versi
  });
  const sessionToken = await makeToken(u.id, versi);
  await audit('password_reset_direct', u, u.email, '');
  return { token: sessionToken, user: publicUser({ ...u, harus_ganti_password: false }) };
}
/* =========================================================
 * Transaksi & bukti
 * ========================================================= */
function validateTrx(req) {
  const tanggal = String(req.tanggal || '').trim();
  if (!isValidDateStr(tanggal)) throw appErr('Tanggal tidak valid.', 'VALIDATION');
  const uraian = String(req.uraian || '').trim();
  if (!uraian) throw appErr('Uraian wajib diisi.', 'VALIDATION');
  if (uraian.length > 200) throw appErr('Uraian maksimal 200 karakter.', 'VALIDATION');
  const qty = numField(req.qty);
  if (!isFinite(qty) || qty <= 0) throw appErr('Qty harus lebih dari 0.', 'VALIDATION');
  const satuan = String(req.satuan || '').trim();
  if (!satuan) throw appErr('Satuan wajib diisi.', 'VALIDATION');
  if (satuan.length > 40) throw appErr('Satuan maksimal 40 karakter.', 'VALIDATION');
  const harga = numField(req.harga);
  if (!isFinite(harga) || harga < 0) throw appErr('Harga tidak valid.', 'VALIDATION');
  const masuk = (req.masuk === undefined || req.masuk === null || String(req.masuk).trim() === '') ? 0 : numField(req.masuk);
  const keluar = (req.keluar === undefined || req.keluar === null || String(req.keluar).trim() === '') ? 0 : numField(req.keluar);
  if (!isFinite(masuk) || masuk < 0 || !isFinite(keluar) || keluar < 0) throw appErr('Nilai Masuk/Keluar tidak valid.', 'VALIDATION');
  if (masuk > 0 && keluar > 0) throw appErr('Isi hanya salah satu: Masuk atau Keluar.', 'VALIDATION');
  if (masuk === 0 && keluar === 0) throw appErr('Isi Masuk atau Keluar lebih dari 0.', 'VALIDATION');
  const total = Math.round(qty * harga * 100) / 100;
  if (total <= 0) throw appErr('Jumlah harus lebih dari 0.', 'VALIDATION');
  const isMasuk = masuk > 0;
  return { tanggal, uraian, qty, satuan, harga, masuk: isMasuk ? total : 0, keluar: isMasuk ? 0 : total };
}

async function resolveBuktiInput(req, user, existing) {
  if (!Object.prototype.hasOwnProperty.call(req, 'bukti_file_id')) return null;
  const fid = String(req.bukti_file_id || '').trim();
  if (existing && fid && fid === String(existing.bukti_file_id || '')) return null;
  if (!fid) return { file_id: '', url: '', nama: '' };
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fid)) {
    throw appErr('Bukti tidak valid atau bukan milik Anda. Unggah ulang file bukti.', 'VALIDATION');
  }
  const { data: rec, error } = await db.from('uploads').select('*').eq('file_id', fid).eq('user_id', String(user.id)).maybeSingle();
  if (error) throw error;
  if (!rec) throw appErr('Bukti tidak valid atau bukan milik Anda. Unggah ulang file bukti.', 'VALIDATION');
  await deleteRow('uploads', 'file_id', fid);
  return { file_id: fid, url: 'drive://' + fid, nama: String(rec.nama || 'bukti').slice(0, 200) };
}

async function actionList(req) {
  const u = await requireUser(req.token);
  return { user: publicUser(u), transactions: (await userTrx(u.id)).map(cleanTrx) };
}

async function actionCreate(req) {
  const u = await requireUser(req.token);
  const d = validateTrx(req);
  if (String(u.role) !== 'admin' && isLockedMonth(d.tanggal)) {
    throw appErr(LOCKED_TRX_MSG, 'FORBIDDEN');
  }
  const bukti = await resolveBuktiInput(req, u, null);
  const now = new Date().toISOString();
  const row = {
    id: newId(), user_id: String(u.id), ...d,
    bukti_file_id: bukti ? bukti.file_id : '',
    bukti_url: bukti ? bukti.url : '',
    bukti_nama: bukti ? bukti.nama : '',
    dibuat_pada: now, diubah_pada: now
  };
  await insertRow('transactions', row);
  await audit('trx_create', u, row.id, trxAuditDetail(row));
  return cleanTrx(row);
}

async function actionUpdate(req) {
  const u = await requireUser(req.token);
  const list = await userTrx(u.id);
  const found = list.filter(t => String(t.id) === String(req.id))[0];
  if (!found) throw appErr('Data tidak ditemukan.', 'NOT_FOUND');
  const d = validateTrx(req);
  if (String(u.role) !== 'admin' && (isLockedMonth(found.tanggal) || isLockedMonth(d.tanggal))) {
    throw appErr(LOCKED_TRX_MSG, 'FORBIDDEN');
  }
  const bukti = await resolveBuktiInput(req, u, found);
  const patch = { ...d, diubah_pada: new Date().toISOString() };
  if (bukti) {
    patch.bukti_file_id = bukti.file_id;
    patch.bukti_url = bukti.url;
    patch.bukti_nama = bukti.nama;
  }
  const { error } = await db.from('transactions').update(patch).eq('id', found.id).eq('user_id', u.id);
  if (error) throw error;
  await audit('trx_update', u, found.id, 'lama: ' + trxAuditDetail(found) + '; baru: ' + trxAuditDetail({ ...found, ...patch }));
  return cleanTrx({ ...found, ...patch });
}

// Hapus lunak: baris tetap ada dengan penanda dihapus agar bisa dipulihkan admin.
async function actionDelete(req) {
  const u = await requireUser(req.token);
  const list = await userTrx(u.id);
  const found = list.filter(t => String(t.id) === String(req.id))[0];
  if (!found) throw appErr('Data tidak ditemukan.', 'NOT_FOUND');
  if (String(u.role) !== 'admin' && isLockedMonth(found.tanggal)) {
    throw appErr(LOCKED_TRX_MSG, 'FORBIDDEN');
  }
  const patch = { dihapus_pada: new Date().toISOString(), dihapus_oleh: String(u.id) };
  const { error } = await db.from('transactions').update(patch).eq('id', found.id).eq('user_id', u.id);
  if (error) throw error;
  await audit('trx_delete', u, found.id, trxAuditDetail(found));
  return true;
}

function sanitizeFilename(name) {
  const s = String(name || 'bukti').replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
  return (s || 'bukti').slice(0, 120);
}

// Upload atau hapus bukti di Google Drive lewat Apps Script yang sudah ada.
// Opsi A: tanpa kunci rahasia bersama; Apps Script memeriksa token lewat `me`
// dan memeriksa file_id di tabel uploads / transactions.
const DRIVE_URL_ENV = Deno.env.get('DRIVE_APPS_SCRIPT_URL') || '';

async function getDriveUrl() {
  if (DRIVE_URL_ENV) return DRIVE_URL_ENV;
  try {
    const { data, error } = await db.from('app_config')
      .select('value').eq('key', 'drive_apps_script_url').maybeSingle();
    if (!error && data && data.value) return String(data.value).trim();
  } catch (_) { /* tabel belum ada → lanjut error SETUP */ }
  return '';
}

async function driveCall(body) {
  const driveUrl = await getDriveUrl();
  if (!driveUrl) throw appErr('DRIVE_APPS_SCRIPT_URL belum dikonfigurasi.', 'SETUP');
  const res = await fetch(driveUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw appErr('Gagal menghubungi layanan berkas Drive.', 'ERROR');
  const out = await res.json().catch(() => null);
  if (!out || !out.ok) throw appErr((out && out.error) || 'Gagal memproses berkas di Drive.', 'ERROR');
  return out.data;
}

async function actionUpload(req) {
  const u = await requireUser(req.token);
  const filename = sanitizeFilename(req.filename);
  const tanggal = String(req.tanggal || '').trim();
  const nama = isValidDateStr(tanggal) ? tanggal + '_' + filename : filename;
  const mime = String(req.mime || '').toLowerCase();
  const expected = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'application/pdf': 'pdf' };
  if (!expected[mime]) throw appErr('Tipe file harus JPG, PNG, atau PDF.', 'VALIDATION');
  const b64 = String(req.dataBase64 || '').replace(/^data:[^,]*,/, '');
  if (!b64) throw appErr('File kosong.', 'VALIDATION');
  if (b64.length > Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 200) throw appErr('Ukuran file maksimal 5 MB.', 'VALIDATION');
  let bytes;
  try {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch (_) { throw appErr('File tidak valid.', 'VALIDATION'); }
  if (!bytes.length) throw appErr('File kosong.', 'VALIDATION');
  if (bytes.length > MAX_UPLOAD_BYTES) throw appErr('Ukuran file maksimal 5 MB.', 'VALIDATION');
  const b = i => bytes[i];
  const kind =
    bytes.length >= 8 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47 &&
    b(4) === 0x0D && b(5) === 0x0A && b(6) === 0x1A && b(7) === 0x0A ? 'png' :
    bytes.length >= 3 && b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF ? 'jpeg' :
    bytes.length >= 5 && b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2D ? 'pdf' : '';
  if (kind !== expected[mime]) throw appErr('Isi file tidak sesuai dengan tipe JPG/PNG/PDF yang dipilih.', 'VALIDATION');

  const res = await driveCall({
    action: 'drive.upload', filename: nama, mime, dataBase64: b64,
    token: u.token, user_nama: u.nama, user_email: u.email
  });
  const fid = String(res.file_id || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fid)) throw appErr('Hasil unggah Drive tidak valid.', 'ERROR');
  await insertRow('uploads', {
    file_id: fid, user_id: String(u.id), nama, mime, url: 'drive://' + fid
  });
  await audit('upload', u, fid, nama);
  return { file_id: fid, url: 'drive://' + fid, name: nama, private: true };
}

async function actionGetBukti(req) {
  const u = await requireUser(req.token);
  const fid = String(req.file_id || '').trim();
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fid)) throw appErr('Bukti tidak ditemukan.', 'NOT_FOUND');
  const { data: refs, error } = await db.from('transactions').select('*').eq('bukti_file_id', fid);
  if (error) throw error;
  if (!refs.length) throw appErr('Bukti tidak ditemukan.', 'NOT_FOUND');
  const isAdmin = String(u.role) === 'admin';
  if (!isAdmin && !refs.some(t => String(t.user_id) === String(u.id))) throw appErr('Akses ditolak.', 'FORBIDDEN');
  const res = await driveCall({ action: 'drive.get', file_id: fid });
  return {
    file_id: fid,
    name: String((refs[0] && refs[0].bukti_nama) || res.name || 'bukti').slice(0, 200),
    mime: String(res.mime || ''),
    dataUrl: String(res.dataUrl || '')
  };
}
/* =========================================================
 * Panel admin — 6 aksi
 * ========================================================= */
async function createUserAccount(nama, email, password, lokasi) {
  nama = validateNama(nama);
  email = normalizeEmail(email);
  if (!isValidEmail(email)) throw appErr('Surel tidak valid.', 'VALIDATION');
  const pass = validatePassword(password, email);
  if (await findUserByEmail(email)) throw appErr('Surel sudah terdaftar.', 'CONFLICT');
  const salt = newSalt();
  lokasi = String(lokasi == null ? '' : lokasi).trim().slice(0, 100);
  const row = {
    id: 'u-' + newId(), nama, email, password_salt: salt,
    password_hash: await hashPassword(pass, salt),
    role: 'user', saldo_awal: 0, aktif: true,
    harus_ganti_password: true, sesi_versi: 0, lokasi
  };
  await insertRow('users', row);
  return publicUser(row, true);
}

async function actionAdminUsersList(req) {
  await requireAdmin(req.token);
  return (await selectAll('users')).map(u => publicUser(u, true));
}

async function actionAdminUsersCreate(req) {
  const admin = await requireAdmin(req.token);
  const user = await createUserAccount(req.nama, req.email, req.password, req.lokasi);
  await audit('admin_user_create', admin, user.email, user.nama);
  return user;
}

async function actionAdminUsersUpdate(req) {
  const admin = await requireAdmin(req.token);
  const target = await findUserById(req.user_id);
  if (!target) throw appErr('Pengguna tidak ditemukan.', 'NOT_FOUND');
  const aksi = String(req.aksi || '');
  const patch = {};
  let detail = '';
  if (aksi === 'set_role') {
    if (String(admin.id) === String(target.id)) {
      throw appErr('Anda tidak dapat mengubah peran akun sendiri.', 'FORBIDDEN');
    }
    const role = String(req.role || '').trim().toLowerCase();
    if (role !== 'user' && role !== 'admin') {
      throw appErr('Peran tidak valid. Pilih pengguna atau pengelola.', 'VALIDATION');
    }
    if (role === String(target.role)) {
      return publicUser(target, true);
    }
    if (role === 'user' && String(target.role) === 'admin') {
      const admins = await selectAll('users');
      const otherActiveAdmins = admins.filter(u =>
        String(u.id) !== String(target.id) &&
        String(u.role) === 'admin' &&
        isTrue(u.aktif)
      );
      if (!otherActiveAdmins.length) {
        throw appErr('Tidak dapat mengubah peran pengelola terakhir yang aktif.', 'FORBIDDEN');
      }
    }
    patch.role = role;
    detail = role === 'admin' ? 'menjadi pengelola' : 'menjadi pengguna';
  } else if (aksi === 'set_lokasi') {
    if (String(target.role) !== 'user') {
      throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
    }
    const lokasi = String(req.lokasi == null ? '' : req.lokasi).trim().slice(0, 100);
    patch.lokasi = lokasi;
    detail = 'lokasi: ' + (lokasi || '-');
  } else if (aksi === 'update') {
    const isAdminTarget = String(target.role) === 'admin';
    const parts = [];
    // nama
    if (req.nama !== undefined) {
      if (isAdminTarget) throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
      const nama = String(req.nama == null ? '' : req.nama).trim();
      if (!nama) throw appErr('Nama wajib diisi.', 'VALIDATION');
      if (nama.length > 100) throw appErr('Nama maksimal 100 karakter.', 'VALIDATION');
      if (nama !== String(target.nama)) { patch.nama = nama; parts.push('nama: ' + nama); }
    }
    // email
    if (req.email !== undefined) {
      if (isAdminTarget) throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
      const email = normalizeEmail(req.email);
      if (!isValidEmail(email)) throw appErr('Surel tidak valid.', 'VALIDATION');
      if (email !== String(target.email)) {
        const existing = await findUserByEmail(email);
        if (existing && String(existing.id) !== String(target.id)) {
          throw appErr('Surel sudah dipakai pengguna lain.', 'CONFLICT');
        }
        patch.email = email; parts.push('surel: ' + email);
      }
    }
    // lokasi
    if (req.lokasi !== undefined) {
      if (isAdminTarget) throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
      const lokasi = String(req.lokasi == null ? '' : req.lokasi).trim().slice(0, 100);
      if (lokasi !== String(target.lokasi || '')) { patch.lokasi = lokasi; parts.push('lokasi: ' + (lokasi || '-')); }
    }
    // role
    if (req.role !== undefined) {
      const role = String(req.role || '').trim().toLowerCase();
      if (role !== 'user' && role !== 'admin') throw appErr('Peran tidak valid. Pilih pengguna atau pengelola.', 'VALIDATION');
      if (String(admin.id) === String(target.id) && role !== String(target.role)) {
        throw appErr('Anda tidak dapat mengubah peran akun sendiri.', 'FORBIDDEN');
      }
      if (role !== String(target.role)) {
        if (role === 'user' && String(target.role) === 'admin') {
          const admins = await selectAll('users');
          const otherActiveAdmins = admins.filter(u =>
            String(u.id) !== String(target.id) && String(u.role) === 'admin' && isTrue(u.aktif)
          );
          if (!otherActiveAdmins.length) {
            throw appErr('Tidak dapat mengubah peran pengelola terakhir yang aktif.', 'FORBIDDEN');
          }
        }
        patch.role = role; parts.push('peran: ' + (role === 'admin' ? 'pengelola' : 'pengguna'));
      }
    }
    // aktif
    if (req.aktif !== undefined) {
      if (isAdminTarget) throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
      const aktif = req.aktif === true || String(req.aktif).toLowerCase() === 'true';
      if (aktif !== isTrue(target.aktif)) {
        patch.aktif = aktif;
        if (!aktif) patch.sesi_versi = Number(target.sesi_versi || 0) + 1;
        parts.push('status: ' + (aktif ? 'aktif' : 'nonaktif'));
      }
    }
    if (!Object.keys(patch).length) {
      return publicUser(target, true);
    }
    await updateUser(target.id, patch);
    await audit('admin_user_update:update', admin, String(target.email), parts.join('; ') || 'perubahan data pengguna');
    return publicUser({ ...target, ...patch }, true);
  } else if (aksi === 'set_active') {
    if (String(target.role) !== 'user') {
      throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
    }
    const aktif = req.aktif === true || String(req.aktif).toLowerCase() === 'true';
    patch.aktif = aktif;
    if (!aktif) patch.sesi_versi = Number(target.sesi_versi || 0) + 1;
    detail = aktif ? 'aktif' : 'nonaktif';
  } else if (aksi === 'reset_password') {
    if (String(target.role) !== 'user') {
      throw appErr('Akun pengelola tidak dapat diubah dari menu Kelola Pengguna. Gunakan Ganti Kata Sandi.', 'FORBIDDEN');
    }
    const pass = validatePassword(req.password, target.email);
    const salt = newSalt();
    patch.password_salt = salt;
    patch.password_hash = await hashPassword(pass, salt);
    patch.harus_ganti_password = true;
    patch.sesi_versi = Number(target.sesi_versi || 0) + 1;
    detail = 'wajib ganti kata sandi saat masuk';
  } else {
    throw appErr('Aksi pengguna tidak dikenal: ' + aksi, 'BAD_REQUEST');
  }
  await updateUser(target.id, patch);
  await audit('admin_user_update:' + aksi, admin, target.email, detail);
  return publicUser({ ...target, ...patch }, true);
}

async function actionAdminUsersDelete(req) {
  const admin = await requireAdmin(req.token);
  const target = await findUserById(req.user_id);
  if (!target) throw appErr('Pengguna tidak ditemukan.', 'NOT_FOUND');
  if (String(target.role) !== 'user') {
    throw appErr('Akun pengelola tidak dapat dihapus.', 'FORBIDDEN');
  }
  // Transaksi dan baris uploads ikut terhapus lewat ON DELETE CASCADE.
  await deleteRow('users', 'id', target.id);
  await deleteRow('reset_tokens', 'email', String(target.email || '').toLowerCase());
  await deleteRow('login_attempts', 'email', String(target.email || '').toLowerCase());
  await audit('admin_user_delete', admin, target.email, target.nama);
  return { deleted: true, user_id: String(target.id) };
}

function summarizeServer(rows, allRows) {
  const key = t => String(t.tanggal || '') + '|' + String(t.dibuat_pada || '');
  const asc = allRows.slice().sort((a, b) => {
    const ka = key(a), kb = key(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  let bal = 0;
  const balances = {};
  asc.forEach(t => {
    bal += (Number(t.masuk) || 0) - (Number(t.keluar) || 0);
    balances[String(t.id)] = bal;
  });
  let totalMasuk = 0, totalKeluar = 0, last = null, lastUpdate = '';
  rows.forEach(t => {
    totalMasuk += Number(t.masuk) || 0;
    totalKeluar += Number(t.keluar) || 0;
    if (!last || key(t) > key(last)) last = t;
    const d = String(t.diubah_pada || t.dibuat_pada || '');
    if (d > lastUpdate) lastUpdate = d;
  });
  const fdates = rows.map(t => String(t.tanggal)).sort();
  return {
    totalMasuk, totalKeluar,
    saldoAkhir: last ? balances[String(last.id)] : null,
    saldoTerkini: bal, lastUpdate,
    periodeAwal: fdates.length ? fdates[0] : '',
    periodeAkhir: fdates.length ? fdates[fdates.length - 1] : ''
  };
}

async function actionAdminReports(req) {
  await requireAdmin(req.token);
  const users = await selectAll('users');
  const allTrx = (await selectAll('transactions')).filter(t => !isDeletedTrx(t));
  const q = String(req.q || '').trim().toLowerCase();
  const from = String(req.from || '').trim();
  const to = String(req.to || '').trim();
  const jenis = String(req.jenis || 'all');
  const out = [];
  users.forEach(u => {
    if (String(u.role) !== 'user' || !isTrue(u.aktif)) return;
    if (q && !String(u.nama).toLowerCase().includes(q) && !String(u.email).toLowerCase().includes(q)) return;
    const list = allTrx.filter(t => String(t.user_id) === String(u.id));
    const filtered = list.filter(t => {
      const tg = String(t.tanggal || '');
      if (from && tg < from) return false;
      if (to && tg > to) return false;
      if (jenis === 'masuk' && (Number(t.masuk) || 0) <= 0) return false;
      if (jenis === 'keluar' && (Number(t.keluar) || 0) <= 0) return false;
      return true;
    });
    const s = summarizeServer(filtered, list);
    out.push({
      user_id: String(u.id), nama: String(u.nama), email: String(u.email),
      lokasi: String(u.lokasi || ''),
      saldo_terkini: s.saldoTerkini, total_masuk: s.totalMasuk, total_keluar: s.totalKeluar,
      saldo_akhir: s.saldoAkhir, jumlah_transaksi: filtered.length,
      terakhir_diperbarui: s.lastUpdate, periode_awal: s.periodeAwal, periode_akhir: s.periodeAkhir
    });
  });
  return out;
}

async function actionAdminAuditList(req) {
  await requireAdmin(req.token);
  let rows = await selectAll('audit_log');
  rows.sort((a, b) => String(a.waktu || '') < String(b.waktu || '') ? 1 : -1);
  const q = String(req.q || '').trim().toLowerCase();
  if (q) {
    rows = rows.filter(r => [r.aktor_email, r.aksi, r.target, r.detail].some(v => String(v || '').toLowerCase().includes(q)));
  }
  const limit = Math.max(1, Math.min(500, Number(req.limit) || 100));
  return rows.slice(0, limit).map(r => ({
    waktu: String(r.waktu || ''), aktor_email: String(r.aktor_email || ''),
    aksi: String(r.aksi || ''), target: String(r.target || ''), detail: String(r.detail || '')
  }));
}

async function adminTargetUser(req) {
  const uid = String(req.user_id || '');
  const target = await findUserById(uid);
  if (!target) throw appErr('Pengguna tidak ditemukan.', 'NOT_FOUND');
  if (String(target.role) !== 'user') throw appErr('Target tidak valid.', 'FORBIDDEN');
  return target;
}
async function actionAdminTransactions(req) {
  await requireAdmin(req.token);
  const target = await adminTargetUser(req);
  return {
    user: publicUser(target, true),
    transactions: (await userTrx(target.id, true)).map(cleanTrx)
  };
}

async function findAdminTrx(target, id) {
  const list = await userTrx(target.id, true);
  const found = list.filter(t => String(t.id) === String(id))[0];
  if (!found) throw appErr('Data tidak ditemukan.', 'NOT_FOUND');
  return found;
}

// Admin bebas mengubah transaksi user, termasuk bulan terkunci; tetap dicatat di audit log.
async function actionAdminTrxUpdate(req) {
  const admin = await requireAdmin(req.token);
  const target = await adminTargetUser(req);
  const found = await findAdminTrx(target, req.id);
  if (isDeletedTrx(found)) throw appErr('Transaksi sudah dihapus. Pulihkan dulu sebelum mengubah.', 'VALIDATION');
  const d = validateTrx(req);
  const patch = { ...d, diubah_pada: new Date().toISOString() };
  const { error } = await db.from('transactions').update(patch).eq('id', found.id).eq('user_id', target.id);
  if (error) throw error;
  await audit('admin_trx_update', admin, target.email, 'lama: ' + trxAuditDetail(found) + '; baru: ' + trxAuditDetail({ ...found, ...patch }));
  return cleanTrx({ ...found, ...patch });
}

async function actionAdminTrxDelete(req) {
  const admin = await requireAdmin(req.token);
  const target = await adminTargetUser(req);
  const found = await findAdminTrx(target, req.id);
  if (isDeletedTrx(found)) return cleanTrx(found);
  const patch = { dihapus_pada: new Date().toISOString(), dihapus_oleh: String(admin.id) };
  const { error } = await db.from('transactions').update(patch).eq('id', found.id).eq('user_id', target.id);
  if (error) throw error;
  await audit('admin_trx_delete', admin, target.email, trxAuditDetail(found));
  return cleanTrx({ ...found, ...patch });
}

async function actionAdminTrxRestore(req) {
  const admin = await requireAdmin(req.token);
  const target = await adminTargetUser(req);
  const found = await findAdminTrx(target, req.id);
  if (!isDeletedTrx(found)) return cleanTrx(found);
  const patch = { dihapus_pada: null, dihapus_oleh: '', diubah_pada: new Date().toISOString() };
  const { error } = await db.from('transactions').update(patch).eq('id', found.id).eq('user_id', target.id);
  if (error) throw error;
  await audit('admin_trx_restore', admin, target.email, trxAuditDetail(found));
  return cleanTrx({ ...found, ...patch });
}

/* =========================================================
 * Router & entry point
 * ========================================================= */
const ROUTES = {
  'login': actionLogin,
  'register': actionRegister,
  'logout': actionLogout,
  'me': actionMe,
  'auth.changePassword': actionChangePassword,
  'auth.forgotPassword': actionForgotPassword,
  'auth.resetPassword': actionResetPassword,
  'auth.resetPasswordDirect': actionResetPasswordDirect,
  'transactions.list': actionList,
  'transactions.create': actionCreate,
  'transactions.update': actionUpdate,
  'transactions.delete': actionDelete,
  'upload': actionUpload,
  'bukti.get': actionGetBukti,
  'admin.reports': actionAdminReports,
  'admin.transactions': actionAdminTransactions,
  'admin.transactions.update': actionAdminTrxUpdate,
  'admin.transactions.delete': actionAdminTrxDelete,
  'admin.transactions.restore': actionAdminTrxRestore,
  'admin.users.list': actionAdminUsersList,
  'admin.users.create': actionAdminUsersCreate,
  'admin.users.update': actionAdminUsersUpdate,
  'admin.users.delete': actionAdminUsersDelete,
  'admin.audit.list': actionAdminAuditList
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return jsonOut({ ok: false, code: 'BAD_REQUEST', error: 'Gunakan POST.' }, 405);
  let body;
  try { body = await req.json(); } catch (_) {
    return jsonOut({ ok: false, code: 'BAD_REQUEST', error: 'Format permintaan tidak valid.' });
  }
  try {
    const action = String(body.action || '');
    const fn = ROUTES[action];
    if (!fn) throw appErr('Aksi tidak dikenal: ' + action, 'BAD_REQUEST');
    return jsonOut({ ok: true, data: await fn(body) });
  } catch (err) {
    const code = (err && err.code) || 'ERROR';
    if (code === 'ERROR') console.error('CashFlow error:', err);
    return jsonOut({ ok: false, code, error: (err && err.message) || String(err) });
  }
});

