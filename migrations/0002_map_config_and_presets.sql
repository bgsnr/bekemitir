-- 0002_map_config_and_presets.sql (PostgreSQL 16 + PostGIS 3.4)
-- Konfigurasi Peta 3D Server-Driven (Opsi A default -> siap upgrade Opsi B Drone),
-- Grup Layer Spasial, dan Preset Multi-Layer Overlay sesuai SRS Kemitir Tangguh Bencana.

-- 1. Grup Layer untuk Panel Multi-Layer Overlay (WebGIS & Android)
CREATE TABLE IF NOT EXISTS layer_groups (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO layer_groups (code, name, description, display_order) VALUES
  ('peta_dasar', 'Peta Dasar', 'Batas administrasi, jaringan jalan, sungai, tutupan lahan, bangunan, dan citra udara', 1),
  ('ancaman', 'Peta Ancaman Kekeringan', 'Indeks ancaman kekeringan dan parameter pembentuk (curah hujan, NDVI, lereng, air tanah)', 2),
  ('risiko', 'Peta Risiko Kekeringan', 'Keterpaparan, kerentanan, kapasitas, dan risiko kekeringan', 3),
  ('sumber_air', 'Sumber Air', 'Titik inventarisasi sumur, mata air, embung, tandon/PAH, sungai, dan PDAM/Pamsimas', 4),
  ('aksesibilitas', 'Aksesibilitas', 'Zona jangkauan sumber air dan area permukiman belum terlayani', 5),
  ('partisipatif', 'Peta Partisipatif', 'Pemetaan pengetahuan lokal masyarakat (titik/garis/poligon) & kesesuaian ancaman', 6),
  ('prioritas', 'Prioritas Penanganan', 'Kelas prioritas penanganan kekeringan per unit wilayah (Dusun/RT)', 7),
  ('laporan', 'Laporan Masyarakat', 'Sebaran laporan kondisi kekeringan terverifikasi dari lapangan', 8)
ON CONFLICT (code) DO NOTHING;

-- 2. Perluasan Katalog spatial_layers (Non-Destruktif)
ALTER TABLE spatial_layers ADD COLUMN IF NOT EXISTS group_code TEXT REFERENCES layer_groups(code) ON DELETE SET NULL;
ALTER TABLE spatial_layers ADD COLUMN IF NOT EXISTS layer_code TEXT;
ALTER TABLE spatial_layers ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE spatial_layers ADD COLUMN IF NOT EXISTS default_opacity NUMERIC(3,2) NOT NULL DEFAULT 0.80 CHECK (default_opacity BETWEEN 0 AND 1);
ALTER TABLE spatial_layers ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_spatial_layers_group_code ON spatial_layers(group_code, display_order ASC);

-- 3. Tabel Preset Kombinasi Multi-Layer Overlay (FR-MAP-07)
CREATE TABLE IF NOT EXISTS overlay_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  layers_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO overlay_presets (slug, name, description, layers_config, is_public) VALUES
  (
    'ancaman-keterpaparan-air-partisipatif',
    'Ancaman + Keterpaparan + Sumber Air + Partisipatif',
    'Overlay utama untuk membandingkan ancaman ilmiah, keterpaparan, sebaran sumber air, dan pemetaan masyarakat.',
    '[{"layerSlug":"ancaman-kekeringan","opacity":0.65,"order":1},{"layerSlug":"keterpaparan-kekeringan","opacity":0.55,"order":2},{"layerSlug":"sumber-air","opacity":1.0,"order":3},{"layerSlug":"peta-partisipatif","opacity":1.0,"order":4}]'::jsonb,
    true
  ),
  (
    'risiko-dan-prioritas',
    'Peta Risiko + Prioritas Penanganan',
    'Overlay indeks risiko kekeringan dengan rekomendasi prioritas penanganan per wilayah.',
    '[{"layerSlug":"risiko-kekeringan","opacity":0.65,"order":1},{"layerSlug":"prioritas-penanganan","opacity":0.75,"order":2}]'::jsonb,
    true
  ),
  (
    'sumber-air-dan-aksesibilitas',
    'Sumber Air + Aksesibilitas Jangkauan',
    'Overlay titik sumber air dengan zona jangkauan dan area yang belum terlayani.',
    '[{"layerSlug":"area-tidak-terlayani","opacity":0.60,"order":1},{"layerSlug":"zona-jangkauan-air","opacity":0.55,"order":2},{"layerSlug":"sumber-air","opacity":1.0,"order":3}]'::jsonb,
    true
  )
ON CONFLICT (slug) DO NOTHING;

-- 4. Pengaturan Peta 3D Singleton (Opsi A default: MapLibre + AWS Terrarium DEM gratis)
-- Admin dapat memperbarui ke Opsi B (pmtiles_dtm + orthophoto_pmtiles_key) via PATCH /api/v1/map-config.
CREATE TABLE IF NOT EXISTS map_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  default_center JSONB NOT NULL DEFAULT '[110.281, -7.225]'::jsonb,
  default_zoom NUMERIC(4,2) NOT NULL DEFAULT 14.00 CHECK (default_zoom BETWEEN 0 AND 22),
  default_pitch NUMERIC(4,2) NOT NULL DEFAULT 45.00 CHECK (default_pitch BETWEEN 0 AND 85),
  default_bearing NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (default_bearing BETWEEN -180 AND 360),
  terrain_mode TEXT NOT NULL DEFAULT 'external_dem' CHECK (terrain_mode IN ('external_dem', 'pmtiles_dtm', 'off')),
  terrain_url TEXT NOT NULL DEFAULT 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  terrain_encoding TEXT NOT NULL DEFAULT 'terrarium' CHECK (terrain_encoding IN ('terrarium', 'mapbox')),
  terrain_exaggeration NUMERIC(3,2) NOT NULL DEFAULT 1.40 CHECK (terrain_exaggeration BETWEEN 0.50 AND 3.00),
  orthophoto_pmtiles_key TEXT,
  orthophoto_opacity NUMERIC(3,2) NOT NULL DEFAULT 1.00 CHECK (orthophoto_opacity BETWEEN 0 AND 1),
  basemaps JSONB NOT NULL DEFAULT '[
    {"id":"satellite","name":"Citra Satelit (Esri)","type":"raster","tiles":["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],"tileSize":256,"attribution":"Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics","isDefault":true},
    {"id":"osm","name":"Peta Jalan (OpenStreetMap)","type":"raster","tiles":["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],"tileSize":256,"attribution":"© OpenStreetMap contributors","isDefault":false}
  ]'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO map_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- 5. Row Level Security (RLS)
ALTER TABLE layer_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE overlay_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE map_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'policy_lg_select') THEN
    CREATE POLICY policy_lg_select ON layer_groups FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'policy_lg_admin') THEN
    CREATE POLICY policy_lg_admin ON layer_groups
      FOR ALL USING (current_setting('app.user_role', true) = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'policy_presets_select') THEN
    CREATE POLICY policy_presets_select ON overlay_presets
      FOR SELECT USING (is_public = true OR current_setting('app.user_role', true) = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'policy_presets_admin') THEN
    CREATE POLICY policy_presets_admin ON overlay_presets
      FOR ALL USING (current_setting('app.user_role', true) = 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'policy_map_settings_select') THEN
    CREATE POLICY policy_map_settings_select ON map_settings FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'policy_map_settings_admin') THEN
    CREATE POLICY policy_map_settings_admin ON map_settings
      FOR ALL USING (current_setting('app.user_role', true) = 'admin');
  END IF;
END $$;
