import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type { DroughtSeverity } from '../../entities/report'
import type { DroughtSummaryReport } from '../../entities/summary'
import { withPgRls } from '../../infrastructure/database/client'
import { countPublicLayers, findDroughtSummaryRows } from '../../repositories/summary.repository'

/**
 * Ringkasan statistik kekeringan dari laporan warga TERVERIFIKASI (materialized view mv_drought_summaries).
 */
export async function getDroughtSummary(
  rls: RlsContext = ANON_RLS_CONTEXT
): Promise<DroughtSummaryReport> {
  const bySeverity: Record<DroughtSeverity, number> = { normal: 0, waspada: 0, siaga: 0, awas: 0 }
  let totalReports = 0
  let latestObservedAt: string | null = null

  return withPgRls(rls, async (tx) => {
    for (const r of await findDroughtSummaryRows(tx)) {
      if (r.severity in bySeverity) {
        const cnt = Number(r.report_count)
        bySeverity[r.severity] = cnt
        totalReports += cnt
      }
      const iso =
        r.latest_observed_at instanceof Date
          ? r.latest_observed_at.toISOString()
          : r.latest_observed_at
      if (iso && (!latestObservedAt || iso > latestObservedAt)) {
        latestObservedAt = iso
      }
    }

    return {
      totalReports,
      bySeverity,
      latestObservedAt,
      totalPublicLayers: await countPublicLayers(tx),
    }
  })
}
