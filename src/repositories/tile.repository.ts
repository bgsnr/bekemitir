import type { SQL } from 'bun'

function toBuffer(rows: unknown): Uint8Array {
  const mvtRaw = (rows as { mvt?: unknown }[] | undefined)?.[0]?.mvt
  return mvtRaw ? new Uint8Array(mvtRaw as ArrayBufferLike) : new Uint8Array(0)
}

/**
 * MVT satu layer vektor: filter GiST (&&) terhadap ST_TileEnvelope sebelum ST_AsMVTGeom,
 * dibatasi 5000 fitur per tile. Atribut JSONB `properties` menjadi tag MVT.
 */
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

/**
 * MVT layer dinamis `laporan`: laporan warga yang SUDAH diverifikasi, memakai lokasi publik yang
 * dikaburkan (geom_public), tanpa identitas pelapor.
 */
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
