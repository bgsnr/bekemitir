import type { SQL } from 'bun'
import type {
  CreateParticipatoryInput,
  DampakPartisipatif,
  DusunConcordanceItem,
  KesesuaianAncaman,
  ParticipatoryCategory,
  ParticipatoryFeatureItem,
  StatusValidasiPartisipatif,
} from '../entities/participatory'
import type { GeoJsonGeometry } from '../utils/geojson'

interface CategoryRow {
  kode: string
  nama: string
  geometri_diizinkan: ('Point' | 'LineString' | 'Polygon')[] | string
  terkait_dampak: boolean
  ikon: string
  warna: string
  display_order: number
}

interface FeatureRow {
  id: string
  client_id: string
  category_kode: string
  category_nama: string
  category_warna: string
  keterangan: string
  dampak: DampakPartisipatif | null
  kk_terdampak: number | null
  status_validasi: StatusValidasiPartisipatif
  catatan_validator: string | null
  hazard_class: 'rendah' | 'sedang' | 'tinggi' | null
  kesesuaian: KesesuaianAncaman | null
  admin_unit_id: string | null
  dusun_nama: string | null
  geom_type: 'Point' | 'LineString' | 'Polygon'
  geom_json: string | GeoJsonGeometry
  centroid_lng: number
  centroid_lat: number
  photo_keys: string[] | string | null
  observed_at: string | Date
  updated_at: string | Date
  reporter_name: string | null
}

function parsePgArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw === 'string' && raw.startsWith('{') && raw.endsWith('}')) {
    const inner = raw.slice(1, -1)
    return inner ? inner.split(',').map((s) => s.replace(/^"|"$/g, '')) : []
  }
  return []
}

function mapFeature(r: FeatureRow): ParticipatoryFeatureItem {
  const geom: GeoJsonGeometry =
    typeof r.geom_json === 'string' ? (JSON.parse(r.geom_json) as GeoJsonGeometry) : r.geom_json
  return {
    id: r.id,
    clientId: r.client_id,
    categoryKode: r.category_kode,
    categoryNama: r.category_nama,
    categoryWarna: r.category_warna,
    keterangan: r.keterangan,
    dampak: r.dampak,
    kkTerdampak: r.kk_terdampak !== null ? Number(r.kk_terdampak) : null,
    statusValidasi: r.status_validasi,
    catatanValidator: r.catatan_validator,
    hazardClass: r.hazard_class,
    kesesuaian: r.kesesuaian,
    adminUnitId: r.admin_unit_id,
    dusunNama: r.dusun_nama,
    geometryType: r.geom_type,
    geometry: geom,
    centroidLng: Number(r.centroid_lng),
    centroidLat: Number(r.centroid_lat),
    photoKeys: parsePgArray(r.photo_keys),
    observedAt: r.observed_at instanceof Date ? r.observed_at.toISOString() : String(r.observed_at),
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    reporterName: r.reporter_name,
  }
}

export async function findParticipatoryCategories(db: SQL): Promise<ParticipatoryCategory[]> {
  const rows = (await db.unsafe(
    `SELECT kode, nama, geometri_diizinkan, terkait_dampak, ikon, warna, display_order
     FROM participatory_categories
     WHERE is_active = true
     ORDER BY display_order ASC, kode ASC`
  )) as CategoryRow[]
  return rows.map((r) => ({
    kode: r.kode,
    nama: r.nama,
    geometriDiizinkan: parsePgArray(r.geometri_diizinkan) as ('Point' | 'LineString' | 'Polygon')[],
    terkaitDampak: r.terkait_dampak,
    ikon: r.ikon,
    warna: r.warna,
    displayOrder: Number(r.display_order),
  }))
}

export async function findPublicParticipatoryFeatures(
  db: SQL,
  filter: { category?: string; kesesuaian?: KesesuaianAncaman }
): Promise<ParticipatoryFeatureItem[]> {
  const rows = (await db.unsafe(
    `SELECT
       pf.id, pf.client_id, pf.category_kode,
       pc.nama AS category_nama, pc.warna AS category_warna,
       pf.keterangan, pf.dampak, pf.kk_terdampak,
       pf.status_validasi, pf.catatan_validator,
       pf.hazard_class, pf.kesesuaian,
       pf.admin_unit_id, au.nama AS dusun_nama,
       replace(ST_GeometryType(pf.geom), 'ST_', '') AS geom_type,
       ST_AsGeoJSON(pf.geom) AS geom_json,
       ST_X(ST_PointOnSurface(pf.geom)) AS centroid_lng,
       ST_Y(ST_PointOnSurface(pf.geom)) AS centroid_lat,
       COALESCE(
         ARRAY(SELECT m.storage_key FROM media m WHERE m.participatory_id = pf.id ORDER BY m.sort_order ASC),
         ARRAY[]::text[]
       ) AS photo_keys,
       pf.observed_at, pf.updated_at,
       NULL::text AS reporter_name
     FROM participatory_features pf
     JOIN participatory_categories pc ON pc.kode = pf.category_kode
     LEFT JOIN admin_units au ON au.id = pf.admin_unit_id
     WHERE pf.status_validasi = 'valid'
       AND pf.deleted_at IS NULL
       AND ($1::text IS NULL OR pf.category_kode = $1)
       AND ($2::text IS NULL OR pf.kesesuaian = $2)
     ORDER BY pf.observed_at DESC
     LIMIT 200`,
    [filter.category ?? null, filter.kesesuaian ?? null]
  )) as FeatureRow[]
  return rows.map(mapFeature)
}

export async function findAdminParticipatoryQueue(
  db: SQL,
  statusFilter: string | null
): Promise<ParticipatoryFeatureItem[]> {
  const rows = (await db.unsafe(
    `SELECT
       pf.id, pf.client_id, pf.category_kode,
       pc.nama AS category_nama, pc.warna AS category_warna,
       pf.keterangan, pf.dampak, pf.kk_terdampak,
       pf.status_validasi, pf.catatan_validator,
       pf.hazard_class, pf.kesesuaian,
       pf.admin_unit_id, au.nama AS dusun_nama,
       replace(ST_GeometryType(pf.geom), 'ST_', '') AS geom_type,
       ST_AsGeoJSON(pf.geom) AS geom_json,
       ST_X(ST_PointOnSurface(pf.geom)) AS centroid_lng,
       ST_Y(ST_PointOnSurface(pf.geom)) AS centroid_lat,
       COALESCE(
         ARRAY(SELECT m.storage_key FROM media m WHERE m.participatory_id = pf.id ORDER BY m.sort_order ASC),
         ARRAY[]::text[]
       ) AS photo_keys,
       pf.observed_at, pf.updated_at,
       u.name AS reporter_name
     FROM participatory_features pf
     JOIN participatory_categories pc ON pc.kode = pf.category_kode
     LEFT JOIN admin_units au ON au.id = pf.admin_unit_id
     LEFT JOIN users u ON u.id = pf.user_id
     WHERE pf.deleted_at IS NULL
       AND ($1::text IS NULL OR pf.status_validasi = $1)
     ORDER BY pf.created_at DESC
     LIMIT 200`,
    [statusFilter]
  )) as FeatureRow[]
  return rows.map(mapFeature)
}

export async function findDusunConcordance(db: SQL): Promise<DusunConcordanceItem[]> {
  const rows = (await db.unsafe(
    `SELECT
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
     GROUP BY au.id, au.kode, au.nama
     ORDER BY au.kode ASC`
  )) as {
    admin_unit_id: string
    kode: string
    nama: string
    total_dinilai: number
    jumlah_sesuai: number
    jumlah_underestimated: number
    jumlah_perlu_verifikasi: number
    persen_sesuai: string | number | null
  }[]
  return rows.map((r) => ({
    adminUnitId: r.admin_unit_id,
    kode: r.kode,
    nama: r.nama,
    totalDinilai: Number(r.total_dinilai),
    jumlahSesuai: Number(r.jumlah_sesuai),
    jumlahUnderestimated: Number(r.jumlah_underestimated),
    jumlahPerluVerifikasi: Number(r.jumlah_perlu_verifikasi),
    persenSesuai: r.persen_sesuai !== null ? Number(r.persen_sesuai) : null,
  }))
}

export async function insertParticipatoryFeature(
  db: SQL,
  input: CreateParticipatoryInput,
  userId: string
): Promise<ParticipatoryFeatureItem> {
  const clientId = input.clientId ?? crypto.randomUUID()
  const statusValidasi = input.statusValidasi ?? 'valid'
  // RLS participatory_insert hanya mengizinkan status draf/menunggu_validasi saat INSERT,
  // lalu admin dapat memvalidasi lewat UPDATE pada transaksi yang sama.
  const insertedRows = (await db.unsafe(
    `INSERT INTO participatory_features (
       client_id, user_id, category_kode, keterangan, dampak, kk_terdampak,
       status_validasi, observed_at, geom
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4, $5, $6,
       'menunggu_validasi', COALESCE($7::timestamptz, NOW()),
       ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON($8), 4326))
     )
     RETURNING id`,
    [
      clientId,
      userId,
      input.categoryKode,
      input.keterangan,
      input.dampak ?? null,
      input.kkTerdampak ?? null,
      input.observedAt ?? null,
      JSON.stringify(input.geometry),
    ]
  )) as { id: string }[]

  const id = insertedRows[0]!.id
  if (statusValidasi === 'valid') {
    await db.unsafe(
      `UPDATE participatory_features
       SET status_validasi = 'valid', validated_by = $2::uuid, validated_at = NOW()
       WHERE id = $1::uuid`,
      [id, userId]
    )
  }

  await db.unsafe(`SELECT hitung_kesesuaian_partisipatif($1::uuid)`, [id])
  const all = await findAdminParticipatoryQueue(db, null)
  return all.find((it) => it.id === id)!
}

export async function validateParticipatoryById(
  db: SQL,
  id: string,
  statusValidasi: 'valid' | 'perlu_revisi' | 'ditolak',
  catatanValidator: string,
  validatorId: string
): Promise<ParticipatoryFeatureItem | null> {
  const updated = (await db.unsafe(
    `UPDATE participatory_features
     SET status_validasi = $2,
         catatan_validator = $3,
         validated_by = $4::uuid,
         validated_at = NOW()
     WHERE id = $1::uuid AND deleted_at IS NULL
     RETURNING id`,
    [id, statusValidasi, catatanValidator, validatorId]
  )) as { id: string }[]

  if (!updated[0]) return null
  await db.unsafe(`SELECT hitung_kesesuaian_partisipatif($1::uuid)`, [id])
  const all = await findAdminParticipatoryQueue(db, null)
  return all.find((it) => it.id === id) ?? null
}
