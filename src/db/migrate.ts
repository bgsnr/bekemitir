import { resolve } from 'node:path'
import { config } from '../config'
import { getPgPool, getSqliteDb } from './client'

function ensureSqliteColumn(
  tableName: string,
  columnName: string,
  columnDefSql: string
): void {
  const db = getSqliteDb()
  const cols = db
    .query<{ name: string }, []>(`PRAGMA table_info(${tableName})`)
    .all()
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefSql}`)
  }
}

/**
 * Menjalankan skema migrasi berversi (0001 + 0002 + 0003) sesuai DB_PROVIDER (sqlite | postgres).
 */
export async function runMigrations(): Promise<void> {
  if (config.DB_PROVIDER === 'sqlite') {
    const sqlPath1 = resolve(import.meta.dir, '../../migrations/sqlite_init.sql')
    const sqlPath2 = resolve(
      import.meta.dir,
      '../../migrations/sqlite_0002_map_config_and_presets.sql'
    )
    const sqlPath3 = resolve(
      import.meta.dir,
      '../../migrations/sqlite_0003_mapbox_default_config.sql'
    )
    const [sql1, sql2, sql3] = await Promise.all([
      Bun.file(sqlPath1).text(),
      Bun.file(sqlPath2).text(),
      Bun.file(sqlPath3).text(),
    ])
    const db = getSqliteDb()
    db.exec(sql1)
    db.exec(sql2)
    db.exec(sql3)

    ensureSqliteColumn('spatial_layers', 'group_code', 'TEXT')
    ensureSqliteColumn('spatial_layers', 'layer_code', 'TEXT')
    ensureSqliteColumn('spatial_layers', 'display_order', 'INTEGER NOT NULL DEFAULT 0')
    ensureSqliteColumn('spatial_layers', 'default_opacity', 'REAL NOT NULL DEFAULT 0.8')
    ensureSqliteColumn('spatial_layers', 'metadata', "TEXT NOT NULL DEFAULT '{}'")
    return
  }

  const sqlPath1 = resolve(import.meta.dir, '../../migrations/0001_init.sql')
  const sqlPath2 = resolve(
    import.meta.dir,
    '../../migrations/0002_map_config_and_presets.sql'
  )
  const sqlPath3 = resolve(
    import.meta.dir,
    '../../migrations/0003_mapbox_default_config.sql'
  )
  const [sql1, sql2, sql3] = await Promise.all([
    Bun.file(sqlPath1).text(),
    Bun.file(sqlPath2).text(),
    Bun.file(sqlPath3).text(),
  ])
  const pool = getPgPool()
  await pool.unsafe(sql1)
  await pool.unsafe(sql2)
  await pool.unsafe(sql3)
}

if (import.meta.main) {
  runMigrations()
    .then(() => {
      console.log(
        `[MIGRATE] Berhasil menjalankan migrasi 0001 + 0002 + 0003 (${config.DB_PROVIDER}).`
      )
    })
    .catch((err) => {
      console.error('[MIGRATE ERROR]', err)
      process.exit(1)
    })
}
