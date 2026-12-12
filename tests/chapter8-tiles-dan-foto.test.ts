import { beforeEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { lngLatToTileXY } from '../src/utils/tileMath'
import { getLocalStoragePath } from '../src/infrastructure/storage/objectStorage'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { wargaAuth } from './helpers/auth'

describe('Chapter 8 — Tiered Tile Rate Limiting, Empty Tile 204, & Foto Storage', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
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
