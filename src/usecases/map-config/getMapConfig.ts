import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { MapConfigPayload } from '../../entities/mapConfig'
import { withPgRls } from '../../infrastructure/database/client'
import { listLayerGroups } from '../../repositories/layerGroup.repository'
import { findMapSettings } from '../../repositories/mapSettings.repository'
import { listOverlayPresets } from '../../repositories/overlayPreset.repository'
import { buildMapConfigPayload } from './buildMapConfigPayload'

/**
 * Mengambil konfigurasi lengkap Peta 3D (Opsi A default / Opsi B), grup layer,
 * preset multi-layer overlay, dan design tokens bersama.
 */
export async function getMapConfig(
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<MapConfigPayload> {
  return withPgRls(rls, async (tx) => {
    const [settingsRow, groups, presets] = await Promise.all([
      findMapSettings(tx),
      listLayerGroups(tx),
      listOverlayPresets(tx, rls.role === 'admin'),
    ])
    return buildMapConfigPayload(settingsRow, groups, presets)
  })
}
