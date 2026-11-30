import type { RlsContext } from '../../entities/auth'
import type { MapConfigPayload, UpdateMapSettingsPatch } from '../../entities/mapConfig'
import { invalidateMapSettingsCache } from '../../infrastructure/cache/mapSettingsCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  ensureDefaultMapSettings,
  updateMapSettingsRow,
} from '../../repositories/mapSettings.repository'
import { getMapConfig } from './getMapConfig'

/**
 * Memperbarui konfigurasi Peta 3D (Khusus Admin) — memungkinkan transisi live
 * dari Opsi A (external_dem) ke Opsi B (pmtiles_dtm + orthophoto drone di storage).
 */
export async function updateMapSettings(
  patch: UpdateMapSettingsPatch,
  rls: RlsContext
): Promise<MapConfigPayload> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  await withPgRls(rls, async (tx) => {
    await ensureDefaultMapSettings(tx)
    await updateMapSettingsRow(tx, patch, rls.userId)
  })

  invalidateMapSettingsCache()
  return getMapConfig(rls)
}
