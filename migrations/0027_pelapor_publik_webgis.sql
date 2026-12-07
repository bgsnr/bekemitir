-- Kanal pelaporan warga langsung dari WebGIS tanpa wajib login aplikasi Android.
-- Nama dan nomor kontak pelapor disimpan privat (hanya tampil di antrean Admin Desa).

ALTER TABLE drought_reports
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN pelapor_nama TEXT,
  ADD COLUMN pelapor_kontak TEXT;

CREATE POLICY drought_reports_select_public_web ON drought_reports FOR SELECT USING (
  current_setting('app.user_role', true) = 'warga_web'
  AND user_id IS NULL
  AND status = 'terkirim'
);

CREATE POLICY drought_reports_insert_public_web ON drought_reports FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) = 'warga_web'
  AND user_id IS NULL
  AND status = 'terkirim'
);

CREATE POLICY status_history_insert_public_web ON status_history FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) = 'warga_web'
  AND oleh IS NULL
);

CREATE POLICY media_select_public_web ON media FOR SELECT USING (
  current_setting('app.user_role', true) = 'warga_web'
  AND uploaded_by IS NULL
  AND report_id IS NULL
);

CREATE POLICY media_insert_public_web ON media FOR INSERT WITH CHECK (
  current_setting('app.user_role', true) = 'warga_web'
  AND uploaded_by IS NULL
  AND report_id IS NULL
);

CREATE POLICY media_update_public_web ON media FOR UPDATE
  USING (
    current_setting('app.user_role', true) = 'warga_web'
    AND uploaded_by IS NULL
    AND report_id IS NULL
  )
  WITH CHECK (
    current_setting('app.user_role', true) = 'warga_web'
    AND uploaded_by IS NULL
    AND report_id IS NOT NULL
  );
