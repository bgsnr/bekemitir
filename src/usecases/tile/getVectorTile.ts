import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { TileResult } from '../../entities/tile'
import {
  getCachedTile,
  getCachedVectorLayerMeta,
  getReportsVersionToken,
  REPORTS_LAYER_SLUG,
  setCachedTile,
  setCachedVectorLayerMeta,
  type CachedVectorLayerMeta,
} from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import { queryLayerMvt, queryReportsMvt } from '../../repositories/tile.repository'
import { isValidTileCoord } from '../../utils/tileMath'
import { getLayerBySlug } from '../layer/getLayer'

function makeWeakEtag(cacheKey: string): string {
  const hashHex = Bun.hash(cacheKey).toString(16)
  return `W/"${hashHex}"`
}

/** Metadata layer dari cache memori (0 query DB saat cache hit), dipisah per cakupan akses. */
async function resolveVectorLayerMeta(
  layerSlug: string,
  rls: RlsContext
): Promise<CachedVectorLayerMeta | null> {
  const scope = rls.role === 'admin' ? 'admin' : 'public'
  const metaKey = `${layerSlug}:${scope}`
  const cached = getCachedVectorLayerMeta(metaKey)
  if (cached !== undefined) {
    return cached
  }

  const layer = await getLayerBySlug(layerSlug, rls)
  const meta: CachedVectorLayerMeta | null =
    layer && layer.layerType === 'vector_mvt'
      ? {
          id: layer.id,
          slug: layer.slug,
          minZoom: layer.minZoom,
          maxZoom: layer.maxZoom,
          updatedAt: layer.updatedAt,
        }
      : null

  setCachedVectorLayerMeta(metaKey, meta)
  return meta
}

/** Tile laporan terverifikasi — isinya sama untuk semua peminta, jadi selalu dibuat sebagai publik. */
async function getReportsTile(z: number, x: number, y: number): Promise<TileResult> {
  const cacheKey = `${REPORTS_LAYER_SLUG}:${getReportsVersionToken()}:${z}/${x}/${y}`
  const etag = makeWeakEtag(cacheKey)

  const cached = getCachedTile(cacheKey)
  if (cached) {
    return { buffer: cached, etag, cacheHit: true, isDynamic: true }
  }

  const buffer = await withPgRls(ANON_RLS_CONTEXT, (tx) => queryReportsMvt(tx, { z, x, y }))
  setCachedTile(cacheKey, buffer)
  return { buffer, etag, cacheHit: false, isDynamic: true }
}

/**
 * Menghasilkan binary Vector Tile (.mvt) untuk layer tertentu pada koordinat (z, x, y).
 * Kompleksitas:
 * - Cache Hit: O(1)
 * - Cache Miss: O(log N + M) melalui indeks GiST (PostGIS), dibatasi LIMIT 5000.
 * Mengembalikan null bila layer vektor tidak ditemukan / tidak boleh diakses.
 */
export async function getVectorTile(
  layerSlug: string,
  z: number,
  x: number,
  y: number,
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<TileResult | null> {
  if (!isValidTileCoord(z, x, y)) {
    throw new Error('INVALID_TILE_COORD')
  }

  if (layerSlug === REPORTS_LAYER_SLUG) {
    return getReportsTile(z, x, y)
  }

  const layer = await resolveVectorLayerMeta(layerSlug, rls)
  if (!layer) {
    return null
  }

  if (z < layer.minZoom || z > layer.maxZoom) {
    return {
      buffer: new Uint8Array(0),
      etag: makeWeakEtag(`${layerSlug}:empty:${z}`),
      cacheHit: true,
      isDynamic: false,
    }
  }

  const cacheKey = `${layerSlug}:${layer.updatedAt}:${z}/${x}/${y}`
  const etag = makeWeakEtag(cacheKey)

  const cached = getCachedTile(cacheKey)
  if (cached) {
    return { buffer: cached, etag, cacheHit: true, isDynamic: false }
  }

  const buffer = await withPgRls(rls, (tx) =>
    queryLayerMvt(tx, { z, x, y }, { id: layer.id, slug: layer.slug })
  )
  setCachedTile(cacheKey, buffer)
  return { buffer, etag, cacheHit: false, isDynamic: false }
}
