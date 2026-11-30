import type { RlsContext } from '../../entities/auth'
import type { RejectedSyncItem, SyncReportInput } from '../../entities/report'
import { isValidPhotoKeyForUser } from '../../utils/uploadGuard'
import { reportItemSchema } from '../../validators/report.validator'

/**
 * Menyaring item batch sync satu per satu ("poison pill isolation"): item rusak masuk `rejected`
 * tanpa menggagalkan item lain di antrean offline.
 * Aturan: skema valid, bukan koordinat Null Island (0,0), semua foto milik pengirim.
 */
export function screenSyncItems(
  rawItems: readonly unknown[],
  rls: RlsContext
): { validItems: SyncReportInput[]; rejected: RejectedSyncItem[] } {
  const validItems: SyncReportInput[] = []
  const rejected: RejectedSyncItem[] = []

  for (let i = 0; i < rawItems.length; i++) {
    const rawItem = rawItems[i]
    const rawClientId =
      typeof rawItem === 'object' &&
      rawItem !== null &&
      typeof (rawItem as { clientId?: unknown }).clientId === 'string'
        ? (rawItem as { clientId: string }).clientId
        : null

    const parsed = reportItemSchema.safeParse(rawItem)
    if (!parsed.success) {
      rejected.push({
        index: i,
        clientId: rawClientId,
        code: 'INVALID_REPORT_ITEM',
        message: parsed.error.issues.map((iss) => iss.message).join('; '),
      })
      continue
    }
    const item = parsed.data

    // Tolak koordinat (0, 0) Null Island akibat kegagalan lock GPS
    if (Math.abs(item.lng) < 1e-5 && Math.abs(item.lat) < 1e-5) {
      rejected.push({
        index: i,
        clientId: item.clientId,
        code: 'INVALID_GPS_NULL_ISLAND',
        message: 'Koordinat (0, 0) ditolak karena indikasi kegagalan sensor GPS.',
      })
      continue
    }

    const photoKeys = item.photoKeys ?? []
    if (photoKeys.some((key) => !isValidPhotoKeyForUser(key, rls.userId, false))) {
      rejected.push({
        index: i,
        clientId: item.clientId,
        code: 'INVALID_PHOTO_KEY',
        message: 'Ada foto yang tidak valid atau bukan milik akun Anda.',
      })
      continue
    }

    validItems.push(item)
  }

  return { validItems, rejected }
}
