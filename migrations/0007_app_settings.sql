-- app_settings — parameter yang diatur admin (FR-ADM-05, FR-PRIO-02, FR-ACC-02)

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY CHECK (key ~ '^[a-z0-9_]{2,64}$'),
  value JSONB NOT NULL,
  keterangan TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON app_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO app_settings (key, value, keterangan) VALUES
  ('bobot_prioritas',
   '{"risiko":0.40,"aksesibilitas":0.25,"partisipatif":0.25,"kondisi_sumber_air":0.10}'::jsonb,
   'Bobot komponen skor prioritas (total = 1), FR-PRIO-02'),
  ('metode_klasifikasi_prioritas', '"natural_breaks"'::jsonb,
   'Metode pengelompokan skor ke Prioritas 1–4: natural_breaks atau kuantil'),
  ('unit_analisis', '"dusun"'::jsonb,
   'Level admin_units yang dipakai perhitungan prioritas: dusun, rt, atau grid'),
  ('ambang_jarak_m', '500'::jsonb,
   'Ambang jarak layak ke sumber air (meter) untuk area tidak terlayani, FR-ACC-02'),
  ('kelas_jarak_m', '[250, 500, 1000]'::jsonb,
   'Batas kelas zona jangkauan sumber air (meter), FR-ACC-01'),
  ('layer_ancaman_aktif', 'null'::jsonb,
   'UUID spatial_layers peta ancaman (L-10) yang dipakai analisis kesesuaian partisipatif'),
  ('generalisasi_lokasi_publik_derajat', '0.0009'::jsonb,
   'Ukuran grid (derajat) untuk mengaburkan lokasi laporan publik (~±50 m), FR-REP-05');

-- RLS: semua boleh baca, hanya admin yang mengubah
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_settings_select ON app_settings FOR SELECT USING (true);
CREATE POLICY app_settings_admin ON app_settings FOR ALL
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');
