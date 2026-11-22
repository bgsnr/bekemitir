import { beforeEach, describe, expect, test } from 'bun:test'
import { resetSqliteForTests } from '../src/db/client'
import { clearAllTileCache } from '../src/db/queries/tiles'
import { SEED_IDS, seedDatabase } from '../src/db/seed'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middleware/rate-limit'

async function loginMobile(email: string, password: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, clientType: 'mobile' }),
  })
  expect(res.status).toBe(200)
  const json = (await res.json()) as { data: { accessToken: string } }
  return json.data.accessToken
}

describe('Chapter 7 — Server-Driven 3D Map Config (Opsi A -> Opsi B), Presets & Layer Metadata', () => {
  beforeEach(async () => {
    resetSqliteForTests(':memory:')
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('GET /api/v1/map-config mengembalikan default Opsi A (Mapbox 3D Terrain), 8 grup layer, 3 preset, dan design tokens', async () => {
    const res = await app.request('/api/v1/map-config')
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: {
        camera: { center: [number, number]; zoom: number; pitch: number; bearing: number }
        terrain: {
          enabled: boolean
          mode: string
          type: string
          url: string | null
          encoding: string
          tileSize: number
          exaggeration: number
        }
        orthophoto: { enabled: boolean; r2PmtilesKey: string | null; pmtilesUrl: string | null }
        basemaps: { id: string; styleUrl?: string; isDefault: boolean }[]
        layerGroups: { code: string; name: string }[]
        overlayPresets: { slug: string; layersConfig: unknown[] }[]
        designTokens: { brand: { appName: string }; droughtSeverity: Record<string, string> }
      }
    }

    expect(body.success).toBe(true)
    expect(body.data.camera.center).toEqual([110.281, -7.225])
    expect(body.data.camera.pitch).toBe(45)

    // Verifikasi Opsi A aktif secara default (Mapbox 3D Terrain DEM)
    expect(body.data.terrain.enabled).toBe(true)
    expect(body.data.terrain.mode).toBe('external_dem')
    expect(body.data.terrain.encoding).toBe('mapbox')
    expect(body.data.terrain.tileSize).toBe(512)
    expect(body.data.terrain.url).toBe('mapbox://mapbox.mapbox-terrain-dem-v1')

    // Orthofoto drone belum aktif pada Opsi A
    expect(body.data.orthophoto.enabled).toBe(false)
    expect(body.data.orthophoto.pmtilesUrl).toBeNull()

    // Katalog basemap Mapbox, grup layer, preset multi-layer overlay, dan design tokens tersedia
    expect(body.data.basemaps.length).toBeGreaterThanOrEqual(3)
    expect(body.data.basemaps[0].styleUrl).toBe('mapbox://styles/mapbox/satellite-streets-v12')
    expect(body.data.layerGroups.length).toBe(8)
    expect(body.data.overlayPresets.length).toBe(3)
    expect(body.data.overlayPresets[0].slug).toBe('ancaman-keterpaparan-air-partisipatif')
    expect(body.data.designTokens.brand.appName).toBe('Kemitir Tangguh Bencana')
    expect(body.data.designTokens.droughtSeverity.awas).toBe('#DC2626')
  })

  test('PATCH /api/v1/map-config ditolak untuk anon (401) dan petugas (403)', async () => {
    const anonRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ terrainExaggeration: 1.6 }),
    })
    expect(anonRes.status).toBe(401)

    const petugasToken = await loginMobile('petugas@kemitir.id', 'PetugasKemitir2026!')
    const petugasRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${petugasToken}`,
      },
      body: JSON.stringify({ terrainExaggeration: 1.6 }),
    })
    expect(petugasRes.status).toBe(403)
  })

  test('Admin dapat melakukan upgrade live dari Opsi A ke Opsi B (DTM + Orthofoto Drone PMTiles) tanpa ubah kode klien', async () => {
    const adminToken = await loginMobile('admin@kemitir.id', 'AdminKemitir2026!')

    const patchRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        terrainMode: 'pmtiles_dtm',
        terrainUrl: 'pmtiles/dtm-kemitir-2026.pmtiles',
        terrainEncoding: 'terrarium',
        terrainExaggeration: 1.8,
        orthophotoPmtilesKey: 'pmtiles/orthofoto-kemitir-2026.pmtiles',
        orthophotoOpacity: 0.95,
      }),
    })
    expect(patchRes.status).toBe(200)

    const getRes = await app.request('/api/v1/map-config')
    const json = (await getRes.json()) as {
      data: {
        terrain: { enabled: boolean; mode: string; url: string; exaggeration: number }
        orthophoto: { enabled: boolean; pmtilesUrl: string; opacity: number }
      }
    }

    expect(json.data.terrain.enabled).toBe(true)
    expect(json.data.terrain.mode).toBe('pmtiles_dtm')
    expect(json.data.terrain.url).toStartWith('pmtiles://')
    expect(json.data.terrain.url).toContain('pmtiles/dtm-kemitir-2026.pmtiles')
    expect(json.data.terrain.exaggeration).toBe(1.8)
    expect(json.data.orthophoto.enabled).toBe(true)
    expect(json.data.orthophoto.pmtilesUrl).toContain('pmtiles/orthofoto-kemitir-2026.pmtiles')
    expect(json.data.orthophoto.opacity).toBe(0.95)
  })

  test('PATCH /api/v1/map-config menolak input tidak valid & path traversal via Zod (400)', async () => {
    const adminToken = await loginMobile('admin@kemitir.id', 'AdminKemitir2026!')

    const badCoordRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ center: [250, -7.22], pitch: 120 }),
    })
    expect(badCoordRes.status).toBe(400)

    const traversalRes = await app.request('/api/v1/map-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ orthophotoPmtilesKey: 'pmtiles/../../etc/passwd' }),
    })
    expect(traversalRes.status).toBe(400)
  })

  test('Admin dapat membuat & menghapus preset overlay serta memperbarui metadata layer spasial', async () => {
    const adminToken = await loginMobile('admin@kemitir.id', 'AdminKemitir2026!')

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
