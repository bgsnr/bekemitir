import { BoundedLruCache } from '../../utils/lruCache'

export interface CachedRasterLayerMeta {
  pmtilesKey: string
  minZoom: number
  maxZoom: number
}

// Metadata layer raster PMTiles (TTL 30 detik) agar tile raster tidak query DB di setiap request
const rasterLayerMetaCache = new BoundedLruCache<CachedRasterLayerMeta | null>({
  maxEntries: 128,
  ttlMs: 30_000,
})

/** `undefined` = belum di-cache; `null` = di-cache sebagai "layer tidak ditemukan". */
export function getCachedRasterLayerMeta(metaKey: string): CachedRasterLayerMeta | null | undefined {
  return rasterLayerMetaCache.get(metaKey)
}

export function setCachedRasterLayerMeta(metaKey: string, meta: CachedRasterLayerMeta | null): void {
  rasterLayerMetaCache.set(metaKey, meta, 128)
}

export function invalidateRasterLayerMetaCache(slug?: string): void {
  if (!slug) {
    rasterLayerMetaCache.clear()
    return
  }
  rasterLayerMetaCache.deleteByPrefix(`${slug}:`)
}
