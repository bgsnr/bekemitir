-- map_settings — konfigurasi Peta 3D server-driven (singleton 'default').
-- Terrain 3D dari DEM eksternal (bukan raster drone): di sini hanya nyala/mati & skala ketinggian;
-- sumber DEM dipilih tiap klien (web: AWS Terrarium, app: Mapbox Terrain DEM). Diubah via PATCH /api/v1/map-config.

CREATE TABLE map_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  default_center JSONB NOT NULL DEFAULT '[110.281, -7.225]'::jsonb,
  default_zoom NUMERIC(4, 2) NOT NULL DEFAULT 14.00 CHECK (default_zoom BETWEEN 0 AND 22),
  default_pitch NUMERIC(4, 2) NOT NULL DEFAULT 45.00 CHECK (default_pitch BETWEEN 0 AND 85),
  default_bearing NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (default_bearing BETWEEN -180 AND 360),
  terrain_mode TEXT NOT NULL DEFAULT 'external_dem' CHECK (terrain_mode IN ('external_dem', 'off')),
  terrain_exaggeration NUMERIC(3, 2) NOT NULL DEFAULT 1.40 CHECK (terrain_exaggeration BETWEEN 0.50 AND 3.00),
  -- Basemap netral provider: hanya jenis (id), nama, dan default; style tiap provider ada di klien
  basemaps JSONB NOT NULL DEFAULT '[
    {"id":"satellite-streets","name":"Satelit & Nama Desa","isDefault":true},
    {"id":"outdoors","name":"Lereng & Topografi","isDefault":false},
    {"id":"streets","name":"Peta Jalan Desa","isDefault":false}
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
