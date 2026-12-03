import type { SQL } from 'bun'

function toBuffer(rows: unknown): Uint8Array {
  const mvtRaw = (rows as { mvt?: unknown }[] | undefined)?.[0]?.mvt
  return mvtRaw ? new Uint8Array(mvtRaw as ArrayBufferLike) : new Uint8Array(0)
}

// Filter GiST (&&) terhadap ST_TileEnvelope dilakukan sebelum ST_AsMVTGeom, batas 5000 fitur per tile.
export async function queryLayerMvt(
  db: SQL,
  tile: { z: number; x: number; y: number },
  layer: { id: string; slug: string }
): Promise<Uint8Array> {
  const rows = await db.unsafe(
    `WITH tile_env AS (
       SELECT ST_TileEnvelope($1::int, $2::int, $3::int) AS env_3857,
              ST_Transform(ST_TileEnvelope($1::int, $2::int, $3::int), 4326) AS env_4326
     ),
     mvt_geom AS (
       SELECT
         vf.id,
         vf.properties,
         ST_AsMVTGeom(
           ST_Transform(vf.geom, 3857),
           tile_env.env_3857,
           4096,
           64,
           true
         ) AS geom
       FROM vector_features vf
       CROSS JOIN tile_env
       WHERE vf.layer_id = $4::uuid
         AND vf.geom && tile_env.env_4326
       LIMIT 5000
     )
     SELECT ST_AsMVT(mvt_geom.*, $5, 4096, 'geom', 'id') AS mvt
     FROM mvt_geom
     WHERE geom IS NOT NULL`,
    [tile.z, tile.x, tile.y, layer.id, layer.slug]
  )
  return toBuffer(rows)
}

// MVT laporan warga terverifikasi: memakai geom_public tanpa identitas pelapor.
export async function queryReportsMvt(
  db: SQL,
  tile: { z: number; x: number; y: number }
): Promise<Uint8Array> {
  const rows = await db.unsafe(
    `WITH tile_env AS (
       SELECT ST_TileEnvelope($1::int, $2::int, $3::int) AS env_3857,
              ST_Transform(ST_TileEnvelope($1::int, $2::int, $3::int), 4326) AS env_4326
     ),
     mvt_geom AS (
       SELECT
         r.id AS report_id,
         r.jenis_kondisi,
         r.severity,
         r.status,
         r.observed_at,
         ST_AsMVTGeom(
           ST_Transform(r.geom_public, 3857),
           tile_env.env_3857,
           4096,
           64,
           true
         ) AS geom
       FROM drought_reports r
       CROSS JOIN tile_env
       WHERE r.status IN ('diverifikasi', 'ditindaklanjuti', 'selesai')
         AND r.deleted_at IS NULL
         AND r.geom_public && tile_env.env_4326
       LIMIT 5000
     )
     SELECT ST_AsMVT(mvt_geom.*, 'laporan', 4096, 'geom') AS mvt
     FROM mvt_geom
     WHERE geom IS NOT NULL`,
    [tile.z, tile.x, tile.y]
  )
  return toBuffer(rows)
}

export async function queryWaterSourcesMvt(
  db: SQL,
  tile: { z: number; x: number; y: number }
): Promise<Uint8Array> {
  const rows = await db.unsafe(
    `WITH tile_env AS (
       SELECT ST_TileEnvelope($1::int, $2::int, $3::int) AS env_3857,
              ST_Transform(ST_TileEnvelope($1::int, $2::int, $3::int), 4326) AS env_4326
     ),
     mvt_geom AS (
       SELECT
         ws.id::text AS source_id,
         ws.kode,
         ws.nama,
         ws.jenis,
         ws.akses,
         COALESCE(ws.kondisi_terkini, 'baik') AS kondisi_terkini,
         COALESCE(ws.kondisi_kemarau, '') AS kondisi_kemarau,
         COALESCE(ws.debit::double precision, 0) AS debit,
         COALESCE(ws.kk_pengguna, 0) AS kk_pengguna,
         ST_AsMVTGeom(
           ST_Transform(ws.geom, 3857),
           tile_env.env_3857,
           4096,
           64,
           true
         ) AS geom
       FROM water_sources ws
       CROSS JOIN tile_env
       WHERE ws.deleted_at IS NULL
         AND ws.geom && tile_env.env_4326
       LIMIT 5000
     )
     SELECT ST_AsMVT(mvt_geom.*, 'sumber-air', 4096, 'geom') AS mvt
     FROM mvt_geom
     WHERE geom IS NOT NULL`,
    [tile.z, tile.x, tile.y]
  )
  return toBuffer(rows)
}

export async function queryParticipatoryMvt(
  db: SQL,
  tile: { z: number; x: number; y: number }
): Promise<Uint8Array> {
  const rows = await db.unsafe(
    `WITH tile_env AS (
       SELECT ST_TileEnvelope($1::int, $2::int, $3::int) AS env_3857,
              ST_Transform(ST_TileEnvelope($1::int, $2::int, $3::int), 4326) AS env_4326
     ),
     mvt_geom AS (
       SELECT
         pf.id::text AS feature_id,
         pf.category_kode,
         pc.nama AS kategori_nama,
         pc.warna,
         COALESCE(pf.dampak, '') AS dampak,
         COALESCE(pf.hazard_class, '') AS hazard_class,
         COALESCE(pf.kesesuaian, '') AS kesesuaian,
         COALESCE(pf.kk_terdampak, 0) AS kk_terdampak,
         pf.keterangan,
         replace(ST_GeometryType(pf.geom), 'ST_', '') AS geom_type,
         ST_AsMVTGeom(
           ST_Transform(pf.geom, 3857),
           tile_env.env_3857,
           4096,
           64,
           true
         ) AS geom
       FROM participatory_features pf
       JOIN participatory_categories pc ON pc.kode = pf.category_kode
       CROSS JOIN tile_env
       WHERE pf.status_validasi = 'valid'
         AND pf.deleted_at IS NULL
         AND pf.geom && tile_env.env_4326
       LIMIT 5000
     )
     SELECT ST_AsMVT(mvt_geom.*, 'partisipatif', 4096, 'geom') AS mvt
     FROM mvt_geom
     WHERE geom IS NOT NULL`,
    [tile.z, tile.x, tile.y]
  )
  return toBuffer(rows)
}

export async function queryRoadsMvt(
  db: SQL,
  tile: { z: number; x: number; y: number }
): Promise<Uint8Array> {
  const rows = await db.unsafe(
    `WITH tile_env AS (
       SELECT ST_TileEnvelope($1::int, $2::int, $3::int) AS env_3857,
              ST_Transform(ST_TileEnvelope($1::int, $2::int, $3::int), 4326) AS env_4326
     ),
     mvt_geom AS (
       SELECT
         re.id,
         re.nama,
         COALESCE(re.kelas, 'tanah') AS kelas,
         re.bisa_motor,
         COALESCE(re.panjang_m, 0) AS panjang_m,
         ST_AsMVTGeom(
           ST_Transform(re.geom, 3857),
           tile_env.env_3857,
           4096,
           64,
           true
         ) AS geom
       FROM road_edges re
       CROSS JOIN tile_env
       WHERE re.geom && tile_env.env_4326
       LIMIT 5000
     )
     SELECT ST_AsMVT(mvt_geom.*, 'jalan-desa', 4096, 'geom', 'id') AS mvt
     FROM mvt_geom
     WHERE geom IS NOT NULL`,
    [tile.z, tile.x, tile.y]
  )
  return toBuffer(rows)
}

export async function queryPrioritiesMvt(
  db: SQL,
  tile: { z: number; x: number; y: number }
): Promise<Uint8Array> {
  const rows = await db.unsafe(
    `WITH tile_env AS (
       SELECT ST_TileEnvelope($1::int, $2::int, $3::int) AS env_3857,
              ST_Transform(ST_TileEnvelope($1::int, $2::int, $3::int), 4326) AS env_4326
     ),
     latest_run AS (
       SELECT id FROM priority_runs
       WHERE status = 'terbit'
       ORDER BY published_at DESC
       LIMIT 1
     ),
     mvt_geom AS (
       SELECT
         au.id::text AS admin_unit_id,
         au.kode,
         au.nama,
         COALESCE(ps.kelas, 4) AS kelas_prioritas,
         COALESCE(ps.skor::double precision, 0) AS skor,
         COALESCE(ps.rekomendasi, '') AS rekomendasi,
         ST_AsMVTGeom(
           ST_Transform(au.geom, 3857),
           tile_env.env_3857,
           4096,
           64,
           true
         ) AS geom
       FROM admin_units au
       LEFT JOIN latest_run lr ON true
       LEFT JOIN priority_scores ps ON ps.run_id = lr.id AND ps.admin_unit_id = au.id
       CROSS JOIN tile_env
       WHERE au.level = 'dusun'
         AND au.geom IS NOT NULL
         AND au.geom && tile_env.env_4326
       LIMIT 5000
     )
     SELECT ST_AsMVT(mvt_geom.*, 'prioritas-dusun', 4096, 'geom') AS mvt
     FROM mvt_geom
     WHERE geom IS NOT NULL`,
    [tile.z, tile.x, tile.y]
  )
  return toBuffer(rows)
}
