import { ANON_RLS_CONTEXT } from '../../entities/auth'
import type { AdminUnitLevel, AdminUnitSummary } from '../../entities/adminUnit'
import { withPgRls } from '../../infrastructure/database/client'
import { findAdminUnits } from '../../repositories/adminUnit.repository'

/** Daftar wilayah publik (dusun/RW/RT) — dipakai filter laporan & dashboard. */
export async function listAdminUnits(level?: AdminUnitLevel): Promise<AdminUnitSummary[]> {
  return withPgRls(ANON_RLS_CONTEXT, (tx) => findAdminUnits(tx, level))
}
