import type { RlsContext } from '../../entities/auth'
import type { ReportDetail, SyncReportInput } from '../../entities/report'
import { withPgRls } from '../../infrastructure/database/client'
import { attachPhotosToReports } from '../../repositories/media.repository'
import {
  findReportDetails,
  insertInitialStatusHistory,
  refreshReportSummaries,
  upsertReports,
} from '../../repositories/report.repository'

/**
 * Normalisasi observedAt agar jam HP yang salah stel ke masa depan (> now + 5 menit)
 * atau masa silam ekstrem (< 2020-01-01) tidak merusak urutan waktu.
 */
export function normalizeObservedAtTimestamp(rawIso: string, nowMs = Date.now()): string {
  const parsedMs = Date.parse(rawIso)
  if (Number.isNaN(parsedMs)) return new Date(nowMs).toISOString()
  const maxAllowedMs = nowMs + 5 * 60 * 1000
  const minAllowedMs = 1577836800000 // 2020-01-01T00:00:00.000Z
  if (parsedMs > maxAllowedMs) return new Date(nowMs).toISOString()
  if (parsedMs < minAllowedMs) return new Date(minAllowedMs).toISOString()
  return new Date(parsedMs).toISOString()
}

/**
 * Deduplikasi clientId kembar dalam 1 batch (simpan observedAt terbaru) — mencegah error
 * PostgreSQL "ON CONFLICT DO UPDATE command cannot affect row a second time".
 */
export function deduplicateByClientId(
  items: readonly SyncReportInput[],
  nowMs = Date.now()
): SyncReportInput[] {
  const byClientId = new Map<string, SyncReportInput>()
  for (const raw of items) {
    const candidate = { ...raw, observedAt: normalizeObservedAtTimestamp(raw.observedAt, nowMs) }
    const existing = byClientId.get(candidate.clientId)
    if (!existing || candidate.observedAt >= existing.observedAt) {
      byClientId.set(candidate.clientId, candidate)
    }
  }
  return Array.from(byClientId.values())
}

/**
 * Menyimpan batch laporan warga (antrean offline app) secara idempoten dalam satu transaksi:
 * laporan baru berstatus 'terkirim' + riwayat status, foto ditautkan ke laporannya.
 * clientId milik orang lain / laporan yang sudah diproses admin dikembalikan di `conflictClientIds`.
 */
export async function syncReports(
  rawItems: readonly SyncReportInput[],
  rls: RlsContext
): Promise<{ syncedCount: number; items: ReportDetail[]; conflictClientIds: string[] }> {
  if (rls.role !== 'warga' && rls.role !== 'admin') throw new Error('FORBIDDEN')
  if (rawItems.length === 0) return { syncedCount: 0, items: [], conflictClientIds: [] }

  const items = deduplicateByClientId(rawItems)

  const saved = await withPgRls(rls, async (tx) => {
    const upserted = await upsertReports(tx, items, rls.userId)
    await insertInitialStatusHistory(
      tx,
      upserted.filter((r) => r.inserted).map((r) => r.id),
      rls.userId
    )

    const reportIdByClientId = new Map(upserted.map((r) => [r.clientId, r.id]))
    await attachPhotosToReports(
      tx,
      items.flatMap((it) => {
        const reportId = reportIdByClientId.get(it.clientId)
        return reportId
          ? (it.photoKeys ?? []).map((storageKey, sortOrder) => ({ storageKey, reportId, sortOrder }))
          : []
      }),
      rls.userId
    )

    await refreshReportSummaries(tx)
    const details = await findReportDetails(tx, {
      ownerId: rls.userId,
      ids: upserted.map((r) => r.id),
      includeReporter: false,
      filter: { limit: 100 },
    })
    return { upserted, details }
  })

  const savedClientIds = new Set(saved.upserted.map((r) => r.clientId))
  return {
    syncedCount: saved.upserted.length,
    items: saved.details,
    conflictClientIds: items.map((it) => it.clientId).filter((id) => !savedClientIds.has(id)),
  }
}
