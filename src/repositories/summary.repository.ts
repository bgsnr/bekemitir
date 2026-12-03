import type { SQL } from 'bun'
import type { DroughtSeverity } from '../entities/report'
import type { DashboardOverview } from '../entities/summary'

export interface DroughtSummaryRow {
  severity: DroughtSeverity
  report_count: number
  latest_observed_at: Date | string | null
}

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

export async function refreshSummaryViews(db: SQL): Promise<void> {
  await db.unsafe(`SELECT refresh_ringkasan_laporan()`)
}

export async function queryDashboardOverview(db: SQL, isAdmin: boolean): Promise<DashboardOverview> {
  const mvRows = (await db.unsafe(
    `SELECT
       total_sumber_air,
       sumber_air_per_kondisi,
       laporan_per_status,
       laporan_per_keparahan,
       partisipatif_valid,
       wilayah_per_kelas_prioritas,
       priority_run_id,
       dihitung_pada
     FROM mv_dashboard
     LIMIT 1`
  )) as {
    total_sumber_air: number
    sumber_air_per_kondisi: Record<string, number> | string
    laporan_per_status: Record<string, number> | string
    laporan_per_keparahan: Record<string, number> | string
    partisipatif_valid: number
    wilayah_per_kelas_prioritas: Record<string, number> | string
    priority_run_id: string | null
    dihitung_pada: string | Date
  }[]

  const mv = mvRows[0]
  const parseJsonObj = (v: unknown): Record<string, number> => {
    if (!v) return {}
    if (typeof v === 'string') return JSON.parse(v) as Record<string, number>
    return v as Record<string, number>
  }

  const dusunRows = (await db.unsafe(
    `SELECT COUNT(*)::int AS cnt FROM admin_units WHERE level = 'dusun'`
  )) as { cnt: number }[]

  let pendingReports = 0
  let pendingParticipatory = 0
  if (isAdmin) {
    const pr = (await db.unsafe(
      `SELECT COUNT(*)::int AS cnt FROM drought_reports WHERE status = 'terkirim' AND deleted_at IS NULL`
    )) as { cnt: number }[]
    const pp = (await db.unsafe(
      `SELECT COUNT(*)::int AS cnt FROM participatory_features WHERE status_validasi = 'menunggu_validasi' AND deleted_at IS NULL`
    )) as { cnt: number }[]
    pendingReports = Number(pr[0]?.cnt ?? 0)
    pendingParticipatory = Number(pp[0]?.cnt ?? 0)
  }

  const lapStatus = parseJsonObj(mv?.laporan_per_status)
  const lapSev = parseJsonObj(mv?.laporan_per_keparahan)
  const verifiedReports =
    (lapStatus.diverifikasi ?? 0) + (lapStatus.ditindaklanjuti ?? 0) + (lapStatus.selesai ?? 0)

  return {
    totalDusun: Number(dusunRows[0]?.cnt ?? 0),
    totalPublicLayers: await countPublicLayers(db),
    totalSumberAir: Number(mv?.total_sumber_air ?? 0),
    sumberAirPerKondisi: parseJsonObj(mv?.sumber_air_per_kondisi),
    laporanTerverifikasi: verifiedReports,
    laporanMenungguVerifikasi: isAdmin ? pendingReports : Number(lapStatus.terkirim ?? 0),
    laporanPerKeparahan: {
      normal: Number(lapSev.normal ?? 0),
      waspada: Number(lapSev.waspada ?? 0),
      siaga: Number(lapSev.siaga ?? 0),
      awas: Number(lapSev.awas ?? 0),
    },
    partisipatifValid: Number(mv?.partisipatif_valid ?? 0),
    partisipatifMenungguValidasi: pendingParticipatory,
    wilayahPerKelasPrioritas: parseJsonObj(mv?.wilayah_per_kelas_prioritas),
    priorityRunId: mv?.priority_run_id ?? null,
    dihitungPada:
      mv?.dihitung_pada instanceof Date
        ? mv.dihitung_pada.toISOString()
        : mv?.dihitung_pada
          ? String(mv.dihitung_pada)
          : new Date().toISOString(),
  }
}
