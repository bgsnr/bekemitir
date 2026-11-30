import { BoundedLruCache } from '../../utils/lruCache'

export interface CachedVectorLayerMeta {
  id: string
  slug: string
  minZoom: number
  maxZoom: number
  updatedAt: string
}

const tileCache = new BoundedLruCache<Uint8Array>({
  maxEntries: 512,
  maxBytes: 32 * 1024 * 1024, // Maksimal 32 MB RAM untuk tile cache
  ttlMs: 5 * 60 * 1000, // 5 menit
})

// Cache metadata layer (TTL 30 detik) agar cache hit tile = 0 query DB
const vectorLayerMetaCache = new BoundedLruCache<CachedVectorLayerMeta | null>({
  maxEntries: 256,
  ttlMs: 30_000,
})

/** Slug layer dinamis laporan warga terverifikasi (dibangkitkan dari drought_reports, bukan spatial_layers). */
export const REPORTS_LAYER_SLUG = 'laporan'

// Token versi layer `laporan`; diganti setiap ada laporan yang berubah status (mis. diverifikasi)
let reportsVersionToken = 'v1'

export function getCachedTile(cacheKey: string): Uint8Array | undefined {
  return tileCache.get(cacheKey)
}

export function setCachedTile(cacheKey: string, buffer: Uint8Array): void {
  tileCache.set(cacheKey, buffer, Math.max(1, buffer.byteLength))
}

/** `undefined` = belum di-cache; `null` = di-cache sebagai "layer tidak ditemukan". */
export function getCachedVectorLayerMeta(metaKey: string): CachedVectorLayerMeta | null | undefined {
  return vectorLayerMetaCache.get(metaKey)
}

export function setCachedVectorLayerMeta(metaKey: string, meta: CachedVectorLayerMeta | null): void {
  vectorLayerMetaCache.set(metaKey, meta, 128)
}

export function getReportsVersionToken(): string {
  return reportsVersionToken
}

export function bumpReportsTileVersion(): void {
  reportsVersionToken = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  tileCache.deleteByPrefix(`${REPORTS_LAYER_SLUG}:`)
}

export function invalidateTileCacheForLayer(layerSlug: string): void {
  tileCache.deleteByPrefix(`${layerSlug}:`)
  vectorLayerMetaCache.deleteByPrefix(`${layerSlug}:`)
}

export function clearAllTileCache(): void {
  tileCache.clear()
  vectorLayerMetaCache.clear()
}
