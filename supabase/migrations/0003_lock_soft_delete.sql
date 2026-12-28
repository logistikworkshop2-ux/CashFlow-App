-- Kunci transaksi per bulan kalender + hapus lunak.
-- Transaksi bulan sebelumnya tidak bisa diubah/dihapus oleh user.
-- Hapus transaksi mengisi dihapus_pada/dihapus_oleh; baris tetap ada
-- dan bisa dipulihkan oleh admin.

alter table public.transactions
  add column if not exists dihapus_pada timestamptz,
  add column if not exists dihapus_oleh text not null default '';

create index if not exists transactions_user_deleted_idx
  on public.transactions (user_id, dihapus_pada);
