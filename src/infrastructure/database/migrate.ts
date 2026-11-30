import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { config } from '../../config/env'
import { getOwnerPool } from './client'

/** Grup izin akun API, dibuat oleh akses.sql. */
const APP_GROUP_ROLE = 'kemitir_rw'

const MIGRATIONS_DIR = resolve(import.meta.dir, '../../../migrations')
/** Hak akses akun API (grup kemitir_rw); dijalankan setiap migrate, sesudah semua migrasi tabel. */
const ACCESS_SQL_PATH = resolve(import.meta.dir, 'akses.sql')

/** File migrasi berversi: NNNN_nama.sql, dijalankan berurutan menurut nama. */
export function listMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort()
}

/**
 * Menjalankan migrasi tabel yang BELUM tercatat di tabel schema_migrations, masing-masing sekali.
 * Tiap file berjalan dalam satu transaksi bersama pencatatannya: bila gagal, tidak ada yang
 * tersimpan setengah jadi dan file itu dicoba lagi pada migrate berikutnya.
 * Sesudahnya selalu menerapkan ulang hak akses (akses.sql) dan akun login API.
 * Mengembalikan nama file migrasi yang baru dijalankan.
 */
export async function runMigrations(): Promise<string[]> {
  const pool = getOwnerPool()
  await pool.unsafe(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       filename TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`
  )

  const appliedRows = (await pool.unsafe(`SELECT filename FROM schema_migrations`)) as {
    filename: string
  }[]
  const applied = new Set(appliedRows.map((r) => r.filename))

  const ran: string[] = []
  for (const filename of listMigrationFiles()) {
    if (applied.has(filename)) continue
    const sqlText = await Bun.file(join(MIGRATIONS_DIR, filename)).text()
    await pool.begin(async (tx) => {
      await tx.unsafe(sqlText)
      await tx.unsafe(`INSERT INTO schema_migrations (filename) VALUES ($1)`, [filename])
    })
    ran.push(filename)
  }

  await pool.unsafe(await Bun.file(ACCESS_SQL_PATH).text())
  await ensureApiLoginRole()
  return ran
}

/**
 * Membuat (atau memperbarui password) akun login API dari DATABASE_URL lalu memasukkannya ke grup
 * kemitir_rw. Nama & password hanya ada di .env, tidak pernah di file migrasi.
 * Dilewati bila DATABASE_URL masih memakai akun pemilik yang sama dengan MIGRATION_DATABASE_URL.
 */
export async function ensureApiLoginRole(): Promise<'created_or_updated' | 'skipped_owner'> {
  const appUrl = new URL(config.DATABASE_URL)
  const ownerUrl = new URL(config.MIGRATION_DATABASE_URL!)
  const user = decodeURIComponent(appUrl.username)
  const password = decodeURIComponent(appUrl.password)

  if (user === decodeURIComponent(ownerUrl.username)) {
    console.warn(
      `[MIGRATE] DATABASE_URL masih memakai akun pemilik "${user}"; akun API terbatas belum dipakai. Lihat .env.example.`
    )
    return 'skipped_owner'
  }
  if (!password) {
    throw new Error('DATABASE_URL wajib berisi password untuk akun API.')
  }

  const pool = getOwnerPool()
  const [existing] = (await pool.unsafe(`SELECT 1 FROM pg_roles WHERE rolname = $1`, [user])) as unknown[]
  // Nama role & password tidak bisa jadi parameter: di-quote aman oleh format(%I, %L) di PostgreSQL
  const [stmt] = (await pool.unsafe(
    `SELECT format($1, $2::text, $3::text) AS sql`,
    [
      existing
        ? 'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L'
        : 'CREATE ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L',
      user,
      password,
    ]
  )) as { sql: string }[]
  await pool.unsafe(stmt.sql)

  const [grant] = (await pool.unsafe(`SELECT format('GRANT %I TO %I', $1::text, $2::text) AS sql`, [
    APP_GROUP_ROLE,
    user,
  ])) as { sql: string }[]
  await pool.unsafe(grant.sql)
  return 'created_or_updated'
}

if (import.meta.main) {
  runMigrations()
    .then((ran) => {
      console.log(
        ran.length === 0
          ? '[MIGRATE] Database sudah terbaru, tidak ada migrasi baru.'
          : `[MIGRATE] Menjalankan ${ran.length} migrasi: ${ran.join(', ')}`
      )
      process.exit(0)
    })
    .catch((err) => {
      console.error('[MIGRATE ERROR]', err)
      process.exit(1)
    })
}
