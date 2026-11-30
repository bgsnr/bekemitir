import { createFactory } from 'hono/factory'
import { getRlsFromContext } from '../middlewares/auth'
import { getRasterTile } from '../usecases/tile/getRasterTile'
import { getVectorTile } from '../usecases/tile/getVectorTile'
import { fail } from '../utils/response'
import { isValidTileCoord } from '../utils/tileMath'
import { TILE_SLUG_REGEX } from '../validators/common.validator'

const factory = createFactory()

const RASTER_EXT_REGEX = /\.(webp|png|jpg|jpeg)$/i

/** Admin bisa melihat layer privat: jangan biarkan CDN menyimpan tile-nya untuk publik. */
function cacheScope(role: string): 'private' | 'public' {
  return role === 'admin' ? 'private' : 'public'
}

/**
 * GET /tiles/:layerSlug/:z/:x/:y.mvt — Vector Tile MVT.
 * ETag / If-None-Match (304 dalam O(1)), 204 untuk tile kosong, Cache-Control statis vs dinamis.
 */
export const getVectorTileHandler = factory.createHandlers(async (c) => {
  const layerSlug = c.req.param('layerSlug') ?? ''
  const yFile = c.req.param('yFile') ?? ''

  if (!TILE_SLUG_REGEX.test(layerSlug)) {
    return fail(c, 'INVALID_LAYER_SLUG', 'Format slug layer tidak valid.', 400)
  }
  if (!yFile.endsWith('.mvt')) {
    return fail(c, 'INVALID_TILE_FORMAT', 'Format tile wajib berakhiran .mvt', 400)
  }

  const z = Number(c.req.param('z'))
  const x = Number(c.req.param('x'))
  const y = Number(yFile.slice(0, -4))

  if (!isValidTileCoord(z, x, y)) {
    return fail(
      c,
      'INVALID_TILE_COORD',
      'Koordinat tile z/x/y berada di luar rentang Web Mercator yang valid.',
      400
    )
  }

  const rls = getRlsFromContext(c)
  const tileResult = await getVectorTile(layerSlug, z, x, y, rls)
  if (!tileResult) {
    return fail(c, 'LAYER_NOT_FOUND', `Layer vektor "${layerSlug}" tidak ditemukan.`, 404)
  }

  const scope = cacheScope(rls.role)
  const cacheControl = tileResult.isDynamic
    ? `${scope}, max-age=30, stale-while-revalidate=300`
    : `${scope}, max-age=3600, stale-while-revalidate=86400`
  const cacheStatus = tileResult.cacheHit ? 'HIT' : 'MISS'

  const ifNoneMatch = c.req.header('If-None-Match')
  if (ifNoneMatch && ifNoneMatch === tileResult.etag) {
    return c.body(null, 304, {
      ETag: tileResult.etag,
      'Cache-Control': cacheControl,
      'X-Tile-Cache': cacheStatus,
    })
  }

  if (tileResult.buffer.byteLength === 0) {
    return c.body(null, 204, {
      ETag: tileResult.etag,
      'Cache-Control': cacheControl,
      'X-Tile-Cache': cacheStatus,
    })
  }

  const outBuf = new Uint8Array(tileResult.buffer.byteLength)
  outBuf.set(tileResult.buffer)

  return c.body(outBuf, 200, {
    'Content-Type': 'application/vnd.mapbox-vector-tile',
    'Cache-Control': cacheControl,
    ETag: tileResult.etag,
    'X-Tile-Cache': cacheStatus,
  })
})

/**
 * GET /raster-tiles/:layerSlug/:z/:x/:y.(webp|png|jpg) — tile XYZ dari arsip PMTiles tunggal.
 * Kompatibel native dengan Mapbox GL JS v3 (Web) & @rnmapbox/maps v11 (Android).
 */
export const getRasterTileHandler = factory.createHandlers(async (c) => {
  const layerSlug = c.req.param('layerSlug') ?? ''
  const yFile = c.req.param('yFile') ?? ''

  if (!TILE_SLUG_REGEX.test(layerSlug)) {
    return fail(c, 'INVALID_LAYER_SLUG', 'Format slug layer tidak valid.', 400)
  }

  const extMatch = RASTER_EXT_REGEX.exec(yFile)
  if (!extMatch) {
    return fail(c, 'INVALID_TILE_FORMAT', 'Format tile raster harus .webp, .png, atau .jpg.', 400)
  }

  const z = Number(c.req.param('z'))
  const x = Number(c.req.param('x'))
  const y = Number(yFile.slice(0, -extMatch[0].length))

  if (!isValidTileCoord(z, x, y)) {
    return fail(c, 'INVALID_TILE_COORD', 'Koordinat tile z/x/y berada di luar rentang valid.', 400)
  }

  const rls = getRlsFromContext(c)
  const tile = await getRasterTile(layerSlug, z, x, y, rls)
  if (tile.status === 'layer_not_found') {
    return fail(c, 'LAYER_NOT_FOUND', `Layer raster "${layerSlug}" tidak ditemukan.`, 404)
  }
  const scope = cacheScope(rls.role)
  if (tile.status === 'out_of_zoom') {
    return c.body(null, 204, { 'Cache-Control': `${scope}, max-age=3600` })
  }
  if (tile.status === 'archive_missing') {
    return fail(
      c,
      'ARCHIVE_NOT_FOUND',
      `File arsip PMTiles untuk layer "${layerSlug}" belum tersedia di storage.`,
      404
    )
  }

  const cacheStatus = tile.cacheHit ? 'HIT' : 'MISS'
  const ifNoneMatch = c.req.header('If-None-Match')
  if (ifNoneMatch && ifNoneMatch === tile.etag) {
    return c.body(null, 304, {
      ETag: tile.etag,
      'Cache-Control': `${scope}, max-age=31536000, immutable`,
      'X-Tile-Cache': cacheStatus,
    })
  }

  if (tile.status === 'empty' || !tile.buffer) {
    return c.body(null, 204, {
      ETag: tile.etag,
      'Cache-Control': `${scope}, max-age=3600`,
      'X-Tile-Cache': cacheStatus,
    })
  }

  const outBuf = new Uint8Array(tile.buffer.byteLength)
  outBuf.set(tile.buffer)

  return c.body(outBuf, 200, {
    'Content-Type': tile.contentType ?? 'image/webp',
    'Cache-Control': `${scope}, max-age=31536000, immutable`,
    ETag: tile.etag,
    'X-Tile-Cache': cacheStatus,
  })
})
