-- water_source_reports — laporan kondisi sumber air: 1 baris per survei admin/tim lapangan atau usulan warga
-- (FR-WATER-04/05). Usulan warga menunggu validasi admin; yang valid memperbarui kondisi_terkini
-- di water_sources, yang ditolak tetap disimpan sebagai jejak.

CREATE TABLE water_source_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  water_source_id UUID NOT NULL REFERENCES water_sources(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  asal TEXT NOT NULL CHECK (asal IN ('survei', 'usulan_warga')),
  kondisi_hujan TEXT CHECK (kondisi_hujan IN ('baik', 'berkurang', 'kering', 'rusak')),
  kondisi_kemarau TEXT CHECK (kondisi_kemarau IN ('baik', 'berkurang', 'kering', 'rusak')),
  debit NUMERIC CHECK (debit >= 0),
  kapasitas NUMERIC CHECK (kapasitas >= 0),
  kualitas TEXT CHECK (kualitas IN ('jernih', 'keruh', 'berbau', 'berasa')),
  kk_pengguna INTEGER CHECK (kk_pengguna >= 0),
  catatan TEXT NOT NULL DEFAULT '',
  tgl_survei DATE NOT NULL DEFAULT CURRENT_DATE,
  surveyor TEXT,
  status_validasi TEXT NOT NULL DEFAULT 'menunggu_validasi'
    CHECK (status_validasi IN ('menunggu_validasi', 'valid', 'ditolak')),
  validated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  validated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_wsr_water_source ON water_source_reports (water_source_id, tgl_survei DESC);
CREATE INDEX idx_wsr_pending
  ON water_source_reports (created_at) WHERE status_validasi = 'menunggu_validasi';
CREATE INDEX idx_wsr_user ON water_source_reports (user_id);

-- RLS: publik baca yang valid; warga hanya mengusulkan (menunggu_validasi); admin memvalidasi
ALTER TABLE water_source_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY wsr_select ON water_source_reports FOR SELECT USING (
  status_validasi = 'valid'
  OR user_id::text = current_setting('app.user_id', true)
  OR current_setting('app.user_role', true) = 'admin'
);
CREATE POLICY wsr_insert ON water_source_reports FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) IN ('warga', 'admin')
  AND user_id::text = current_setting('app.user_id', true)
  -- warga hanya boleh mengusulkan (menunggu_validasi); admin boleh langsung valid
  AND (current_setting('app.user_role', true) = 'admin' OR status_validasi = 'menunggu_validasi')
);
CREATE POLICY wsr_admin ON water_source_reports FOR UPDATE
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
