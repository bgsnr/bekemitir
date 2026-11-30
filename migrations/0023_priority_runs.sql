-- priority_runs — satu kali perhitungan prioritas beserta bobotnya (FR-PRIO-04/05)

CREATE TABLE priority_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bobot JSONB NOT NULL,
  unit_level TEXT NOT NULL CHECK (unit_level IN ('dusun', 'rw', 'rt', 'grid')),
  metode_klasifikasi TEXT NOT NULL CHECK (metode_klasifikasi IN ('natural_breaks', 'kuantil')),
  status TEXT NOT NULL DEFAULT 'simulasi' CHECK (status IN ('simulasi', 'terbit')),
  catatan TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  CONSTRAINT priority_runs_published_check CHECK ((status = 'terbit') = (published_at IS NOT NULL))
);
CREATE INDEX idx_priority_runs_terbit
  ON priority_runs (published_at DESC) WHERE status = 'terbit';

-- RLS: publik hanya hasil terbit; simulasi hanya admin
ALTER TABLE priority_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY priority_runs_select ON priority_runs FOR SELECT USING (
  status = 'terbit' OR current_setting('app.user_role', true) = 'admin'
);
CREATE POLICY priority_runs_admin ON priority_runs FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
