import { zValidator } from '@hono/zod-validator'
import type { Context } from 'hono'
import { createFactory } from 'hono/factory'
import type { ReportListFilter } from '../entities/report'
import { getRlsFromContext } from '../middlewares/auth'
import { createPhotoUpload } from '../usecases/report/createPhotoUpload'
import {
  createPublicWebReport,
  uploadPublicWebReportPhoto,
} from '../usecases/report/createPublicWebReport'
import { listMyReports, listPublicReports, listReportQueue } from '../usecases/report/listReports'
import { savePhoto } from '../usecases/report/savePhoto'
import { screenSyncItems } from '../usecases/report/screenSyncItems'
import { syncReports } from '../usecases/report/syncReports'
import { changeReportStatus } from '../usecases/report/updateReportStatus'
import { parseBBoxParam } from '../utils/bbox'
import { decodeReportCursor } from '../utils/reportCursor'
import { fail, ok } from '../utils/response'
import { UUID_REGEX } from '../validators/common.validator'
import {
  listQueueQuerySchema,
  listReportsQuerySchema,
  photoPresignSchema,
  publicWebReportSchema,
  syncEnvelopeSchema,
  updateStatusSchema,
} from '../validators/report.validator'
import { zodErrorHook } from '../validators/zodErrorHook'

const factory = createFactory()

/** Membaca limit & cursor dari query; null bila cursor rusak. */
function pageFilter(query: { limit?: number; cursor?: string }): ReportListFilter | null {
  const cursor = query.cursor ? decodeReportCursor(query.cursor) : null
  if (query.cursor && !cursor) return null
  return { limit: query.limit ?? 25, cursor }
}

const invalidCursor = (c: Context) =>
  fail(c, 'INVALID_CURSOR', 'Parameter cursor tidak valid.', 400)

/** GET /reports — publik: laporan terverifikasi, lokasi dikaburkan, tanpa identitas pelapor. */
export const getPublicReports = factory.createHandlers(
  zValidator('query', listReportsQuerySchema, zodErrorHook),
  async (c) => {
    const query = c.req.valid('query')
    const filter = pageFilter(query)
    if (!filter) return invalidCursor(c)
    if (query.bbox) {
      const bbox = parseBBoxParam(query.bbox)
      if (!bbox) {
        return fail(c, 'INVALID_BBOX', 'Format bbox harus "minLng,minLat,maxLng,maxLat" (WGS84).', 400)
      }
      filter.bbox = bbox
    }
    if (query.severity) filter.severity = query.severity

    const page = await listPublicReports(filter)
    return ok(c, { items: page.items }, { limit: filter.limit, nextCursor: page.nextCursor })
  }
)

/** GET /reports/mine — warga: semua laporan miliknya beserta status & catatan admin. */
export const getMyReports = factory.createHandlers(
  zValidator('query', listReportsQuerySchema, zodErrorHook),
  async (c) => {
    const filter = pageFilter(c.req.valid('query'))
    if (!filter) return invalidCursor(c)
    const page = await listMyReports(filter, getRlsFromContext(c))
    return ok(c, { items: page.items }, { limit: filter.limit, nextCursor: page.nextCursor })
  }
)

/**
 * GET /reports/queue — admin: antrean verifikasi (default status terkirim; ?status=semua),
 * filter keparahan, dusun (adminUnitId), dan periode kejadian (from/to).
 */
export const getReportQueue = factory.createHandlers(
  zValidator('query', listQueueQuerySchema, zodErrorHook),
  async (c) => {
    const query = c.req.valid('query')
    const filter = pageFilter(query)
    if (!filter) return invalidCursor(c)
    const status = query.status === 'semua' ? null : (query.status ?? 'terkirim')
    if (query.severity) filter.severity = query.severity
    if (query.adminUnitId) filter.adminUnitId = query.adminUnitId
    if (query.from) filter.observedFrom = query.from
    if (query.to) filter.observedTo = query.to
    const page = await listReportQueue(filter, status, getRlsFromContext(c))
    return ok(c, { items: page.items }, { limit: filter.limit, nextCursor: page.nextCursor })
  }
)

/** POST /reports/sync — batch antrean offline app warga, idempoten via clientId. */
export const postSync = factory.createHandlers(
  zValidator('json', syncEnvelopeSchema, zodErrorHook),
  async (c) => {
    const rls = getRlsFromContext(c)
    const rawItems = c.req.valid('json').items
    const { validItems, rejected } = screenSyncItems(rawItems, rls)

    if (validItems.length === 0) {
      return fail(c, 'ALL_SYNC_ITEMS_INVALID', 'Seluruh laporan di dalam batch tidak valid.', 400, rejected)
    }

    const synced = await syncReports(validItems, rls)
    for (const clientId of synced.conflictClientIds) {
      rejected.push({
        index: rawItems.findIndex(
          (it) => typeof it === 'object' && it !== null && (it as { clientId?: unknown }).clientId === clientId
        ),
        clientId,
        code: 'CLIENT_ID_CONFLICT',
        message:
          'clientId ini sudah dipakai laporan lain atau laporan sudah diproses admin; buat laporan baru.',
      })
    }
    return ok(c, { syncedCount: synced.syncedCount, items: synced.items, rejected })
  }
)

/** PATCH /reports/:id/status — admin memverifikasi / menolak / menindaklanjuti laporan. */
export const patchStatus = factory.createHandlers(
  zValidator('json', updateStatusSchema, zodErrorHook),
  async (c) => {
    const id = c.req.param('id') ?? ''
    if (!UUID_REGEX.test(id)) {
      return fail(c, 'VALIDATION_ERROR', 'Parameter id harus berformat UUID yang valid.', 400)
    }
    const body = c.req.valid('json')
    const result = await changeReportStatus(
      {
        reportId: id,
        to: body.status,
        severity: body.severity,
        catatan: body.catatan ?? '',
      },
      getRlsFromContext(c)
    )
    if (result.status === 'not_found') {
      return fail(c, 'REPORT_NOT_FOUND', 'Laporan tidak ditemukan.', 404)
    }
    if (result.status === 'invalid_transition') {
      return fail(
        c,
        'INVALID_STATUS_TRANSITION',
        `Status "${result.from}" tidak bisa diubah menjadi "${body.status ?? result.from}". Pilihan: ${
          result.allowed.join(', ') || '(tidak ada, status final)'
        }.`,
        409
      )
    }
    return ok(c, { report: result.report })
  }
)

/** POST /reports/photo-presign — siapkan key & uploadUrl foto milik pengguna. */
export const postPhotoPresign = factory.createHandlers(
  zValidator('json', photoPresignSchema, zodErrorHook),
  async (c) => {
    const target = await createPhotoUpload({
      userId: c.get('auth').userId,
      contentType: c.req.valid('json').contentType,
    })
    return ok(c, target)
  }
)

/** PUT /reports/photo-upload?key=… — unggah foto (body biner) ke storage lewat backend. */
export const putPhoto = factory.createHandlers(async (c) => {
  const result = await savePhoto({
    key: c.req.query('key'),
    rls: getRlsFromContext(c),
    readBytes: async () => new Uint8Array(await c.req.arrayBuffer()),
  })

  if (result.status === 'invalid_key') {
    return fail(c, 'INVALID_STORAGE_KEY', 'Storage key foto tidak valid atau bukan milik Anda.', 400)
  }
  if (result.status === 'invalid_size') {
    return fail(c, 'INVALID_IMAGE_SIZE', 'Ukuran foto melebihi batas 10 MB.', 400)
  }
  if (result.status === 'invalid_magic_bytes') {
    return fail(c, 'INVALID_IMAGE_MAGIC_BYTES', 'File foto wajib berformat JPEG, PNG, atau WebP asli.', 400)
  }
  return ok(c, { uploadedBytes: result.uploadedBytes, key: result.key })
})

/** PUT /reports/public-photo-upload — unggah foto bukti laporan warga langsung dari WebGIS. */
export const putPublicWebPhoto = factory.createHandlers(async (c) => {
  const result = await uploadPublicWebReportPhoto(
    async () => new Uint8Array(await c.req.arrayBuffer())
  )
  if (result.status === 'invalid_size') {
    return fail(c, 'INVALID_IMAGE_SIZE', 'Ukuran foto maksimal 10 MB.', 400)
  }
  if (result.status === 'invalid_magic_bytes') {
    return fail(c, 'INVALID_IMAGE_MAGIC_BYTES', 'Foto wajib berformat JPEG, PNG, atau WebP asli.', 400)
  }
  return ok(c, { photoKey: result.photoKey, uploadedBytes: result.uploadedBytes })
})

/** POST /reports/public — kirim laporan kekeringan langsung dari WebGIS tanpa wajib login aplikasi. */
export const postPublicWebReport = factory.createHandlers(
  zValidator('json', publicWebReportSchema, zodErrorHook),
  async (c) => {
    const created = await createPublicWebReport(c.req.valid('json'), getRlsFromContext(c))
    return ok(c, { report: created }, undefined, 201)
  }
)
