-- spatial_layers — katalog layer vektor MVT & raster PMTiles (SRS Bagian 3).
-- max_zoom default 14: Mapbox GL melakukan overzoom tajam di klien (AGENTS.md).

CREATE TABLE spatial_layers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  group_code TEXT REFERENCES layer_groups(code) ON DELETE SET NULL,
  layer_code TEXT,  -- kode katalog SRS: L-01 … L-70
  display_order INTEGER NOT NULL DEFAULT 0,
  default_opacity NUMERIC(3, 2) NOT NULL DEFAULT 0.80 CHECK (default_opacity BETWEEN 0 AND 1),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,  -- sumber, tahun, metode, skala (NFR-DATA-01)
  layer_type TEXT NOT NULL CHECK (layer_type IN ('vector_mvt', 'raster_pmtiles')),
  geometry_type TEXT NOT NULL CHECK (geometry_type IN ('Point', 'LineString', 'Polygon', 'MultiPolygon', 'Geometry', 'Raster')),
  pmtiles_key TEXT,  -- key arsip .pmtiles di storage (layer raster)
  min_zoom INTEGER NOT NULL DEFAULT 0 CHECK (min_zoom BETWEEN 0 AND 22),
  max_zoom INTEGER NOT NULL DEFAULT 14 CHECK (max_zoom BETWEEN 0 AND 22),
  bbox JSONB NOT NULL DEFAULT '[110.28, -7.24, 110.32, -7.20]'::jsonb,
  style_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  analysis_role TEXT,  -- penanda layer analisis (L-10, L-20 s.d. L-23)
  is_system BOOLEAN NOT NULL DEFAULT false,  -- layer hasil hitungan sistem (L-40, L-41, L-70)
  is_public BOOLEAN NOT NULL DEFAULT true,
  feature_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT spatial_layers_analysis_role_check CHECK (
    analysis_role IS NULL
    OR analysis_role IN ('ancaman', 'keterpaparan', 'kerentanan', 'kapasitas', 'risiko')
  )
);
CREATE INDEX idx_spatial_layers_group_code ON spatial_layers (group_code, display_order ASC);
CREATE INDEX idx_spatial_layers_analysis_role
  ON spatial_layers (analysis_role) WHERE analysis_role IS NOT NULL;

-- RLS: publik hanya layer is_public; admin semua
ALTER TABLE spatial_layers ENABLE ROW LEVEL SECURITY;
CREATE POLICY policy_layers_select ON spatial_layers FOR SELECT
  USING (is_public = true OR current_setting('app.user_role', true) = 'admin');
CREATE POLICY policy_layers_admin_all ON spatial_layers FOR ALL
  USING (current_setting('app.user_role', true) = 'admin');
