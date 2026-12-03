import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { TileResult } from '../../entities/tile'
import {
  DYNAMIC_TILE_SLUGS,
  getCachedTile,
  getCachedVectorLayerMeta,
  getDynamicTileVersion,
  PARTICIPATORY_LAYER_SLUG,
  PRIORITIES_LAYER_SLUG,
  REPORTS_LAYER_SLUG,
  ROADS_LAYER_SLUG,
  setCachedTile,
  setCachedVectorLayerMeta,
  WATER_SOURCES_LAYER_SLUG,
  type CachedVectorLayerMeta,
  type DynamicTileSlug,
} from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  queryLayerMvt,
  queryParticipatoryMvt,
  queryPrioritiesMvt,
  queryReportsMvt,
  queryRoadsMvt,
  queryWaterSourcesMvt,
} from '../../repositories/tile.repository'
import { isValidTileCoord } from '../../utils/tileMath'
import { getLayerBySlug } from '../layer/getLayer'

function makeWeakEtag(cacheKey: string): string {
  const hashHex = Bun.hash(cacheKey).toString(16)
  return `W/"${hashHex}"`
}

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

function isDynamicSlug(slug: string): slug is DynamicTileSlug {
  return (DYNAMIC_TILE_SLUGS as readonly string[]).includes(slug)
}

async function getDynamicTile(slug: DynamicTileSlug, z: number, x: number, y: number): Promise<TileResult> {
  const cacheKey = `${slug}:${getDynamicTileVersion(slug)}:${z}/${x}/${y}`
  const etag = makeWeakEtag(cacheKey)

  const cached = getCachedTile(cacheKey)
  if (cached) {
    return { buffer: cached, etag, cacheHit: true, isDynamic: true }
  }

  const buffer = await withPgRls(ANON_RLS_CONTEXT, (tx) => {
    switch (slug) {
      case REPORTS_LAYER_SLUG:
        return queryReportsMvt(tx, { z, x, y })
      case WATER_SOURCES_LAYER_SLUG:
        return queryWaterSourcesMvt(tx, { z, x, y })
      case PARTICIPATORY_LAYER_SLUG:
        return queryParticipatoryMvt(tx, { z, x, y })
      case ROADS_LAYER_SLUG:
        return queryRoadsMvt(tx, { z, x, y })
      case PRIORITIES_LAYER_SLUG:
        return queryPrioritiesMvt(tx, { z, x, y })
    }
  })

  setCachedTile(cacheKey, buffer)
  return { buffer: buffer, etag, cacheHit: false, isDynamic: true }
}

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

  if (isDynamicSlug(layerSlug)) {
    return getDynamicTile(layerSlug, z, x, y)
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
