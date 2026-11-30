-- priority_scores — skor & kelas prioritas per wilayah per perhitungan (L-70, FR-PRIO-01..03)

CREATE TABLE priority_scores (
  run_id UUID NOT NULL REFERENCES priority_runs(id) ON DELETE CASCADE,
  admin_unit_id UUID NOT NULL REFERENCES admin_units(id) ON DELETE CASCADE,
  komponen JSONB NOT NULL,  -- {"risiko":0.8,"aksesibilitas":0.6,"partisipatif":0.4,"kondisi_sumber_air":0.2}
  skor NUMERIC(5, 4) NOT NULL CHECK (skor BETWEEN 0 AND 1),
  kelas SMALLINT NOT NULL CHECK (kelas BETWEEN 1 AND 4),  -- 1 = sangat tinggi … 4 = rendah
  rekomendasi TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (run_id, admin_unit_id)
);
CREATE INDEX idx_priority_scores_unit ON priority_scores (admin_unit_id);

-- RLS: mengikuti visibilitas priority_runs (subquery tunduk pada RLS priority_runs)
ALTER TABLE priority_scores ENABLE ROW LEVEL SECURITY;
CREATE POLICY priority_scores_select ON priority_scores FOR SELECT USING (
  EXISTS (SELECT 1 FROM priority_runs r WHERE r.id = priority_scores.run_id)
);
CREATE POLICY priority_scores_admin ON priority_scores FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
