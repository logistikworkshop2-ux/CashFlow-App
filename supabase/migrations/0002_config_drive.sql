-- Konfigurasi aplikasi yang bisa diisi lewat Supabase SQL Editor.
-- Dipakai Edge Function sebagai cadangan bila secret DRIVE_APPS_SCRIPT_URL belum diset
-- (misalnya saat akun tidak punya akses Edge Functions Secrets di Dashboard).

create table if not exists public.app_config (
  key text primary key,
  value text not null
);

alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;

insert into public.app_config (key, value) values
  ('drive_apps_script_url', 'https://script.google.com/macros/s/AKfycbzH_QFxJPXxBxgQSuZK5dSJnw3MelBveb0CSwaT0IUYAAndmGjP6Su4pF4bX8vsXexayQ/exec')
on conflict (key) do update set value = excluded.value;
