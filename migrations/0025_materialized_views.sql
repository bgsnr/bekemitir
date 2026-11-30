-- Materialized view ringkasan (FR-DASH-01/05, FR-PART-07) yang membaca banyak tabel sekaligus.
-- Di-refresh saat data berubah / terjadwal (REFRESH MATERIALIZED VIEW CONCURRENTLY butuh unique index).

-- Ringkasan laporan warga TERVERIFIKASI per keparahan (dipakai /summaries/drought, publik)
CREATE MATERIALIZED VIEW mv_drought_summaries AS
SELECT
  severity,
  COUNT(*)::INTEGER AS report_count,
  MAX(observed_at) AS latest_observed_at
FROM drought_reports
WHERE status IN ('diverifikasi', 'ditindaklanjuti', 'selesai') AND deleted_at IS NULL
GROUP BY severity;

CREATE UNIQUE INDEX idx_mv_drought_summaries_sev ON mv_drought_summaries (severity);

-- Angka dashboard (sumber air, laporan, partisipatif, prioritas terbit terbaru)
CREATE MATERIALIZED VIEW mv_dashboard AS
WITH run_terbaru AS (
  SELECT id FROM priority_runs
  WHERE status = 'terbit'
  ORDER BY published_at DESC
  LIMIT 1
)
SELECT
  1 AS id,
  (SELECT COUNT(*)::int FROM water_sources WHERE deleted_at IS NULL) AS total_sumber_air,
  COALESCE((
    SELECT jsonb_object_agg(kondisi, jumlah)
    FROM (
      SELECT COALESCE(kondisi_terkini, 'tidak_diketahui') AS kondisi, COUNT(*)::int AS jumlah
      FROM water_sources WHERE deleted_at IS NULL GROUP BY 1
    ) s
  ), '{}'::jsonb) AS sumber_air_per_kondisi,
  COALESCE((
    SELECT jsonb_object_agg(status, jumlah)
    FROM (
      SELECT status, COUNT(*)::int AS jumlah
      FROM drought_reports WHERE deleted_at IS NULL GROUP BY 1
    ) s
  ), '{}'::jsonb) AS laporan_per_status,
  COALESCE((
    SELECT jsonb_object_agg(severity, jumlah)
    FROM (
      SELECT severity, COUNT(*)::int AS jumlah
      FROM drought_reports WHERE deleted_at IS NULL AND status <> 'ditolak' GROUP BY 1
    ) s
  ), '{}'::jsonb) AS laporan_per_keparahan,
  (SELECT COUNT(*)::int FROM participatory_features
     WHERE status_validasi = 'valid' AND deleted_at IS NULL) AS partisipatif_valid,
  COALESCE((
    SELECT jsonb_object_agg(kelas::text, jumlah)
    FROM (
      SELECT ps.kelas, COUNT(*)::int AS jumlah
      FROM priority_scores ps JOIN run_terbaru r ON r.id = ps.run_id
      GROUP BY ps.kelas
    ) s
  ), '{}'::jsonb) AS wilayah_per_kelas_prioritas,
  (SELECT id FROM run_terbaru) AS priority_run_id,
  NOW() AS dihitung_pada;

CREATE UNIQUE INDEX idx_mv_dashboard_id ON mv_dashboard (id);

-- Persentase kesesuaian partisipatif vs ancaman per dusun (fitur valid saja).
-- Fitur dipetakan ke dusun lewat ST_PointOnSurface agar garis/poligon lintas dusun dihitung sekali.
CREATE MATERIALIZED VIEW mv_kesesuaian_per_dusun AS
SELECT
  au.id AS admin_unit_id,
  au.kode,
  au.nama,
  COUNT(pf.id) FILTER (WHERE pf.kesesuaian IS NOT NULL)::int AS total_dinilai,
  COUNT(pf.id) FILTER (WHERE pf.kesesuaian = 'sesuai')::int AS jumlah_sesuai,
  COUNT(pf.id) FILTER (WHERE pf.kesesuaian = 'tidak_sesuai_underestimated')::int AS jumlah_underestimated,
  COUNT(pf.id) FILTER (WHERE pf.kesesuaian = 'tidak_sesuai_perlu_verifikasi')::int AS jumlah_perlu_verifikasi,
  ROUND(
    100.0 * COUNT(pf.id) FILTER (WHERE pf.kesesuaian = 'sesuai')
    / NULLIF(COUNT(pf.id) FILTER (WHERE pf.kesesuaian IS NOT NULL), 0),
    1
  ) AS persen_sesuai
FROM admin_units au
LEFT JOIN participatory_features pf
  ON pf.status_validasi = 'valid'
 AND pf.deleted_at IS NULL
 AND pf.geom && au.geom
 AND ST_Intersects(au.geom, ST_PointOnSurface(pf.geom))
WHERE au.level = 'dusun'
GROUP BY au.id, au.kode, au.nama;

CREATE UNIQUE INDEX idx_mv_kesesuaian_dusun ON mv_kesesuaian_per_dusun (admin_unit_id);

-- REFRESH MATERIALIZED VIEW hanya boleh pemilik → dibungkus fungsi SECURITY DEFINER agar akun API
-- bisa memanggilnya setelah laporan dikirim / diverifikasi (izin EXECUTE di akses.sql).
CREATE FUNCTION refresh_ringkasan_laporan() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  REFRESH MATERIALIZED VIEW CONCURRENTLY mv_drought_summaries;
  REFRESH MATERIALIZED VIEW CONCURRENTLY mv_dashboard;
$$;
REVOKE EXECUTE ON FUNCTION refresh_ringkasan_laporan() FROM PUBLIC;
