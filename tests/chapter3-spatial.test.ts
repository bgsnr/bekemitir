import { beforeEach, describe, expect, test } from 'bun:test'
import { resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { listLayers } from '../src/usecases/layer/listLayers'
import { updateLayer } from '../src/usecases/layer/updateLayer'
import { listPublicReports } from '../src/usecases/report/listReports'
import { syncReports } from '../src/usecases/report/syncReports'
import { changeReportStatus } from '../src/usecases/report/updateReportStatus'
import { getDroughtSummary } from '../src/usecases/summary/getDroughtSummary'
import { getVectorTile } from '../src/usecases/tile/getVectorTile'
import { SEED_IDS, seedDatabase } from '../src/infrastructure/database/seed'
import { decodeReportCursor } from '../src/utils/reportCursor'
import { isValidTileCoord, lngLatToTileXY, tileToBBox } from '../src/utils/tileMath'

describe('Chapter 3 — Web Mercator Tile Math O(1) & MVT PostGIS ST_AsMVT', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    await seedDatabase()
  })

  test('isValidTileCoord, lngLatToTileXY, dan tileToBBox konsisten pada koordinat Desa Kemitir', () => {
    expect(isValidTileCoord(14, 13211, 8521)).toBe(true)
    expect(isValidTileCoord(-1, 0, 0)).toBe(false)
    expect(isValidTileCoord(2, 4, 0)).toBe(false) // max index pada z=2 adalah 3

    const { x, y } = lngLatToTileXY(110.295, -7.228, 14)
    const [minLng, minLat, maxLng, maxLat] = tileToBBox(14, x, y)
    expect(110.295).toBeGreaterThanOrEqual(minLng)
    expect(110.295).toBeLessThanOrEqual(maxLng)
    expect(-7.228).toBeGreaterThanOrEqual(minLat)
    expect(-7.228).toBeLessThanOrEqual(maxLat)
  })

  test('getVectorTile menghasilkan binary MVT valid, melayani Cache Hit O(1), dan mengembalikan ETag', async () => {
    const { x, y } = lngLatToTileXY(110.295, -7.228, 14)

    // Request pertama -> Cache Miss (query GiST + ST_AsMVT)
    const first = await getVectorTile('batas-dusun-kemitir', 14, x, y)
    expect(first).not.toBeNull()
    expect(first!.cacheHit).toBe(false)
    expect(first!.buffer.byteLength).toBeGreaterThan(20)
    expect(first!.etag).toStartWith('W/"')

    // Pastikan nama layer 'batas-dusun-kemitir' ter-encode di dalam binary Protobuf MVT
    const textDecoded = new TextDecoder().decode(first!.buffer)
    expect(textDecoded).toContain('batas-dusun-kemitir')
    expect(textDecoded).toContain('status_kekeringan')

    // Request kedua pada koordinat yang sama -> Cache Hit O(1) dengan ETag identik
    const second = await getVectorTile('batas-dusun-kemitir', 14, x, y)
    expect(second).not.toBeNull()
    expect(second!.cacheHit).toBe(true)
    expect(second!.etag).toBe(first!.etag)

    // Tile di luar area Desa Kemitir (misal z=14, x=0, y=0) -> buffer kosong 0 byte
    const emptyTile = await getVectorTile('batas-dusun-kemitir', 14, 0, 0)
    expect(emptyTile).not.toBeNull()
    expect(emptyTile!.buffer.byteLength).toBe(0)
  })

  test('getVectorTile untuk layer laporan dan invalidasi otomatis saat update layer', async () => {
    const { x, y } = lngLatToTileXY(110.304, -7.228, 14)
    const reportTile = await getVectorTile('laporan', 14, x, y)
    expect(reportTile).not.toBeNull()
    expect(reportTile!.buffer.byteLength).toBeGreaterThan(20)
    expect(new TextDecoder().decode(reportTile!.buffer)).toContain('jenis_kondisi')

    const layers = await listLayers()
    expect(layers.length).toBe(1)
    expect(layers[0].tileUrlTemplate).toMatch(
      /^\/api\/v1\/tiles\/batas-dusun-kemitir\/\{z\}\/\{x\}\/\{y\}\.mvt\?v=\d+$/
    )

    const updated = await updateLayer(
      SEED_IDS.dusunLayerId,
      { name: 'Batas Dusun Kemitir (Updated)' },
      { userId: SEED_IDS.adminUserId, role: 'admin' }
    )
    expect(updated?.name).toBe('Batas Dusun Kemitir (Updated)')
  })
})

describe('Chapter 3 — Cursor Pagination O(log N + L) & Batch Offline Sync O(B log N)', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    await seedDatabase()
  })

  test('listPublicReports hanya laporan terverifikasi, cursor pagination, dan filter bbox', async () => {
    // Seed: 4 laporan, 3 sudah diverifikasi/ditindaklanjuti (publik), 1 masih terkirim
    const page1 = await listPublicReports({ limit: 2 })
    expect(page1.items.length).toBe(2)
    expect(page1.nextCursor).not.toBeNull()

    const page2 = await listPublicReports({ limit: 2, cursor: decodeReportCursor(page1.nextCursor!) })
    expect(page2.items.length).toBe(1)
    expect(page2.nextCursor).toBeNull()

    const ids1 = new Set(page1.items.map((i) => i.id))
    for (const item of page2.items) expect(ids1.has(item.id)).toBe(false)
    expect([...page1.items, ...page2.items].every((i) => i.status !== 'terkirim')).toBe(true)

    // Filter bbox sempit di sekitar laporan pertama (110.304, -7.228; dikaburkan maks ±50 m)
    const bboxFiltered = await listPublicReports({ limit: 25, bbox: [110.3, -7.23, 110.306, -7.226] })
    expect(bboxFiltered.items.length).toBe(1)
    expect(bboxFiltered.items[0].jenisKondisi).toBe('sumber_air_kering')
  })

  test('syncReports idempoten terhadap clientId; ringkasan publik baru berubah setelah diverifikasi admin', async () => {
    const wargaRls = { userId: SEED_IDS.wargaUserId, role: 'warga' as const }
    const adminRls = { userId: SEED_IDS.adminUserId, role: 'admin' as const }
    const offlineClientId = '99999999-9999-4999-8999-999999999901'
    const item = {
      clientId: offlineClientId,
      jenisKondisi: 'sumber_air_kering' as const,
      severity: 'waspada' as const,
      keterangan: 'Embung Kemitir Utara menyusut',
      observedAt: '2026-10-20T06:00:00.000Z',
      lng: 110.299,
      lat: -7.22,
    }

    const sync1 = await syncReports([item], wargaRls)
    expect(sync1.syncedCount).toBe(1)
    expect(sync1.items[0].status).toBe('terkirim')
    // Laporan terkirim belum masuk ringkasan publik
    expect((await getDroughtSummary()).totalReports).toBe(3)

    // Kiriman ulang clientId yang sama (retry jaringan) dengan severity diperbarui
    const sync2 = await syncReports(
      [{ ...item, severity: 'siaga', observedAt: '2026-10-20T08:00:00.000Z' }],
      wargaRls
    )
    expect(sync2.syncedCount).toBe(1)
    expect(sync2.items[0].severity).toBe('siaga')
    expect(sync2.items[0].id).toBe(sync1.items[0].id)

    const verified = await changeReportStatus(
      { reportId: sync1.items[0].id, to: 'diverifikasi', catatan: '' },
      adminRls
    )
    expect(verified.status).toBe('ok')

    const summary = await getDroughtSummary()
    expect(summary.totalReports).toBe(4)
    expect(summary.bySeverity.siaga).toBe(2)
  })
})
