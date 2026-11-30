-- report_supports — fitur "dukung laporan ini" (FR-REP-06, prioritas C)

CREATE TABLE report_supports (
  report_id UUID NOT NULL REFERENCES drought_reports(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (report_id, user_id)
);
CREATE INDEX idx_report_supports_user ON report_supports (user_id);

-- RLS: semua boleh baca; pengguna login mendukung/membatalkan atas nama sendiri
ALTER TABLE report_supports ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_supports_select ON report_supports FOR SELECT USING (true);
CREATE POLICY report_supports_insert ON report_supports FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) IN ('warga', 'admin')
  AND user_id::text = current_setting('app.user_id', true)
);
CREATE POLICY report_supports_delete ON report_supports FOR DELETE
  USING (user_id::text = current_setting('app.user_id', true));
