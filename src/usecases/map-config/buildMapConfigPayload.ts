import { config } from '../../config/env'
import type {
  BasemapItem,
  LayerGroupRecord,
  MapConfigPayload,
  OverlayPresetRecord,
  TerrainMode,
} from '../../entities/mapConfig'
import type { MapSettingsRow } from '../../repositories/mapSettings.repository'
import { DESIGN_TOKENS } from '../../utils/designTokens'

/** Basemap bawaan bila baris map_settings belum ada (sama dengan default kolom di migrasi 0012). */
export const DEFAULT_BASEMAPS: BasemapItem[] = [
  { id: 'satellite-streets', name: 'Satelit & Nama Desa', isDefault: true },
  { id: 'outdoors', name: 'Lereng & Topografi', isDefault: false },
  { id: 'streets', name: 'Peta Jalan Desa', isDefault: false },
]

/**
 * Menyusun payload map-config dari baris map_settings (atau default .env bila belum ada),
 * grup layer, dan preset overlay.
 */
export function buildMapConfigPayload(
  settingsRow: MapSettingsRow | null,
  groups: LayerGroupRecord[],
  presets: OverlayPresetRecord[]
): MapConfigPayload {
  const center: [number, number] = settingsRow
    ? typeof settingsRow.default_center === 'string'
      ? (JSON.parse(settingsRow.default_center) as [number, number])
      : settingsRow.default_center
    : [...config.defaultMapCenter]

  const zoom = settingsRow ? Number(settingsRow.default_zoom) : config.MAP_DEFAULT_ZOOM
  const pitch = settingsRow ? Number(settingsRow.default_pitch) : config.MAP_DEFAULT_PITCH
  const bearing = settingsRow ? Number(settingsRow.default_bearing) : config.MAP_DEFAULT_BEARING
  const terrainMode: TerrainMode = settingsRow ? settingsRow.terrain_mode : config.MAP_TERRAIN_MODE
  const terrainExaggeration = settingsRow
    ? Number(settingsRow.terrain_exaggeration)
    : config.MAP_TERRAIN_EXAGGERATION
  const basemaps: BasemapItem[] = settingsRow
    ? typeof settingsRow.basemaps === 'string'
      ? (JSON.parse(settingsRow.basemaps) as BasemapItem[])
      : settingsRow.basemaps
    : DEFAULT_BASEMAPS

  const updatedAt = settingsRow
    ? settingsRow.updated_at instanceof Date
      ? settingsRow.updated_at.toISOString()
      : String(settingsRow.updated_at)
    : new Date().toISOString()

  return {
    camera: { center, zoom, pitch, bearing },
    terrain: {
      enabled: terrainMode !== 'off',
      mode: terrainMode,
      exaggeration: terrainExaggeration,
    },
    basemaps,
    layerGroups: groups,
    overlayPresets: presets,
    designTokens: DESIGN_TOKENS,
    updatedAt,
  }
}
