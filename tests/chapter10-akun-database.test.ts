import { beforeEach, describe, expect, test } from 'bun:test'
import { execTestSql, resetTestDatabase } from './helpers/db'
import { clearAllTileCache } from '../src/infrastructure/cache/tileCache'
import {
  findUnsafeDatabaseRoleReasons,
  getOwnerPool,
  getPgPool,
  withPgRls,
} from '../src/infrastructure/database/client'
import { SEED_IDS, seedDatabase } from '../src/infrastructure/database/seed'
import { clearRateLimitBucketsForTests } from '../src/middlewares/rateLimit'
import { createWarga, reportItem, syncReports, wargaAuth } from './helpers/auth'

const ANON = { userId: '00000000-0000-0000-0000-000000000000', role: 'anon' as const }
const ADMIN = { userId: SEED_IDS.adminUserId, role: 'admin' as const }

describe('Chapter 10 — Akun database terpisah: API memakai kemitir_rw & RLS benar-benar aktif', () => {
  beforeEach(async () => {
    await resetTestDatabase()
    clearAllTileCache()
    clearRateLimitBucketsForTests()
    await seedDatabase()
  })

  test('akun API bukan superuser/pemilik; akun migrasi terdeteksi tidak aman untuk API', async () => {
    expect(await findUnsafeDatabaseRoleReasons(getPgPool())).toEqual([])
    expect((await findUnsafeDatabaseRoleReasons(getOwnerPool())).length).toBeGreaterThan(0)
  })

  test('akun API tidak bisa DROP / TRUNCATE / ALTER tabel maupun membaca schema_migrations', async () => {
    const pool = getPgPool()
    await expect(pool.unsafe(`DROP TABLE users`)).rejects.toThrow('must be owner')
    await expect(pool.unsafe(`TRUNCATE drought_reports`)).rejects.toThrow('permission denied')
    await expect(pool.unsafe(`ALTER TABLE users ADD COLUMN x int`)).rejects.toThrow('must be owner')
    await expect(pool.unsafe(`SELECT * FROM schema_migrations`)).rejects.toThrow('permission denied')
  })

  test('RLS menyembunyikan layer privat & fiturnya walau query TANPA filter is_public', async () => {
    await execTestSql(`UPDATE spatial_layers SET is_public = false WHERE id = $1::uuid`, [
      SEED_IDS.dusunLayerId,
    ])

    // Query sengaja tanpa filter, meniru kode yang lupa menyaring
    const countAs = (rls: typeof ANON | typeof ADMIN) =>
      withPgRls(rls, async (tx) => {
        const [r] = (await tx.unsafe(
          `SELECT (SELECT COUNT(*)::int FROM spatial_layers WHERE id = $1::uuid) AS layer,
                  (SELECT COUNT(*)::int FROM vector_features WHERE layer_id = $1::uuid) AS fitur`,
          [SEED_IDS.dusunLayerId]
        )) as { layer: number; fitur: number }[]
        return r
      })

    expect(await countAs(ANON)).toEqual({ layer: 0, fitur: 0 })
    const asAdmin = await countAs(ADMIN)
    expect(asAdmin.layer).toBe(1)
    expect(asAdmin.fitur).toBeGreaterThan(0)
  })

  test('warga lain yang memakai clientId milik warga A ditolak di rejected, data A tidak berubah', async () => {
    const clientId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const wargaA = await wargaAuth()
    expect((await syncReports(wargaA, [reportItem({ clientId, keterangan: 'Sumur milik A' })])).status).toBe(200)

    const wargaB = await createWarga('b@kemitir.id')
    const res = await syncReports(wargaB.auth, [reportItem({ clientId, keterangan: 'Diambil alih B' })])
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: { syncedCount: number; rejected: { index: number; clientId: string; code: string }[] }
    }
    expect(body.data.syncedCount).toBe(0)
    expect(body.data.rejected).toEqual([
      expect.objectContaining({ index: 0, clientId, code: 'CLIENT_ID_CONFLICT' }),
    ])

    const [row] = (await execTestSql(
      `SELECT keterangan, user_id FROM drought_reports WHERE client_id = $1::uuid`,
      [clientId]
    )) as { keterangan: string; user_id: string }[]
    expect(row).toEqual({ keterangan: 'Sumur milik A', user_id: SEED_IDS.wargaUserId })
  })
})
