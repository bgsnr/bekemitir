import type { BoundingBox } from '../utils/tileMath'

export type DroughtSeverity = 'normal' | 'waspada' | 'siaga' | 'awas'

/** Jenis kondisi yang dilaporkan warga (CHECK di tabel drought_reports). */
export const JENIS_KONDISI = [
  'air_sumur_berkurang',
  'air_sumur_habis',
  'sumber_air_kering',
  'gagal_panen',
  'butuh_air_bersih',
  'lainnya',
] as const
export type JenisKondisi = (typeof JENIS_KONDISI)[number]

export const REPORT_STATUSES = [
  'terkirim',
  'diverifikasi',
  'ditindaklanjuti',
  'selesai',
  'ditolak',
] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]

/** Status yang boleh dilihat publik (laporan sudah diverifikasi admin). */
export const PUBLIC_REPORT_STATUSES: readonly ReportStatus[] = [
  'diverifikasi',
  'ditindaklanjuti',
  'selesai',
]

/** Perubahan status yang boleh dilakukan admin. */
export const REPORT_STATUS_TRANSITIONS: Readonly<Record<ReportStatus, readonly ReportStatus[]>> = {
  terkirim: ['diverifikasi', 'ditolak'],
  diverifikasi: ['ditindaklanjuti', 'ditolak'],
  ditindaklanjuti: ['selesai'],
  selesai: [],
  ditolak: [],
}

/** Laporan untuk publik: lokasi dikaburkan (geom_public), tanpa identitas pelapor. */
export interface PublicReport {
  id: string
  jenisKondisi: JenisKondisi
  severity: DroughtSeverity
  keterangan: string
  kkTerdampak: number | null
  status: ReportStatus
  observedAt: string
  lng: number
  lat: number
  photoKeys: string[]
}

/** Satu perubahan status laporan (status_history), urut dari yang paling lama. */
export interface ReportStatusChange {
  /** null untuk status pertama (laporan terkirim). */
  dari: ReportStatus | null
  ke: ReportStatus
  catatan: string
  waktu: string
}

/** Laporan untuk pelapornya sendiri / admin: lokasi asli, dusun, dan riwayat status lengkap. */
export interface ReportDetail extends PublicReport {
  clientId: string
  createdAt: string
  updatedAt: string
  /** Catatan admin pada perubahan status terakhir (mis. alasan ditolak). */
  catatanStatus: string | null
  /** Riwayat status lengkap beserta tanggapan admin (FR-REP-03). */
  riwayat: ReportStatusChange[]
  /** Dusun/wilayah tempat laporan (diisi otomatis dari lokasi); null bila di luar wilayah terdata. */
  dusun: { id: string; kode: string; nama: string } | null
  /** Hanya diisi untuk admin. */
  reporter: { id: string | null; name: string; contact?: string } | null
}

export interface ReportListFilter {
  limit: number
  cursor?: { observedAt: string; id: string } | null
  severity?: DroughtSeverity
  bbox?: BoundingBox
  /** Hanya laporan di wilayah ini (admin_units.id). */
  adminUnitId?: string
  /** Rentang waktu kejadian (observed_at), inklusif. */
  observedFrom?: string
  observedTo?: string
}

/** Satu item antrean offline app warga yang dikirim ke /reports/sync. */
export interface SyncReportInput {
  clientId: string
  jenisKondisi: JenisKondisi
  severity: DroughtSeverity
  keterangan?: string
  kkTerdampak?: number
  observedAt: string
  lng: number
  lat: number
  photoKeys?: string[]
}

/** Item yang ditolak dari batch sync ("poison pill") tanpa memblokir item lain. */
export interface RejectedSyncItem {
  index: number
  clientId: string | null
  code: string
  message: string
}
