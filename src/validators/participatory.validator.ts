import { z } from 'zod'
import { DAMPAK_PARTISIPATIF, KESESUAIAN_ANCAMAN } from '../entities/participatory'

export const listParticipatoryQuerySchema = z.object({
  category: z.string().trim().regex(/^[a-z0-9_]{2,40}$/).optional(),
  kesesuaian: z.enum(KESESUAIAN_ANCAMAN).optional(),
})

export const listParticipatoryQueueQuerySchema = z.object({
  status: z
    .enum(['semua', 'menunggu_validasi', 'valid', 'perlu_revisi', 'ditolak', 'draf'])
    .default('semua'),
})

export const createParticipatorySchema = z.object({
  clientId: z.string().uuid().optional(),
  categoryKode: z.string().trim().regex(/^[a-z0-9_]{2,40}$/),
  keterangan: z.string().trim().min(3).max(2000),
  dampak: z.enum(DAMPAK_PARTISIPATIF).nullable().optional(),
  kkTerdampak: z.number().int().min(0).max(100000).nullable().optional(),
  statusValidasi: z.enum(['menunggu_validasi', 'valid']).default('valid'),
  observedAt: z.string().datetime().optional(),
  geometry: z.object({
    type: z.enum(['Point', 'LineString', 'Polygon']),
    coordinates: z.unknown(),
  }),
})

export const validateParticipatorySchema = z
  .object({
    statusValidasi: z.enum(['valid', 'perlu_revisi', 'ditolak']),
    catatanValidator: z.string().trim().max(1000).default(''),
  })
  .refine(
    (val) =>
      val.statusValidasi === 'valid' || (val.catatanValidator && val.catatanValidator.trim().length >= 3),
    {
      message: 'Catatan validator wajib diisi saat menolak atau meminta revisi (minimal 3 karakter).',
      path: ['catatanValidator'],
    }
  )
