import type { DroughtSeverity } from './report'

export interface DroughtSummaryReport {
  totalReports: number
  bySeverity: Record<DroughtSeverity, number>
  latestObservedAt: string | null
  totalPublicLayers: number
}

export interface DashboardOverview {
  totalDusun: number
  totalPublicLayers: number
  totalSumberAir: number
  sumberAirPerKondisi: Record<string, number>
  laporanTerverifikasi: number
  laporanMenungguVerifikasi: number
  laporanPerKeparahan: Record<DroughtSeverity, number>
  partisipatifValid: number
  partisipatifMenungguValidasi: number
  wilayahPerKelasPrioritas: Record<string, number>
  priorityRunId: string | null
  dihitungPada: string
}
