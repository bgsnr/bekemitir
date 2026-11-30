/**
 * Preload `bun test` (lihat bunfig.toml): membuat ulang database tes PostgreSQL + PostGIS dari nol
 * di setiap run, menjalankan semua migrasi sekali (termasuk membuat akun API tes), lalu menyimpan
 * salinan data bawaan migrasi.
 * - TEST_MIGRATION_DATABASE_URL = akun pemilik; TEST_DATABASE_URL = akun API (tunduk RLS).
 *   config.ts memaksa keduanya menunjuk database berakhiran `_test`.
 * - Dibuat ulang agar sisa data run sebelumnya tidak ikut tersalin ke snapshot.
 */
import { SQL } from 'bun'
import { config } from '../src/config/env'
import { runMigrations } from '../src/infrastructure/database/migrate'
import { snapshotMigrationData } from './helpers/db'

const testUrl = new URL(config.MIGRATION_DATABASE_URL!)
const testDbName = testUrl.pathname.replace(/^\//, '')

// Nama database tidak bisa diparameterisasi di CREATE/DROP DATABASE; batasi ketat ke [a-z0-9_]+_test
if (!/^[a-z0-9_]+_test$/.test(testDbName)) {
  throw new Error(`Nama database tes tidak valid: "${testDbName}"`)
}

const adminUrl = new URL(testUrl)
adminUrl.pathname = '/postgres'
const admin = new SQL(adminUrl.toString(), { max: 1 })

try {
  await admin.unsafe(`DROP DATABASE IF EXISTS "${testDbName}" WITH (FORCE)`)
  await admin.unsafe(`CREATE DATABASE "${testDbName}"`)
} catch (err) {
  throw new Error(
    `Tidak dapat menyiapkan database tes "${testDbName}". ` +
      'Pastikan PostgreSQL + PostGIS menyala (`docker compose up -d db`). ' +
      `Detail: ${err instanceof Error ? err.message : String(err)}`
  )
} finally {
  await admin.close()
}

await runMigrations()
await snapshotMigrationData()
