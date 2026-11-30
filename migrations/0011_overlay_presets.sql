-- overlay_presets — kombinasi multi-layer siap pakai (FR-MAP-07)

CREATE TABLE overlay_presets (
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
  ),
  (
    'peta-dasar-drone',
    'Peta Dasar Drone + Batas Dusun + Laporan Warga',
    'Menampilkan citra orthofoto drone Desa Kemitir (Opsi B) di bawah batas administrasi dan titik laporan warga terverifikasi.',
    '[{"layerSlug":"orthofoto-rgb-kemitir","opacity":1.0,"order":1},{"layerSlug":"batas-dusun-kemitir","opacity":0.7,"order":2},{"layerSlug":"laporan","opacity":1.0,"order":3}]'::jsonb,
    true
  );

-- RLS: publik hanya preset is_public; admin semua
ALTER TABLE overlay_presets ENABLE ROW LEVEL SECURITY;
CREATE POLICY policy_presets_select ON overlay_presets FOR SELECT
  USING (is_public = true OR current_setting('app.user_role', true) = 'admin');
CREATE POLICY policy_presets_admin ON overlay_presets FOR ALL
  USING (current_setting('app.user_role', true) = 'admin');
