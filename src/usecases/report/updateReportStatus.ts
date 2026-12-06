import type { RlsContext } from '../../entities/auth'
import {
  REPORT_STATUS_TRANSITIONS,
  type DroughtSeverity,
  type ReportDetail,
  type ReportStatus,
} from '../../entities/report'
import { bumpReportsTileVersion } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  findReportDetails,
  lockReportForModeration,
  refreshReportSummaries,
  updateReportStatus as updateReportStatusRow,
} from '../../repositories/report.repository'

export type UpdateStatusResult =
  | { status: 'not_found' }
  | { status: 'invalid_transition'; from: ReportStatus; allowed: readonly ReportStatus[] }
  | { status: 'ok'; report: ReportDetail }

/**
 * Admin memverifikasi / menolak / menindaklanjuti laporan warga serta dapat menyesuaikan
 * tingkat keparahan sesuai pengecekan lapangan. Perubahan dicatat di status_history.
 */
export async function changeReportStatus(
  params: { reportId: string; to?: ReportStatus; severity?: DroughtSeverity; catatan: string },
  rls: RlsContext
): Promise<UpdateStatusResult> {
  if (rls.role !== 'admin') throw new Error('FORBIDDEN')

  const result = await withPgRls(rls, async (tx): Promise<UpdateStatusResult> => {
    const current = await lockReportForModeration(tx, params.reportId)
    if (!current) return { status: 'not_found' }

    const from = current.status
    const allowed = REPORT_STATUS_TRANSITIONS[from]
    const targetStatus = params.to ?? from

    if (params.to !== undefined && !(params.severity !== undefined && params.to === from)) {
      if (!allowed.includes(params.to)) {
        return { status: 'invalid_transition', from, allowed }
      }
    }

    const severityChanged = params.severity !== undefined && params.severity !== current.severity
    let finalNote = params.catatan
    if (severityChanged) {
      const sevNote = `Keparahan disesuaikan: ${current.severity} -> ${params.severity}`
      finalNote = finalNote ? `${finalNote} (${sevNote})` : sevNote
    }

    await updateReportStatusRow(tx, {
      reportId: params.reportId,
      from,
      to: targetStatus,
      severity: params.severity,
      adminId: rls.userId,
      catatan: finalNote,
    })
    await refreshReportSummaries(tx)
    const [report] = await findReportDetails(tx, {
      ids: [params.reportId],
      includeReporter: true,
      filter: { limit: 1 },
    })
    return { status: 'ok', report }
  })

  if (result.status === 'ok') bumpReportsTileVersion()
  return result
}
