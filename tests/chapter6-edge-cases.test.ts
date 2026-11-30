import { beforeEach, describe, expect, test } from 'bun:test'
import { resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import { seedDatabase } from '../src/infrastructure/database/seed'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { SEED_IDS } from '../src/infrastructure/database/seed'
import { reportItem, syncReports, wargaAuth } from './helpers/auth'

describe('Chapter 6 — Edge-Case Hardening & Resilience Verification', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('1. Poison Pill Isolation, Duplicate clientId, Out-of-Order Guard, Clock Clamping, Null Island (0,0), & photoKey Ownership', async () => {
    const warga = await wargaAuth()
    const wargaId = SEED_IDS.wargaUserId

    const dupClientId = '88888888-8888-4888-8888-888888888801'
    const futureClientId = '88888888-8888-4888-8888-888888888802'
    const futureDateIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString() // +24 jam (jam HP ngaco)

    // [0] valid (versi awal dupClientId, 10:00)   [1] clientId SAMA di batch yang sama (versi baru, 11:00)
    // [2] jam HP +24 jam -> di-clamp               [3] Null Island (0,0) -> rejected
    // [4] foto milik user lain -> rejected         [5] severity tidak valid -> rejected
    const syncRes = await syncReports(warga, [
      reportItem({ clientId: dupClientId, severity: 'waspada', keterangan: 'Versi Lama 10:00', observedAt: '2026-10-19T10:00:00.000Z' }),
      reportItem({
        clientId: dupClientId,
        keterangan: 'Versi Baru 11:00 (Deduplikasi Batch)',
        photoKeys: [`photos/${wargaId}/77777777-7777-4777-8777-777777777777.jpg`],
        observedAt: '2026-10-19T11:00:00.000Z',
      }),
      reportItem({ clientId: futureClientId, severity: 'awas', observedAt: futureDateIso, lng: 110.301, lat: -7.221 }),
      reportItem({ lng: 0, lat: 0 }),
      reportItem({ photoKeys: ['photos/99999999-9999-4999-8999-999999999999/curian.jpg'] }),
      reportItem({ severity: 'bencana_super_ekstrem' }),
    ])

    expect(syncRes.status).toBe(200)
    const syncBody = (await syncRes.json()) as {
      data: {
        syncedCount: number
        items: Array<{ clientId: string; keterangan: string; severity: string; observedAt: string }>
        rejected: Array<{ index: number; clientId: string | null; code: string }>
      }
    }

    // 2 clientId unik tersimpan, 3 poison pill ditolak terisolasi
    expect(syncBody.data.syncedCount).toBe(2)
    expect(syncBody.data.rejected.map((r) => [r.index, r.code])).toEqual([
      [3, 'INVALID_GPS_NULL_ISLAND'],
      [4, 'INVALID_PHOTO_KEY'],
      [5, 'INVALID_REPORT_ITEM'],
    ])

    const deduplicated = syncBody.data.items.find((i) => i.clientId === dupClientId)!
    expect(deduplicated.keterangan).toBe('Versi Baru 11:00 (Deduplikasi Batch)')
    expect(deduplicated.severity).toBe('siaga')

    const clamped = syncBody.data.items.find((i) => i.clientId === futureClientId)!
    expect(Date.parse(clamped.observedAt)).toBeLessThanOrEqual(Date.now() + 5_000)

    // Out-of-order guard: paket terlambat dengan observedAt lebih tua (09:00 < 11:00) tidak menimpa
    const staleSyncRes = await syncReports(warga, [
      reportItem({
        clientId: dupClientId,
        severity: 'normal',
        keterangan: 'Paket Terlambat 09:00 (Jangan Menimpa!)',
        observedAt: '2026-10-19T09:00:00.000Z',
      }),
    ])
    expect(staleSyncRes.status).toBe(200)
    const staleBody = (await staleSyncRes.json()) as {
      data: { items: Array<{ keterangan: string; severity: string }> }
    }
    expect(staleBody.data.items[0].keterangan).toBe('Versi Baru 11:00 (Deduplikasi Batch)')
    expect(staleBody.data.items[0].severity).toBe('siaga')
  })

  test('2. Privasi: daftar publik tanpa identitas pelapor, "Laporan Saya" berisi semua status milik warga', async () => {
    const anonRes = await app.request('/api/v1/reports?limit=10')
    expect(anonRes.status).toBe(200)
    const anonBody = (await anonRes.json()) as { data: { items: Array<Record<string, unknown>> } }
    expect(anonBody.data.items.length).toBe(3)
    for (const item of anonBody.data.items) {
      expect(item).not.toHaveProperty('reporter')
      expect(item).not.toHaveProperty('clientId')
      expect(item).not.toHaveProperty('userId')
    }

    // "Laporan Saya" wajib login
    expect((await app.request('/api/v1/reports/mine')).status).toBe(401)

    const mineRes = await app.request('/api/v1/reports/mine?limit=10', { headers: await wargaAuth() })
    expect(mineRes.status).toBe(200)
    const mineBody = (await mineRes.json()) as { data: { items: Array<{ status: string }> } }
    expect(mineBody.data.items.length).toBe(4)
    expect(mineBody.data.items.some((i) => i.status === 'terkirim')).toBe(true)

    // Cursor rusak -> 400, bukan 500
    expect((await app.request('/api/v1/reports?cursor=rusak!!')).status).toBe(400)
  })

  test('3. Reserved layerSlug ("laporan") ditolak 400 & validasi UUID pada PATCH/DELETE /api/v1/layers/:id', async () => {
    const loginRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@kemitir.id',
        password: 'AdminKemitir2026!',
        clientType: 'mobile',
      }),
    })
    const { accessToken } = ((await loginRes.json()) as { data: { accessToken: string } }).data

    // Coba import GeoJSON dengan slug tercadang "laporan" -> harus ditolak 400!
    const reservedRes = await app.request('/api/v1/layers/import-geojson', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        slug: 'laporan',
        name: 'Layer Tabrakan Laporan',
        geojson: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [110.29, -7.22] } },
          ],
        },
      }),
    })
    expect(reservedRes.status).toBe(400)

    // Coba PATCH /api/v1/layers/bukan-uuid -> harus ditolak 400 VALIDATION_ERROR (bukan 404/500)
    const badUuidRes = await app.request('/api/v1/layers/bukan-uuid-valid', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ name: 'Nama Baru' }),
    })
    expect(badUuidRes.status).toBe(400)
  })

  test('4. Per-Email Brute Force Protection (lintas IP berbeda) & X-Forwarded-For Spoofing Resistance', async () => {
    // Kirim 10 percobaan login gagal ke akun yang sama dengan X-Forwarded-For palsu yang selalu berganti
    for (let i = 0; i < 10; i++) {
      const res = await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `198.51.100.${i + 1}`,
        },
        body: JSON.stringify({
          email: 'admin@kemitir.id',
          password: 'salah', // Password pendek (< 8 karakter) tetap harus mendapat 401, bukan 400!
        }),
      })
      expect(res.status).toBe(401)
    }

    // Percobaan ke-11 pada akun email tersebut harus ditolak 429 meskipun memakai IP baru
    const lockedRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.250',
      },
      body: JSON.stringify({
        email: 'admin@kemitir.id',
        password: 'AdminKemitir2026!',
      }),
    })
    expect(lockedRes.status).toBe(429)
  })
})
