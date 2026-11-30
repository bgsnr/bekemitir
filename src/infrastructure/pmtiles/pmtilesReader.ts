import { FetchSource, PMTiles, TileType, type RangeResponse, type Source } from 'pmtiles'
import { BoundedLruCache } from '../../utils/lruCache'
import { getObject, objectExists } from '../storage/objectStorage'

export interface PmTilesArchiveMeta {
  minZoom: number
  maxZoom: number
  bbox: [number, number, number, number]
  tileFormat: 'webp' | 'png' | 'jpg'
  contentType: string
}

export interface RasterTileFetchResult {
  status: 'ok' | 'empty' | 'archive_missing'
  buffer?: Uint8Array
  contentType?: string
  etag: string
  cacheHit: boolean
}

/** Membaca potongan arsip .pmtiles dari storage (RustFS atau folder lokal) via HTTP Range. */
class StorageSource implements Source {
  constructor(private readonly key: string) {}

  getKey(): string {
    return this.key
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const object = await getObject(this.key, { start: offset, end: offset + length - 1 })
    if (!object) {
      throw new Error(`Arsip PMTiles "${this.key}" tidak ditemukan di storage.`)
    }
    return { data: await new Response(object.body).arrayBuffer() }
  }
}

const archiveCache = new BoundedLruCache<PMTiles>({
  maxEntries: 32,
  ttlMs: 5 * 60 * 1000,
})

const rasterTileCache = new BoundedLruCache<{ buffer: Uint8Array; contentType: string }>({
  maxEntries: 512,
  maxBytes: 48 * 1024 * 1024, // Maksimal 48 MB RAM untuk cache tile raster
  ttlMs: 10 * 60 * 1000,
})

export function isSafePmTilesKey(key: string): boolean {
  if (!key || key.includes('..') || key.includes('\0') || key.includes('\\')) {
    return false
  }
  const clean = key.startsWith('pmtiles://') ? key.slice('pmtiles://'.length) : key
  return (
    (clean.startsWith('pmtiles/') || clean.startsWith('https://')) &&
    clean.toLowerCase().endsWith('.pmtiles')
  )
}

export function normalizePmTilesKey(raw: string): string {
  return raw.startsWith('pmtiles://') ? raw.slice('pmtiles://'.length) : raw
}

function tileTypeToFormat(tileType: TileType): {
  tileFormat: 'webp' | 'png' | 'jpg'
  contentType: string
} {
  if (tileType === TileType.Png) {
    return { tileFormat: 'png', contentType: 'image/png' }
  }
  if (tileType === TileType.Jpeg) {
    return { tileFormat: 'jpg', contentType: 'image/jpeg' }
  }
  return { tileFormat: 'webp', contentType: 'image/webp' }
}

function makeWeakEtag(key: string): string {
  return `W/"${Bun.hash(key).toString(16)}"`
}

async function openPmTilesArchive(rawKey: string): Promise<PMTiles | null> {
  const key = normalizePmTilesKey(rawKey)
  if (!isSafePmTilesKey(key)) return null

  const cached = archiveCache.get(key)
  if (cached) return cached

  let source: Source
  if (key.startsWith('https://')) {
    source = new FetchSource(key)
  } else {
    if (!(await objectExists(key))) return null
    source = new StorageSource(key)
  }

  const archive = new PMTiles(source)
  archiveCache.set(key, archive, 1024)
  return archive
}

export async function inspectPmTilesHeader(rawKey: string): Promise<PmTilesArchiveMeta | null> {
  const archive = await openPmTilesArchive(rawKey)
  if (!archive) return null

  const header = await archive.getHeader()
  const { tileFormat, contentType } = tileTypeToFormat(header.tileType)
  const bbox: [number, number, number, number] = [
    Number.isFinite(header.minLon) ? header.minLon : 110.26,
    Number.isFinite(header.minLat) ? header.minLat : -7.25,
    Number.isFinite(header.maxLon) ? header.maxLon : 110.31,
    Number.isFinite(header.maxLat) ? header.maxLat : -7.2,
  ]

  return {
    minZoom: header.minZoom,
    maxZoom: header.maxZoom,
    bbox,
    tileFormat,
    contentType,
  }
}

export async function getRasterTileFromPmTiles(
  rawKey: string,
  z: number,
  x: number,
  y: number
): Promise<RasterTileFetchResult> {
  const key = normalizePmTilesKey(rawKey)
  const cacheKey = `${key}:${z}/${x}/${y}`
  const etag = makeWeakEtag(cacheKey)

  const cached = rasterTileCache.get(cacheKey)
  if (cached) {
    if (cached.buffer.byteLength === 0) {
      return { status: 'empty', etag, cacheHit: true }
    }
    return {
      status: 'ok',
      buffer: cached.buffer,
      contentType: cached.contentType,
      etag,
      cacheHit: true,
    }
  }

  const archive = await openPmTilesArchive(key)
  if (!archive) {
    return { status: 'archive_missing', etag, cacheHit: false }
  }

  const header = await archive.getHeader()
  if (z < header.minZoom || z > header.maxZoom) {
    rasterTileCache.set(cacheKey, { buffer: new Uint8Array(0), contentType: '' }, 16)
    return { status: 'empty', etag, cacheHit: false }
  }

  const tileResp = await archive.getZxy(z, x, y)
  if (!tileResp || !tileResp.data || tileResp.data.byteLength === 0) {
    rasterTileCache.set(cacheKey, { buffer: new Uint8Array(0), contentType: '' }, 16)
    return { status: 'empty', etag, cacheHit: false }
  }

  const { contentType } = tileTypeToFormat(header.tileType)
  const buffer = new Uint8Array(tileResp.data)
  rasterTileCache.set(cacheKey, { buffer, contentType }, Math.max(1, buffer.byteLength))

  return {
    status: 'ok',
    buffer,
    contentType,
    etag,
    cacheHit: false,
  }
}

export function invalidatePmTilesCache(rawKey?: string): void {
  if (!rawKey) {
    clearAllPmTilesCache()
    return
  }
  const key = normalizePmTilesKey(rawKey)
  archiveCache.delete(key)
  rasterTileCache.deleteByPrefix(`${key}:`)
}

export function clearAllPmTilesCache(): void {
  archiveCache.clear()
  rasterTileCache.clear()
}
