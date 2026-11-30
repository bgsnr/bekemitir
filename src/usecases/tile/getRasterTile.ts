import type { RlsContext } from '../../entities/auth'
import {
  getCachedRasterLayerMeta,
  setCachedRasterLayerMeta,
  type CachedRasterLayerMeta,
} from '../../infrastructure/cache/rasterLayerCache'
import {
  getRasterTileFromPmTiles,
  type RasterTileFetchResult,
} from '../../infrastructure/pmtiles/pmtilesReader'
import { getLayerBySlug } from '../layer/getLayer'
import { getMapSettingsPmTilesKeys } from '../map-config/getMapSettingsPmTilesKeys'

export type RasterTileResult =
  | { status: 'layer_not_found' }
  | { status: 'out_of_zoom' }
  | RasterTileFetchResult

/**
 * Menentukan arsip PMTiles untuk slug: `__terrain` & `__orthophoto` dari map_settings (Opsi B),
 * selain itu dari katalog spatial_layers (di-cache 30 detik per cakupan akses).
 */
async function resolveRasterArchive(
  layerSlug: string,
  rls: RlsContext
): Promise<CachedRasterLayerMeta | null> {
  if (layerSlug === '__terrain') {
    const keys = await getMapSettingsPmTilesKeys()
    if (!keys.terrainPmTilesKey) return null
    return { pmtilesKey: keys.terrainPmTilesKey, minZoom: 0, maxZoom: 22 }
  }

  if (layerSlug === '__orthophoto') {
    const keys = await getMapSettingsPmTilesKeys()
    if (!keys.orthophotoPmTilesKey) return null
    return { pmtilesKey: keys.orthophotoPmTilesKey, minZoom: 0, maxZoom: 22 }
  }

  const scope = rls.role === 'admin' ? 'admin' : 'public'
  const metaKey = `${layerSlug}:${scope}`
  const cached = getCachedRasterLayerMeta(metaKey)
  if (cached !== undefined) {
    return cached
  }

  const layer = await getLayerBySlug(layerSlug, rls)
  const meta: CachedRasterLayerMeta | null =
    layer && layer.layerType === 'raster_pmtiles' && layer.pmtilesKey
      ? { pmtilesKey: layer.pmtilesKey, minZoom: layer.minZoom, maxZoom: layer.maxZoom }
      : null

  setCachedRasterLayerMeta(metaKey, meta)
  return meta
}

/** Mengambil satu tile raster XYZ dari arsip PMTiles di storage (RustFS atau folder lokal). */
export async function getRasterTile(
  layerSlug: string,
  z: number,
  x: number,
  y: number,
  rls: RlsContext
): Promise<RasterTileResult> {
  const archive = await resolveRasterArchive(layerSlug, rls)
  if (!archive) {
    return { status: 'layer_not_found' }
  }
  if (z < archive.minZoom || z > archive.maxZoom) {
    return { status: 'out_of_zoom' }
  }
  return getRasterTileFromPmTiles(archive.pmtilesKey, z, x, y)
}
