import type { SQL } from 'bun'
import { config } from '../config/env'
import type {
  BBox,
  LayerGeometryType,
  LayerType,
  SpatialLayerRecord,
  UpdateLayerPatch,
} from '../entities/layer'

interface LayerRow {
  id: string
  slug: string
  name: string
  description: string
  group_code?: string | null
  layer_code?: string | null
  display_order?: number | string
  default_opacity?: number | string
  metadata?: string | Record<string, unknown>
  layer_type: LayerType
  geometry_type: LayerGeometryType
  pmtiles_key: string | null
  min_zoom: number
  max_zoom: number
  bbox: string | BBox
  style_config: string | Record<string, unknown>
  is_public: number | boolean
  feature_count: number
  updated_at: string | Date
  created_at: string | Date
}

/** Memetakan baris DB ke record API, termasuk URL tile vektor/raster siap pakai. */
function mapRowToLayerRecord(row: LayerRow): SpatialLayerRecord {
  const bboxParsed: BBox = typeof row.bbox === 'string' ? JSON.parse(row.bbox) : row.bbox
  const styleParsed: Record<string, unknown> =
    typeof row.style_config === 'string' ? JSON.parse(row.style_config) : row.style_config
  const metadataParsed: Record<string, unknown> =
    row.metadata === undefined
      ? {}
      : typeof row.metadata === 'string'
        ? JSON.parse(row.metadata)
        : row.metadata

  const isVector = row.layer_type === 'vector_mvt'
  const pmtilesUrl =
    !isVector && row.pmtiles_key
      ? `${config.STORAGE_PUBLIC_URL.replace(/\/$/, '')}/${row.pmtiles_key}`
      : null

  const rawTileFmt = String(metadataParsed.tileFormat ?? 'webp').toLowerCase()
  const tileExt = rawTileFmt === 'png' ? 'png' : rawTileFmt === 'jpg' ? 'jpg' : 'webp'
  const rasterTileUrlTemplate =
    !isVector && row.pmtiles_key
      ? `/api/v1/raster-tiles/${row.slug}/{z}/{x}/{y}.${tileExt}`
      : null

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    groupCode: row.group_code ?? null,
    layerCode: row.layer_code ?? null,
    displayOrder: row.display_order !== undefined ? Number(row.display_order) : 0,
    defaultOpacity: row.default_opacity !== undefined ? Number(row.default_opacity) : 0.8,
    metadata: metadataParsed,
    layerType: row.layer_type,
    geometryType: row.geometry_type,
    pmtilesKey: row.pmtiles_key,
    tileUrlTemplate: isVector ? `/api/v1/tiles/${row.slug}/{z}/{x}/{y}.mvt` : null,
    rasterTileUrlTemplate,
    pmtilesUrl,
    minZoom: Number(row.min_zoom),
    maxZoom: Number(row.max_zoom),
    bbox: bboxParsed,
    styleConfig: styleParsed,
    isPublic: Boolean(row.is_public),
    featureCount: Number(row.feature_count),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  }
}

/**
 * Filter is_public eksplisit (defense-in-depth): RLS tidak berlaku bila koneksi memakai superuser.
 */
export async function findLayers(db: SQL, includePrivate: boolean): Promise<SpatialLayerRecord[]> {
  const rows = await db.unsafe(
    `SELECT * FROM spatial_layers
     WHERE is_public = true OR $1::boolean
     ORDER BY display_order ASC, created_at DESC LIMIT 100`,
    [includePrivate]
  )
  return (rows as LayerRow[]).map(mapRowToLayerRecord)
}

export async function findLayerBySlug(
  db: SQL,
  slug: string,
  includePrivate: boolean
): Promise<SpatialLayerRecord | null> {
  const rows = await db.unsafe(
    `SELECT * FROM spatial_layers
     WHERE slug = $1 AND (is_public = true OR $2::boolean)
     LIMIT 1`,
    [slug, includePrivate]
  )
  if (!rows || rows.length === 0) return null
  return mapRowToLayerRecord(rows[0] as LayerRow)
}

/** Kolom yang tidak dikirim (undefined) tetap memakai nilai lama. */
export async function updateLayerById(
  db: SQL,
  id: string,
  patch: UpdateLayerPatch
): Promise<SpatialLayerRecord | null> {
  const rows = await db.unsafe(
    `UPDATE spatial_layers
     SET name = COALESCE($2, name),
         description = COALESCE($3, description),
         group_code = CASE WHEN $4::boolean THEN $5 ELSE group_code END,
         layer_code = CASE WHEN $6::boolean THEN $7 ELSE layer_code END,
         display_order = COALESCE($8, display_order),
         default_opacity = COALESCE($9, default_opacity),
         metadata = COALESCE($10::text::jsonb, metadata),
         style_config = COALESCE($11::text::jsonb, style_config),
         is_public = COALESCE($12, is_public),
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      patch.name ?? null,
      patch.description ?? null,
      patch.groupCode !== undefined,
      patch.groupCode ?? null,
      patch.layerCode !== undefined,
      patch.layerCode ?? null,
      patch.displayOrder ?? null,
      patch.defaultOpacity ?? null,
      patch.metadata ? JSON.stringify(patch.metadata) : null,
      patch.styleConfig ? JSON.stringify(patch.styleConfig) : null,
      patch.isPublic ?? null,
    ]
  )
  if (!rows || rows.length === 0) return null
  return mapRowToLayerRecord(rows[0] as LayerRow)
}

/** Menghapus layer; mengembalikan slug-nya (untuk invalidasi cache) atau null bila tidak ada. */
export async function deleteLayerById(db: SQL, id: string): Promise<string | null> {
  const rows = await db.unsafe(`DELETE FROM spatial_layers WHERE id = $1 RETURNING slug`, [id])
  if (Array.isArray(rows) && rows.length > 0) {
    return String((rows[0] as { slug: string }).slug)
  }
  return null
}

/** Daftar/perbarui layer raster PMTiles (Opsi B) beserta seluruh metadata dari admin. */
export async function upsertRasterLayer(
  db: SQL,
  params: {
    id: string
    slug: string
    name: string
    description: string
    groupCode: string
    layerCode: string
    displayOrder: number
    defaultOpacity: number
    metadata: Record<string, unknown>
    pmtilesKey: string
    minZoom: number
    maxZoom: number
    bbox: BBox
    isPublic: boolean
  }
): Promise<SpatialLayerRecord> {
  const rows = await db.unsafe(
    `INSERT INTO spatial_layers (
       id, slug, name, description, group_code, layer_code, display_order, default_opacity,
       metadata, layer_type, geometry_type, pmtiles_key, min_zoom, max_zoom, bbox,
       is_public, feature_count
     ) VALUES (
       $1::uuid, $2, $3, $4, $5, $6, $7, $8,
       $9::text::jsonb, 'raster_pmtiles', 'Raster', $10, $11, $12, $13::text::jsonb,
       $14, 1
     )
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       group_code = EXCLUDED.group_code,
       layer_code = EXCLUDED.layer_code,
       display_order = EXCLUDED.display_order,
       default_opacity = EXCLUDED.default_opacity,
       metadata = EXCLUDED.metadata,
       layer_type = 'raster_pmtiles',
       geometry_type = 'Raster',
       pmtiles_key = EXCLUDED.pmtiles_key,
       min_zoom = EXCLUDED.min_zoom,
       max_zoom = EXCLUDED.max_zoom,
       bbox = EXCLUDED.bbox,
       is_public = EXCLUDED.is_public,
       updated_at = NOW()
     RETURNING *`,
    [
      params.id,
      params.slug,
      params.name,
      params.description,
      params.groupCode,
      params.layerCode,
      params.displayOrder,
      params.defaultOpacity,
      JSON.stringify(params.metadata),
      params.pmtilesKey,
      params.minZoom,
      params.maxZoom,
      JSON.stringify(params.bbox),
      params.isPublic,
    ]
  )
  return mapRowToLayerRecord((rows as LayerRow[])[0])
}

/** Layer vektor hasil import GeoJSON; slug yang sudah ada (termasuk raster) ditimpa menjadi vektor. */
export async function upsertVectorLayer(
  db: SQL,
  params: {
    id: string
    slug: string
    name: string
    description?: string
    groupCode?: string
    layerCode?: string
    displayOrder?: number
    defaultOpacity?: number
    styleConfig?: Record<string, unknown>
    metadata?: Record<string, unknown>
    geometryType: string
    bbox: BBox
    featureCount: number
  }
): Promise<SpatialLayerRecord> {
  const rows = await db.unsafe(
    `INSERT INTO spatial_layers (
       id, slug, name, description, group_code, layer_code, display_order, default_opacity,
       style_config, metadata, layer_type, geometry_type, bbox, feature_count
     ) VALUES (
       $1::uuid, $2, $3, COALESCE($4, ''), $5, $6, COALESCE($7, 0), COALESCE($8, 0.8),
       COALESCE($9::text::jsonb, '{}'::jsonb), COALESCE($10::text::jsonb, '{}'::jsonb),
       'vector_mvt', $11, $12::text::jsonb, $13
     )
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name,
       description = COALESCE($4, spatial_layers.description),
       group_code = COALESCE($5, spatial_layers.group_code),
       layer_code = COALESCE($6, spatial_layers.layer_code),
       display_order = COALESCE($7, spatial_layers.display_order),
       default_opacity = COALESCE($8, spatial_layers.default_opacity),
       style_config = COALESCE($9::text::jsonb, spatial_layers.style_config),
       metadata = COALESCE($10::text::jsonb, spatial_layers.metadata),
       layer_type = 'vector_mvt',
       pmtiles_key = NULL,
       geometry_type = EXCLUDED.geometry_type,
       bbox = EXCLUDED.bbox,
       feature_count = EXCLUDED.feature_count,
       updated_at = NOW()
     RETURNING *`,
    [
      params.id,
      params.slug,
      params.name,
      params.description ?? null,
      params.groupCode ?? null,
      params.layerCode ?? null,
      params.displayOrder ?? null,
      params.defaultOpacity ?? null,
      params.styleConfig ? JSON.stringify(params.styleConfig) : null,
      params.metadata ? JSON.stringify(params.metadata) : null,
      params.geometryType,
      JSON.stringify(params.bbox),
      params.featureCount,
    ]
  )
  return mapRowToLayerRecord((rows as LayerRow[])[0])
}
