import type { GeoJsonGeometry } from '../utils/geojson'

export type LayerType = 'vector_mvt' | 'raster_pmtiles'

export type LayerGeometryType =
  | 'Point'
  | 'LineString'
  | 'Polygon'
  | 'MultiPolygon'
  | 'Geometry'
  | 'Raster'

export type BBox = [number, number, number, number]

/** Katalog layer spasial (tabel spatial_layers) beserta URL tile siap pakai untuk klien. */
export interface SpatialLayerRecord {
  id: string
  slug: string
  name: string
  description: string
  groupCode: string | null
  layerCode: string | null
  displayOrder: number
  defaultOpacity: number
  metadata: Record<string, unknown>
  layerType: LayerType
  geometryType: LayerGeometryType
  pmtilesKey: string | null
  tileUrlTemplate: string | null
  rasterTileUrlTemplate: string | null
  pmtilesUrl: string | null
  minZoom: number
  maxZoom: number
  bbox: BBox
  styleConfig: Record<string, unknown>
  isPublic: boolean
  featureCount: number
  updatedAt: string
  createdAt: string
}

export interface UpdateLayerPatch {
  name?: string
  description?: string
  groupCode?: string | null
  layerCode?: string | null
  displayOrder?: number
  defaultOpacity?: number
  metadata?: Record<string, unknown>
  styleConfig?: Record<string, unknown>
  isPublic?: boolean
}

export interface RegisterPmTilesLayerInput {
  slug: string
  name: string
  description?: string
  pmtilesKey: string
  groupCode?: string
  layerCode?: string
  displayOrder?: number
  defaultOpacity?: number
  minZoom?: number
  maxZoom?: number
  bbox?: BBox
  tileFormat?: 'webp' | 'png' | 'jpg'
  metadata?: Record<string, unknown>
  isPublic?: boolean
}

/** Satu fitur vektor yang disimpan ke tabel vector_features. */
export interface VectorFeatureInput {
  properties: Record<string, unknown>
  geometry: GeoJsonGeometry
}

/** Body POST /layers/import-geojson (sudah lolos validasi Zod). */
export interface ImportGeoJsonLayerInput {
  slug: string
  name: string
  description?: string
  groupCode?: string
  layerCode?: string
  displayOrder?: number
  defaultOpacity?: number
  styleConfig?: Record<string, unknown>
  metadata?: Record<string, unknown>
  geojson: {
    crs?: {
      type: string
      properties?: Record<string, unknown> | null
    } | null
    features: { properties?: Record<string, unknown> | null; geometry: GeoJsonGeometry | null }[]
  }
}
