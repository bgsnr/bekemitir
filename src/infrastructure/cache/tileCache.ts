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
  maxBytes: 32 * 1024 * 1024,
  ttlMs: 5 * 60 * 1000,
})

// Cache metadata layer (TTL 30 detik) agar cache hit tile = 0 query DB
const vectorLayerMetaCache = new BoundedLruCache<CachedVectorLayerMeta | null>({
  maxEntries: 256,
  ttlMs: 30_000,
})

/** Slug layer MVT dinamis yang dibangkitkan langsung dari tabel domain PostGIS. */
export const REPORTS_LAYER_SLUG = 'laporan'
export const WATER_SOURCES_LAYER_SLUG = 'sumber-air'
export const PARTICIPATORY_LAYER_SLUG = 'partisipatif'
export const ROADS_LAYER_SLUG = 'jalan-desa'
export const PRIORITIES_LAYER_SLUG = 'prioritas-dusun'

export type DynamicTileSlug =
  | typeof REPORTS_LAYER_SLUG
  | typeof WATER_SOURCES_LAYER_SLUG
  | typeof PARTICIPATORY_LAYER_SLUG
  | typeof ROADS_LAYER_SLUG
  | typeof PRIORITIES_LAYER_SLUG

export const DYNAMIC_TILE_SLUGS: readonly DynamicTileSlug[] = [
  REPORTS_LAYER_SLUG,
  WATER_SOURCES_LAYER_SLUG,
  PARTICIPATORY_LAYER_SLUG,
  ROADS_LAYER_SLUG,
  PRIORITIES_LAYER_SLUG,
]

const dynamicVersions: Record<DynamicTileSlug, string> = {
  [REPORTS_LAYER_SLUG]: 'v1',
  [WATER_SOURCES_LAYER_SLUG]: 'v1',
  [PARTICIPATORY_LAYER_SLUG]: 'v1',
  [ROADS_LAYER_SLUG]: 'v1',
  [PRIORITIES_LAYER_SLUG]: 'v1',
}

export function getCachedTile(cacheKey: string): Uint8Array | undefined {
  return tileCache.get(cacheKey)
}

export function setCachedTile(cacheKey: string, buffer: Uint8Array): void {
  tileCache.set(cacheKey, buffer, Math.max(1, buffer.byteLength))
}

export function getCachedVectorLayerMeta(metaKey: string): CachedVectorLayerMeta | null | undefined {
  return vectorLayerMetaCache.get(metaKey)
}

export function setCachedVectorLayerMeta(metaKey: string, meta: CachedVectorLayerMeta | null): void {
  vectorLayerMetaCache.set(metaKey, meta, 128)
}

export function getDynamicTileVersion(slug: DynamicTileSlug): string {
  return dynamicVersions[slug]
}

export function bumpDynamicTileVersion(slug: DynamicTileSlug): void {
  dynamicVersions[slug] = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  tileCache.deleteByPrefix(`${slug}:`)
}

export function getReportsVersionToken(): string {
  return dynamicVersions[REPORTS_LAYER_SLUG]
}

export function bumpReportsTileVersion(): void {
  bumpDynamicTileVersion(REPORTS_LAYER_SLUG)
}

export function invalidateTileCacheForLayer(layerSlug: string): void {
  tileCache.deleteByPrefix(`${layerSlug}:`)
  vectorLayerMetaCache.deleteByPrefix(`${layerSlug}:`)
}

export function clearAllTileCache(): void {
  tileCache.clear()
  vectorLayerMetaCache.clear()
}
