import type { DesignTokens } from '../utils/designTokens'

export type TerrainMode = 'external_dem' | 'pmtiles_dtm' | 'off'
export type TerrainEncoding = 'terrarium' | 'mapbox'

export interface BasemapItem {
  id: string
  name: string
  type: 'raster' | 'vector'
  tiles?: string[]
  styleUrl?: string
  tileSize?: number
  attribution: string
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
  terrain: {
    enabled: boolean
    mode: TerrainMode
    type: 'raster-dem'
    url: string | null
    tileUrlTemplate: string | null
    encoding: TerrainEncoding
    tileSize: number
    exaggeration: number
  }
  orthophoto: {
    enabled: boolean
    pmtilesKey: string | null
    pmtilesUrl: string | null
    tileUrlTemplate: string | null
    opacity: number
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
  terrainUrl?: string
  terrainEncoding?: TerrainEncoding
  terrainExaggeration?: number
  orthophotoPmtilesKey?: string | null
  orthophotoOpacity?: number
  basemaps?: BasemapItem[]
}

export interface CreateOverlayPresetInput {
  slug: string
  name: string
  description?: string
  layersConfig: OverlayPresetLayerItem[]
  isPublic?: boolean
}
