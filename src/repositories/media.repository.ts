import type { SQL } from 'bun'

/** Mencatat foto yang baru diunggah (belum ditautkan ke laporan). Unggah ulang key sama = abaikan. */
export async function insertUploadedPhoto(
  db: SQL,
  params: { storageKey: string; mime: string; sizeBytes: number; uploadedBy: string }
): Promise<void> {
  await db.unsafe(
    `INSERT INTO media (storage_key, mime, size_bytes, uploaded_by, confirmed_at)
     VALUES ($1, $2, $3, $4::uuid, NOW())
     ON CONFLICT (storage_key) DO NOTHING`,
    [params.storageKey, params.mime, params.sizeBytes, params.uploadedBy]
  )
}

/**
 * Menautkan foto milik pengunggah ke laporannya (set-based). Hanya foto yang belum ditautkan;
 * urutan foto dalam laporan mengikuti urutan key yang dikirim.
 */
export async function attachPhotosToReports(
  db: SQL,
  links: readonly { storageKey: string; reportId: string; sortOrder: number }[],
  uploadedBy: string
): Promise<void> {
  if (links.length === 0) return
  await db.unsafe(
    `UPDATE media m
     SET report_id = l.report_id, sort_order = l.sort_order
     FROM UNNEST($1::text[], $2::uuid[], $3::smallint[]) AS l(storage_key, report_id, sort_order)
     WHERE m.storage_key = l.storage_key AND m.uploaded_by = $4::uuid AND m.report_id IS NULL`,
    [
      links.map((l) => l.storageKey),
      links.map((l) => l.reportId),
      links.map((l) => l.sortOrder),
      uploadedBy,
    ]
  )
}
