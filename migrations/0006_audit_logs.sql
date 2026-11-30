-- audit_logs — siapa mengubah/memvalidasi apa dan kapan (FR-ADM-07)

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  object_type TEXT NOT NULL,
  object_id TEXT,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_object ON audit_logs (object_type, object_id);
CREATE INDEX idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_user ON audit_logs (user_id);

-- RLS: hanya admin yang membaca; pengguna login boleh menulis
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_logs_select ON audit_logs FOR SELECT
  USING (current_setting('app.user_role', true) = 'admin');
CREATE POLICY audit_logs_insert ON audit_logs FOR INSERT
  WITH CHECK (current_setting('app.user_role', true) IN ('warga', 'admin'));
