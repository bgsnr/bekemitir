-- layer_groups — grup panel layer WebGIS & Android (FR-MAP-01)

CREATE TABLE layer_groups (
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
  ('laporan', 'Laporan Masyarakat', 'Sebaran laporan kondisi kekeringan terverifikasi dari lapangan', 8);

-- RLS: semua boleh baca, hanya admin yang mengubah
ALTER TABLE layer_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY policy_lg_select ON layer_groups FOR SELECT USING (true);
CREATE POLICY policy_lg_admin ON layer_groups FOR ALL
  USING (current_setting('app.user_role', true) = 'admin');
