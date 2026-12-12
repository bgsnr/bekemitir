import type { DesignTokens } from '../utils/designTokens'

export type TerrainMode = 'external_dem' | 'off'

export const BASEMAP_IDS = ['satellite-streets', 'outdoors', 'streets'] as const
export type BasemapId = (typeof BASEMAP_IDS)[number]

/**
 * Basemap netral provider: backend hanya menentukan jenis, nama, urutan, dan default.
 * Tiap klien memetakan `id` ke providernya sendiri (web: MapLibre + Esri/Carto, app: style Mapbox),
 * jadi jenis baru harus ditambahkan di sini dan di kedua klien sekaligus.
 */
export interface BasemapItem {
  id: BasemapId
  name: string
  isDefault: boolean
}

export interface OverlayPresetLayerItem {
  layerSlug: string
  opacity: number
  order: number
}

export interface OverlayPresetRecord {
  id: string
  slug: string
  name: string
  description: string
  layersConfig: OverlayPresetLayerItem[]
  isPublic: boolean
  createdAt: string
  updatedAt: string
}

export interface LayerGroupRecord {
  code: string
  name: string
  description: string
  displayOrder: number
}

/** Respons GET /api/v1/map-config (server-driven untuk WebGIS & Android). */
export interface MapConfigPayload {
  camera: {
    center: [number, number]
    zoom: number
    pitch: number
    bearing: number
  }
  /** Netral provider: hanya nyala/mati & skala; sumber DEM dipilih tiap klien (web Terrarium, app Mapbox). */
  terrain: {
    enabled: boolean
    mode: TerrainMode
    exaggeration: number
  }
  basemaps: BasemapItem[]
  layerGroups: LayerGroupRecord[]
  overlayPresets: OverlayPresetRecord[]
  designTokens: DesignTokens
  updatedAt: string
}

export interface UpdateMapSettingsPatch {
  center?: [number, number]
  zoom?: number
  pitch?: number
  bearing?: number
  terrainMode?: TerrainMode
  terrainExaggeration?: number
  basemaps?: BasemapItem[]
}

export interface CreateOverlayPresetInput {
  slug: string
  name: string
  description?: string
  layersConfig: OverlayPresetLayerItem[]
  isPublic?: boolean
}
