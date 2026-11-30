import { beforeEach, describe, expect, test } from 'bun:test'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { getOwnerPool } from '../src/infrastructure/database/client'
import { getLayerBySlug } from '../src/usecases/layer/getLayer'
import { listLayers } from '../src/usecases/layer/listLayers'
import { updateLayer } from '../src/usecases/layer/updateLayer'
import { computeGeoJsonBBox } from '../src/utils/geojson'
import { SEED_IDS, seedDatabase } from '../src/infrastructure/database/seed'
import { execTestSql, resetTestDatabase } from './helpers/db'

describe('Chapter 2 — Iterative BBox O(V) & Indeks GiST PostGIS', () => {
  beforeEach(async () => {
    await resetTestDatabase()
  })

  test('computeGeoJsonBBox menghitung bbox secara iteratif O(V) untuk Point dan MultiPolygon', () => {
    const pointBBox = computeGeoJsonBBox({
      type: 'Point',
      coordinates: [110.301, -7.225],
    })
    expect(pointBBox).toEqual([110.301, -7.225, 110.301, -7.225])

    const multiPolyBBox = computeGeoJsonBBox({
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [110.28, -7.24],
            [110.30, -7.24],
            [110.30, -7.22],
            [110.28, -7.22],
            [110.28, -7.24],
          ],
        ],
        [
          [
            [110.31, -7.21],
            [110.35, -7.21],
            [110.35, -7.19],
            [110.31, -7.19],
            [110.31, -7.21],
          ],
        ],
      ],
    })
    expect(multiPolyBBox).toEqual([110.28, -7.24, 110.35, -7.19])
  })

  test('setiap kolom geometry memiliki indeks GiST', async () => {
    const geomColumns = (await execTestSql(
      `SELECT f_table_name AS table_name, f_geometry_column AS column_name
       FROM geometry_columns
       WHERE f_table_schema = 'public'`
    )) as { table_name: string; column_name: string }[]
    expect(geomColumns.length).toBeGreaterThanOrEqual(2)

    const gistIndexes = (await execTestSql(
      `SELECT tablename, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexdef ILIKE '%USING gist%'`
    )) as { tablename: string; indexdef: string }[]

    for (const col of geomColumns) {
      const hasGist = gistIndexes.some(
        (idx) => idx.tablename === col.table_name && idx.indexdef.includes(`(${col.column_name})`)
      )
      expect(`${col.table_name}.${col.column_name}:${hasGist}`).toBe(
        `${col.table_name}.${col.column_name}:true`
      )
    }
  })
})

describe('Chapter 2 — Seeding Idempotensi, Filter BBox GiST & Visibilitas Layer', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
  })

  test('seedDatabase mengisi data Desa Kemitir secara idempoten tanpa duplikasi', async () => {
    await seedDatabase()
    // Panggil kedua kali untuk membuktikan idempotensi
    await seedDatabase()

    const [counts] = (await execTestSql(
      `SELECT
         (SELECT COUNT(*)::int FROM users) AS users,
         (SELECT COUNT(*)::int FROM spatial_layers) AS layers,
         (SELECT COUNT(*)::int FROM vector_features) AS features,
         (SELECT COUNT(*)::int FROM drought_reports) AS reports`
    )) as { users: number; layers: number; features: number; reports: number }[]

    expect(counts.users).toBe(2) // admin + warga contoh
    expect(counts.layers).toBe(1)
    expect(counts.features).toBe(3)
    expect(counts.reports).toBe(4)
  })

  test('filter bounding box (&&) memakai indeks GiST dan hanya mengembalikan fitur yang berpotongan', async () => {
    await seedDatabase()

    const spatialSql = `
      SELECT vf.id, vf.properties
      FROM vector_features vf
      WHERE vf.layer_id = $1::uuid
        AND vf.geom && ST_MakeEnvelope($2, $3, $4, $5, 4326)
    `
    const params = [SEED_IDS.dusunLayerId, 110.286, -7.234, 110.29, -7.228]

    // Tabel seed sangat kecil sehingga planner memilih seq scan; matikan agar terbukti indeks GiST dapat dipakai.
    // Diuji dengan akun pemilik: di bawah akun API, policy RLS vector_features (fitur ikut visibilitas layer)
    // membuat PostgreSQL menahan operator && yang tidak "leakproof", sehingga planner memakai indeks layer_id.
    const planText = await getOwnerPool().begin(async (tx) => {
      await tx.unsafe(`SET LOCAL enable_seqscan = off`)
      const planRows = (await tx.unsafe(`EXPLAIN ${spatialSql}`, params)) as {
        'QUERY PLAN': string
      }[]
      return planRows.map((r) => r['QUERY PLAN']).join(' | ')
    })
    expect(planText).toContain('idx_vector_features_geom')

    // Hanya Dusun Krajan Kemitir (KMT-01: 110.285..110.298, -7.235..-7.222) yang berpotongan dengan bbox sempit ini
    const matched = (await execTestSql(spatialSql, params)) as {
      properties: { kode_dusun: string }
    }[]
    expect(matched.length).toBe(1)
    expect(matched[0].properties.kode_dusun).toBe('KMT-01')
  })

  test('kolom JSONB tersimpan sebagai objek/array asli, bukan string JSON dobel-encode', async () => {
    await seedDatabase()
    await updateLayer(
      SEED_IDS.dusunLayerId,
      { metadata: { sumber: 'Tim Geodesi KKN' }, styleConfig: { strokeColor: '#083A26' } },
      { userId: SEED_IDS.adminUserId, role: 'admin' }
    )

    const [types] = (await execTestSql(
      `SELECT
         (SELECT COUNT(*)::int FROM vector_features WHERE jsonb_typeof(properties) <> 'object') AS bad_features,
         (SELECT COUNT(*)::int FROM spatial_layers
            WHERE jsonb_typeof(bbox) <> 'array'
               OR jsonb_typeof(style_config) <> 'object'
               OR jsonb_typeof(metadata) <> 'object') AS bad_layers`
    )) as { bad_features: number; bad_layers: number }[]

    expect(types).toEqual({ bad_features: 0, bad_layers: 0 })
  })

  test('layer privat (is_public = false) tidak terlihat oleh anon, tetapi tetap terlihat oleh admin', async () => {
    await seedDatabase()
    const adminRls = { userId: SEED_IDS.adminUserId, role: 'admin' as const }

    await updateLayer(SEED_IDS.dusunLayerId, { isPublic: false }, adminRls)

    expect(await listLayers()).toHaveLength(0)
    expect(await getLayerBySlug('batas-dusun-kemitir')).toBeNull()

    expect(await listLayers(adminRls)).toHaveLength(1)
    expect(await getLayerBySlug('batas-dusun-kemitir', adminRls)).not.toBeNull()
  })
})
