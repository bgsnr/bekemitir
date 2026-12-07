import type { SQL } from 'bun'
import {
  PUBLIC_REPORT_STATUSES,
  type DroughtSeverity,
  type JenisKondisi,
  type PublicReport,
  type ReportDetail,
  type ReportListFilter,
  type ReportStatus,
  type SyncReportInput,
} from '../entities/report'

interface ReportRow {
  id: string
  client_id: string
  jenis_kondisi: JenisKondisi
  severity: DroughtSeverity
  keterangan: string
  kk_terdampak: number | null
  status: ReportStatus
  observed_at: string | Date
  created_at: string | Date
  updated_at: string | Date
  lng: number
  lat: number
  photo_keys: string[] | null
  catatan_status?: string | null
  riwayat?: { dari: ReportStatus | null; ke: ReportStatus; catatan: string; waktu: string }[] | null
  dusun_id?: string | null
  dusun_kode?: string | null
  dusun_nama?: string | null
  reporter_id?: string | null
  reporter_name?: string | null
  pelapor_nama?: string | null
  pelapor_kontak?: string | null
  include_reporter?: boolean
}

const iso = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v))

function mapPublic(row: ReportRow): PublicReport {
  return {
    id: row.id,
    jenisKondisi: row.jenis_kondisi,
    severity: row.severity,
    keterangan: row.keterangan,
    kkTerdampak: row.kk_terdampak,
    status: row.status,
    observedAt: iso(row.observed_at),
    lng: Number(row.lng),
    lat: Number(row.lat),
    photoKeys: row.photo_keys ?? [],
  }
}

function mapDetail(row: ReportRow): ReportDetail {
  let reporter: ReportDetail['reporter'] = null
  if (row.reporter_id) {
    reporter = {
      id: row.reporter_id,
      name: row.reporter_name ?? '',
      ...(row.pelapor_kontak ? { contact: row.pelapor_kontak } : {}),
    }
  } else if (row.include_reporter) {
    reporter = {
      id: null,
      name: row.pelapor_nama?.trim() || 'Warga Desa (WebGIS)',
      ...(row.pelapor_kontak ? { contact: row.pelapor_kontak } : {}),
    }
  }

  return {
    ...mapPublic(row),
    clientId: row.client_id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    catatanStatus: row.catatan_status ?? null,
    riwayat: (row.riwayat ?? []).map((h) => ({ ...h, waktu: new Date(h.waktu).toISOString() })),
    dusun: row.dusun_id
      ? { id: row.dusun_id, kode: row.dusun_kode ?? '', nama: row.dusun_nama ?? '' }
      : null,
    reporter,
  }
}

// Foto ikut tersaring RLS tabel media (foto laporan yang tidak terlihat tidak ikut terbawa)
const PHOTO_KEYS_SQL = `ARRAY(SELECT m.storage_key FROM media m WHERE m.report_id = r.id
                              ORDER BY m.sort_order, m.created_at) AS photo_keys`
const LAST_NOTE_SQL = `(SELECT h.catatan FROM status_history h WHERE h.report_id = r.id
                        ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS catatan_status`
// Riwayat status lengkap (FR-REP-03) — tersaring RLS status_history (pemilik laporan & admin)
const HISTORY_SQL = `COALESCE((SELECT json_agg(json_build_object(
                          'dari', h.dari, 'ke', h.ke, 'catatan', h.catatan, 'waktu', h.created_at)
                        ORDER BY h.created_at, h.id)
                      FROM status_history h WHERE h.report_id = r.id), '[]'::json) AS riwayat`

/** Menambah syarat keyset pagination (observed_at DESC, id DESC); mengembalikan potongan WHERE. */
function cursorCondition(values: unknown[], filter: ReportListFilter): string | null {
  if (!filter.cursor) return null
  const pTime = values.push(filter.cursor.observedAt)
  const pId = values.push(filter.cursor.id)
  return `(r.observed_at, r.id) < ($${pTime}::timestamptz, $${pId}::uuid)`
}

/**
 * Laporan publik: hanya yang sudah diverifikasi, lokasi dikaburkan (geom_public), tanpa pelapor.
 * Filter status eksplisit (bukan hanya RLS) karena admin pun harus mendapat versi publik di sini.
 */
export async function findPublicReports(db: SQL, filter: ReportListFilter): Promise<PublicReport[]> {
  const values: unknown[] = [PUBLIC_REPORT_STATUSES]
  const conditions = ['r.status = ANY($1::text[])', 'r.deleted_at IS NULL']

  if (filter.bbox) {
    const [minLng, minLat, maxLng, maxLat] = filter.bbox
    const p = values.push(minLng, minLat, maxLng, maxLat)
    conditions.push(`r.geom_public && ST_MakeEnvelope($${p - 3}, $${p - 2}, $${p - 1}, $${p}, 4326)`)
  }
  if (filter.severity) {
    conditions.push(`r.severity = $${values.push(filter.severity)}`)
  }
  const cursor = cursorCondition(values, filter)
  if (cursor) conditions.push(cursor)
  const pLimit = values.push(filter.limit)

  const rows = await db.unsafe(
    `SELECT r.id, r.client_id, r.jenis_kondisi, r.severity, r.keterangan, r.kk_terdampak, r.status,
            r.observed_at, r.created_at, r.updated_at,
            ST_X(r.geom_public) AS lng, ST_Y(r.geom_public) AS lat, ${PHOTO_KEYS_SQL}
     FROM drought_reports r
     WHERE ${conditions.join(' AND ')}
     ORDER BY r.observed_at DESC, r.id DESC
     LIMIT $${pLimit}`,
    values
  )
  return (rows as ReportRow[]).map(mapPublic)
}

/**
 * Laporan lengkap (lokasi asli, dusun, riwayat status). `ownerId` = hanya milik pelapor itu;
 * `status` = saring status (antrean admin); `ids` = laporan tertentu (hasil sync).
 * Filter keparahan, dusun, dan periode diambil dari `filter` (FR-REP-04).
 */
export async function findReportDetails(
  db: SQL,
  params: {
    ownerId?: string
    status?: ReportStatus
    ids?: string[]
    includeReporter: boolean
    filter: ReportListFilter
  }
): Promise<ReportDetail[]> {
  const values: unknown[] = []
  const conditions = ['r.deleted_at IS NULL']
  if (params.ownerId) conditions.push(`r.user_id = $${values.push(params.ownerId)}::uuid`)
  if (params.status) conditions.push(`r.status = $${values.push(params.status)}`)
  if (params.ids) conditions.push(`r.id = ANY($${values.push(params.ids)}::uuid[])`)
  const { severity, adminUnitId, observedFrom, observedTo } = params.filter
  if (severity) conditions.push(`r.severity = $${values.push(severity)}`)
  if (adminUnitId) conditions.push(`r.admin_unit_id = $${values.push(adminUnitId)}::uuid`)
  if (observedFrom) conditions.push(`r.observed_at >= $${values.push(observedFrom)}::timestamptz`)
  if (observedTo) conditions.push(`r.observed_at <= $${values.push(observedTo)}::timestamptz`)
  const cursor = cursorCondition(values, params.filter)
  if (cursor) conditions.push(cursor)
  const pLimit = values.push(params.filter.limit)

  const rows = await db.unsafe(
    `SELECT r.id, r.client_id, r.jenis_kondisi, r.severity, r.keterangan, r.kk_terdampak, r.status,
            r.observed_at, r.created_at, r.updated_at,
            ST_X(r.geom) AS lng, ST_Y(r.geom) AS lat, ${PHOTO_KEYS_SQL}, ${LAST_NOTE_SQL},
            ${HISTORY_SQL}, au.id AS dusun_id, au.kode AS dusun_kode, au.nama AS dusun_nama
            ${
              params.includeReporter
                ? ', true AS include_reporter, u.id AS reporter_id, u.name AS reporter_name, r.pelapor_nama, r.pelapor_kontak'
                : ''
            }
     FROM drought_reports r
     LEFT JOIN admin_units au ON au.id = r.admin_unit_id
     ${params.includeReporter ? 'LEFT JOIN users u ON u.id = r.user_id' : ''}
     WHERE ${conditions.join(' AND ')}
     ORDER BY r.observed_at DESC, r.id DESC
     LIMIT $${pLimit}`,
    values
  )
  return (rows as ReportRow[]).map(mapDetail)
}

/**
 * Upsert batch set-based (UNNEST) — idempoten via client_id:
 * - client_id baru → laporan baru berstatus 'terkirim';
 * - client_id sama milik pelapor yang sama & masih 'terkirim' → diperbarui bila observed_at lebih baru;
 * - client_id milik orang lain / sudah diproses admin → dilewati (WHERE), dilaporkan pemanggil.
 */
export async function upsertReports(
  db: SQL,
  items: readonly SyncReportInput[],
  userId: string
): Promise<{ id: string; clientId: string; inserted: boolean }[]> {
  const rows = await db.unsafe(
    `INSERT INTO drought_reports (
       client_id, user_id, jenis_kondisi, severity, keterangan, kk_terdampak, observed_at, geom
     )
     SELECT u.client_id, $1::uuid, u.jenis_kondisi, u.severity, u.keterangan, u.kk_terdampak,
            u.observed_at::timestamptz, ST_SetSRID(ST_MakePoint(u.lng, u.lat), 4326)
     FROM UNNEST($2::uuid[], $3::text[], $4::text[], $5::text[], $6::int[], $7::text[],
                 $8::float8[], $9::float8[])
       AS u(client_id, jenis_kondisi, severity, keterangan, kk_terdampak, observed_at, lng, lat)
     ON CONFLICT (client_id) DO UPDATE SET
       jenis_kondisi = CASE WHEN EXCLUDED.observed_at >= drought_reports.observed_at THEN EXCLUDED.jenis_kondisi ELSE drought_reports.jenis_kondisi END,
       severity = CASE WHEN EXCLUDED.observed_at >= drought_reports.observed_at THEN EXCLUDED.severity ELSE drought_reports.severity END,
       keterangan = CASE WHEN EXCLUDED.observed_at >= drought_reports.observed_at THEN EXCLUDED.keterangan ELSE drought_reports.keterangan END,
       kk_terdampak = CASE WHEN EXCLUDED.observed_at >= drought_reports.observed_at THEN EXCLUDED.kk_terdampak ELSE drought_reports.kk_terdampak END,
       geom = CASE WHEN EXCLUDED.observed_at >= drought_reports.observed_at THEN EXCLUDED.geom ELSE drought_reports.geom END,
       observed_at = GREATEST(EXCLUDED.observed_at, drought_reports.observed_at)
     WHERE drought_reports.user_id = $1::uuid AND drought_reports.status = 'terkirim'
     RETURNING id, client_id, (xmax = 0) AS inserted`,
    [
      userId,
      items.map((it) => it.clientId),
      items.map((it) => it.jenisKondisi),
      items.map((it) => it.severity),
      items.map((it) => it.keterangan ?? ''),
      items.map((it) => it.kkTerdampak ?? null),
      items.map((it) => it.observedAt),
      items.map((it) => it.lng),
      items.map((it) => it.lat),
    ]
  )
  return (rows as { id: string; client_id: string; inserted: boolean }[]).map((r) => ({
    id: r.id,
    clientId: r.client_id,
    inserted: r.inserted,
  }))
}

/** Riwayat status pertama ("terkirim") untuk laporan yang baru dibuat. */
export async function insertInitialStatusHistory(
  db: SQL,
  reportIds: readonly string[],
  userId: string
): Promise<void> {
  if (reportIds.length === 0) return
  await db.unsafe(
    `INSERT INTO status_history (report_id, dari, ke, oleh)
     SELECT id, NULL, 'terkirim', $2::uuid FROM UNNEST($1::uuid[]) AS t(id)`,
    [reportIds, userId]
  )
}

/** Status & keparahan laporan saat ini, dikunci untuk diubah dalam transaksi yang sama. */
export async function lockReportForModeration(
  db: SQL,
  reportId: string
): Promise<{ status: ReportStatus; severity: DroughtSeverity } | null> {
  const rows = (await db.unsafe(
    `SELECT status, severity FROM drought_reports WHERE id = $1::uuid AND deleted_at IS NULL FOR UPDATE`,
    [reportId]
  )) as { status: ReportStatus; severity: DroughtSeverity }[]
  return rows[0] ?? null
}

export async function lockReportStatus(db: SQL, reportId: string): Promise<ReportStatus | null> {
  const row = await lockReportForModeration(db, reportId)
  return row?.status ?? null
}

export async function updateReportStatus(
  db: SQL,
  params: {
    reportId: string
    from: ReportStatus
    to: ReportStatus
    severity?: DroughtSeverity
    adminId: string
    catatan: string
  }
): Promise<void> {
  await db.unsafe(
    `UPDATE drought_reports
     SET status = $2,
         severity = COALESCE($3, severity)
     WHERE id = $1::uuid`,
    [params.reportId, params.to, params.severity ?? null]
  )
  await db.unsafe(
    `INSERT INTO status_history (report_id, dari, ke, oleh, catatan)
     VALUES ($1::uuid, $2, $3, $4::uuid, $5)`,
    [params.reportId, params.from, params.to, params.adminId, params.catatan]
  )
}

/** Refresh ringkasan (mv_drought_summaries & mv_dashboard) lewat fungsi SECURITY DEFINER. */
export async function refreshReportSummaries(db: SQL): Promise<void> {
  await db.unsafe(`SELECT refresh_ringkasan_laporan()`)
}
