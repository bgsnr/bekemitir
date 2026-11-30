-- Hak akses database untuk akun API. Dijalankan `bun run migrate` (akun pemilik) SETIAP kali,
-- sesudah semua file migrations/ — jadi aman diulang dan tabel baru otomatis ikut diberi izin.
-- Grup kemitir_rw tidak bisa login; akun login API (DATABASE_URL, mis. kemitir_app) dibuat migrate.ts
-- lalu dimasukkan ke grup ini. Anggota grup: baca/tulis data (tunduk RLS), tidak bisa DROP/ALTER/TRUNCATE.

-- Role berlaku untuk seluruh server PostgreSQL (dipakai bersama database dev & _test)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kemitir_rw') THEN
    CREATE ROLE kemitir_rw NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO kemitir_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO kemitir_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO kemitir_rw;

-- Catatan migrasi & data referensi PostGIS tidak boleh diubah API
REVOKE ALL ON schema_migrations FROM kemitir_rw;
REVOKE INSERT, UPDATE, DELETE ON spatial_ref_sys FROM kemitir_rw;

-- Fungsi SECURITY DEFINER yang boleh dipanggil API (refresh materialized view)
GRANT EXECUTE ON FUNCTION refresh_ringkasan_laporan() TO kemitir_rw;
