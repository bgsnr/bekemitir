-- articles — artikel/infografis edukasi & pengumuman (FR-EDU-01..04)

CREATE TABLE articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,120}$'),
  judul TEXT NOT NULL,
  ringkasan TEXT NOT NULL DEFAULT '',
  isi TEXT NOT NULL DEFAULT '',
  cover_key TEXT,
  kategori TEXT NOT NULL DEFAULT 'umum',
  status TEXT NOT NULL DEFAULT 'draf' CHECK (status IN ('draf', 'terbit')),
  pinned BOOLEAN NOT NULL DEFAULT false,  -- pengumuman disematkan di Beranda/Dashboard
  published_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT articles_published_check CHECK (status <> 'terbit' OR published_at IS NOT NULL)
);
CREATE INDEX idx_articles_published
  ON articles (pinned DESC, published_at DESC) WHERE status = 'terbit';
CREATE TRIGGER trg_articles_updated_at
  BEFORE UPDATE ON articles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- RLS: publik hanya artikel terbit; admin kelola
ALTER TABLE articles ENABLE ROW LEVEL SECURITY;
CREATE POLICY articles_select ON articles FOR SELECT USING (
  status = 'terbit' OR current_setting('app.user_role', true) = 'admin'
);
CREATE POLICY articles_admin ON articles FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
