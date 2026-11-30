-- media — foto untuk laporan, partisipatif, sumber air, riwayat survei, dan artikel.
-- Relasi memakai foreign key eksplisit (bukan owner_type/owner_id) agar tidak ada baris yatim
-- dan RLS foto bisa mengikuti hak akses entitas pemiliknya.

CREATE TABLE media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  width INTEGER CHECK (width > 0),
  height INTEGER CHECK (height > 0),
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  report_id UUID REFERENCES drought_reports(id) ON DELETE CASCADE,
  participatory_id UUID REFERENCES participatory_features(id) ON DELETE CASCADE,
  water_source_id UUID REFERENCES water_sources(id) ON DELETE CASCADE,
  water_source_report_id UUID REFERENCES water_source_reports(id) ON DELETE CASCADE,
  article_id UUID REFERENCES articles(id) ON DELETE CASCADE,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  confirmed_at TIMESTAMPTZ,  -- diisi setelah file benar-benar ada di storage & lolos cek magic bytes
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- 0 pemilik diizinkan sementara: foto diunggah dulu saat offline, lalu ditautkan saat sync
  CONSTRAINT media_single_owner_check CHECK (
    num_nonnulls(report_id, participatory_id, water_source_id, water_source_report_id, article_id) <= 1
  )
);
CREATE INDEX idx_media_report ON media (report_id) WHERE report_id IS NOT NULL;
CREATE INDEX idx_media_participatory ON media (participatory_id) WHERE participatory_id IS NOT NULL;
CREATE INDEX idx_media_water_source ON media (water_source_id) WHERE water_source_id IS NOT NULL;
CREATE INDEX idx_media_wsr ON media (water_source_report_id) WHERE water_source_report_id IS NOT NULL;
CREATE INDEX idx_media_article ON media (article_id) WHERE article_id IS NOT NULL;
CREATE INDEX idx_media_uploaded_by ON media (uploaded_by);
-- Foto yatim (belum ditautkan) untuk dibersihkan job terjadwal
CREATE INDEX idx_media_unattached ON media (created_at)
  WHERE report_id IS NULL AND participatory_id IS NULL AND water_source_id IS NULL
    AND water_source_report_id IS NULL AND article_id IS NULL;

-- RLS: terlihat bila entitas pemiliknya terlihat (subquery tunduk pada RLS tabel pemilik)
ALTER TABLE media ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_select ON media FOR SELECT USING (
  uploaded_by::text = current_setting('app.user_id', true)
  OR current_setting('app.user_role', true) = 'admin'
  OR (report_id IS NOT NULL AND EXISTS (SELECT 1 FROM drought_reports r WHERE r.id = media.report_id))
  OR (participatory_id IS NOT NULL AND EXISTS (SELECT 1 FROM participatory_features p WHERE p.id = media.participatory_id))
  OR (water_source_id IS NOT NULL AND EXISTS (SELECT 1 FROM water_sources w WHERE w.id = media.water_source_id))
  OR (water_source_report_id IS NOT NULL AND EXISTS (SELECT 1 FROM water_source_reports u WHERE u.id = media.water_source_report_id))
  OR (article_id IS NOT NULL AND EXISTS (SELECT 1 FROM articles a WHERE a.id = media.article_id))
);
CREATE POLICY media_insert ON media FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) IN ('warga', 'admin')
  AND uploaded_by::text = current_setting('app.user_id', true)
);
CREATE POLICY media_update_own ON media FOR UPDATE
  USING (uploaded_by::text = current_setting('app.user_id', true))
  WITH CHECK (uploaded_by::text = current_setting('app.user_id', true));
CREATE POLICY media_admin ON media FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
