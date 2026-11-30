-- participatory_features — fitur partisipatif titik/garis/poligon (L-50, FR-PART-01..09)
-- beserta fungsi analisis kesesuaian partisipatif vs ancaman (SRS 4.9.1).

CREATE TABLE participatory_features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  category_kode TEXT NOT NULL REFERENCES participatory_categories(kode) ON UPDATE CASCADE,
  keterangan TEXT NOT NULL DEFAULT '',
  dampak TEXT CHECK (dampak IN ('rendah', 'sedang', 'tinggi')),
  kk_terdampak INTEGER CHECK (kk_terdampak >= 0),
  status_validasi TEXT NOT NULL DEFAULT 'menunggu_validasi' CHECK (status_validasi IN (
    'draf', 'menunggu_validasi', 'valid', 'perlu_revisi', 'ditolak'
  )),
  catatan_validator TEXT,
  validated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  validated_at TIMESTAMPTZ,
  hazard_layer_id UUID REFERENCES spatial_layers(id) ON DELETE SET NULL,
  hazard_class TEXT CHECK (hazard_class IN ('rendah', 'sedang', 'tinggi')),
  kesesuaian TEXT CHECK (kesesuaian IN (
    'sesuai', 'tidak_sesuai_underestimated', 'tidak_sesuai_perlu_verifikasi'
  )),
  admin_unit_id UUID REFERENCES admin_units(id) ON DELETE SET NULL,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  geom GEOMETRY(Geometry, 4326) NOT NULL,
  -- Geometri: valid, tidak kosong, maks. 5000 vertex (FR-PART-09).
  -- Tipe (hanya Point/LineString/Polygon sesuai kategori) diperiksa oleh trigger
  -- check_participatory_geometry, BUKAN di CHECK ini: view geometry_columns membaca teks
  -- (ST_)GeometryType di CHECK lalu salah melaporkan kolom sebagai POINT ke QGIS/GDAL.
  CONSTRAINT participatory_features_geom_check CHECK (
    NOT ST_IsEmpty(geom)
    AND ST_IsValid(geom)
    AND ST_NPoints(geom) <= 5000
  ),
  -- Wajib ada catatan saat menolak / meminta revisi (FR-PART-04)
  CONSTRAINT participatory_features_catatan_check CHECK (
    status_validasi NOT IN ('ditolak', 'perlu_revisi')
    OR (catatan_validator IS NOT NULL AND length(btrim(catatan_validator)) > 0)
  )
);
CREATE INDEX idx_participatory_geom ON participatory_features USING GIST (geom);
CREATE INDEX idx_participatory_user ON participatory_features (user_id, created_at DESC);
CREATE INDEX idx_participatory_status
  ON participatory_features (status_validasi, category_kode) WHERE deleted_at IS NULL;
CREATE INDEX idx_participatory_admin_unit ON participatory_features (admin_unit_id);
CREATE INDEX idx_participatory_hazard_layer ON participatory_features (hazard_layer_id);

-- Tipe geometri harus sesuai kategori (FR-PART-01)
CREATE FUNCTION check_participatory_geometry() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_allowed TEXT[];
  v_type TEXT;
BEGIN
  SELECT geometri_diizinkan INTO v_allowed
  FROM participatory_categories
  WHERE kode = NEW.category_kode AND is_active;

  IF v_allowed IS NULL THEN
    RAISE EXCEPTION 'Kategori partisipatif "%" tidak ditemukan atau nonaktif.', NEW.category_kode
      USING ERRCODE = 'check_violation';
  END IF;

  v_type := replace(ST_GeometryType(NEW.geom), 'ST_', '');
  IF NOT (v_type = ANY (v_allowed)) THEN
    RAISE EXCEPTION 'Geometri % tidak diizinkan untuk kategori "%" (diizinkan: %).',
      v_type, NEW.category_kode, array_to_string(v_allowed, ', ')
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_participatory_geometry
  BEFORE INSERT OR UPDATE OF category_kode, geom ON participatory_features
  FOR EACH ROW EXECUTE FUNCTION check_participatory_geometry();
CREATE TRIGGER trg_participatory_updated_at
  BEFORE UPDATE ON participatory_features FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_participatory_admin_unit
  BEFORE INSERT OR UPDATE OF geom, admin_unit_id ON participatory_features
  FOR EACH ROW EXECUTE FUNCTION fill_admin_unit_id();

-- Analisis kesesuaian partisipatif vs ancaman (FR-PART-05, SRS 4.9.1) — set-based
--   • Layer ancaman diambil dari app_settings.layer_ancaman_aktif; kelas dari properties->>'kelas'.
--   • Titik: kelas di titik; garis: kelas dengan panjang irisan terbesar; poligon: luas irisan terbesar.
--   • Dihitung untuk semua fitur yang belum dihapus (agar tampil saat admin memvalidasi, UC-02),
--     statistik publik hanya memakai fitur berstatus valid.
--   • p_feature_id NULL = hitung ulang semua (dipanggil saat layer ancaman diganti).
CREATE FUNCTION hitung_kesesuaian_partisipatif(p_feature_id UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  v_layer UUID;
  v_count INTEGER;
BEGIN
  SELECT NULLIF(value #>> '{}', '')::uuid INTO v_layer
  FROM app_settings WHERE key = 'layer_ancaman_aktif';

  WITH target AS (
    SELECT pf.id, pf.geom, pf.dampak, pc.terkait_dampak
    FROM participatory_features pf
    JOIN participatory_categories pc ON pc.kode = pf.category_kode
    WHERE pf.deleted_at IS NULL
      AND (p_feature_id IS NULL OR pf.id = p_feature_id)
  ),
  dinilai AS (
    SELECT t.id, t.dampak, hz.kelas
    FROM target t
    LEFT JOIN LATERAL (
      SELECT lower(vf.properties->>'kelas') AS kelas
      FROM vector_features vf
      WHERE v_layer IS NOT NULL
        AND t.terkait_dampak
        AND vf.layer_id = v_layer
        AND vf.geom && t.geom
        AND ST_Intersects(vf.geom, t.geom)
        AND lower(vf.properties->>'kelas') IN ('rendah', 'sedang', 'tinggi')
      ORDER BY CASE GeometryType(t.geom)
                 WHEN 'POINT' THEN 1::double precision
                 WHEN 'LINESTRING' THEN ST_Length(ST_Intersection(vf.geom, t.geom)::geography)
                 ELSE ST_Area(ST_Intersection(vf.geom, t.geom)::geography)
               END DESC
      LIMIT 1
    ) hz ON true
  ),
  hasil AS (
    SELECT d.id,
      CASE WHEN d.kelas IS NULL THEN NULL ELSE v_layer END AS hazard_layer_id,
      d.kelas AS hazard_class,
      CASE
        WHEN d.kelas IS NULL OR d.dampak IS NULL THEN NULL
        WHEN d.kelas = 'sedang' THEN 'sesuai'
        WHEN d.kelas = 'rendah' AND d.dampak = 'rendah' THEN 'sesuai'
        WHEN d.kelas = 'rendah' THEN 'tidak_sesuai_underestimated'
        WHEN d.kelas = 'tinggi' AND d.dampak = 'rendah' THEN 'tidak_sesuai_perlu_verifikasi'
        ELSE 'sesuai'
      END AS kesesuaian
    FROM dinilai d
  )
  -- Hanya baris yang hasilnya berubah (agar updated_at & delta sync tidak ikut berubah sia-sia)
  UPDATE participatory_features pf
  SET hazard_layer_id = h.hazard_layer_id,
      hazard_class = h.hazard_class,
      kesesuaian = h.kesesuaian
  FROM hasil h
  WHERE pf.id = h.id
    AND (pf.hazard_layer_id IS DISTINCT FROM h.hazard_layer_id
      OR pf.hazard_class IS DISTINCT FROM h.hazard_class
      OR pf.kesesuaian IS DISTINCT FROM h.kesesuaian);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- RLS: publik hanya yang valid; pembuat mengubah saat draf/perlu_revisi; admin memvalidasi
ALTER TABLE participatory_features ENABLE ROW LEVEL SECURITY;
CREATE POLICY participatory_select ON participatory_features FOR SELECT USING (
  (status_validasi = 'valid' AND deleted_at IS NULL)
  OR user_id::text = current_setting('app.user_id', true)
  OR current_setting('app.user_role', true) = 'admin'
);
CREATE POLICY participatory_insert ON participatory_features FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) IN ('warga', 'admin')
  AND user_id::text = current_setting('app.user_id', true)
  AND status_validasi IN ('draf', 'menunggu_validasi')
);
CREATE POLICY participatory_update_own ON participatory_features FOR UPDATE
  USING (
    user_id::text = current_setting('app.user_id', true)
    AND status_validasi IN ('draf', 'perlu_revisi') AND deleted_at IS NULL
  )
  -- pembuat tidak bisa memvalidasi kirimannya sendiri
  WITH CHECK (
    user_id::text = current_setting('app.user_id', true)
    AND status_validasi IN ('draf', 'menunggu_validasi')
  );
CREATE POLICY participatory_admin ON participatory_features FOR UPDATE
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
