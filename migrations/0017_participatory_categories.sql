-- participatory_categories — kategori pemetaan partisipatif (SRS 4.9)

CREATE TABLE participatory_categories (
  kode TEXT PRIMARY KEY CHECK (kode ~ '^[a-z0-9_]{2,40}$'),
  nama TEXT NOT NULL,
  geometri_diizinkan TEXT[] NOT NULL CHECK (
    cardinality(geometri_diizinkan) > 0
    AND geometri_diizinkan <@ ARRAY['Point', 'LineString', 'Polygon']::text[]
  ),
  terkait_dampak BOOLEAN NOT NULL DEFAULT true,  -- ikut analisis kesesuaian vs ancaman
  ikon TEXT NOT NULL DEFAULT '',
  warna TEXT NOT NULL DEFAULT '#64748B' CHECK (warna ~ '^#[0-9A-Fa-f]{6}$'),
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO participatory_categories
  (kode, nama, geometri_diizinkan, terkait_dampak, ikon, warna, display_order)
VALUES
  ('kekurangan_air', 'Lokasi kekurangan air', ARRAY['Point', 'Polygon'], true, 'water_drop', '#DC2626', 1),
  ('lahan_terdampak', 'Lahan pertanian terdampak', ARRAY['Polygon'], true, 'agriculture', '#EA580C', 2),
  ('sumber_air_baru', 'Sumber air baru/tidak tercatat', ARRAY['Point'], false, 'water', '#0284C7', 3),
  ('jalur_ambil_air', 'Jalur pengambilan air', ARRAY['LineString'], false, 'route', '#7C3AED', 4),
  ('irigasi_kering', 'Saluran irigasi kering/rusak', ARRAY['LineString'], true, 'waves', '#CA8A04', 5),
  ('rawan_kebakaran', 'Area rawan kebakaran lahan', ARRAY['Polygon'], true, 'local_fire_department', '#B91C1C', 6),
  ('usulan_penanganan', 'Lokasi usulan penanganan', ARRAY['Point', 'Polygon'], false, 'construction', '#15803D', 7),
  ('lainnya', 'Lainnya', ARRAY['Point', 'LineString', 'Polygon'], false, 'more_horiz', '#64748B', 8);

-- RLS: semua boleh baca, hanya admin yang mengubah
ALTER TABLE participatory_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY participatory_categories_select ON participatory_categories FOR SELECT USING (true);
CREATE POLICY participatory_categories_admin ON participatory_categories FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
