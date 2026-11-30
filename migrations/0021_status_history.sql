-- status_history — jejak perubahan status (FR-REP-02, FR-PART-03, FR-WATER-05)

CREATE TABLE status_history (
  id BIGSERIAL PRIMARY KEY,
  report_id UUID REFERENCES drought_reports(id) ON DELETE CASCADE,
  participatory_id UUID REFERENCES participatory_features(id) ON DELETE CASCADE,
  water_source_report_id UUID REFERENCES water_source_reports(id) ON DELETE CASCADE,
  dari TEXT,  -- NULL untuk status pertama
  ke TEXT NOT NULL,
  oleh UUID REFERENCES users(id) ON DELETE SET NULL,
  catatan TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT status_history_single_owner_check CHECK (
    num_nonnulls(report_id, participatory_id, water_source_report_id) = 1
  )
);
CREATE INDEX idx_status_history_report
  ON status_history (report_id, created_at) WHERE report_id IS NOT NULL;
CREATE INDEX idx_status_history_participatory
  ON status_history (participatory_id, created_at) WHERE participatory_id IS NOT NULL;
CREATE INDEX idx_status_history_wsr
  ON status_history (water_source_report_id, created_at) WHERE water_source_report_id IS NOT NULL;

-- RLS: pemilik melihat riwayat kirimannya sendiri; admin melihat semua
ALTER TABLE status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY status_history_select ON status_history FOR SELECT USING (
  current_setting('app.user_role', true) = 'admin'
  OR (report_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM drought_reports r
    WHERE r.id = status_history.report_id AND r.user_id::text = current_setting('app.user_id', true)))
  OR (participatory_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM participatory_features p
    WHERE p.id = status_history.participatory_id AND p.user_id::text = current_setting('app.user_id', true)))
  OR (water_source_report_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM water_source_reports u
    WHERE u.id = status_history.water_source_report_id AND u.user_id::text = current_setting('app.user_id', true)))
);
CREATE POLICY status_history_insert ON status_history FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) IN ('warga', 'admin')
  AND oleh::text = current_setting('app.user_id', true)
);
