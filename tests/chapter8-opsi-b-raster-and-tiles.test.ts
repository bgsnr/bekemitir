import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { Compression, TileType, zxyToTileId } from 'pmtiles'
import { resetTestDatabase } from './helpers/db'
import { invalidateMapSettingsCache } from '../src/infrastructure/cache/mapSettingsCache'
import { invalidateRasterLayerMetaCache } from '../src/infrastructure/cache/rasterLayerCache'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { lngLatToTileXY } from '../src/utils/tileMath'
import { clearAllPmTilesCache } from '../src/infrastructure/pmtiles/pmtilesReader'
import { getLocalStoragePath } from '../src/infrastructure/storage/objectStorage'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { wargaAuth } from './helpers/auth'

function writeVarint(value: number, out: number[]): void {
  let v = value >>> 0
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80)
    v >>>= 7
  }
  out.push(v)
}

/**
 * Membangun arsip PMTiles v3 biner yang valid secara deterministik dengan 1 tile PNG (1x1 px)
 * pada koordinat (z, x, y) untuk menguji pembaca PMTiles & endpoint /api/v1/raster-tiles.
 */
function buildSyntheticSingleTilePmTiles(z: number, x: number, y: number): Uint8Array {
  // 1x1 PNG valid (67 byte)
  const pngTile = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ])

  const tileId = zxyToTileId(z, x, y)
  // PMTiles v3 Root Directory (uncompressed): numEntries, tileIdDelta, runLength, length, offset+1
  const dirBytes: number[] = []
  writeVarint(1, dirBytes) // 1 entry
  writeVarint(tileId, dirBytes) // tile_id delta dari 0
  writeVarint(1, dirBytes) // run_length = 1
  writeVarint(pngTile.byteLength, dirBytes) // length
  writeVarint(1, dirBytes) // offset = 0 (disimpan sebagai offset + 1)

  const rootDir = new Uint8Array(dirBytes)
  const metadata = new TextEncoder().encode('{}')

  const headerSize = 127
  const rootDirOffset = headerSize
  const metadataOffset = rootDirOffset + rootDir.byteLength
  const tileDataOffset = metadataOffset + metadata.byteLength
  const totalSize = tileDataOffset + pngTile.byteLength

  const buf = new Uint8Array(totalSize)
  const view = new DataView(buf.buffer)

  // Magic "PMTiles" + spec version 3
  const magic = new TextEncoder().encode('PMTiles')
  buf.set(magic, 0)
  buf[7] = 3

  view.setBigUint64(8, BigInt(rootDirOffset), true)
  view.setBigUint64(16, BigInt(rootDir.byteLength), true)
  view.setBigUint64(24, BigInt(metadataOffset), true)
  view.setBigUint64(32, BigInt(metadata.byteLength), true)
  view.setBigUint64(40, BigInt(tileDataOffset), true) // leaf dir offset (empty)
  view.setBigUint64(48, 0n, true) // leaf dir length = 0
  view.setBigUint64(56, BigInt(tileDataOffset), true)
  view.setBigUint64(64, BigInt(pngTile.byteLength), true)
  view.setBigUint64(72, 1n, true) // numAddressedTiles
  view.setBigUint64(80, 1n, true) // numTileEntries
  view.setBigUint64(88, 1n, true) // numTileContents
  buf[96] = 1 // clustered
  buf[97] = Compression.None // internalCompression
  buf[98] = Compression.None // tileCompression
  buf[99] = TileType.Png // tileType
  buf[100] = z // minZoom
  buf[101] = z // maxZoom

  // Bounds & center Desa Kemitir (dikali 1e7, Int32 little-endian)
  view.setInt32(102, Math.round(110.26 * 1e7), true)
  view.setInt32(106, Math.round(-7.25 * 1e7), true)
  view.setInt32(110, Math.round(110.31 * 1e7), true)
  view.setInt32(114, Math.round(-7.2 * 1e7), true)
  buf[118] = z // centerZoom
  view.setInt32(119, Math.round(110.281 * 1e7), true)
  view.setInt32(123, Math.round(-7.225 * 1e7), true)

  buf.set(rootDir, rootDirOffset)
  buf.set(metadata, metadataOffset)
  buf.set(pngTile, tileDataOffset)

  return buf
}

async function loginAdmin(): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@kemitir.id',
      password: 'AdminKemitir2026!',
      clientType: 'mobile',
    }),
  })
  expect(res.status).toBe(200)
  const json = (await res.json()) as { data: { accessToken: string } }
  return json.data.accessToken
}

describe('Chapter 8 — Tiered Tile Rate Limiting, Empty Tile 204, & Opsi B Raster PMTiles', () => {
  const testKey = 'pmtiles/test-orthofoto-kemitir.pmtiles'
  const testFilePath = getLocalStoragePath(testKey)

  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearAllPmTilesCache()
    invalidateRasterLayerMetaCache()
    invalidateMapSettingsCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  afterEach(() => {
    try {
      rmSync(testFilePath, { force: true })
    } catch {
      // Abaikan
    }
  })

  test('Tiered rate limiter memisahkan trafik tile (3.000/menit) dari JSON API (300/menit) agar bebas 429', async () => {
    const { x, y } = lngLatToTileXY(110.295, -7.228, 14)
    const tileUrl = `/api/v1/tiles/batas-dusun-kemitir/14/${x}/${y}.mvt`

    // Kirim 320 request tile berturut-turut (> batas api_global 300) -> tetap 200, tidak 429
    let lastRes: Response | null = null
    for (let i = 0; i < 320; i++) {
      lastRes = await app.request(tileUrl)
      expect(lastRes.status).toBe(200)
    }
    expect(lastRes?.headers.get('X-RateLimit-Limit')).toBe('3000')
    expect(lastRes?.headers.get('X-Tile-Cache')).toBe('HIT')

    // Pastikan bucket JSON API tetap independen & belum terkuras oleh request tile
    const jsonRes = await app.request('/api/v1/health')
    expect(jsonRes.status).toBe(200)
    expect(jsonRes.headers.get('X-RateLimit-Limit')).toBe('300')
  })

  test('MVT tile kosong mengembalikan 204 No Content dan layer laporan memiliki Cache-Control pendek (30s)', async () => {
    // Tile di tengah Samudra Atlantik (0,0 pada z14) -> kosong -> 204 No Content
    const emptyRes = await app.request('/api/v1/tiles/batas-dusun-kemitir/14/0/0.mvt')
    expect(emptyRes.status).toBe(204)
    expect(emptyRes.headers.get('ETag')).not.toBeNull()
    expect(emptyRes.headers.get('Cache-Control')).toContain('max-age=3600')

    // Tile laporan warga di Kemitir -> Cache-Control pendek (max-age=30)
    const { x, y } = lngLatToTileXY(110.295, -7.228, 14)
    const obsRes = await app.request(`/api/v1/tiles/laporan/14/${x}/${y}.mvt`)
    expect([200, 204]).toContain(obsRes.status)
    expect(obsRes.headers.get('Cache-Control')).toContain('max-age=30')
  })

  test('Admin dapat mendaftarkan layer PMTiles Opsi B dan klien dapat mengambil tile XYZ (200 / 304 / 204)', async () => {
    const z = 14
    const { x, y } = lngLatToTileXY(110.281, -7.225, z)

    mkdirSync(dirname(testFilePath), { recursive: true })
    await Bun.write(testFilePath, buildSyntheticSingleTilePmTiles(z, x, y))

    const adminToken = await loginAdmin()

    const regRes = await app.request('/api/v1/layers/register-pmtiles', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        slug: 'orthofoto-rgb-kemitir',
        name: 'Orthofoto Drone Desa Kemitir (RGB)',
        pmtilesKey: testKey,
        groupCode: 'peta_dasar',
        layerCode: 'L-06',
        defaultOpacity: 0.95,
      }),
    })
    expect(regRes.status).toBe(201)
    const regJson = (await regRes.json()) as {
      data: {
        archiveDetected: boolean
        layer: {
          slug: string
          layerType: string
          minZoom: number
          maxZoom: number
          rasterTileUrlTemplate: string | null
          bbox: [number, number, number, number]
        }
      }
    }
    expect(regJson.data.archiveDetected).toBe(true)
    expect(regJson.data.layer.layerType).toBe('raster_pmtiles')
    expect(regJson.data.layer.minZoom).toBe(14)
    expect(regJson.data.layer.maxZoom).toBe(14)
    expect(regJson.data.layer.rasterTileUrlTemplate).toBe(
      '/api/v1/raster-tiles/orthofoto-rgb-kemitir/{z}/{x}/{y}.png'
    )

    // 1. Ambil tile valid -> 200 OK image/png + ETag + Cache-Control immutable
    const tileUrl = `/api/v1/raster-tiles/orthofoto-rgb-kemitir/${z}/${x}/${y}.png`
    const res200 = await app.request(tileUrl)
    expect(res200.status).toBe(200)
    expect(res200.headers.get('Content-Type')).toBe('image/png')
    expect(res200.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')

    // Admin (yang juga bisa melihat layer privat) tidak boleh mendapat tile yang boleh di-cache CDN
    const adminTileRes = await app.request(tileUrl, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    expect(adminTileRes.headers.get('Cache-Control')).toStartWith('private')
    const etag = res200.headers.get('ETag')
    expect(etag).not.toBeNull()
    const bytes = new Uint8Array(await res200.arrayBuffer())
    expect(bytes[0]).toBe(0x89) // PNG magic byte

    // 2. Request kedua dengan If-None-Match -> 304 Not Modified (HIT)
    const res304 = await app.request(tileUrl, { headers: { 'If-None-Match': etag! } })
    expect(res304.status).toBe(304)
    expect(res304.headers.get('X-Tile-Cache')).toBe('HIT')

    // 3. Tile di luar cakupan arsip -> 204 No Content
    const res204 = await app.request(`/api/v1/raster-tiles/orthofoto-rgb-kemitir/${z}/0/0.png`)
    expect(res204.status).toBe(204)

    // 4. Konfigurasi map-config Opsi B orthophoto menghasilkan tileUrlTemplate siap pakai
    const patchRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        orthophotoPmtilesKey: testKey,
        orthophotoOpacity: 0.9,
      }),
    })
    expect(patchRes.status).toBe(200)
    const cfgJson = (await patchRes.json()) as {
      data: { orthophoto: { tileUrlTemplate: string | null } }
    }
    expect(cfgJson.data.orthophoto.tileUrlTemplate).toBe(
      '/api/v1/raster-tiles/__orthophoto/{z}/{x}/{y}.webp'
    )

    // Endpoint __orthophoto juga melayani tile langsung dari map_settings
    const orthoTileRes = await app.request(`/api/v1/raster-tiles/__orthophoto/${z}/${x}/${y}.png`)
    expect(orthoTileRes.status).toBe(200)
  })

  test('foto: presign → PUT /reports/photo-upload → GET /storage utuh & dengan Range', async () => {
    const auth = await wargaAuth()

    const png = new Uint8Array(200)
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

    const presign = await app.request('/api/v1/reports/photo-presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ contentType: 'image/png', sizeBytes: png.byteLength }),
    })
    const target = ((await presign.json()) as { data: { key: string; uploadUrl: string } }).data
    expect(target.uploadUrl).toStartWith('/api/v1/reports/photo-upload?key=')

    try {
      const put = await app.request(target.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', ...auth },
        body: png,
      })
      expect(put.status).toBe(200)

      // Key milik user lain ditolak
      const stolen = await app.request(
        '/api/v1/reports/photo-upload?key=photos/11111111-1111-4111-8111-111111111111/x.png',
        { method: 'PUT', headers: { 'Content-Type': 'image/png', ...auth }, body: png }
      )
      expect(stolen.status).toBe(400)

      // Foto yang belum ditautkan ke laporan hanya bisa dibuka pengunggah & admin
      const full = await app.request(`/api/v1/storage/${target.key}`, { headers: auth })
      expect(full.status).toBe(200)
      expect(full.headers.get('Content-Type')).toBe('image/png')
      expect(full.headers.get('Cache-Control')).toStartWith('private')
      expect((await full.arrayBuffer()).byteLength).toBe(200)

      const ranged = await app.request(`/api/v1/storage/${target.key}`, {
        headers: { Range: 'bytes=1-3', ...auth },
      })
      expect(ranged.status).toBe(206)
      expect(ranged.headers.get('Content-Range')).toBe('bytes 1-3/200')
      expect(new TextDecoder().decode(await ranged.arrayBuffer())).toBe('PNG')
    } finally {
      rmSync(getLocalStoragePath(target.key), { force: true })
    }
  })
})
