-- drought_reports — laporan kondisi kekeringan dari warga (L-60, FR-REP-01..05)

CREATE TABLE drought_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL UNIQUE,  -- idempoten untuk antrean offline Android
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  jenis_kondisi TEXT NOT NULL CHECK (jenis_kondisi IN (
    'air_sumur_berkurang', 'air_sumur_habis', 'sumber_air_kering',
    'gagal_panen', 'butuh_air_bersih', 'lainnya'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('normal', 'waspada', 'siaga', 'awas')),
  keterangan TEXT NOT NULL DEFAULT '',
  kk_terdampak INTEGER CHECK (kk_terdampak >= 0),
  status TEXT NOT NULL DEFAULT 'terkirim' CHECK (status IN (
    'terkirim', 'diverifikasi', 'ditindaklanjuti', 'selesai', 'ditolak'
  )),
  admin_unit_id UUID REFERENCES admin_units(id) ON DELETE SET NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  geom GEOMETRY(Point, 4326) NOT NULL CHECK (NOT ST_IsEmpty(geom)),  -- lokasi asli (privat)
  geom_public GEOMETRY(Point, 4326) NOT NULL                          -- lokasi dikaburkan (publik)
);
CREATE INDEX idx_drought_reports_geom ON drought_reports USING GIST (geom);
CREATE INDEX idx_drought_reports_geom_public ON drought_reports USING GIST (geom_public);
CREATE INDEX idx_drought_reports_user ON drought_reports (user_id, created_at DESC);
CREATE INDEX idx_drought_reports_status
  ON drought_reports (status, severity) WHERE deleted_at IS NULL;
CREATE INDEX idx_drought_reports_admin_unit ON drought_reports (admin_unit_id);
CREATE INDEX idx_drought_reports_cursor ON drought_reports (observed_at DESC, id DESC);
CREATE TRIGGER trg_drought_reports_updated_at
  BEFORE UPDATE ON drought_reports FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_drought_reports_admin_unit
  BEFORE INSERT OR UPDATE OF geom, admin_unit_id ON drought_reports
  FOR EACH ROW EXECUTE FUNCTION fill_admin_unit_id();
CREATE TRIGGER trg_drought_reports_geom_public
  BEFORE INSERT OR UPDATE OF geom, geom_public ON drought_reports
  FOR EACH ROW EXECUTE FUNCTION set_geom_public();

-- RLS: publik hanya yang sudah diverifikasi; pelapor mengubah selama belum diverifikasi.
-- (Kolom geom asli tetap tidak boleh dikirim ke publik — API wajib memakai geom_public.)
ALTER TABLE drought_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY drought_reports_select ON drought_reports FOR SELECT USING (
  (status IN ('diverifikasi', 'ditindaklanjuti', 'selesai') AND deleted_at IS NULL)
  OR user_id::text = current_setting('app.user_id', true)
  OR current_setting('app.user_role', true) = 'admin'
);
CREATE POLICY drought_reports_insert ON drought_reports FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) IN ('warga', 'admin')
  AND user_id::text = current_setting('app.user_id', true)
  AND status = 'terkirim'
);
CREATE POLICY drought_reports_update_own ON drought_reports FOR UPDATE
  USING (
    user_id::text = current_setting('app.user_id', true)
    AND status = 'terkirim' AND deleted_at IS NULL
  )
  WITH CHECK (user_id::text = current_setting('app.user_id', true) AND status = 'terkirim');
CREATE POLICY drought_reports_admin ON drought_reports FOR UPDATE
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
