-- admin_units — desa / dusun / RW / RT / grid (unit analisis prioritas, FR-PRIO-01)

CREATE TABLE admin_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode TEXT NOT NULL UNIQUE,
  nama TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('desa', 'dusun', 'rw', 'rt', 'grid')),
  parent_id UUID REFERENCES admin_units(id) ON DELETE SET NULL,
  jumlah_jiwa INTEGER CHECK (jumlah_jiwa >= 0),
  jumlah_kk INTEGER CHECK (jumlah_kk >= 0),
  kk_miskin INTEGER CHECK (kk_miskin >= 0),
  luas_sawah_ha NUMERIC(10, 2) CHECK (luas_sawah_ha >= 0),
  statistik JSONB NOT NULL DEFAULT '{}'::jsonb,
  geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT admin_units_parent_not_self CHECK (parent_id IS NULL OR parent_id <> id),
  CONSTRAINT admin_units_geom_valid CHECK (ST_IsValid(geom) AND NOT ST_IsEmpty(geom))
);
CREATE INDEX idx_admin_units_geom ON admin_units USING GIST (geom);
CREATE INDEX idx_admin_units_parent ON admin_units (parent_id);
CREATE INDEX idx_admin_units_level ON admin_units (level);
CREATE TRIGGER trg_admin_units_updated_at
  BEFORE UPDATE ON admin_units FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- RLS: semua boleh baca, hanya admin yang mengubah
ALTER TABLE admin_units ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_units_select ON admin_units FOR SELECT USING (true);
CREATE POLICY admin_units_admin ON admin_units FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
