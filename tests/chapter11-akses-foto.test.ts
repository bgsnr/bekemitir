import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { resetTestDatabase } from './helpers/db'
import { adminAuth, createWarga, reportItem, syncReports, wargaAuth } from './helpers/auth'
import { seedDatabase } from '../src/infrastructure/database/seed'
import { getLocalStoragePath, putObject } from '../src/infrastructure/storage/objectStorage'
import { app } from '../src/index'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'

const PNG = (() => {
  const b = new Uint8Array(200)
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return b
})()

async function openPhoto(key: string, headers: Record<string, string> = {}): Promise<number> {
  return (await app.request(`/api/v1/storage/${key}`, { headers })).status
}

describe('Chapter 11 — Hak lihat link foto mengikuti status laporannya', () => {
  const createdKeys: string[] = []

  /** Alur app: presign → PUT foto lewat backend. */
  async function uploadPhoto(auth: Record<string, string>): Promise<string> {
    const presign = await app.request('/api/v1/reports/photo-presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ contentType: 'image/png', sizeBytes: PNG.byteLength }),
    })
    const target = ((await presign.json()) as { data: { key: string; uploadUrl: string } }).data
    createdKeys.push(target.key)
    const put = await app.request(target.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png', ...auth },
      body: PNG,
    })
    expect(put.status).toBe(200)
    return target.key
  }

  async function setStatus(reportId: string, status: string, catatan?: string) {
    return app.request(`/api/v1/reports/${reportId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(await adminAuth()) },
      body: JSON.stringify({ status, catatan }),
    })
  }

  beforeEach(async () => {
    await resetTestDatabase()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  afterEach(() => {
    for (const key of createdKeys.splice(0)) rmSync(getLocalStoragePath(key), { force: true })
  })

  test('foto belum ditautkan ke laporan: pengunjung & warga lain 404, pengunggah & admin bisa', async () => {
    const pemilik = await wargaAuth()
    const key = await uploadPhoto(pemilik)

    expect(await openPhoto(key)).toBe(404)
    expect(await openPhoto(key, (await createWarga('lain@kemitir.id')).auth)).toBe(404)
    expect(await openPhoto(key, pemilik)).toBe(200)
    expect(await openPhoto(key, await adminAuth())).toBe(200)
  })

  test('foto laporan warga: tertutup selama terkirim, terbuka setelah diverifikasi admin', async () => {
    const pemilik = await wargaAuth()
    const key = await uploadPhoto(pemilik)
    const sync = await syncReports(pemilik, [reportItem({ photoKeys: [key] })])
    const report = ((await sync.json()) as { data: { items: { id: string; photoKeys: string[] }[] } })
      .data.items[0]
    expect(report.photoKeys).toEqual([key])

    // Status "terkirim": publik tidak bisa, pengunggah & admin bisa
    expect(await openPhoto(key)).toBe(404)
    expect(await openPhoto(key, pemilik)).toBe(200)
    expect(await openPhoto(key, await adminAuth())).toBe(200)

    expect((await setStatus(report.id, 'diverifikasi')).status).toBe(200)
    expect(await openPhoto(key)).toBe(200)
  })

  test('foto laporan yang ditolak admin tetap tertutup untuk publik', async () => {
    const pemilik = await wargaAuth()
    const key = await uploadPhoto(pemilik)
    const sync = await syncReports(pemilik, [reportItem({ photoKeys: [key] })])
    const reportId = ((await sync.json()) as { data: { items: { id: string }[] } }).data.items[0].id

    expect((await setStatus(reportId, 'ditolak', 'Foto tidak sesuai lokasi')).status).toBe(200)
    expect(await openPhoto(key)).toBe(404)
    expect(await openPhoto(key, pemilik)).toBe(200)
  })

  test('arsip pmtiles tetap publik dengan cache panjang', async () => {
    const key = 'pmtiles/uji-publik.pmtiles'
    await putObject(key, PNG)
    createdKeys.push(key)
    const res = await app.request(`/api/v1/storage/${key}`)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
  })
})
