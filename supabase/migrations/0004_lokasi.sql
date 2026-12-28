-- Tambah kolom lokasi pada pengguna.
alter table public.users
  add column if not exists lokasi text not null default '';

-- Pastikan nilai null diisi string kosong.
update public.users set lokasi = '' where lokasi is null;