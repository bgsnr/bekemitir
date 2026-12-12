import { beforeEach, describe, expect, test } from 'bun:test'
import { resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { SEED_IDS, seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { adminAccessToken, wargaAuth } from './helpers/auth'


describe('Chapter 7 — Server-Driven 3D Map Config, Presets & Layer Metadata', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('GET /api/v1/map-config mengembalikan terrain DEM eksternal, 8 grup layer, 3 preset, dan design tokens', async () => {
    const res = await app.request('/api/v1/map-config')
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: {
        camera: { center: [number, number]; zoom: number; pitch: number; bearing: number }
        terrain: { enabled: boolean; mode: string; exaggeration: number }
        basemaps: { id: string; name: string; isDefault: boolean }[]
        layerGroups: { code: string; name: string }[]
        overlayPresets: { slug: string; layersConfig: unknown[] }[]
        designTokens: { brand: { appName: string }; droughtSeverity: Record<string, string> }
      }
    }

    expect(body.success).toBe(true)
    expect(body.data.camera.center).toEqual([110.281, -7.225])
    expect(body.data.camera.pitch).toBe(45)

    // Terrain netral provider: hanya nyala/mati & skala (sumber DEM dipilih tiap klien)
    expect(body.data.terrain).toEqual({ enabled: true, mode: 'external_dem', exaggeration: 1.4 })

    // Raster drone sudah dihapus: tidak ada blok orthophoto di payload
    expect(body.data).not.toHaveProperty('orthophoto')

    // Basemap netral provider (tanpa URL style), grup layer, preset multi-layer overlay, dan design tokens
    expect(body.data.basemaps).toEqual([
      { id: 'satellite-streets', name: 'Satelit & Nama Desa', isDefault: true },
      { id: 'outdoors', name: 'Lereng & Topografi', isDefault: false },
      { id: 'streets', name: 'Peta Jalan Desa', isDefault: false },
    ])
    expect(body.data.layerGroups.length).toBe(8)
    expect(body.data.overlayPresets.length).toBe(3)
    expect(body.data.overlayPresets[0].slug).toBe('ancaman-keterpaparan-air-partisipatif')
    expect(body.data.designTokens.brand.appName).toBe('Kemitir Tangguh Bencana')
    expect(body.data.designTokens.droughtSeverity.awas).toBe('#DC2626')
  })

  test('PATCH /api/v1/map-config ditolak untuk anon (401) dan warga (403)', async () => {
    const anonRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ terrainExaggeration: 1.6 }),
    })
    expect(anonRes.status).toBe(401)

    const wargaRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(await wargaAuth()) },
      body: JSON.stringify({ terrainExaggeration: 1.6 }),
    })
    expect(wargaRes.status).toBe(403)
  })

  test('Admin dapat mengatur skala & mematikan terrain; URL/encoding DEM, DTM drone & orthofoto ditolak', async () => {
    const adminToken = await adminAccessToken()
    const patch = (body: Record<string, unknown>) =>
      app.request('/api/v1/map-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(body),
      })

    const okRes = await patch({ terrainExaggeration: 1.8 })
    expect(okRes.status).toBe(200)
    const json = (await okRes.json()) as { data: { terrain: unknown } }
    expect(json.data.terrain).toEqual({ enabled: true, mode: 'external_dem', exaggeration: 1.8 })

    const offJson = (await (await patch({ terrainMode: 'off' })).json()) as {
      data: { terrain: unknown }
    }
    expect(offJson.data.terrain).toEqual({ enabled: false, mode: 'off', exaggeration: 1.8 })

    // Sumber DEM milik tiap klien: URL/encoding dari backend akan membuat web & app tidak sinkron
    const terrarium = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
    expect((await patch({ terrainUrl: terrarium })).status).toBe(400)
    expect((await patch({ terrainEncoding: 'terrarium' })).status).toBe(400)
    expect((await patch({ terrainMode: 'pmtiles_dtm' })).status).toBe(400)
    expect((await patch({ orthophotoPmtilesKey: 'pmtiles/orthofoto.pmtiles' })).status).toBe(400)
  })

  test('Admin dapat mengatur daftar basemap; id tak dikenal, URL style, dan id ganda ditolak', async () => {
    const adminToken = await adminAccessToken()
    const patch = (body: Record<string, unknown>) =>
      app.request('/api/v1/map-config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(body),
      })

    const basemaps = [
      { id: 'outdoors', name: 'Lereng', isDefault: true },
      { id: 'satellite-streets', name: 'Satelit', isDefault: false },
    ]
    const okRes = await patch({ basemaps })
    expect(okRes.status).toBe(200)
    expect(((await okRes.json()) as { data: { basemaps: unknown } }).data.basemaps).toEqual(basemaps)

    // id yang tidak dikenal kedua klien akan diam-diam jatuh ke style lain di web → wajib ditolak
    expect((await patch({ basemaps: [{ id: 'drone', name: 'Drone', isDefault: true }] })).status).toBe(400)
    expect(
      (
        await patch({
          basemaps: [
            {
              id: 'streets',
              name: 'Jalan',
              isDefault: true,
              styleUrl: 'mapbox://styles/mapbox/streets-v12',
            },
          ],
        })
      ).status
    ).toBe(400)
    expect(
      (
        await patch({
          basemaps: [
            { id: 'streets', name: 'Jalan', isDefault: true },
            { id: 'streets', name: 'Jalan 2', isDefault: false },
          ],
        })
      ).status
    ).toBe(400)
  })

  test('PATCH /api/v1/map-config menolak input tidak valid via Zod (400)', async () => {
    const adminToken = await adminAccessToken()

    const badCoordRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ center: [250, -7.22], pitch: 120 }),
    })
    expect(badCoordRes.status).toBe(400)
  })

  test('Admin dapat membuat & menghapus preset overlay serta memperbarui metadata layer spasial', async () => {
    const adminToken = await adminAccessToken()

    const createRes = await app.request('/api/v1/map-config/presets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        slug: 'kemarau-ekstrem-2026',
        name: 'Evaluasi Kemarau Ekstrem 2026',
        layersConfig: [
          { layerSlug: 'batas-dusun-kemitir', opacity: 0.7, order: 1 },
          { layerSlug: 'ancaman-kekeringan', opacity: 0.6, order: 2 },
        ],
      }),
    })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as { data: { preset: { id: string; slug: string } } }
    expect(created.data.preset.slug).toBe('kemarau-ekstrem-2026')

    // Duplikasi slug ditolak 409
    const dupRes = await app.request('/api/v1/map-config/presets', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        slug: 'kemarau-ekstrem-2026',
        name: 'Duplikat',
        layersConfig: [{ layerSlug: 'batas-dusun-kemitir', opacity: 0.7, order: 1 }],
      }),
    })
    expect(dupRes.status).toBe(409)

    // Hapus preset
    const delRes = await app.request(`/api/v1/map-config/presets/${created.data.preset.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    expect(delRes.status).toBe(200)

    // Perbarui grup, kode layer, & metadata ilmiah pada layer seed
    const patchLayerRes = await app.request(`/api/v1/layers/${SEED_IDS.dusunLayerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        groupCode: 'peta_dasar',
        layerCode: 'L-01',
        displayOrder: 1,
        defaultOpacity: 0.75,
        metadata: { sumber: 'Tim Geodesi KKN', tahun: 2026, skala: '1:5000' },
      }),
    })
    expect(patchLayerRes.status).toBe(200)
    const patchedLayer = (await patchLayerRes.json()) as {
      data: {
        layer: {
          groupCode: string
          layerCode: string
          defaultOpacity: number
          metadata: { tahun: number }
        }
      }
    }
    expect(patchedLayer.data.layer.groupCode).toBe('peta_dasar')
    expect(patchedLayer.data.layer.layerCode).toBe('L-01')
    expect(patchedLayer.data.layer.defaultOpacity).toBe(0.75)
    expect(patchedLayer.data.layer.metadata.tahun).toBe(2026)
  })
})
