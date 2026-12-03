import type { SQL } from 'bun'
import type { PriorityScoreItem, PriorityWeights } from '../entities/priority'

export interface DusunRawMetricsRow {
  admin_unit_id: string
  kode: string
  nama: string
  jumlah_kk: number | null
  status_kekeringan_dusun: string | null
  centroid_lng: number
  centroid_lat: number
  severe_reports: number
  total_reports: number
  bad_water_sources: number
  total_water_sources: number
  nearest_water_m: number | null
  high_participatory: number
}

export async function findPublishedPriorityRun(db: SQL): Promise<{
  runId: string
  bobot: PriorityWeights
  metodeKlasifikasi: 'natural_breaks' | 'kuantil'
  catatan: string
  publishedAt: string
  items: PriorityScoreItem[]
} | null> {
  const runRows = (await db.unsafe(
    `SELECT id, bobot, metode_klasifikasi, catatan, published_at
     FROM priority_runs
     WHERE status = 'terbit'
     ORDER BY published_at DESC
     LIMIT 1`
  )) as {
    id: string
    bobot: PriorityWeights | string
    metode_klasifikasi: 'natural_breaks' | 'kuantil'
    catatan: string
    published_at: string | Date
  }[]

  const run = runRows[0]
  if (!run) return null

  const bobot: PriorityWeights =
    typeof run.bobot === 'string' ? (JSON.parse(run.bobot) as PriorityWeights) : run.bobot

  const scoreRows = (await db.unsafe(
    `SELECT
       ps.admin_unit_id,
       au.kode,
       au.nama,
       au.jumlah_kk,
       (
         SELECT vf.properties->>'status_kekeringan'
         FROM vector_features vf
         JOIN spatial_layers sl ON sl.id = vf.layer_id
         WHERE sl.slug = 'batas-dusun-kemitir'
           AND vf.properties->>'kode_dusun' = au.kode
         LIMIT 1
       ) AS status_kekeringan_dusun,
       ps.komponen,
       ps.skor,
       ps.kelas,
       ps.rekomendasi,
       ST_X(ST_PointOnSurface(au.geom)) AS centroid_lng,
       ST_Y(ST_PointOnSurface(au.geom)) AS centroid_lat
     FROM priority_scores ps
     JOIN admin_units au ON au.id = ps.admin_unit_id
     WHERE ps.run_id = $1::uuid
     ORDER BY ps.kelas ASC, ps.skor DESC, au.kode ASC`,
    [run.id]
  )) as {
    admin_unit_id: string
    kode: string
    nama: string
    jumlah_kk: number | null
    status_kekeringan_dusun: string | null
    komponen: PriorityWeights | string
    skor: string | number
    kelas: number
    rekomendasi: string
    centroid_lng: number
    centroid_lat: number
  }[]

  return {
    runId: run.id,
    bobot,
    metodeKlasifikasi: run.metode_klasifikasi,
    catatan: run.catatan,
    publishedAt:
      run.published_at instanceof Date ? run.published_at.toISOString() : String(run.published_at),
    items: scoreRows.map((r) => ({
      adminUnitId: r.admin_unit_id,
      kode: r.kode,
      nama: r.nama,
      jumlahKk: r.jumlah_kk !== null ? Number(r.jumlah_kk) : null,
      statusKekeringanDusun: r.status_kekeringan_dusun,
      komponen:
        typeof r.komponen === 'string' ? (JSON.parse(r.komponen) as PriorityWeights) : r.komponen,
      skor: Number(r.skor),
      kelas: Number(r.kelas) as 1 | 2 | 3 | 4,
      rekomendasi: r.rekomendasi,
      centroidLng: Number(r.centroid_lng),
      centroidLat: Number(r.centroid_lat),
    })),
  }
}

export async function queryDusunMetricsForPriority(db: SQL): Promise<DusunRawMetricsRow[]> {
  const rows = (await db.unsafe(
    `SELECT
       au.id AS admin_unit_id,
       au.kode,
       au.nama,
       au.jumlah_kk,
       (
         SELECT vf.properties->>'status_kekeringan'
         FROM vector_features vf
         JOIN spatial_layers sl ON sl.id = vf.layer_id
         WHERE sl.slug = 'batas-dusun-kemitir'
           AND vf.properties->>'kode_dusun' = au.kode
         LIMIT 1
       ) AS status_kekeringan_dusun,
       ST_X(ST_PointOnSurface(au.geom)) AS centroid_lng,
       ST_Y(ST_PointOnSurface(au.geom)) AS centroid_lat,
       (
         SELECT COUNT(*)::int FROM drought_reports dr
         WHERE dr.admin_unit_id = au.id
           AND dr.deleted_at IS NULL
           AND dr.status IN ('diverifikasi', 'ditindaklanjuti', 'selesai')
           AND dr.severity IN ('siaga', 'awas')
       ) AS severe_reports,
       (
         SELECT COUNT(*)::int FROM drought_reports dr
         WHERE dr.admin_unit_id = au.id
           AND dr.deleted_at IS NULL
           AND dr.status IN ('diverifikasi', 'ditindaklanjuti', 'selesai')
       ) AS total_reports,
       (
         SELECT COUNT(*)::int FROM water_sources ws
         WHERE ws.admin_unit_id = au.id
           AND ws.deleted_at IS NULL
           AND ws.kondisi_terkini IN ('berkurang', 'kering', 'rusak')
       ) AS bad_water_sources,
       (
         SELECT COUNT(*)::int FROM water_sources ws
         WHERE ws.admin_unit_id = au.id
           AND ws.deleted_at IS NULL
       ) AS total_water_sources,
       (
         SELECT MIN(ST_DistanceSphere(ST_PointOnSurface(au.geom), ws.geom))
         FROM water_sources ws
         WHERE ws.deleted_at IS NULL
           AND COALESCE(ws.kondisi_terkini, 'baik') IN ('baik', 'berkurang')
       ) AS nearest_water_m,
       (
         SELECT COUNT(*)::int FROM participatory_features pf
         WHERE pf.status_validasi = 'valid'
           AND pf.deleted_at IS NULL
           AND pf.geom && au.geom
           AND ST_Intersects(au.geom, ST_PointOnSurface(pf.geom))
           AND COALESCE(pf.dampak, 'sedang') IN ('sedang', 'tinggi')
       ) AS high_participatory
     FROM admin_units au
     WHERE au.level = 'dusun'
     ORDER BY au.kode ASC`
  )) as DusunRawMetricsRow[]
  return rows
}

export async function savePriorityRun(
  db: SQL,
  params: {
    bobot: PriorityWeights
    metodeKlasifikasi: 'natural_breaks' | 'kuantil'
    status: 'simulasi' | 'terbit'
    catatan: string
    createdBy: string
    items: PriorityScoreItem[]
  }
): Promise<{ runId: string; publishedAt: string | null }> {
  const runRows = (await db.unsafe(
    `INSERT INTO priority_runs (bobot, unit_level, metode_klasifikasi, status, catatan, created_by, published_at)
     VALUES ($1::text::jsonb, 'dusun', $2, $3, $4, $5::uuid, CASE WHEN $3 = 'terbit' THEN NOW() ELSE NULL END)
     RETURNING id, published_at`,
    [JSON.stringify(params.bobot), params.metodeKlasifikasi, params.status, params.catatan, params.createdBy]
  )) as { id: string; published_at: string | Date | null }[]

  const runId = runRows[0]!.id
  for (const item of params.items) {
    await db.unsafe(
      `INSERT INTO priority_scores (run_id, admin_unit_id, komponen, skor, kelas, rekomendasi)
       VALUES ($1::uuid, $2::uuid, $3::text::jsonb, $4::numeric, $5::smallint, $6)`,
      [
        runId,
        item.adminUnitId,
        JSON.stringify(item.komponen),
        item.skor,
        item.kelas,
        item.rekomendasi,
      ]
    )
  }

  const pub = runRows[0]!.published_at
  return {
    runId,
    publishedAt: pub instanceof Date ? pub.toISOString() : pub ? String(pub) : null,
  }
}
