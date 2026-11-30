-- Ekstensi PostgreSQL + fungsi trigger bersama yang dipakai banyak tabel.
-- Setiap file migrasi dijalankan SEKALI lalu dicatat di tabel schema_migrations (lihat migrate.ts).

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- pgRouting (opsional) untuk rute & zona jangkauan: dipasang hanya bila tersedia di image database.
-- Image postgis/postgis TIDAK menyertakannya; ganti image db saat fitur rute dikerjakan.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pgrouting') THEN
    CREATE EXTENSION IF NOT EXISTS pgrouting;
  END IF;
END $$;

-- Perbarui kolom updated_at otomatis
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END $$;

-- Mengisi admin_unit_id otomatis dari lokasi (unit terkecil: RT > grid > RW > dusun > desa)
CREATE FUNCTION fill_admin_unit_id() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.geom IS DISTINCT FROM OLD.geom
     AND NEW.admin_unit_id IS NOT DISTINCT FROM OLD.admin_unit_id THEN
    NEW.admin_unit_id := NULL;
  END IF;

  IF NEW.admin_unit_id IS NULL AND NEW.geom IS NOT NULL THEN
    SELECT au.id INTO NEW.admin_unit_id
    FROM admin_units au
    WHERE au.geom && NEW.geom
      AND ST_Intersects(au.geom, ST_PointOnSurface(NEW.geom))
    ORDER BY CASE au.level
               WHEN 'rt' THEN 1
               WHEN 'grid' THEN 2
               WHEN 'rw' THEN 3
               WHEN 'dusun' THEN 4
               ELSE 5
             END
    LIMIT 1;
  END IF;
  RETURN NEW;
END $$;

-- Mengaburkan lokasi laporan untuk tampilan publik (snap ke grid ~±50 m, FR-REP-05).
-- Selalu dihitung server agar klien tidak bisa menentukan lokasi publiknya sendiri.
CREATE FUNCTION set_geom_public() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_grid DOUBLE PRECISION;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.geom IS DISTINCT FROM OLD.geom OR NEW.geom_public IS NULL THEN
    SELECT (value #>> '{}')::double precision INTO v_grid
    FROM app_settings WHERE key = 'generalisasi_lokasi_publik_derajat';
    v_grid := COALESCE(v_grid, 0.0009);
    NEW.geom_public := ST_SetSRID(ST_SnapToGrid(NEW.geom, v_grid), 4326);
  END IF;
  RETURN NEW;
END $$;
