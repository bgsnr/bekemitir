import type { SQL } from 'bun'
import type { AdminUnitLevel, AdminUnitSummary } from '../entities/adminUnit'

/** Daftar wilayah (tanpa geometri), urut kode. Wilayah desa hanya puluhan baris, jadi tanpa paginasi. */
export async function findAdminUnits(db: SQL, level?: AdminUnitLevel): Promise<AdminUnitSummary[]> {
  const rows = (await db.unsafe(
    `SELECT id, kode, nama, level, parent_id
     FROM admin_units
     WHERE ($1::text IS NULL OR level = $1)
     ORDER BY kode`,
    [level ?? null]
  )) as { id: string; kode: string; nama: string; level: AdminUnitLevel; parent_id: string | null }[]
  return rows.map((r) => ({ id: r.id, kode: r.kode, nama: r.nama, level: r.level, parentId: r.parent_id }))
}

/** Domisili warga hanya boleh dusun (tanpa RT). */
export async function isDusun(db: SQL, id: string): Promise<boolean> {
  const rows = await db.unsafe(
    `SELECT 1 FROM admin_units WHERE id = $1::uuid AND level = 'dusun' LIMIT 1`,
    [id]
  )
  return rows.length > 0
}
