-- Dummy data untuk uji aplikasi CashFlow
-- Jalankan di Supabase SQL Editor.
-- User login: iwan@admin.ws / test123
-- 22 transaksi tanpa bukti, tersebar di 2 bulan terakhir (Nov-Des 2026).

-- 1) Pengguna uji (dibuat jika belum ada)
insert into public.users (
  id, nama, email, password_salt, password_hash, role, saldo_awal,
  aktif, harus_ganti_password, sesi_versi
) values (
  'u-d06766e908a94050a076dbf80545479a',
  'Iwan',
  'iwan@admin.ws',
  'ef390c89-6963-4843-ad10-c0ba7aeef81a13b268f4-8b9e-4002-9753-ec57aa8d8785',
  'pbkdf2$sha256$1000$2ccc9637bc8866753ac859df3ffae7fc00368c8e0b7f8aeb2cc55eb7a49924dd',
  'user', 0, true, false, 0
) on conflict (email) do nothing;

-- 2) Bersihkan dummy lama agar bisa dijalankan ulang
delete from public.transactions
where id like 'd-iwan-%';

-- 3) 22 transaksi dummy (tanpa bukti)
insert into public.transactions (
  id, user_id, tanggal, uraian, qty, satuan, harga, masuk, keluar,
  bukti_file_id, bukti_url, bukti_nama
)
select v.id, u.id, v.tanggal::date, v.uraian, v.qty, v.satuan, v.harga, v.masuk, v.keluar,
       '', '', ''
from (values
  ('d-iwan-001', '2026-11-02', 'Gaji November', 1, 'bulan', 0, 5000000, 0),
  ('d-iwan-002', '2026-11-04', 'Belanja groceries', 3, 'kg', 25000, 0, 75000),
  ('d-iwan-003', '2026-11-06', 'Transportasi harian', 10, 'trip', 15000, 0, 150000),
  ('d-iwan-004', '2026-11-09', 'Freelance desain', 1, 'proyek', 0, 1200000, 0),
  ('d-iwan-005', '2026-11-11', 'Tagihan listrik', 1, 'bulan', 0, 0, 350000),
  ('d-iwan-006', '2026-11-14', 'Makan siang', 5, 'porsi', 30000, 0, 150000),
  ('d-iwan-007', '2026-11-17', 'Bonus kinerja', 1, 'kali', 0, 750000, 0),
  ('d-iwan-008', '2026-11-21', 'Beli pulsa', 2, 'pcs', 50000, 0, 100000),
  ('d-iwan-009', '2026-11-25', 'Hasil jual barang', 4, 'pcs', 200000, 800000, 0),
  ('d-iwan-010', '2026-11-29', 'Sewa kos', 1, 'bulan', 0, 0, 1000000),
  ('d-iwan-011', '2026-12-01', 'Gaji Desember', 1, 'bulan', 0, 5000000, 0),
  ('d-iwan-012', '2026-12-03', 'Belanja bulanan', 1, 'kali', 0, 0, 900000),
  ('d-iwan-013', '2026-12-05', 'Transportasi', 8, 'trip', 12000, 0, 96000),
  ('d-iwan-014', '2026-12-08', 'Proyek sampingan', 1, 'proyek', 0, 2000000, 0),
  ('d-iwan-015', '2026-12-10', 'Tagihan internet', 1, 'bulan', 0, 0, 300000),
  ('d-iwan-016', '2026-12-12', 'Makan keluarga', 6, 'porsi', 45000, 0, 270000),
  ('d-iwan-017', '2026-12-15', 'Dividen saham', 1, 'kali', 0, 500000, 0),
  ('d-iwan-018', '2026-12-18', 'Beli alat tulis', 5, 'pcs', 10000, 0, 50000),
  ('d-iwan-019', '2026-12-20', 'Hadiah akhir tahun', 1, 'kali', 0, 1000000, 0),
  ('d-iwan-020', '2026-12-22', 'Perawatan kendaraan', 1, 'kali', 0, 0, 450000),
  ('d-iwan-021', '2026-12-24', 'Belanja hari raya', 1, 'kali', 0, 0, 1200000),
  ('d-iwan-022', '2026-12-26', 'Bonus Natal', 1, 'kali', 0, 1500000, 0)
) as v(id, tanggal, uraian, qty, satuan, harga, masuk, keluar)
cross join (select id from public.users where email = 'iwan@admin.ws') as u;
