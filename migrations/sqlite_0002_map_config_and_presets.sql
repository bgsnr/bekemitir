-- sqlite_0002_map_config_and_presets.sql (bun:sqlite untuk pengujian lokal & unit test)
-- Konfigurasi Peta 3D Server-Driven (Opsi A default -> siap upgrade Opsi B Drone),
-- Grup Layer Spasial, dan Preset Multi-Layer Overlay.

CREATE TABLE IF NOT EXISTS layer_groups (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO layer_groups (code, name, description, display_order) VALUES
  ('peta_dasar', 'Peta Dasar', 'Batas administrasi, jaringan jalan, sungai, tutupan lahan, bangunan, dan citra udara', 1),
  ('ancaman', 'Peta Ancaman Kekeringan', 'Indeks ancaman kekeringan dan parameter pembentuk (curah hujan, NDVI, lereng, air tanah)', 2),
  ('risiko', 'Peta Risiko Kekeringan', 'Keterpaparan, kerentanan, kapasitas, dan risiko kekeringan', 3),
  ('sumber_air', 'Sumber Air', 'Titik inventarisasi sumur, mata air, embung, tandon/PAH, sungai, dan PDAM/Pamsimas', 4),
  ('aksesibilitas', 'Aksesibilitas', 'Zona jangkauan sumber air dan area permukiman belum terlayani', 5),
  ('partisipatif', 'Peta Partisipatif', 'Pemetaan pengetahuan lokal masyarakat (titik/garis/poligon) & kesesuaian ancaman', 6),
  ('prioritas', 'Prioritas Penanganan', 'Kelas prioritas penanganan kekeringan per unit wilayah (Dusun/RT)', 7),
  ('laporan', 'Laporan Masyarakat', 'Sebaran laporan kondisi kekeringan terverifikasi dari lapangan', 8);

CREATE TABLE IF NOT EXISTS overlay_presets (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  layers_config TEXT NOT NULL DEFAULT '[]',
  is_public INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO overlay_presets (id, slug, name, description, layers_config, is_public) VALUES
  (
    '77777777-7777-4777-8777-777777777701',
    'ancaman-keterpaparan-air-partisipatif',
    'Ancaman + Keterpaparan + Sumber Air + Partisipatif',
    'Overlay utama untuk membandingkan ancaman ilmiah, keterpaparan, sebaran sumber air, dan pemetaan masyarakat.',
    '[{"layerSlug":"ancaman-kekeringan","opacity":0.65,"order":1},{"layerSlug":"keterpaparan-kekeringan","opacity":0.55,"order":2},{"layerSlug":"sumber-air","opacity":1.0,"order":3},{"layerSlug":"peta-partisipatif","opacity":1.0,"order":4}]',
    1
  ),
  (
    '77777777-7777-4777-8777-777777777702',
    'risiko-dan-prioritas',
    'Peta Risiko + Prioritas Penanganan',
    'Overlay indeks risiko kekeringan dengan rekomendasi prioritas penanganan per wilayah.',
    '[{"layerSlug":"risiko-kekeringan","opacity":0.65,"order":1},{"layerSlug":"prioritas-penanganan","opacity":0.75,"order":2}]',
    1
  ),
  (
    '77777777-7777-4777-8777-777777777703',
    'sumber-air-dan-aksesibilitas',
    'Sumber Air + Aksesibilitas Jangkauan',
    'Overlay titik sumber air dengan zona jangkauan dan area yang belum terlayani.',
    '[{"layerSlug":"area-tidak-terlayani","opacity":0.60,"order":1},{"layerSlug":"zona-jangkauan-air","opacity":0.55,"order":2},{"layerSlug":"sumber-air","opacity":1.0,"order":3}]',
    1
  );

CREATE TABLE IF NOT EXISTS map_settings (
  id TEXT PRIMARY KEY CHECK (id = 'default'),
  default_center TEXT NOT NULL DEFAULT '[110.281, -7.225]',
  default_zoom REAL NOT NULL DEFAULT 14.0,
  default_pitch REAL NOT NULL DEFAULT 45.0,
  default_bearing REAL NOT NULL DEFAULT 0.0,
  terrain_mode TEXT NOT NULL DEFAULT 'external_dem' CHECK (terrain_mode IN ('external_dem', 'pmtiles_dtm', 'off')),
  terrain_url TEXT NOT NULL DEFAULT 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  terrain_encoding TEXT NOT NULL DEFAULT 'terrarium' CHECK (terrain_encoding IN ('terrarium', 'mapbox')),
  terrain_exaggeration REAL NOT NULL DEFAULT 1.4,
  orthophoto_pmtiles_key TEXT,
  orthophoto_opacity REAL NOT NULL DEFAULT 1.0,
  basemaps TEXT NOT NULL DEFAULT '[{"id":"satellite","name":"Citra Satelit (Esri)","type":"raster","tiles":["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],"tileSize":256,"attribution":"Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics","isDefault":true},{"id":"osm","name":"Peta Jalan (OpenStreetMap)","type":"raster","tiles":["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],"tileSize":256,"attribution":"© OpenStreetMap contributors","isDefault":false}]',
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO map_settings (id) VALUES ('default');
