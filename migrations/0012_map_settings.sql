-- map_settings — konfigurasi Peta 3D server-driven (singleton 'default').
-- Opsi A default: Mapbox 3D Terrain + basemap Mapbox; admin dapat beralih ke Opsi B
-- (pmtiles_dtm + orthophoto_pmtiles_key) via PATCH /api/v1/map-config.

CREATE TABLE map_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  default_center JSONB NOT NULL DEFAULT '[110.281, -7.225]'::jsonb,
  default_zoom NUMERIC(4, 2) NOT NULL DEFAULT 14.00 CHECK (default_zoom BETWEEN 0 AND 22),
  default_pitch NUMERIC(4, 2) NOT NULL DEFAULT 45.00 CHECK (default_pitch BETWEEN 0 AND 85),
  default_bearing NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (default_bearing BETWEEN -180 AND 360),
  terrain_mode TEXT NOT NULL DEFAULT 'external_dem' CHECK (terrain_mode IN ('external_dem', 'pmtiles_dtm', 'off')),
  terrain_url TEXT NOT NULL DEFAULT 'mapbox://mapbox.mapbox-terrain-dem-v1',
  terrain_encoding TEXT NOT NULL DEFAULT 'mapbox' CHECK (terrain_encoding IN ('terrarium', 'mapbox')),
  terrain_exaggeration NUMERIC(3, 2) NOT NULL DEFAULT 1.40 CHECK (terrain_exaggeration BETWEEN 0.50 AND 3.00),
  orthophoto_pmtiles_key TEXT,
  orthophoto_opacity NUMERIC(3, 2) NOT NULL DEFAULT 1.00 CHECK (orthophoto_opacity BETWEEN 0 AND 1),
  basemaps JSONB NOT NULL DEFAULT '[
    {"id":"satellite-streets","name":"Satelit & Jalan (Mapbox)","type":"vector","styleUrl":"mapbox://styles/mapbox/satellite-streets-v12","attribution":"© Mapbox © OpenStreetMap","isDefault":true},
    {"id":"outdoors","name":"Topografi & Kontur (Mapbox)","type":"vector","styleUrl":"mapbox://styles/mapbox/outdoors-v12","attribution":"© Mapbox © OpenStreetMap","isDefault":false},
    {"id":"streets","name":"Peta Jalan (Mapbox)","type":"vector","styleUrl":"mapbox://styles/mapbox/streets-v12","attribution":"© Mapbox © OpenStreetMap","isDefault":false}
  ]'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO map_settings (id) VALUES ('default');

-- RLS: semua boleh baca, hanya admin yang mengubah
ALTER TABLE map_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY policy_map_settings_select ON map_settings FOR SELECT USING (true);
CREATE POLICY policy_map_settings_admin ON map_settings FOR ALL
  USING (current_setting('app.user_role', true) = 'admin');
