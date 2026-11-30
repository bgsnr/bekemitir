-- water_sources — inventaris sumber air (L-30, FR-WATER-01/02)

CREATE TABLE water_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode TEXT NOT NULL UNIQUE CHECK (kode ~ '^[A-Za-z0-9_-]{1,32}$'),
  nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN (
    'sumur_gali', 'sumur_bor', 'mata_air', 'embung', 'sungai', 'tandon_pah', 'pdam_pamsimas'
  )),
  akses TEXT NOT NULL DEFAULT 'umum' CHECK (akses IN ('umum', 'pribadi')),
  pengelola TEXT,
  admin_unit_id UUID REFERENCES admin_units(id) ON DELETE SET NULL,
  kondisi_hujan TEXT CHECK (kondisi_hujan IN ('baik', 'berkurang', 'kering', 'rusak')),
  kondisi_kemarau TEXT CHECK (kondisi_kemarau IN ('baik', 'berkurang', 'kering', 'rusak')),
  kondisi_terkini TEXT CHECK (kondisi_terkini IN ('baik', 'berkurang', 'kering', 'rusak')),
  debit NUMERIC CHECK (debit >= 0),          -- liter/detik
  kapasitas NUMERIC CHECK (kapasitas >= 0),  -- meter kubik
  kualitas TEXT CHECK (kualitas IN ('jernih', 'keruh', 'berbau', 'berasa')),
  kk_pengguna INTEGER CHECK (kk_pengguna >= 0),
  jam_akses TEXT,
  catatan TEXT NOT NULL DEFAULT '',
  survei_terakhir DATE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  geom GEOMETRY(Point, 4326) NOT NULL CHECK (NOT ST_IsEmpty(geom))
);
CREATE INDEX idx_water_sources_geom ON water_sources USING GIST (geom);
CREATE INDEX idx_water_sources_admin_unit ON water_sources (admin_unit_id);
CREATE INDEX idx_water_sources_jenis_kondisi
  ON water_sources (jenis, kondisi_terkini) WHERE deleted_at IS NULL;
CREATE TRIGGER trg_water_sources_updated_at
  BEFORE UPDATE ON water_sources FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_water_sources_admin_unit
  BEFORE INSERT OR UPDATE OF geom, admin_unit_id ON water_sources
  FOR EACH ROW EXECUTE FUNCTION fill_admin_unit_id();

-- RLS: publik baca yang belum dihapus; hanya admin yang mengelola
ALTER TABLE water_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY water_sources_select ON water_sources FOR SELECT
  USING (deleted_at IS NULL OR current_setting('app.user_role', true) = 'admin');
CREATE POLICY water_sources_insert ON water_sources FOR INSERT
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
CREATE POLICY water_sources_update ON water_sources FOR UPDATE
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
CREATE POLICY water_sources_delete ON water_sources FOR DELETE
  USING (current_setting('app.user_role', true) = 'admin');
