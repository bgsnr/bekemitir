import { PUBLIC_WEB_REPORT_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { DroughtSeverity, JenisKondisi } from '../../entities/report'
import { withPgRls } from '../../infrastructure/database/client'
import { putObject } from '../../infrastructure/storage/objectStorage'
import { refreshReportSummaries } from '../../repositories/report.repository'
import { isValidImageMagicBytes } from '../../utils/uploadGuard'

const MAX_PHOTO_BYTES = 10 * 1024 * 1024

function detectMimeAndExt(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (!isValidImageMagicBytes(bytes)) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { mime: 'image/jpeg', ext: 'jpg' }
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return { mime: 'image/png', ext: 'png' }
  return { mime: 'image/webp', ext: 'webp' }
}

/** Mengunggah foto bukti laporan warga dari WebGIS publik (tertutup bagi publik sampai diverifikasi admin). */
export async function uploadPublicWebReportPhoto(
  readBytes: () => Promise<Uint8Array>
): Promise<
  | { status: 'invalid_size' }
  | { status: 'invalid_magic_bytes' }
  | { status: 'ok'; photoKey: string; uploadedBytes: number }
> {
  const bytes = await readBytes()
  if (bytes.byteLength < 12 || bytes.byteLength > MAX_PHOTO_BYTES) {
    return { status: 'invalid_size' }
  }
  const detected = detectMimeAndExt(bytes)
  if (!detected) return { status: 'invalid_magic_bytes' }

  const photoKey = `photos/web/${crypto.randomUUID()}.${detected.ext}`
  await putObject(photoKey, new Uint8Array(bytes))

  await withPgRls(PUBLIC_WEB_REPORT_RLS_CONTEXT, async (tx) => {
    await tx.unsafe(
      `INSERT INTO media (storage_key, mime, size_bytes, uploaded_by, confirmed_at)
       VALUES ($1, $2, $3, NULL, NOW())
       ON CONFLICT (storage_key) DO NOTHING`,
      [photoKey, detected.mime, bytes.byteLength]
    )
  })

  return { status: 'ok', photoKey, uploadedBytes: bytes.byteLength }
}

/** Menyimpan laporan kekeringan langsung dari WebGIS (warga tanpa akun maupun petugas yang sudah login). */
export async function createPublicWebReport(
  input: {
    jenisKondisi: JenisKondisi
    severity: DroughtSeverity
    keterangan: string
    kkTerdampak?: number
    lng: number
    lat: number
    pelaporNama?: string
    pelaporKontak?: string
    photoKey?: string
  },
  callerRls: RlsContext
): Promise<{ id: string; status: 'terkirim' }> {
  const isAuthUser = callerRls.role === 'warga' || callerRls.role === 'admin'
  const effectiveRls = isAuthUser ? callerRls : PUBLIC_WEB_REPORT_RLS_CONTEXT
  const userIdParam = isAuthUser ? callerRls.userId : null
  const clientId = crypto.randomUUID()

  return withPgRls(effectiveRls, async (tx) => {
    const rows = (await tx.unsafe(
      `INSERT INTO drought_reports (
         client_id, user_id, jenis_kondisi, severity, keterangan, kk_terdampak,
         pelapor_nama, pelapor_kontak, observed_at, geom
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5, $6,
         $7, $8, NOW(), ST_SetSRID(ST_MakePoint($9, $10), 4326)
       )
       RETURNING id`,
      [
        clientId,
        userIdParam,
        input.jenisKondisi,
        input.severity,
        input.keterangan.trim(),
        input.kkTerdampak ?? null,
        input.pelaporNama?.trim() || null,
        input.pelaporKontak?.trim() || null,
        input.lng,
        input.lat,
      ]
    )) as { id: string }[]

    const reportId = rows[0]!.id

    await tx.unsafe(
      `INSERT INTO status_history (report_id, dari, ke, oleh, catatan)
       VALUES ($1::uuid, NULL, 'terkirim', $2::uuid, 'Laporan dikirim lewat WebGIS Desa Kemitir')`,
      [reportId, userIdParam]
    )

    if (input.photoKey) {
      await tx.unsafe(
        `UPDATE media
         SET report_id = $1::uuid, sort_order = 0
         WHERE storage_key = $2 AND uploaded_by IS NULL AND report_id IS NULL`,
        [reportId, input.photoKey]
      )
    }

    await refreshReportSummaries(tx)
    return { id: reportId, status: 'terkirim' }
  })
}
