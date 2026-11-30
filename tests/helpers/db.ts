// Persiapan & fixture tes memakai akun pemilik (TRUNCATE, data uji yang melewati RLS);
// kode aplikasi yang diuji tetap memakai getOwnerPool() = akun API yang tunduk RLS.
import { getOwnerPool } from '../../src/infrastructure/database/client'

/**
 * Dipanggil sekali oleh tests/setup.ts tepat setelah migrasi pada database tes yang baru dibuat:
 * menyalin data bawaan migrasi (layer_groups, app_settings, map_settings, dll.) ke schema
 * `test_snapshot` agar bisa dipulihkan di setiap tes tanpa menjalankan ulang migrasi.
 */
export async function snapshotMigrationData(): Promise<void> {
  await getOwnerPool().unsafe(`
    DO $$
    DECLARE t TEXT;
    BEGIN
      DROP SCHEMA IF EXISTS test_snapshot CASCADE;
      CREATE SCHEMA test_snapshot;
      FOR t IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT IN ('schema_migrations', 'spatial_ref_sys')
      LOOP
        EXECUTE format('CREATE TABLE test_snapshot.%I AS SELECT * FROM public.%I', t, t);
      END LOOP;
    END $$`)
}

/**
 * Mengosongkan seluruh tabel database tes lalu memulihkan data bawaan migrasi dari `test_snapshot`.
 * Tabel baru otomatis ikut (dibaca dari katalog), tanpa perlu menambah nama di sini.
 */
export async function resetTestDatabase(): Promise<void> {
  const pool = getOwnerPool()
  await pool.unsafe(`
    DO $$
    DECLARE t TEXT;
    BEGIN
      EXECUTE (
        SELECT 'TRUNCATE TABLE ' || string_agg(format('public.%I', tablename), ', ')
               || ' RESTART IDENTITY CASCADE'
        FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT IN ('schema_migrations', 'spatial_ref_sys')
      );
      FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'test_snapshot' LOOP
        EXECUTE format('INSERT INTO public.%I SELECT * FROM test_snapshot.%I', t, t);
      END LOOP;
    END $$`)
  await pool.unsafe(`REFRESH MATERIALIZED VIEW mv_drought_summaries`)
  await pool.unsafe(`REFRESH MATERIALIZED VIEW mv_dashboard`)
  await pool.unsafe(`REFRESH MATERIALIZED VIEW mv_kesesuaian_per_dusun`)
}

/**
 * Menjalankan query parameterized langsung ke database tes dengan akun pemilik
 * (untuk menyiapkan kondisi edge case; melewati RLS).
 */
export async function execTestSql(sqlText: string, params: unknown[] = []): Promise<unknown[]> {
  return getOwnerPool().unsafe(sqlText, params)
}
