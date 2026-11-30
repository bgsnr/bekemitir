import type { RlsContext } from '../../entities/auth'
import {
  REPORT_STATUS_TRANSITIONS,
  type ReportDetail,
  type ReportStatus,
} from '../../entities/report'
import { bumpReportsTileVersion } from '../../infrastructure/cache/tileCache'
import { withPgRls } from '../../infrastructure/database/client'
import {
  findReportDetails,
  lockReportStatus,
  refreshReportSummaries,
  updateReportStatus as updateReportStatusRow,
} from '../../repositories/report.repository'

export type UpdateStatusResult =
  | { status: 'not_found' }
  | { status: 'invalid_transition'; from: ReportStatus; allowed: readonly ReportStatus[] }
  | { status: 'ok'; report: ReportDetail }

/**
 * Admin memverifikasi / menolak / menindaklanjuti laporan warga. Perubahan dicatat di status_history
 * (siapa, kapan, catatan). Laporan yang diverifikasi langsung tampil di daftar & peta publik.
 */
export async function changeReportStatus(
  params: { reportId: string; to: ReportStatus; catatan: string },
  rls: RlsContext
): Promise<UpdateStatusResult> {
  if (rls.role !== 'admin') throw new Error('FORBIDDEN')

  const result = await withPgRls(rls, async (tx): Promise<UpdateStatusResult> => {
    const from = await lockReportStatus(tx, params.reportId)
    if (!from) return { status: 'not_found' }

    const allowed = REPORT_STATUS_TRANSITIONS[from]
    if (!allowed.includes(params.to)) return { status: 'invalid_transition', from, allowed }

    await updateReportStatusRow(tx, {
      reportId: params.reportId,
      from,
      to: params.to,
      adminId: rls.userId,
      catatan: params.catatan,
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
