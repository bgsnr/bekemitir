import { beforeEach, describe, expect, test } from 'bun:test'
import { resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { getLayerBySlug } from '../src/usecases/layer/getLayer'
import { getVectorTile } from '../src/usecases/tile/getVectorTile'
import { findGeometryProblem } from '../src/utils/geojson'
import { lngLatToTileXY } from '../src/utils/tileMath'
import { wargaAuth } from './helpers/auth'

async function loginToken(email: string, password: string): Promise<string> {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, clientType: 'mobile' }),
  })
  const json = (await res.json()) as { data: { accessToken: string } }
  return json.data.accessToken
}

function importGeoJson(token: string, body: unknown) {
  return app.request('/api/v1/layers/import-geojson', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
}

const point = (lng: number, lat: number, kode: string) => ({
  type: 'Feature',
  properties: { KODE: kode },
  geometry: { type: 'Point', coordinates: [lng, lat] },
})

const MATA_AIR = {
  type: 'FeatureCollection',
  features: [
    point(110.292, -7.226, 'MA-01'),
    point(110.305, -7.231, 'MA-02'),
    { type: 'Feature', properties: { KODE: 'tanpa-geometri' }, geometry: null },
  ],
}

describe('Chapter 4 — Validasi geometri GeoJSON', () => {
  test('menerima lon/lat valid dan menolak koordinat meter, garis 1 titik, serta poligon terbuka', () => {
    expect(findGeometryProblem({ type: 'Point', coordinates: [110.29, -7.22] })).toBeNull()
    expect(
      findGeometryProblem({
        type: 'Polygon',
        coordinates: [[[110.28, -7.23], [110.29, -7.23], [110.29, -7.22], [110.28, -7.23]]],
      })
    ).toBeNull()

    // Ekspor QGIS yang lupa diubah ke EPSG:4326 (UTM 49S, satuan meter)
    expect(findGeometryProblem({ type: 'Point', coordinates: [430123, 9201456] })).toContain(
      'bukan lon/lat'
    )
    expect(findGeometryProblem({ type: 'LineString', coordinates: [[110.28, -7.23]] })).toContain(
      'minimal 2 titik'
    )
    expect(
      findGeometryProblem({
        type: 'Polygon',
        coordinates: [[[110.28, -7.23], [110.29, -7.23], [110.29, -7.22], [110.28, -7.22]]],
      })
    ).toContain('tidak tertutup')
  })
})

describe('Chapter 4 — POST /layers/import-geojson', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('admin mengimpor GeoJSON titik → layer vektor tersimpan dan langsung tersaji sebagai MVT', async () => {
    const adminToken = await loginToken('admin@kemitir.id', 'AdminKemitir2026!')
    const res = await importGeoJson(adminToken, {
      slug: 'mata-air-kemitir',
      name: 'Titik Mata Air Desa Kemitir',
      geojson: MATA_AIR,
    })
    expect(res.status).toBe(201)

    const layer = await getLayerBySlug('mata-air-kemitir')
    expect(layer).not.toBeNull()
    expect(layer!.layerType).toBe('vector_mvt')
    expect(layer!.geometryType).toBe('Point')
    expect(layer!.featureCount).toBe(2) // fitur tanpa geometri dilewati
    expect(layer!.bbox).toEqual([110.292, -7.231, 110.305, -7.226])

    const { x, y } = lngLatToTileXY(110.292, -7.226, 14)
    const tile = await getVectorTile('mata-air-kemitir', 14, x, y)
    expect(new TextDecoder().decode(tile!.buffer)).toContain('MA-01')
  })

  test('impor ulang slug yang sama mengganti seluruh fitur lama', async () => {
    const adminToken = await loginToken('admin@kemitir.id', 'AdminKemitir2026!')
    await importGeoJson(adminToken, { slug: 'mata-air-kemitir', name: 'Mata Air', geojson: MATA_AIR })

    const res = await importGeoJson(adminToken, {
      slug: 'mata-air-kemitir',
      name: 'Mata Air (revisi)',
      geojson: { type: 'FeatureCollection', features: [point(110.3, -7.23, 'MA-09')] },
    })
    expect(res.status).toBe(201)

    const layer = await getLayerBySlug('mata-air-kemitir')
    expect(layer!.name).toBe('Mata Air (revisi)')
    expect(layer!.featureCount).toBe(1)
  })

  test('file berkoordinat UTM ditolak 400 INVALID_GEOMETRY dengan petunjuk EPSG:4326', async () => {
    const adminToken = await loginToken('admin@kemitir.id', 'AdminKemitir2026!')
    const res = await importGeoJson(adminToken, {
      slug: 'sumur-utm',
      name: 'Sumur (UTM)',
      geojson: { type: 'FeatureCollection', features: [point(430123, 9201456, 'S-01')] },
    })
    expect(res.status).toBe(400)
    const json = (await res.json()) as { error: { code: string; message: string } }
    expect(json.error.code).toBe('INVALID_GEOMETRY')
    expect(json.error.message).toContain('EPSG:4326')
    expect(await getLayerBySlug('sumur-utm')).toBeNull()
  })

  test('warga ditolak 403 dan slug sistem ditolak 400', async () => {
    const wargaToken = (await wargaAuth()).Authorization.slice('Bearer '.length)
    const forbidden = await importGeoJson(wargaToken, {
      slug: 'mata-air-kemitir',
      name: 'Mata Air',
      geojson: MATA_AIR,
    })
    expect(forbidden.status).toBe(403)

    const adminToken = await loginToken('admin@kemitir.id', 'AdminKemitir2026!')
    const reserved = await importGeoJson(adminToken, {
      slug: 'laporan',
      name: 'Bentrok',
      geojson: MATA_AIR,
    })
    expect(reserved.status).toBe(400)
  })
})
