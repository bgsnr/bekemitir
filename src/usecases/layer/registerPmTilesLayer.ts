import type { RlsContext } from '../../entities/auth'
import type { BBox, RegisterPmTilesLayerInput, SpatialLayerRecord } from '../../entities/layer'
import { invalidateRasterLayerMetaCache } from '../../infrastructure/cache/rasterLayerCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  inspectPmTilesHeader,
  invalidatePmTilesCache,
} from '../../infrastructure/pmtiles/pmtilesReader'
import { upsertRasterLayer } from '../../repositories/layer.repository'

export type RegisterPmTilesResult =
  | { status: 'invalid_zoom_range' }
  | { status: 'ok'; layer: SpatialLayerRecord; archiveDetected: boolean }

/** Cakupan default Desa Kemitir bila arsip belum ada dan admin tidak mengirim bbox. */
const DEFAULT_KEMITIR_BBOX: BBox = [110.26, -7.25, 110.31, -7.2]

/**
 * Mendaftarkan atau memperbarui layer raster PMTiles (Opsi B: Orthofoto RGB, Hillshade, dll.).
 * Zoom, bbox, dan format tile dibaca otomatis dari header arsip bila file sudah ada di storage.
 */
export async function registerPmTilesLayer(
  input: RegisterPmTilesLayerInput,
  rls: RlsContext
): Promise<RegisterPmTilesResult> {
  if (rls.role !== 'admin') {
    throw new Error('FORBIDDEN')
  }

  const archiveMeta = await inspectPmTilesHeader(input.pmtilesKey).catch(() => null)
  const minZoom = input.minZoom ?? archiveMeta?.minZoom ?? 12
  const maxZoom = input.maxZoom ?? archiveMeta?.maxZoom ?? 18
  if (minZoom > maxZoom) {
    return { status: 'invalid_zoom_range' }
  }

  const bbox: BBox = input.bbox ?? archiveMeta?.bbox ?? DEFAULT_KEMITIR_BBOX
  const tileFormat = input.tileFormat ?? archiveMeta?.tileFormat ?? 'webp'

  const layer = await withPgRls(rls, (tx) =>
    upsertRasterLayer(tx, {
      id: crypto.randomUUID(),
      slug: input.slug,
      name: input.name,
      description: input.description ?? '',
      groupCode: input.groupCode ?? 'peta_dasar',
      layerCode: input.layerCode ?? 'L-06',
      displayOrder: input.displayOrder ?? 10,
      defaultOpacity: input.defaultOpacity ?? 0.9,
      metadata: {
        ...(input.metadata ?? {}),
        tileFormat,
        archiveInspected: archiveMeta !== null,
      },
      pmtilesKey: input.pmtilesKey,
      minZoom,
      maxZoom,
      bbox,
      isPublic: input.isPublic ?? true,
    })
  )

  invalidateRasterLayerMetaCache(layer.slug)
  invalidatePmTilesCache(input.pmtilesKey)
  return { status: 'ok', layer, archiveDetected: archiveMeta !== null }
}
