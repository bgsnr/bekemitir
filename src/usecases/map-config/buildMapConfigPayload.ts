import { config } from '../../config/env'
import type {
  BasemapItem,
  LayerGroupRecord,
  MapConfigPayload,
  OverlayPresetRecord,
  TerrainEncoding,
  TerrainMode,
} from '../../entities/mapConfig'
import type { MapSettingsRow } from '../../repositories/mapSettings.repository'
import { DESIGN_TOKENS } from '../../utils/designTokens'

/** Basemap Mapbox bawaan (Opsi A) bila baris map_settings belum ada. */
export const DEFAULT_BASEMAPS: BasemapItem[] = [
  {
    id: 'satellite-streets',
    name: 'Satelit & Jalan (Mapbox)',
    type: 'vector',
    styleUrl: 'mapbox://styles/mapbox/satellite-streets-v12',
    attribution: '© Mapbox © OpenStreetMap',
    isDefault: true,
  },
  {
    id: 'outdoors',
    name: 'Topografi & Kontur (Mapbox)',
    type: 'vector',
    styleUrl: 'mapbox://styles/mapbox/outdoors-v12',
    attribution: '© Mapbox © OpenStreetMap',
    isDefault: false,
  },
  {
    id: 'streets',
    name: 'Peta Jalan (Mapbox)',
    type: 'vector',
    styleUrl: 'mapbox://styles/mapbox/streets-v12',
    attribution: '© Mapbox © OpenStreetMap',
    isDefault: false,
  },
]

function resolveTerrainUrl(mode: TerrainMode, rawUrl: string): string | null {
  if (mode === 'off') return null
  if (mode === 'external_dem') return rawUrl
  // Mode pmtiles_dtm (Opsi B: DTM drone di storage)
  if (
    rawUrl.startsWith('pmtiles://') ||
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://')
  ) {
    return rawUrl.startsWith('pmtiles://') ? rawUrl : `pmtiles://${rawUrl}`
  }
  const cleanBase = config.STORAGE_PUBLIC_URL.replace(/\/$/, '')
  const cleanKey = rawUrl.replace(/^\//, '')
  return `pmtiles://${cleanBase}/${cleanKey}`
}

function resolveOrthophotoUrl(key: string | null): string | null {
  if (!key || key.trim().length === 0) return null
  if (key.startsWith('http://') || key.startsWith('https://')) return key
  const cleanBase = config.STORAGE_PUBLIC_URL.replace(/\/$/, '')
  const cleanKey = key.replace(/^\//, '')
  return `${cleanBase}/${cleanKey}`
}

function resolveTerrainTileTemplate(mode: TerrainMode, rawUrl: string): string | null {
  if (mode === 'off') return null
  if (mode === 'external_dem') {
    return rawUrl.includes('{z}') ? rawUrl : null
  }
  if (rawUrl.includes('{z}')) return rawUrl
  return '/api/v1/raster-tiles/__terrain/{z}/{x}/{y}.png'
}

function resolveOrthophotoTileTemplate(key: string | null): string | null {
  if (!key || key.trim().length === 0) return null
  if (key.includes('{z}')) return key
  return '/api/v1/raster-tiles/__orthophoto/{z}/{x}/{y}.webp'
}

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
  const rawTerrainUrl = settingsRow ? settingsRow.terrain_url : config.MAP_TERRAIN_URL
  const terrainEncoding: TerrainEncoding = settingsRow
    ? settingsRow.terrain_encoding
    : config.MAP_TERRAIN_ENCODING
  const terrainExaggeration = settingsRow
    ? Number(settingsRow.terrain_exaggeration)
    : config.MAP_TERRAIN_EXAGGERATION
  const orthoKey =
    settingsRow !== null
      ? settingsRow.orthophoto_pmtiles_key
      : (config.MAP_ORTHOPHOTO_PMTILES_KEY ?? null)
  const orthoOpacity = settingsRow ? Number(settingsRow.orthophoto_opacity) : 1.0
  const basemaps: BasemapItem[] = settingsRow
    ? typeof settingsRow.basemaps === 'string'
      ? (JSON.parse(settingsRow.basemaps) as BasemapItem[])
      : settingsRow.basemaps
    : DEFAULT_BASEMAPS

  const orthoUrl = resolveOrthophotoUrl(orthoKey)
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
      type: 'raster-dem',
      url: resolveTerrainUrl(terrainMode, rawTerrainUrl),
      tileUrlTemplate: resolveTerrainTileTemplate(terrainMode, rawTerrainUrl),
      encoding: terrainEncoding,
      tileSize: terrainEncoding === 'mapbox' ? 512 : 256,
      exaggeration: terrainExaggeration,
    },
    orthophoto: {
      enabled: orthoUrl !== null,
      pmtilesKey: orthoKey,
      pmtilesUrl: orthoUrl,
      tileUrlTemplate: resolveOrthophotoTileTemplate(orthoKey),
      opacity: orthoOpacity,
    },
    basemaps,
    layerGroups: groups,
    overlayPresets: presets,
    designTokens: DESIGN_TOKENS,
    updatedAt,
  }
}
