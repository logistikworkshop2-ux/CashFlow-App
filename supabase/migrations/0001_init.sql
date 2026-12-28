-- =========================================================
-- CashFlow — skema awal Supabase (Postgres)
-- Menggantikan Google Sheets. Bukti transaksi TETAP di Google Drive;
-- tabel di sini hanya menyimpan tautan (bukti_file_id + bukti_url).
--
-- Catatan keamanan: semua akses hanya lewat Edge Function dengan
-- service_role key. RLS diaktifkan tanpa policy agar anon key tidak bisa
-- membaca/menulis apa pun.
-- =========================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------
-- users
-- ---------------------------------------------------------
create table if not exists public.users (
  id                  text primary key,
  nama                text        not null,
  email               text        not null unique,
  password_salt       text        not null,
  password_hash       text        not null,
  role                text        not null default 'user' check (role in ('user', 'admin')),
  saldo_awal          numeric(18,2) not null default 0,
  aktif               boolean     not null default true,
  dibuat_pada         timestamptz not null default now(),
  harus_ganti_password boolean    not null default false,
  sesi_versi          integer     not null default 0,
  lokasi              text        not null default '',
  token               text,
  token_expires_at    timestamptz,
  constraint users_email_lower check (email = lower(email))
);

create unique index if not exists users_token_idx on public.users (token) where token is not null;

-- ---------------------------------------------------------
-- transactions
-- ---------------------------------------------------------
create table if not exists public.transactions (
  id             text primary key,
  user_id        text        not null references public.users (id) on delete cascade,
  tanggal        date        not null,
  uraian         text        not null check (char_length(uraian) between 1 and 200),
  qty            numeric(18,4) not null check (qty > 0),
  satuan         text        not null check (char_length(satuan) between 1 and 40),
  harga          numeric(18,4) not null check (harga >= 0),
  masuk          numeric(18,2) not null default 0 check (masuk >= 0),
  keluar         numeric(18,2) not null default 0 check (keluar >= 0),
  bukti_file_id  text        not null default '',
  bukti_url      text        not null default '',
  bukti_nama     text        not null default '',
  dibuat_pada    timestamptz not null default now(),
  diubah_pada    timestamptz not null default now(),
  constraint transactions_one_direction check (not (masuk > 0 and keluar > 0))
);

create index if not exists transactions_user_idx on public.transactions (user_id, tanggal, dibuat_pada);
create index if not exists transactions_bukti_idx on public.transactions (bukti_file_id);

-- ---------------------------------------------------------
-- uploads — file yang sudah dikirim ke Drive, menunggu dipakai transaksi
-- ---------------------------------------------------------
create table if not exists public.uploads (
  file_id     text primary key,
  user_id     text        not null references public.users (id) on delete cascade,
  nama        text        not null,
  mime        text        not null,
  url         text        not null,
  dibuat_pada timestamptz not null default now()
);

create index if not exists uploads_user_idx on public.uploads (user_id);

-- ---------------------------------------------------------
-- audit_log — dipangkas otomatis ke 1000 baris terakhir
-- ---------------------------------------------------------
create table if not exists public.audit_log (
  id          bigserial primary key,
  waktu       timestamptz not null default now(),
  aktor_id    text        not null default '',
  aktor_email text        not null default '',
  aksi        text        not null default '',
  target      text        not null default '',
  detail      text        not null default ''
);

create index if not exists audit_log_waktu_idx on public.audit_log (waktu desc);

-- ---------------------------------------------------------
-- login_attempts — pengganti CacheService untuk rate limit login
-- ---------------------------------------------------------
create table if not exists public.login_attempts (
  email          text primary key,
  fails          integer     not null default 0,
  locked_until   timestamptz,
  window_started timestamptz not null default now()
);

-- ---------------------------------------------------------
-- rate_limits — pengganti CacheService untuk register & forgot password
-- ---------------------------------------------------------
create table if not exists public.rate_limits (
  key        text primary key,
  hits       integer     not null default 0,
  expires_at timestamptz not null
);

-- ---------------------------------------------------------
-- reset_tokens — token reset kata sandi (berlaku 1 jam)
-- ---------------------------------------------------------
create table if not exists public.reset_tokens (
  token      text primary key,
  email      text        not null,
  expires_at timestamptz not null
);

-- ---------------------------------------------------------
-- RLS aktif tanpa policy: hanya service_role (Edge Function) yang boleh akses
-- ---------------------------------------------------------
alter table public.users          enable row level security;
alter table public.transactions   enable row level security;
alter table public.uploads        enable row level security;
alter table public.audit_log      enable row level security;
alter table public.login_attempts enable row level security;
alter table public.rate_limits    enable row level security;
alter table public.reset_tokens   enable row level security;

revoke all on public.users, public.transactions, public.uploads, public.audit_log,
  public.login_attempts, public.rate_limits, public.reset_tokens from anon, authenticated;

-- ---------------------------------------------------------
-- Admin awal: admin@demo.local / admin123 (wajib ganti saat login pertama)
-- Hash PBKDF2-HMAC-SHA256, 1000 iterasi, salt = dua UUID tanpa strip.
-- ---------------------------------------------------------
insert into public.users (
  id, nama, email, password_salt, password_hash, role, saldo_awal,
  aktif, harus_ganti_password, sesi_versi
) values (
  'u-admin-00000000000000000000000000000001',
  'Administrator',
  'admin@demo.local',
  '9f27f417e2594e2a9a08ad859d69202b6e7c4e654712475099d451d1ec086f94',
  'pbkdf2$sha256$1000$7e99e05fddaa481865a8c7d1674ff5f98d3e2a0650c3053b27774f9ab653d6a7',
  'admin', 0, true, true, 0
) on conflict (email) do nothing;
