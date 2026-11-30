import { ANON_RLS_CONTEXT, type RlsContext } from '../../entities/auth'
import type {
  PublicReport,
  ReportDetail,
  ReportListFilter,
  ReportStatus,
} from '../../entities/report'
import { withPgRls } from '../../infrastructure/database/client'
import { findPublicReports, findReportDetails } from '../../repositories/report.repository'
import { encodeReportCursor } from '../../utils/reportCursor'

type Page<T> = { items: T[]; nextCursor: string | null }

/** Mengambil limit+1 baris untuk mendeteksi halaman berikutnya tanpa COUNT(*). */
function paginate<T extends { observedAt: string; id: string }>(rows: T[], limit: number): Page<T> {
  const hasMore = rows.length > limit
  const items = hasMore ? rows.slice(0, limit) : rows
  const last = items[items.length - 1]
  return { items, nextCursor: hasMore && last ? encodeReportCursor(last.observedAt, last.id) : null }
}

/** Laporan publik (terverifikasi, lokasi dikaburkan) — sama untuk semua peminta. */
export async function listPublicReports(filter: ReportListFilter): Promise<Page<PublicReport>> {
  const rows = await withPgRls(ANON_RLS_CONTEXT, (tx) =>
    findPublicReports(tx, { ...filter, limit: filter.limit + 1 })
  )
  return paginate(rows, filter.limit)
}

/** "Laporan Saya": semua status milik pelapor, lokasi asli + catatan admin terakhir. */
export async function listMyReports(
  filter: ReportListFilter,
  rls: RlsContext
): Promise<Page<ReportDetail>> {
  const rows = await withPgRls(rls, (tx) =>
    findReportDetails(tx, {
      ownerId: rls.userId,
      includeReporter: false,
      filter: { ...filter, limit: filter.limit + 1 },
    })
  )
  return paginate(rows, filter.limit)
}

/** Antrean admin: laporan per status (default 'terkirim' = menunggu verifikasi) beserta pelapornya. */
export async function listReportQueue(
  filter: ReportListFilter,
  status: ReportStatus | null,
  rls: RlsContext
): Promise<Page<ReportDetail>> {
  if (rls.role !== 'admin') throw new Error('FORBIDDEN')
  const rows = await withPgRls(rls, (tx) =>
    findReportDetails(tx, {
      status: status ?? undefined,
      includeReporter: true,
      filter: { ...filter, limit: filter.limit + 1 },
    })
  )
  return paginate(rows, filter.limit)
}
