import type { SQL } from 'bun'
import type { DroughtSeverity } from '../entities/report'

export interface DroughtSummaryRow {
  severity: DroughtSeverity
  report_count: number
  latest_observed_at: Date | string | null
}

/** Baris ringkasan laporan terverifikasi per keparahan (materialized view, di-refresh saat data berubah). */
export async function findDroughtSummaryRows(db: SQL): Promise<DroughtSummaryRow[]> {
  const rows = await db.unsafe(
    `SELECT severity, report_count, latest_observed_at FROM mv_drought_summaries`
  )
  return rows as DroughtSummaryRow[]
}

export async function countPublicLayers(db: SQL): Promise<number> {
  const rows = await db.unsafe(
    `SELECT COUNT(*)::int AS cnt FROM spatial_layers WHERE is_public = true`
  )
  return Number(rows?.[0]?.cnt ?? 0)
}
