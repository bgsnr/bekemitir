import { z } from 'zod'
import { JENIS_KONDISI, REPORT_STATUSES } from '../entities/report'

const severitySchema = z.enum(['normal', 'waspada', 'siaga', 'awas'])

/** Maksimal foto per laporan. */
export const MAX_PHOTOS_PER_REPORT = 3

export const listReportsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(256).optional(),
  severity: severitySchema.optional(),
  bbox: z.string().max(120).optional(),
})

/** Antrean admin (FR-REP-04): filter status, keparahan, dusun, dan periode kejadian. */
export const listQueueQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().max(256).optional(),
    status: z.enum([...REPORT_STATUSES, 'semua']).optional(),
    severity: severitySchema.optional(),
    adminUnitId: z.string().uuid().optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .refine((q) => !q.from || !q.to || Date.parse(q.from) <= Date.parse(q.to), {
    message: 'Parameter from harus sebelum atau sama dengan to.',
    path: ['from'],
  })

/** Satu laporan di batch sync — divalidasi per item agar 1 item rusak tidak memblokir item lain. */
export const reportItemSchema = z.object({
  clientId: z.string().uuid(),
  jenisKondisi: z.enum(JENIS_KONDISI),
  severity: severitySchema,
  keterangan: z.string().max(2000).optional(),
  kkTerdampak: z.number().int().min(0).max(100_000).optional(),
  observedAt: z.string().datetime(),
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
  photoKeys: z.array(z.string().max(255)).max(MAX_PHOTOS_PER_REPORT).optional(),
})

/** Amplop luar hanya memastikan items adalah array 1..50; tiap item divalidasi terpisah. */
export const syncEnvelopeSchema = z.object({
  items: z.array(z.unknown()).min(1).max(50),
})

export const photoPresignSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  sizeBytes: z.number().int().min(100).max(10 * 1024 * 1024),
})

/** Laporan warga langsung dari WebGIS publik tanpa wajib login aplikasi Android. */
export const publicWebReportSchema = z
  .object({
    jenisKondisi: z.enum(JENIS_KONDISI),
    severity: severitySchema,
    keterangan: z.string().trim().min(5, 'Keterangan kondisi minimal 5 karakter.').max(2000),
    kkTerdampak: z.number().int().min(0).max(10_000).optional(),
    lng: z.number().min(95).max(142),
    lat: z.number().min(-11.5).max(6.5),
    pelaporNama: z.string().trim().max(80).optional(),
    pelaporKontak: z
      .string()
      .trim()
      .max(24)
      .regex(/^[0-9+\s()-]{0,24}$/, 'Nomor kontak hanya boleh berisi angka.')
      .optional(),
    photoKey: z
      .string()
      .regex(/^photos\/web\/[a-f0-9-]+\.(jpg|png|webp)$/i, 'Key foto laporan web tidak valid.')
      .optional(),
  })
  .strict()

export const updateStatusSchema = z
  .object({
    status: z.enum(['diverifikasi', 'ditindaklanjuti', 'selesai', 'ditolak']).optional(),
    severity: severitySchema.optional(),
    catatan: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.status !== undefined || v.severity !== undefined, {
    message: 'Minimal salah satu dari status atau severity wajib diisi.',
    path: ['status'],
  })
  .refine((v) => v.status !== 'ditolak' || (v.catatan?.length ?? 0) >= 3, {
    message: 'Alasan penolakan (catatan) wajib diisi minimal 3 karakter.',
    path: ['catatan'],
  })
