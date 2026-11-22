-- 0003_mapbox_default_config.sql (PostgreSQL 16 + PostGIS 3.4)
-- Mengatur default Opsi A pada map_settings ke Mapbox 3D Terrain & Mapbox Basemaps.

UPDATE map_settings
SET terrain_mode = 'external_dem',
    terrain_url = 'mapbox://mapbox.mapbox-terrain-dem-v1',
    terrain_encoding = 'mapbox',
    terrain_exaggeration = 1.40,
    basemaps = '[
      {"id":"satellite-streets","name":"Satelit & Jalan (Mapbox)","type":"vector","styleUrl":"mapbox://styles/mapbox/satellite-streets-v12","attribution":"© Mapbox © OpenStreetMap","isDefault":true},
      {"id":"outdoors","name":"Topografi & Kontur (Mapbox)","type":"vector","styleUrl":"mapbox://styles/mapbox/outdoors-v12","attribution":"© Mapbox © OpenStreetMap","isDefault":false},
      {"id":"streets","name":"Peta Jalan (Mapbox)","type":"vector","styleUrl":"mapbox://styles/mapbox/streets-v12","attribution":"© Mapbox © OpenStreetMap","isDefault":false}
    ]'::jsonb,
    updated_at = NOW()
WHERE id = 'default'
  AND terrain_url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
