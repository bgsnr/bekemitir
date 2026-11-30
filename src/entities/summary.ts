import type { DroughtSeverity } from './report'

/** Ringkasan laporan warga terverifikasi dari materialized view mv_drought_summaries (GET /summaries/drought). */
export interface DroughtSummaryReport {
  totalReports: number
  bySeverity: Record<DroughtSeverity, number>
  latestObservedAt: string | null
  totalPublicLayers: number
}
