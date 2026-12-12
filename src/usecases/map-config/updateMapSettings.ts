import type { RlsContext } from '../../entities/auth'
import type { MapConfigPayload, UpdateMapSettingsPatch } from '../../entities/mapConfig'
import { withPgRls } from '../../infrastructure/database/client'
import {
  ensureDefaultMapSettings,
  updateMapSettingsRow,
} from '../../repositories/mapSettings.repository'
import { getMapConfig } from './getMapConfig'

/** Memperbarui konfigurasi Peta 3D (Khusus Admin): kamera, terrain DEM eksternal, basemap. */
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

  return getMapConfig(rls)
}
