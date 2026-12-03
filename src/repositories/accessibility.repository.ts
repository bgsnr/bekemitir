import type { SQL } from 'bun'
import type { AccessibilityOverview } from '../entities/accessibility'

export async function queryAccessibilityOverview(db: SQL): Promise<AccessibilityOverview> {
  const classRows = (await db.unsafe(
    `SELECT
       COALESCE(kelas, 'tidak_diketahui') AS kelas,
       COUNT(*)::int AS segmen_count,
       COALESCE(SUM(COALESCE(panjang_m, ST_Length(geom::geography))), 0)::double precision AS total_panjang_m,
       COUNT(*) FILTER (WHERE bisa_motor)::int AS bisa_motor_count
     FROM road_edges
     GROUP BY 1
     ORDER BY total_panjang_m DESC`
  )) as {
    kelas: string
    segmen_count: number
    total_panjang_m: number
    bisa_motor_count: number
  }[]

  let totalSegmenJalan = 0
  let totalPanjangM = 0
  let totalMotor = 0
  const byKelas = classRows.map((r) => {
    const seg = Number(r.segmen_count)
    const len = Number(r.total_panjang_m)
    const mtr = Number(r.bisa_motor_count)
    totalSegmenJalan += seg
    totalPanjangM += len
    totalMotor += mtr
    return {
      kelas: r.kelas,
      segmenCount: seg,
      totalPanjangM: Math.round(len),
      bisaMotorCount: mtr,
    }
  })

  const reachRows = (await db.unsafe(
    `SELECT
       au.id AS admin_unit_id,
       au.kode,
       au.nama,
       ST_X(ST_PointOnSurface(au.geom)) AS centroid_lng,
       ST_Y(ST_PointOnSurface(au.geom)) AS centroid_lat,
       nw.nama AS nearest_nama,
       nw.jenis AS nearest_jenis,
       nw.kondisi_terkini AS nearest_kondisi,
       nw.jarak_m
     FROM admin_units au
     LEFT JOIN LATERAL (
       SELECT
         ws.nama,
         ws.jenis,
         ws.kondisi_terkini,
         ROUND(ST_DistanceSphere(ST_PointOnSurface(au.geom), ws.geom)::numeric, 0)::int AS jarak_m
       FROM water_sources ws
       WHERE ws.deleted_at IS NULL
       ORDER BY ST_DistanceSphere(ST_PointOnSurface(au.geom), ws.geom) ASC
       LIMIT 1
     ) nw ON true
     WHERE au.level = 'dusun'
     ORDER BY au.kode ASC`
  )) as {
    admin_unit_id: string
    kode: string
    nama: string
    centroid_lng: number
    centroid_lat: number
    nearest_nama: string | null
    nearest_jenis: string | null
    nearest_kondisi: string | null
    jarak_m: number | null
  }[]

  return {
    totalSegmenJalan,
    totalPanjangKm: Number((totalPanjangM / 1000).toFixed(2)),
    bisaMotorPersen:
      totalSegmenJalan > 0 ? Number(((totalMotor / totalSegmenJalan) * 100).toFixed(1)) : null,
    byKelas,
    jangkauanSumberAirPerDusun: reachRows.map((r) => ({
      adminUnitId: r.admin_unit_id,
      kode: r.kode,
      nama: r.nama,
      nearestSourceNama: r.nearest_nama,
      nearestSourceJenis: r.nearest_jenis,
      nearestSourceKondisi: r.nearest_kondisi,
      jarakMeter: r.jarak_m !== null ? Number(r.jarak_m) : null,
      centroidLng: Number(r.centroid_lng),
      centroidLat: Number(r.centroid_lat),
    })),
  }
}
